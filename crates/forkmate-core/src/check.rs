use crate::movement::{piece_attacks_coord, pseudo_legal_moves_for_piece};
use crate::multiverse::Multiverse;
use crate::types::{CheckRay, Color, Coord4D, Move, PieceKind};

/// Node budget for [`has_any_legal_turn`]. When it runs out the search optimistically assumes a
/// legal turn exists, so a huge multiverse can never be declared checkmate by mistake.
const LEGAL_TURN_SEARCH_BUDGET: usize = 6000;

/// Walks every (attacker, king) pair that forms a check against `defender` and calls `on_ray`
/// for each one. `on_ray` returns `true` to stop scanning early.
///
/// - When `after_submission == true`: only attackers on head boards where it is the attacker's
///   turn are considered (the boards the opponent could actually move on next).
/// - When `after_submission == false`: attackers on ANY head board are considered. This is the
///   "is the King under attack right now?" question used for display and for telling
///   checkmate apart from stalemate.
///
/// Kings are collected from every board (past and present) of the matching ply parity, because a
/// piece that time-travels can capture a King on a historical board.
fn scan_checks(
    mv_state: &Multiverse,
    defender: Color,
    after_submission: bool,
    mut on_ray: impl FnMut(CheckRay) -> bool,
) {
    let attacker_color = defender.opposite();

    // Pre-collect all defender king coordinates grouped by ply parity (0 = White, 1 = Black).
    let mut kings_by_parity: [Vec<Coord4D>; 2] = [Vec::new(), Vec::new()];
    for (&l, tl) in &mv_state.timelines {
        for (idx, board) in tl.boards.iter().enumerate() {
            let ply = tl.start_ply + idx as i32;
            let parity = ply.rem_euclid(2) as usize;
            for (kx, ky) in board.kings_of(defender) {
                kings_by_parity[parity].push(Coord4D::new(l, ply, kx, ky));
            }
        }
    }

    for (&l, tl) in &mv_state.timelines {
        let head_ply = tl.head_ply();
        if after_submission && Color::from_ply(head_ply) != attacker_color {
            continue;
        }
        let Some(head_board) = tl.head_board() else {
            continue;
        };
        let kings = &kings_by_parity[head_ply.rem_euclid(2) as usize];
        if kings.is_empty() {
            continue;
        }

        for y in 0..head_board.height as i32 {
            for x in 0..head_board.width as i32 {
                let Some(piece) = head_board.get(x, y) else {
                    continue;
                };
                if piece.color != attacker_color {
                    continue;
                }
                let from = Coord4D::new(l, head_ply, x, y);
                for &king_coord in kings {
                    if piece_attacks_coord(mv_state, from, piece, king_coord)
                        && on_ray(CheckRay {
                            attacker: from,
                            king: king_coord,
                            attacker_piece: piece,
                        })
                    {
                        return;
                    }
                }
            }
        }
    }
}

/// Finds all check rays against `defender`'s Kings. See [`scan_checks`] for the meaning of
/// `after_submission`.
pub fn find_checks_against(
    mv_state: &Multiverse,
    defender: Color,
    after_submission: bool,
) -> Vec<CheckRay> {
    let mut rays = Vec::new();
    scan_checks(mv_state, defender, after_submission, |ray| {
        rays.push(ray);
        false
    });
    rays
}

/// Fast boolean check used in search/validation hot paths (stops at the first ray found).
pub fn is_in_check(mv_state: &Multiverse, defender: Color, after_submission: bool) -> bool {
    let mut found = false;
    scan_checks(mv_state, defender, after_submission, |_| {
        found = true;
        true
    });
    found
}

/// Checks if the current multiverse state is valid to submit as the end of `turn_color`'s turn.
pub fn can_submit_turn(mv_state: &Multiverse, turn_color: Color) -> Result<(), String> {
    let present = mv_state.present_ply();
    if Color::from_ply(present) == turn_color {
        return Err("Move on all active boards at The Present before submitting.".to_string());
    }
    if is_in_check(mv_state, turn_color, true) {
        return Err("Cannot submit turn while a friendly King is in check.".to_string());
    }
    Ok(())
}

