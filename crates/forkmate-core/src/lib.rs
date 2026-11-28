pub mod ai;
pub mod board;
pub mod check;
pub mod movement;
pub mod multiverse;
pub mod notation;
pub mod types;

use serde::{Deserialize, Serialize};

use crate::ai::choose_best_turn;
use crate::check::{
    can_submit_turn, find_checks_against, find_legal_turn, has_any_legal_turn,
    legal_moves_for_piece, LegalTurnSearch,
};

/// Budget for the exhaustive legality search used when the AI's heuristic search finds nothing.
const LAST_RESORT_SEARCH_BUDGET: usize = 40_000;
use crate::multiverse::{Multiverse, Timeline};
use crate::types::{
    AiDifficulty, CheckRay, Color, Coord4D, GameStatus, Move, MoveRecord, Variant,
};

#[derive(Debug, Clone, Serialize, Deserialize)]
struct CommittedSnapshot {
    multiverse: Multiverse,
    turn_color: Color,
    turn_number: usize,
    committed_moves_len: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct EngineSnapshot {
    pub variant: Variant,
    pub timelines: Vec<Timeline>,
    pub active_min_l: i32,
    pub active_max_l: i32,
    pub present_ply: i32,
    pub turn_display_offset: i32,
    pub turn_color: Color,
    pub turn_number: usize,
    pub required_timelines: Vec<i32>,
    pub staged_moves: Vec<MoveRecord>,
    pub committed_moves: Vec<MoveRecord>,
    pub check_rays: Vec<CheckRay>,
    pub can_submit: bool,
    pub submit_block_reason: Option<String>,
    pub can_undo_move: bool,
    pub can_undo_turn: bool,
    pub status: GameStatus,
}

#[derive(Debug, Clone)]
pub struct GameEngine {
    pub multiverse: Multiverse,
    pub turn_color: Color,
    pub turn_number: usize,
    pub staged_moves: Vec<MoveRecord>,
    staged_undo: Vec<Multiverse>,
    pub committed_moves: Vec<MoveRecord>,
    committed_undo: Vec<CommittedSnapshot>,
    pub status: GameStatus,
    ai_seed: u64,
}

impl GameEngine {
    pub fn new(variant: Variant) -> Self {
        let multiverse = Multiverse::new(variant);
        let turn_color = Color::from_ply(multiverse.present_ply());
        Self {
            multiverse,
            turn_color,
            turn_number: 1,
            staged_moves: Vec::new(),
            staged_undo: Vec::new(),
            committed_moves: Vec::new(),
            committed_undo: Vec::new(),
            status: GameStatus::Ongoing,
            ai_seed: 0x5D_C4E5_5001,
        }
    }

    pub fn reset(&mut self, variant: Variant) {
        *self = Self::new(variant);
    }

    pub fn legal_moves_for(&self, from: Coord4D) -> Vec<Move> {
        if self.status != GameStatus::Ongoing {
            return Vec::new();
        }
        legal_moves_for_piece(&self.multiverse, from, self.turn_color)
    }

    pub fn make_move(&mut self, mv: Move) -> Result<MoveRecord, String> {
        if self.status != GameStatus::Ongoing {
            return Err("Game is already over.".to_string());
        }
        let legal = self.legal_moves_for(mv.from);
        let matched = legal
            .iter()
            .find(|m| {
                m.from == mv.from
                    && m.to == mv.to
                    && (mv.promotion.is_none() || m.promotion == mv.promotion)
            })
            .copied();

        let effective = matched.ok_or_else(|| "Illegal move.".to_string())?;
        let final_mv = Move {
            from: effective.from,
            to: effective.to,
            promotion: mv.promotion.or(effective.promotion),
        };

        let prev = self.multiverse.clone();
        let record = self.multiverse.apply_raw_move(final_mv, self.turn_number)?;
        self.staged_undo.push(prev);
        self.staged_moves.push(record.clone());
        Ok(record)
    }

    pub fn undo_staged_move(&mut self) -> bool {
        if let Some(prev) = self.staged_undo.pop() {
            self.multiverse = prev;
            self.staged_moves.pop();
            true
        } else {
            false
        }
    }

    pub fn undo_all_staged(&mut self) {
        if let Some(first) = self.staged_undo.first().cloned() {
            self.multiverse = first;
            self.staged_undo.clear();
            self.staged_moves.clear();
        }
    }

