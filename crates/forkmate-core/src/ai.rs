use std::cmp::Reverse;

use crate::check::{
    all_moves_on_board, can_submit_turn, find_legal_turn_budgeted, is_in_check, scaled_budget,
    BranchContext, LegalTurnSearch,
};
use crate::multiverse::Multiverse;
use crate::types::{AiDifficulty, Color, Move, PieceKind};

/// Limits for one candidate-turn enumeration.
#[derive(Clone, Copy)]
struct TurnSearch {
    /// How many of the best-looking moves to try on each board (all moves are tried when in check).
    beam_per_board: usize,
    /// Stop once this many complete, submittable turns have been collected.
    max_turns: usize,
    /// Hard cap on visited positions so many-timeline positions stay responsive.
    node_budget: usize,
}

impl TurnSearch {
    fn for_difficulty(difficulty: AiDifficulty) -> Self {
        match difficulty {
            AiDifficulty::Easy => Self {
                beam_per_board: 8,
                max_turns: 24,
                node_budget: 1_500,
            },
            AiDifficulty::Medium => Self {
                beam_per_board: 14,
                max_turns: 48,
                node_budget: 3_000,
            },
            AiDifficulty::Hard => Self {
                beam_per_board: 20,
                max_turns: 80,
                node_budget: 5_000,
            },
        }
    }

    fn reply(difficulty: AiDifficulty) -> Self {
        if difficulty == AiDifficulty::Hard {
            Self {
                beam_per_board: 10,
                max_turns: 18,
                node_budget: 600,
            }
        } else {
            Self {
                beam_per_board: 6,
                max_turns: 10,
                node_budget: 400,
            }
        }
    }
}

/// Node budget for one attempt at proving that a candidate turn checkmates (or stalemates) the
/// opponent. Only a completed proof counts, so a small budget just means fewer mates are spotted.
fn mate_proof_budget(difficulty: AiDifficulty) -> usize {
    match difficulty {
        AiDifficulty::Easy => 600,
        AiDifficulty::Medium => 1_200,
        AiDifficulty::Hard => 2_500,
    }
}

/// Total allowances shared by ALL candidates of one `choose_best_turn` call: (mate proofs,
/// opponent-reply searches). Without a shared cap the work grows with the number of candidates,
/// which made big multiverses take many seconds per turn.
fn analysis_allowance(difficulty: AiDifficulty) -> (usize, usize) {
    match difficulty {
        AiDifficulty::Easy => (1_500, 0),
        AiDifficulty::Medium => (4_000, 6_000),
        AiDifficulty::Hard => (8_000, 14_000),
    }
}

/// Runs a legality search for `color` drawing at most `cap` nodes from `shared`; returns `true`
/// only when it proves that no legal turn exists.
fn proven_no_legal_turn(state: &Multiverse, color: Color, cap: usize, shared: &mut usize) -> bool {
    let mut budget = cap.min(*shared);
    let start = budget;
    let result = find_legal_turn_budgeted(state, color, &mut budget);
    *shared -= start - budget;
    matches!(result, LegalTurnSearch::NoneExists)
}