/// Returns legal destination moves for a piece at `from` for the UI.
/// Filters out moves that would make a final single-board submission illegal due to check.
pub fn legal_moves_for_piece(
    mv_state: &Multiverse,
    from: Coord4D,
    turn_color: Color,
) -> Vec<Move> {
    let Some(tl) = mv_state.get_timeline(from.l) else {
        return Vec::new();
    };
    if from.t != tl.head_ply() || Color::from_ply(from.t) != turn_color {
        return Vec::new();
    }
    let Some(board) = tl.get_board(from.t) else {
        return Vec::new();
    };
    let Some(piece) = board.get(from.x, from.y) else {
        return Vec::new();
    };
    if piece.color != turn_color {
        return Vec::new();
    }

    let pseudo = pseudo_legal_moves_for_piece(mv_state, from, piece, true, true);
    let mut legal = Vec::with_capacity(pseudo.len());

    // Check how many playable head boards remain for `turn_color`.
    let playable_count = mv_state.playable_head_boards(turn_color).len();

    for mv in pseudo {
        let mut next = mv_state.clone();
        if next.apply_raw_move(mv, 0).is_err() {
            continue;
        }
        // A move can never create a new playable board for the mover, so if this was the last
        // playable board the turn ends here and the King must already be safe.
        if playable_count <= 1 || next.playable_head_boards(turn_color).is_empty() {
            if !is_in_check(&next, turn_color, true) {
                legal.push(mv);
            }
        } else {
            // Other playable boards remain, so a later move this turn may still resolve check.
            legal.push(mv);
        }
    }

    legal
}

/// Scales a search budget down for large multiverses. Every search node costs more as the
/// multiverse grows (check detection and move generation scale with the number of boards), so
/// this keeps the worst-case thinking time roughly bounded.
pub fn scaled_budget(mv_state: &Multiverse, base: usize) -> usize {
    const COMFORTABLE_BOARDS: usize = 48;
    let boards: usize = mv_state.timelines.values().map(|t| t.boards.len()).sum();
    if boards <= COMFORTABLE_BOARDS {
        base
    } else {
        (base * COMFORTABLE_BOARDS / boards).max(base / 6)
    }
}

/// Answers "does this move branch into a new *active* timeline that starts before The Present?"
///
/// Such a move drags The Present back to a ply where the opponent is to move, so — check
/// permitting — it can complete the whole turn on its own, however many boards were required.
/// The position-wide facts are computed once and reused for every candidate move.
pub struct BranchContext {
    present: i32,
    new_timeline_active: bool,
}

impl BranchContext {
    pub fn new(mv_state: &Multiverse, color: Color) -> Self {
        let black_created = (-mv_state.min_timeline_id()).max(0);
        let white_created = mv_state.max_timeline_id().max(0);
        let new_timeline_active = match color {
            Color::White => white_created < black_created + 1,
            Color::Black => black_created < white_created + 1,
        };
        Self {
            present: mv_state.present_ply(),
            new_timeline_active,
        }
    }

    pub fn pulls_present_back(&self, mv_state: &Multiverse, mv: Move) -> bool {
        if !self.new_timeline_active || mv.to.t + 1 >= self.present {
            return false;
        }
        if mv.from.l == mv.to.l && mv.from.t == mv.to.t {
            return false;
        }
        let Some(dest) = mv_state.get_timeline(mv.to.l) else {
            return false;
        };
        let non_branching = mv.from.l != mv.to.l && mv.to.t == dest.head_ply();
        !non_branching
    }
}

/// Generates all pseudo-legal moves originating on a single board `(l, ply)` for `color`.
pub fn all_moves_on_board(mv_state: &Multiverse, l: i32, ply: i32, color: Color) -> Vec<Move> {
    let Some(board) = mv_state.get_board(l, ply) else {
        return Vec::new();
    };
    let mut out = Vec::new();
    for y in 0..board.height as i32 {
        for x in 0..board.width as i32 {
            if let Some(piece) = board.get(x, y) {
                if piece.color == color {
                    let from = Coord4D::new(l, ply, x, y);
                    out.extend(pseudo_legal_moves_for_piece(
                        mv_state, from, piece, true, false,
                    ));
                }
            }
        }
    }
    out
}

/// Determines whether `turn_color` has at least one legal full turn (checkmate/stalemate detection).
///
/// The search depth needs no explicit cap: every move consumes one of the mover's playable head
/// boards and never creates a new one, so a turn is at most `playable_head_boards().len()` moves
/// long. The node budget keeps the worst case bounded; exhausting it counts as "a legal turn
/// exists" so the game is never ended on an incomplete search.
pub fn has_any_legal_turn(mv_state: &Multiverse, turn_color: Color) -> bool {
    let budget = scaled_budget(mv_state, LEGAL_TURN_SEARCH_BUDGET);
    !matches!(
        find_legal_turn(mv_state, turn_color, budget),
        LegalTurnSearch::NoneExists
    )
}