    pub fn undo_turn(&mut self) -> bool {
        if matches!(self.status, GameStatus::Resigned { .. }) {
            // Taking back a resignation returns to the position it was offered in.
            self.status = GameStatus::Ongoing;
            return true;
        }
        if !self.staged_moves.is_empty() {
            self.undo_all_staged();
            return true;
        }
        if let Some(snap) = self.committed_undo.pop() {
            self.multiverse = snap.multiverse;
            self.turn_color = snap.turn_color;
            self.turn_number = snap.turn_number;
            self.committed_moves.truncate(snap.committed_moves_len);
            self.staged_moves.clear();
            self.staged_undo.clear();
            self.status = GameStatus::Ongoing;
            true
        } else {
            false
        }
    }

    pub fn submit_turn(&mut self) -> Result<(), String> {
        if self.status != GameStatus::Ongoing {
            return Err("Game is already over.".to_string());
        }
        can_submit_turn(&self.multiverse, self.turn_color)?;

        let turn_start_mv = self
            .staged_undo
            .first()
            .cloned()
            .unwrap_or_else(|| self.multiverse.clone());
        self.committed_undo.push(CommittedSnapshot {
            multiverse: turn_start_mv,
            turn_color: self.turn_color,
            turn_number: self.turn_number,
            committed_moves_len: self.committed_moves.len(),
        });

        self.committed_moves.append(&mut self.staged_moves);
        self.staged_undo.clear();

        self.turn_color = self.turn_color.opposite();
        self.turn_number += 1;

        // Check for checkmate or stalemate for the next player.
        if !has_any_legal_turn(&self.multiverse, self.turn_color) {
            self.status = self.no_legal_turn_result();
        }

        Ok(())
    }

    /// The game result when the side to move has no legal turn at all.
    fn no_legal_turn_result(&self) -> GameStatus {
        let in_check = !find_checks_against(&self.multiverse, self.turn_color, false).is_empty();
        if in_check {
            GameStatus::Checkmate {
                winner: self.turn_color.opposite(),
            }
        } else {
            GameStatus::Stalemate
        }
    }

    /// The AI's preferred turn, or any legal turn if its heuristic search came up empty.
    fn plan_turn(&self, difficulty: AiDifficulty) -> LegalTurnSearch {
        if let Some(turn) =
            choose_best_turn(&self.multiverse, self.turn_color, difficulty, self.ai_seed)
        {
            return LegalTurnSearch::Found(turn);
        }
        let budget = check::scaled_budget(&self.multiverse, LAST_RESORT_SEARCH_BUDGET);
        find_legal_turn(&self.multiverse, self.turn_color, budget)
    }

    /// The side to move resigns. Any staged moves are discarded first.
    pub fn resign(&mut self) -> Result<(), String> {
        if self.status != GameStatus::Ongoing {
            return Err("Game is already over.".to_string());
        }
        self.undo_all_staged();
        self.status = GameStatus::Resigned {
            winner: self.turn_color.opposite(),
        };
        Ok(())
    }

    /// Plays a complete AI turn (staging moves and submitting).
    ///
    /// If no legal turn exists the game ends as checkmate or stalemate. If one may exist but the
    /// searches couldn't find it within budget, the AI resigns rather than leaving the game stuck.
    /// In both cases the returned list is empty and `status` is no longer `Ongoing`.
    pub fn play_ai_turn(&mut self, difficulty: AiDifficulty) -> Result<Vec<MoveRecord>, String> {
        if self.status != GameStatus::Ongoing {
            return Err("Game is already over.".to_string());
        }
        // Clear any partial staged moves first
        self.undo_all_staged();

        self.ai_seed = self.ai_seed.wrapping_add(1);
        let best_moves = match self.plan_turn(difficulty) {
            LegalTurnSearch::Found(moves) => moves,
            LegalTurnSearch::NoneExists => {
                self.status = self.no_legal_turn_result();
                return Ok(Vec::new());
            }
            LegalTurnSearch::Unknown => {
                self.resign()?;
                return Ok(Vec::new());
            }
        };

        let mut records = Vec::with_capacity(best_moves.len());
        for mv in best_moves {
            match self.make_move(mv) {
                Ok(rec) => records.push(rec),
                Err(e) => {
                    // Never leave a half-played AI turn staged.
                    self.undo_all_staged();
                    return Err(e);
                }
            }
        }
        if let Err(e) = self.submit_turn() {
            self.undo_all_staged();
            return Err(e);
        }
        Ok(records)
    }