/// Computes a full legal turn (one or more moves) for `ai_color`.
///
/// Returns `None` when the heuristic search found no submittable turn; callers fall back to the
/// exhaustive [`crate::check::find_legal_turn`] in that case (see `GameEngine::play_ai_turn`).
pub fn choose_best_turn(
    mv_state: &Multiverse,
    ai_color: Color,
    difficulty: AiDifficulty,
    seed: u64,
) -> Option<Vec<Move>> {
    let limits = TurnSearch::for_difficulty(difficulty);
    let mut search_nodes = scaled_budget(mv_state, limits.node_budget);
    let candidates = enumerate_turns(mv_state, ai_color, limits, &mut search_nodes);
    if candidates.is_empty() {
        return None;
    }

    let opp = ai_color.opposite();
    let look_ahead = matches!(difficulty, AiDifficulty::Medium | AiDifficulty::Hard);
    let (proof_total, reply_total) = analysis_allowance(difficulty);
    let mut proof_left = scaled_budget(mv_state, proof_total);
    let mut reply_left = scaled_budget(mv_state, reply_total);
    let proof_cap = scaled_budget(mv_state, mate_proof_budget(difficulty));
    let reply_limits = TurnSearch::reply(difficulty);
    let mut scored: Vec<(i32, Vec<Move>)> = Vec::with_capacity(candidates.len());

    // Candidates arrive best-first (the enumeration explores the most promising moves first).
    for (idx, (moves, resulting_state)) in candidates.into_iter().enumerate() {
        // Once the look-ahead allowance is spent, stop: comparing candidates that were analysed
        // with ones that weren't would favour whichever skipped the opponent's reply.
        if look_ahead && idx > 0 && reply_left == 0 {
            break;
        }
        let mut score = evaluate_multiverse(&resulting_state, ai_color);

        // Immediate checkmate check!
        let gives_check = is_in_check(&resulting_state, opp, false);
        if gives_check {
            score += 90;
            if proven_no_legal_turn(&resulting_state, opp, proof_cap, &mut proof_left) {
                // Checkmate in 1 turn!
                return Some(moves);
            }
        }

        // For Medium & Hard, evaluate opponent's best reply (1-ply lookahead).
        if look_ahead {
            let mut nodes = scaled_budget(&resulting_state, reply_limits.node_budget).min(reply_left);
            let start = nodes;
            let replies = enumerate_turns(&resulting_state, opp, reply_limits, &mut nodes);
            reply_left -= start - nodes;
            if replies.is_empty() {
                // The narrow reply search found nothing. Only treat it as a stalemate when a
                // full legality search proves it (checkmate was already handled above).
                if !gives_check
                    && proven_no_legal_turn(&resulting_state, opp, proof_cap, &mut proof_left)
                {
                    score = 0;
                }
            } else {
                let worst_for_ai = replies
                    .iter()
                    .map(|(_, after_opp)| evaluate_multiverse(after_opp, ai_color))
                    .min()
                    .unwrap_or(score);
                score = (score + worst_for_ai * 2) / 3;
            }
        }

        // Deterministic light jitter for Easy mode so games stay varied & fun.
        if difficulty == AiDifficulty::Easy {
            let hash = seed
                .wrapping_mul(6364136223846793005)
                .wrapping_add((idx as u64).wrapping_mul(1442695040888963407));
            let jitter = ((hash >> 32) as i32).rem_euclid(140) - 70;
            score += jitter;
        }

        scored.push((score, moves));
    }

    scored.sort_by_key(|a| Reverse(a.0));
    scored.into_iter().next().map(|(_, m)| m)
}

/// Enumerates complete, submittable turns for `color` starting from `mv_state` (which may already
/// contain staged moves), visiting at most `nodes_left` positions (decremented as it goes).
fn enumerate_turns(
    mv_state: &Multiverse,
    color: Color,
    limits: TurnSearch,
    nodes_left: &mut usize,
) -> Vec<(Vec<Move>, Multiverse)> {
    let mut out = Vec::new();
    let mut prefix = Vec::new();
    collect_candidate_turns(mv_state, color, &mut prefix, &limits, nodes_left, &mut out);
    out
}

/// Depth-first enumeration of turns. The recursion depth is naturally bounded by the number of
/// playable boards (each move consumes one), and the node budget bounds the total work.
fn collect_candidate_turns(
    mv_state: &Multiverse,
    color: Color,
    prefix: &mut Vec<Move>,
    limits: &TurnSearch,
    nodes_left: &mut usize,
    out: &mut Vec<(Vec<Move>, Multiverse)>,
) {
    if out.len() >= limits.max_turns || *nodes_left == 0 {
        return;
    }
    *nodes_left -= 1;

    if can_submit_turn(mv_state, color).is_ok() {
        out.push((prefix.clone(), mv_state.clone()));
        return;
    }

    let in_check_now = is_in_check(mv_state, color, false);
    let required = mv_state.required_timelines_for(color);
    let present = mv_state.present_ply();
    let branch = BranchContext::new(mv_state, color);

    // (score, move) candidates for this step of the turn.
    let mut moves: Vec<(i32, Move)> = Vec::new();
    match required.first() {
        Some(&primary) => {
            for m in all_moves_on_board(mv_state, primary, present, color) {
                let mut score = quick_move_score(mv_state, m, color);
                // Under pressure, a branch that pulls The Present back can end the turn at once,
                // leaving only the check itself to resolve, so explore those first.
                if in_check_now && branch.pulls_present_back(mv_state, m) {
                    score += 100_000;
                }
                moves.push((score, m));
            }
            if in_check_now {
                // An escape may live on another playable board (e.g. an optional board ahead of
                // The Present): consider its Present-pulling branches and captures too.
                for (l, ply) in mv_state.playable_head_boards(color) {
                    if l == primary {
                        continue;
                    }
                    for m in all_moves_on_board(mv_state, l, ply, color) {
                        let pull = branch.pulls_present_back(mv_state, m);
                        let capture = mv_state
                            .get_board(m.to.l, m.to.t)
                            .and_then(|b| b.get(m.to.x, m.to.y))
                            .is_some();
                        if pull || capture {
                            let base = quick_move_score(mv_state, m, color);
                            moves.push((base + if pull { 100_000 } else { -50_000 }, m));
                        }
                    }
                }
            }
        }
        // The Present already passed but a King is still exposed: any remaining playable board
        // might be able to block or capture the attacker, so try them all.
        None => {
            for (l, ply) in mv_state.playable_head_boards(color) {
                for m in all_moves_on_board(mv_state, l, ply, color) {
                    moves.push((quick_move_score(mv_state, m, color), m));
                }
            }
        }
    }
    moves.sort_by_key(|(score, _)| Reverse(*score));

    let limit = if in_check_now {
        moves.len()
    } else {
        limits.beam_per_board.min(moves.len())
    };

    for (_, mv) in moves.into_iter().take(limit) {
        if out.len() >= limits.max_turns || *nodes_left == 0 {
            return;
        }
        let mut next = mv_state.clone();
        if next.apply_raw_move(mv, 0).is_ok() {
            prefix.push(mv);
            collect_candidate_turns(&next, color, prefix, limits, nodes_left, out);
            prefix.pop();
        }
    }
}