/// Result of [`find_legal_turn`].
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum LegalTurnSearch {
    /// A complete, submittable turn (possibly empty if the state is already submittable).
    Found(Vec<Move>),
    /// The search was exhaustive and no legal turn exists.
    NoneExists,
    /// The node budget ran out before an answer was found.
    Unknown,
}

/// Searches for any legal turn for `turn_color`, visiting at most `budget` positions.
pub fn find_legal_turn(mv_state: &Multiverse, turn_color: Color, budget: usize) -> LegalTurnSearch {
    let mut budget = budget;
    find_legal_turn_budgeted(mv_state, turn_color, &mut budget)
}

/// Like [`find_legal_turn`], but draws from (and decrements) a shared node budget, so several
/// searches can split one allowance.
pub fn find_legal_turn_budgeted(
    mv_state: &Multiverse,
    turn_color: Color,
    budget: &mut usize,
) -> LegalTurnSearch {
    let mut path = Vec::new();
    match search_legal_turn(mv_state, turn_color, budget, &mut path) {
        Some(true) => LegalTurnSearch::Found(path),
        Some(false) => LegalTurnSearch::NoneExists,
        None => LegalTurnSearch::Unknown,
    }
}

/// `Some(true)`: found (the moves are left in `path`), `Some(false)`: proven impossible,
/// `None`: budget exhausted.
fn search_legal_turn(
    mv_state: &Multiverse,
    turn_color: Color,
    budget: &mut usize,
    path: &mut Vec<Move>,
) -> Option<bool> {
    if *budget == 0 {
        return None;
    }
    *budget -= 1;

    if can_submit_turn(mv_state, turn_color).is_ok() {
        return Some(true);
    }

    let required = mv_state.required_timelines_for(turn_color);
    let target_boards: Vec<(i32, i32)> = if !required.is_empty() {
        // Must play on the first required timeline at Present (or pull Present back from another playable board).
        let present = mv_state.present_ply();
        let mut list = vec![(required[0], present)];
        // If there are other playable boards ahead of Present, branching backward from them could pull Present back.
        for (l, hp) in mv_state.playable_head_boards(turn_color) {
            if l != required[0] {
                list.push((l, hp));
            }
        }
        list
    } else {
        // Present already belongs to opponent, but a friendly king is still in check;
        // see if any remaining playable board can resolve the check.
        mv_state.playable_head_boards(turn_color)
    };

    if target_boards.is_empty() {
        return Some(false);
    }
    let mut exhausted = false;

    // Every move on every target board is tried, including quiet ones (a quiet move can block a
    // check), so that `Some(false)` is a proof that no legal turn exists — it is used to declare
    // checkmate. Only the order is heuristic:
    //   1. moves from ANY board that pull The Present back (they can end the turn by themselves),
    //   2. then the primary board (it must be played anyway), then the other playable boards,
    //   3. within each group: captures, then King moves.
    let branch = BranchContext::new(mv_state, turn_color);
    let mut moves: Vec<((bool, usize, i32), Move)> = Vec::new();
    for (rank, &(l, ply)) in target_boards.iter().enumerate() {
        for m in all_moves_on_board(mv_state, l, ply, turn_color) {
            let key = (
                !branch.pulls_present_back(mv_state, m),
                rank.min(1),
                legality_search_priority(mv_state, m),
            );
            moves.push((key, m));
        }
    }
    moves.sort_by_key(|(key, _)| *key);

    for (_, mv) in moves {
        if *budget == 0 {
            return None;
        }
        let mut next = mv_state.clone();
        if next.apply_raw_move(mv, 0).is_err() {
            continue;
        }
        path.push(mv);
        match search_legal_turn(&next, turn_color, budget, path) {
            Some(true) => return Some(true),
            Some(false) => {}
            None => exhausted = true,
        }
        path.pop();
    }

    if exhausted {
        None
    } else {
        Some(false)
    }
}

/// Tie-break within a group for the legality search (lower = tried first).
fn legality_search_priority(mv_state: &Multiverse, m: Move) -> i32 {
    let capture = mv_state
        .get_board(m.to.l, m.to.t)
        .and_then(|b| b.get(m.to.x, m.to.y))
        .map(|p| -p.kind.value())
        .unwrap_or(0);
    let king = mv_state
        .get_board(m.from.l, m.from.t)
        .and_then(|b| b.get(m.from.x, m.from.y))
        .map(|p| if p.kind == PieceKind::King { -500 } else { 0 })
        .unwrap_or(0);
    capture + king
}