    /// Suggests the next move for the side to move, continuing from any moves already staged
    /// this turn. Returns `None` if the game is over or no complete turn could be found.
    pub fn hint(&self, difficulty: AiDifficulty) -> Option<Move> {
        if self.status != GameStatus::Ongoing {
            return None;
        }
        let LegalTurnSearch::Found(turn) = self.plan_turn(difficulty) else {
            return None;
        };
        let first = *turn.first()?;
        // Only hand out moves the UI will accept (with the same promotion choice).
        self.legal_moves_for(first.from)
            .into_iter()
            .find(|m| m.to == first.to && (first.promotion.is_none() || m.promotion == first.promotion))
    }

    pub fn snapshot(&self) -> EngineSnapshot {
        let (active_min_l, active_max_l) = self.multiverse.active_timeline_range();
        let present_ply = self.multiverse.present_ply();
        let submit_res = if self.status == GameStatus::Ongoing {
            can_submit_turn(&self.multiverse, self.turn_color)
        } else {
            Err("Game over".to_string())
        };

        // Show check rays against the current player.
        // If Present already passed to opponent during staging, check post-submission rays so
        // the player immediately sees why Submit is blocked.
        let present_passed = Color::from_ply(present_ply) != self.turn_color;
        let check_rays = find_checks_against(&self.multiverse, self.turn_color, present_passed);

        EngineSnapshot {
            variant: self.multiverse.variant,
            timelines: self.multiverse.timelines.values().cloned().collect(),
            active_min_l,
            active_max_l,
            present_ply,
            turn_display_offset: self.multiverse.turn_display_offset,
            turn_color: self.turn_color,
            turn_number: self.turn_number,
            required_timelines: self.multiverse.required_timelines_for(self.turn_color),
            staged_moves: self.staged_moves.clone(),
            committed_moves: self.committed_moves.clone(),
            check_rays,
            can_submit: submit_res.is_ok(),
            submit_block_reason: submit_res.err(),
            can_undo_move: !self.staged_moves.is_empty(),
            can_undo_turn: !self.committed_undo.is_empty() || !self.staged_moves.is_empty(),
            status: self.status,
        }
    }
}

#[cfg(test)]
mod tests {
    use std::sync::Arc;

    use super::*;
    use crate::board::Board;
    use crate::types::{Piece, PieceKind};

    #[test]
    fn standard_opening_and_submit() {
        let mut engine = GameEngine::new(Variant::Standard);
        assert_eq!(engine.turn_color, Color::White);
        assert_eq!(engine.multiverse.present_ply(), 0);

        // e2 -> e4
        let e2 = Coord4D::new(0, 0, 4, 1);
        let e4 = Coord4D::new(0, 0, 4, 3);
        let moves = engine.legal_moves_for(e2);
        assert!(moves.iter().any(|m| m.to == e4));

        engine.make_move(Move::new(e2, e4)).unwrap();
        assert!(engine.snapshot().can_submit);
        engine.submit_turn().unwrap();

        assert_eq!(engine.turn_color, Color::Black);
        assert_eq!(engine.multiverse.present_ply(), 1);
    }

    #[test]
    fn time_travel_branches_new_timeline_and_pulls_present() {
        let mut engine = GameEngine::new(Variant::StandardTurnZero);
        // TurnZero starts at ply 2 (White), with ply 0 (White) in the past!
        assert_eq!(engine.multiverse.present_ply(), 2);

        // Knight on g1 (x=6, y=0) at (L=0, ply=2) can jump 1 full turn back (dt=-1 => ply=0)
        // and 2 ranks up (dy=+2 => y=2), landing on (L=0, ply=0, x=6, y=2)!
        let from = Coord4D::new(0, 2, 6, 0);
        let to = Coord4D::new(0, 0, 6, 2);
        let legal = engine.legal_moves_for(from);
        assert!(
            legal.iter().any(|m| m.to == to),
            "Knight should be able to jump 1 turn back and 2 squares forward"
        );

        let rec = engine.make_move(Move::new(from, to)).unwrap();
        assert!(rec.is_branching);
        assert_eq!(rec.created_timeline, Some(1));

        // Timeline +1 starts at ply 1 (Black), which is active and pulls Present back to ply 1!
        assert_eq!(engine.multiverse.present_ply(), 1);
        assert!(engine.snapshot().can_submit);
        engine.submit_turn().unwrap();
        assert_eq!(engine.turn_color, Color::Black);
    }