fn quick_move_score(mv_state: &Multiverse, mv: Move, color: Color) -> i32 {
    let mut s = 0i32;

    if let Some(dest_board) = mv_state.get_board(mv.to.l, mv.to.t) {
        if let Some(target) = dest_board.get(mv.to.x, mv.to.y) {
            if target.color != color {
                s += target.kind.value() * 3;
                if target.kind == PieceKind::King {
                    s += 50_000;
                }
            }
        }
        let cx = (dest_board.width as i32 - 1) as f32 / 2.0;
        let cy = (dest_board.height as i32 - 1) as f32 / 2.0;
        let dist = ((mv.to.x as f32 - cx).abs() + (mv.to.y as f32 - cy).abs()) as i32;
        s += (8 - dist) * 8;
    }

    if let Some(src_board) = mv_state.get_board(mv.from.l, mv.from.t) {
        if let Some(p) = src_board.get(mv.from.x, mv.from.y) {
            if !p.has_moved && p.kind != PieceKind::King && p.kind != PieceKind::Rook {
                s += 22;
            }
            // Prefer moving pieces out of the way vs random king walks.
            if p.kind == PieceKind::King && (mv.to.x - mv.from.x).abs() == 2 {
                s += 60; // Castling bonus
            }
        }
    }

    if mv.promotion.is_some() {
        s += 800;
    }

    // Small bonus for tactical time-travel captures, slight penalty for unmotivated branching.
    if mv.from.l != mv.to.l || mv.from.t != mv.to.t {
        let is_capture = mv_state
            .get_board(mv.to.l, mv.to.t)
            .and_then(|b| b.get(mv.to.x, mv.to.y))
            .is_some();
        if is_capture {
            s += 120;
        } else if mv_state.timelines.len() < 4 {
            s -= 15;
        } else {
            s -= 80;
        }
    }

    s
}

/// Heuristic evaluation of a 5D multiverse position from `perspective`'s point of view.
pub fn evaluate_multiverse(mv_state: &Multiverse, perspective: Color) -> i32 {
    let mut score = 0i32;

    for (&l, tl) in &mv_state.timelines {
        let Some(board) = tl.head_board() else {
            continue;
        };
        let active_weight = if mv_state.is_timeline_active(l) { 10 } else { 4 };
        let w = board.width as i32;
        let h = board.height as i32;

        let mut board_score = 0i32;
        for y in 0..h {
            for x in 0..w {
                if let Some(p) = board.get(x, y) {
                    let sign = if p.color == perspective { 1 } else { -1 };
                    let mut val = p.kind.value();

                    // Center control & pawn advancement bonuses
                    let cx = (w - 1) as f32 / 2.0;
                    let cy = (h - 1) as f32 / 2.0;
                    let center_bonus =
                        ((4.0 - ((x as f32 - cx).abs() + (y as f32 - cy).abs())).max(0.0) * 10.0)
                            as i32;
                    match p.kind {
                        PieceKind::Pawn | PieceKind::Brawn => {
                            let adv = if p.color == Color::White {
                                y
                            } else {
                                (h - 1) - y
                            };
                            val += adv * 14 + center_bonus / 2;
                        }
                        PieceKind::Knight
                        | PieceKind::Bishop
                        | PieceKind::Unicorn
                        | PieceKind::Dragon => {
                            val += center_bonus;
                            if p.has_moved {
                                val += 12;
                            }
                        }
                        PieceKind::King => {
                            // Keep king tucked away early
                            if y == 0 || y == h - 1 {
                                val += 15;
                            }
                        }
                        _ => {
                            val += center_bonus / 2;
                        }
                    }

                    board_score += sign * val;
                }
            }
        }

        score += (board_score * active_weight) / 10;
    }

    score
}