    #[test]
    fn active_timeline_limit_enforced() {
        let mut mv = Multiverse::new(Variant::StandardTurnZero);
        // White creates +1 by knight jump from (0,2,6,0) to (0,0,6,2)
        mv.apply_raw_move(
            Move::new(Coord4D::new(0, 2, 6, 0), Coord4D::new(0, 0, 6, 2)),
            1,
        )
        .unwrap();
        assert_eq!(mv.active_timeline_range(), (0, 1));

        // Force a second White timeline (+2) while Black still has 0 timelines:
        // +2 should be INACTIVE until Black creates -1!
        let b = mv.get_board(0, 0).unwrap().clone();
        mv.timelines.insert(
            2,
            Timeline {
                id: 2,
                start_ply: 1,
                boards: vec![Arc::new(b)],
                parent_timeline: Some(0),
                branch_from_ply: Some(0),
                created_by: Some(Color::White),
            },
        );
        assert_eq!(mv.active_timeline_range(), (0, 1));
        assert!(!mv.is_timeline_active(2));
    }

    #[test]
    fn fools_mate_escaped_by_time_travel_and_true_5d_mate_detected() {
        // 1. In 5D Chess, standard 2D Fool's Mate (1. f3 e5 2. g4 Qh4) is NOT checkmate!
        // White's King on (0, ply=4, e1) can time-travel back to empty f2 on Turn 2 (0, ply=2, f2)!
        let mut engine = GameEngine::new(Variant::Standard);
        engine
            .make_move(Move::new(Coord4D::new(0, 0, 5, 1), Coord4D::new(0, 0, 5, 2)))
            .unwrap();
        engine.submit_turn().unwrap();

        engine
            .make_move(Move::new(Coord4D::new(0, 1, 4, 6), Coord4D::new(0, 1, 4, 4)))
            .unwrap();
        engine.submit_turn().unwrap();

        engine
            .make_move(Move::new(Coord4D::new(0, 2, 6, 1), Coord4D::new(0, 2, 6, 3)))
            .unwrap();
        engine.submit_turn().unwrap();

        engine
            .make_move(Move::new(Coord4D::new(0, 3, 3, 7), Coord4D::new(0, 3, 7, 3)))
            .unwrap();
        engine.submit_turn().unwrap();

        // Still ongoing because King can jump back in time!
        assert_eq!(engine.status, GameStatus::Ongoing);
        let king_escape = Coord4D::new(0, 2, 5, 1);
        let king_moves = engine.legal_moves_for(Coord4D::new(0, 4, 4, 0));
        assert!(king_moves.iter().any(|m| m.to == king_escape));

        // 2. True 5D Checkmate: White King cornered on Turn 1 (no past turns exist) by two Black Rooks.
        let mut mate_engine = GameEngine::new(Variant::Small5x5);
        let mut b = Board::empty(5, 5);
        b.set(0, 0, Some(Piece::new(PieceKind::King, Color::White)));
        b.set(4, 4, Some(Piece::new(PieceKind::King, Color::Black)));
        b.set(0, 3, Some(Piece::new(PieceKind::Rook, Color::Black)));
        b.set(1, 4, Some(Piece::new(PieceKind::Rook, Color::Black)));
        mate_engine.multiverse.timelines.get_mut(&0).unwrap().boards = vec![Arc::new(b)];
        assert!(!check::has_any_legal_turn(&mate_engine.multiverse, Color::White));
        assert!(!check::find_checks_against(&mate_engine.multiverse, Color::White, false).is_empty());
    }

    #[test]
    fn ai_plays_valid_turns() {
        let mut engine = GameEngine::new(Variant::Small5x5);
        for _ in 0..4 {
            if engine.status != GameStatus::Ongoing {
                break;
            }
            let recs = engine.play_ai_turn(AiDifficulty::Medium).unwrap();
            assert!(!recs.is_empty());
        }
        assert!(engine.committed_moves.len() >= 4);
    }

    #[test]
    fn fairy_pieces_move_in_4d() {
        let mut engine = GameEngine::new(Variant::FairyMultiverse);
        // Ensure Unicorn and Dragon exist on board
        let board = engine.multiverse.get_board(0, 0).unwrap();
        assert_eq!(board.get(1, 0).unwrap().kind, PieceKind::Unicorn);
        assert_eq!(board.get(5, 0).unwrap().kind, PieceKind::Dragon);
        assert_eq!(board.get(2, 0).unwrap().kind, PieceKind::Princess);
        // Play a normal opening move
        engine
            .make_move(Move::new(Coord4D::new(0, 0, 4, 1), Coord4D::new(0, 0, 4, 3)))
            .unwrap();
        engine.submit_turn().unwrap();
        assert_eq!(engine.turn_color, Color::Black);
    }

    #[test]
    fn notation_turn_numbers_match_board_labels() {
        let mut std_engine = GameEngine::new(Variant::Standard);
        let rec = std_engine
            .make_move(Move::new(Coord4D::new(0, 0, 4, 1), Coord4D::new(0, 0, 4, 3)))
            .unwrap();
        assert_eq!(rec.notation, "(0T1) e2-e4");

        // Turn Zero numbers its pre-populated history as T0, so ply 2 is T1 (not T2).
        let mut tz_engine = GameEngine::new(Variant::StandardTurnZero);
        let rec = tz_engine
            .make_move(Move::new(Coord4D::new(0, 2, 6, 0), Coord4D::new(0, 0, 6, 2)))
            .unwrap();
        assert_eq!(rec.notation, "(0T1) Ng1>>(0T0)g3");
    }

    #[test]
    fn castling_is_clean_on_8_wide_and_never_lands_on_the_rook_on_6_wide() {
        // 8x8: clear f1/g1 and castle kingside.
        let mut engine = GameEngine::new(Variant::Standard);
        let mut b = engine.multiverse.get_board(0, 0).unwrap().clone();
        b.set(5, 0, None);
        b.set(6, 0, None);
        engine.multiverse.timelines.get_mut(&0).unwrap().boards = vec![Arc::new(b)];
        let king = Coord4D::new(0, 0, 4, 0);
        let castle = Coord4D::new(0, 0, 6, 0);
        let rec = engine.make_move(Move::new(king, castle)).unwrap();
        assert!(rec.is_castling);
        assert_eq!(rec.captured, None, "castling must not report the own Rook as captured");
        assert_eq!(rec.notation, "(0T1) O-O");
        let after = engine.multiverse.get_board(0, 1).unwrap();
        assert_eq!(after.get(6, 0).unwrap().kind, PieceKind::King);
        assert_eq!(after.get(5, 0).unwrap().kind, PieceKind::Rook);
        assert!(after.get(7, 0).is_none());

        // 6x6 (R N Q K B R): with the Bishop gone the King would "castle" onto the Rook square.
        let mut small = GameEngine::new(Variant::Small6x6);
        let mut b = small.multiverse.get_board(0, 0).unwrap().clone();
        b.set(4, 0, None);
        small.multiverse.timelines.get_mut(&0).unwrap().boards = vec![Arc::new(b)];
        let moves = small.legal_moves_for(Coord4D::new(0, 0, 3, 0));
        assert!(
            !moves.iter().any(|m| m.to.x == 5),
            "King must not land on its own Rook's square"
        );
    }

    /// A 5x5 board where White has exactly two legal moves (two pawn captures) and no piece can
    /// reach a neighbouring timeline, so a turn over N boards needs exactly N moves.
    fn two_move_board() -> Board {
        let mut b = Board::empty(5, 5);
        b.set(0, 0, Some(Piece::new(PieceKind::King, Color::White)));
        b.set(1, 0, Some(Piece::new(PieceKind::Pawn, Color::White)));
        b.set(0, 1, Some(Piece::new(PieceKind::Pawn, Color::White)));
        b.set(1, 1, Some(Piece::new(PieceKind::Pawn, Color::White)));
        b.set(0, 2, Some(Piece::new(PieceKind::Pawn, Color::Black)));
        b.set(1, 2, Some(Piece::new(PieceKind::Pawn, Color::Black)));
        b.set(4, 4, Some(Piece::new(PieceKind::King, Color::Black)));
        b
    }

    fn many_timeline_engine(ids: std::ops::RangeInclusive<i32>) -> GameEngine {
        let mut engine = GameEngine::new(Variant::Small5x5);
        let board = Arc::new(two_move_board());
        engine.multiverse.timelines.clear();
        for id in ids {
            engine.multiverse.timelines.insert(
                id,
                Timeline {
                    id,
                    start_ply: 0,
                    boards: vec![board.clone()],
                    parent_timeline: None,
                    branch_from_ply: None,
                    created_by: None,
                },
            );
        }
        engine
    }

    #[test]
    fn many_required_timelines_are_not_mistaken_for_mate() {
        // 8 active timelines (-3..=+4) all waiting for White at The Present.
        let engine = many_timeline_engine(-3..=4);
        assert_eq!(engine.multiverse.required_timelines_for(Color::White).len(), 8);
        assert!(
            check::has_any_legal_turn(&engine.multiverse, Color::White),
            "an 8-move turn exists, so this is neither checkmate nor stalemate"
        );
    }

    #[test]
    fn ai_completes_turns_that_need_more_than_five_moves() {
        let mut engine = many_timeline_engine(-3..=4);
        let recs = engine.play_ai_turn(AiDifficulty::Easy).unwrap();
        assert_eq!(recs.len(), 8, "the AI must play on every required board");
        assert_eq!(engine.turn_color, Color::Black);
        assert_eq!(engine.status, GameStatus::Ongoing);
    }

    #[test]
    fn resign_ends_the_game_and_can_be_taken_back() {
        let mut engine = GameEngine::new(Variant::Small5x5);
        engine
            .make_move(Move::new(Coord4D::new(0, 0, 0, 1), Coord4D::new(0, 0, 0, 2)))
            .unwrap();
        engine.resign().unwrap();
        assert_eq!(
            engine.status,
            GameStatus::Resigned {
                winner: Color::Black
            }
        );
        assert!(engine.staged_moves.is_empty(), "resigning discards staged moves");
        assert!(engine.legal_moves_for(Coord4D::new(0, 0, 1, 1)).is_empty());

        assert!(engine.undo_turn());
        assert_eq!(engine.status, GameStatus::Ongoing);
        assert_eq!(engine.turn_color, Color::White);
    }

    #[test]
    fn ai_with_no_legal_turn_ends_the_game_as_checkmate_instead_of_erroring() {
        // White King cornered on Turn 1 by two Black Rooks, White (the AI) to move.
        let mut engine = GameEngine::new(Variant::Small5x5);
        let mut b = Board::empty(5, 5);
        b.set(0, 0, Some(Piece::new(PieceKind::King, Color::White)));
        b.set(4, 4, Some(Piece::new(PieceKind::King, Color::Black)));
        b.set(0, 3, Some(Piece::new(PieceKind::Rook, Color::Black)));
        b.set(1, 4, Some(Piece::new(PieceKind::Rook, Color::Black)));
        engine.multiverse.timelines.get_mut(&0).unwrap().boards = vec![Arc::new(b)];

        let recs = engine.play_ai_turn(AiDifficulty::Medium).unwrap();
        assert!(recs.is_empty());
        assert_eq!(
            engine.status,
            GameStatus::Checkmate {
                winner: Color::Black
            }
        );
    }

    #[test]
    fn legal_turn_search_returns_a_playable_turn() {
        let engine = many_timeline_engine(-3..=4);
        let check::LegalTurnSearch::Found(turn) =
            check::find_legal_turn(&engine.multiverse, Color::White, 10_000)
        else {
            panic!("a legal turn exists");
        };
        let mut probe = engine.clone();
        for mv in turn {
            probe.make_move(mv).unwrap();
        }
        probe.submit_turn().expect("the found turn is submittable");
    }

    #[test]
    fn pawns_only_promote_to_a_queen() {
        let mut engine = GameEngine::new(Variant::Small5x5);
        let mut b = Board::empty(5, 5);
        b.set(4, 0, Some(Piece::new(PieceKind::King, Color::White)));
        b.set(4, 4, Some(Piece::new(PieceKind::King, Color::Black)));
        b.set(0, 3, Some(Piece::new(PieceKind::Pawn, Color::White)));
        engine.multiverse.timelines.get_mut(&0).unwrap().boards = vec![Arc::new(b)];

        let pawn = Coord4D::new(0, 0, 0, 3);
        let moves = engine.legal_moves_for(pawn);
        assert_eq!(moves.len(), 1, "one destination, one promotion choice");
        assert_eq!(moves[0].promotion, Some(PieceKind::Queen));

        // Even an explicit request for another piece cannot under-promote.
        let under = Move::with_promotion(pawn, Coord4D::new(0, 0, 0, 4), PieceKind::Knight);
        assert!(engine.make_move(under).is_err());
        engine.make_move(Move::new(pawn, Coord4D::new(0, 0, 0, 4))).unwrap();
        let after = engine.multiverse.get_board(0, 1).unwrap();
        assert_eq!(after.get(0, 4).unwrap().kind, PieceKind::Queen);
    }

    #[test]
    fn hint_suggests_a_legal_move() {
        let engine = GameEngine::new(Variant::Standard);
        let hint = engine.hint(AiDifficulty::Easy).expect("opening position has moves");
        assert!(engine.legal_moves_for(hint.from).contains(&hint));
    }
}
