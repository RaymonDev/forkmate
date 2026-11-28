use std::collections::BTreeMap;
use std::sync::Arc;

use serde::{Deserialize, Serialize};

use crate::board::Board;
use crate::notation::format_move;
use crate::types::{Color, Move, MoveRecord, PieceKind, Variant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Timeline {
    pub id: i32,
    pub start_ply: i32,
    /// Boards are immutable once pushed, so they are reference-counted: cloning a
    /// `Multiverse` (undo history, legality checks, AI search) shares them instead of
    /// deep-copying every square of every board.
    pub boards: Vec<Arc<Board>>,
    pub parent_timeline: Option<i32>,
    pub branch_from_ply: Option<i32>,
    pub created_by: Option<Color>,
}

impl Timeline {
    #[inline]
    pub fn head_ply(&self) -> i32 {
        self.start_ply + (self.boards.len() as i32) - 1
    }

    #[inline]
    pub fn get_board(&self, ply: i32) -> Option<&Board> {
        if ply < self.start_ply {
            return None;
        }
        let idx = (ply - self.start_ply) as usize;
        self.boards.get(idx).map(Arc::as_ref)
    }

    #[inline]
    pub fn head_board(&self) -> Option<&Board> {
        self.boards.last().map(Arc::as_ref)
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Multiverse {
    pub variant: Variant,
    pub timelines: BTreeMap<i32, Timeline>,
    pub turn_display_offset: i32,
}

impl Multiverse {
    pub fn new(variant: Variant) -> Self {
        let initial_board = Board::for_variant(variant);
        let mut timelines = BTreeMap::new();

        let initial_board = Arc::new(initial_board);
        let (boards, turn_display_offset) = match variant {
            Variant::StandardTurnZero => {
                // Pre-populate Turn 0 (ply 0 White, ply 1 Black) so ply 2 (Turn 1 White) can time-travel immediately.
                (
                    vec![initial_board.clone(), initial_board.clone(), initial_board],
                    0,
                )
            }
            _ => (vec![initial_board], 1),
        };

        timelines.insert(
            0,
            Timeline {
                id: 0,
                start_ply: 0,
                boards,
                parent_timeline: None,
                branch_from_ply: None,
                created_by: None,
            },
        );

        Self {
            variant,
            timelines,
            turn_display_offset,
        }
    }

    #[inline]
    pub fn get_timeline(&self, l: i32) -> Option<&Timeline> {
        self.timelines.get(&l)
    }

    #[inline]
    pub fn get_board(&self, l: i32, ply: i32) -> Option<&Board> {
        self.timelines.get(&l).and_then(|tl| tl.get_board(ply))
    }

    pub fn min_timeline_id(&self) -> i32 {
        self.timelines.keys().next().copied().unwrap_or(0)
    }

    pub fn max_timeline_id(&self) -> i32 {
        self.timelines.keys().next_back().copied().unwrap_or(0)
    }

    /// Official 5D Chess active timeline range formula:
    /// A player's timelines remain active only up to (opponent_created + 1).
    pub fn active_timeline_range(&self) -> (i32, i32) {
        let min_l = self.min_timeline_id();
        let max_l = self.max_timeline_id();
        let black_created = (-min_l).max(0);
        let white_created = max_l.max(0);

        let active_min = -(black_created.min(white_created + 1));
        let active_max = white_created.min(black_created + 1);
        (active_min, active_max)
    }

    #[inline]
    pub fn is_timeline_active(&self, l: i32) -> bool {
        let (amin, amax) = self.active_timeline_range();
        l >= amin && l <= amax
    }

    /// The Present is the minimum head ply among all ACTIVE timelines.
    pub fn present_ply(&self) -> i32 {
        let (amin, amax) = self.active_timeline_range();
        self.timelines
            .iter()
            .filter(|(&id, _)| id >= amin && id <= amax)
            .map(|(_, tl)| tl.head_ply())
            .min()
            .unwrap_or(0)
    }

    /// Returns all active timeline IDs whose head board is at `present_ply` and belongs to `color`.
    pub fn required_timelines_for(&self, color: Color) -> Vec<i32> {
        let present = self.present_ply();
        if Color::from_ply(present) != color {
            return Vec::new();
        }
        let (amin, amax) = self.active_timeline_range();
        self.timelines
            .iter()
            .filter(|(&id, tl)| id >= amin && id <= amax && tl.head_ply() == present)
            .map(|(&id, _)| id)
            .collect()
    }

    /// Returns all head boards (active or inactive) whose turn belongs to `color`.
    pub fn playable_head_boards(&self, color: Color) -> Vec<(i32, i32)> {
        self.timelines
            .iter()
            .filter_map(|(&id, tl)| {
                let hp = tl.head_ply();
                if Color::from_ply(hp) == color {
                    Some((id, hp))
                } else {
                    None
                }
            })
            .collect()
    }

    /// Applies a single validated pseudo-legal move to the multiverse, advancing timelines
    /// or branching a new timeline when jumping into the past.
    pub fn apply_raw_move(
        &mut self,
        mv: Move,
        turn_index: usize,
    ) -> Result<MoveRecord, String> {
        let from_tl = self
            .timelines
            .get(&mv.from.l)
            .ok_or_else(|| "Origin timeline does not exist".to_string())?;
        if mv.from.t != from_tl.head_ply() {
            return Err("Can only move pieces from the latest board of a timeline".to_string());
        }
        let origin_board = from_tl
            .get_board(mv.from.t)
            .ok_or_else(|| "Origin board not found".to_string())?;
        let piece = origin_board
            .get(mv.from.x, mv.from.y)
            .ok_or_else(|| "No piece on origin square".to_string())?;

        if Color::from_ply(mv.from.t) != piece.color {
            return Err("It is not this piece's color to move on this board".to_string());
        }

        let dest_tl = self
            .timelines
            .get(&mv.to.l)
            .ok_or_else(|| "Destination timeline does not exist".to_string())?;
        let dest_head = dest_tl.head_ply();
        let dest_board = dest_tl
            .get_board(mv.to.t)
            .ok_or_else(|| "Destination board does not exist".to_string())?;

        if Color::from_ply(mv.to.t) != piece.color {
            return Err("Destination board must match moving player's turn parity".to_string());
        }

        let height = dest_board.height as i32;
        let promo_rank = if piece.color == Color::White {
            height - 1
        } else {
            0
        };
        let mut moved_piece = piece;
        moved_piece.has_moved = true;
        let effective_promo = if (piece.kind == PieceKind::Pawn || piece.kind == PieceKind::Brawn)
            && mv.to.y == promo_rank
        {
            // Official 5D Chess rule: promotion is always to a Queen.
            moved_piece.kind = PieceKind::Queen;
            Some(PieceKind::Queen)
        } else {
            None
        };
        let normalized_mv = Move {
            from: mv.from,
            to: mv.to,
            promotion: effective_promo,
        };

        let same_board = mv.from.l == mv.to.l && mv.from.t == mv.to.t;
        let is_castling =
            same_board && piece.kind == PieceKind::King && (mv.to.x - mv.from.x).abs() == 2;
        let mut is_en_passant = false;
        let captured;
        let is_branching;
        let created_timeline;

        if same_board {
            let mut next_board = origin_board.clone();
            next_board.en_passant_target = None;
            next_board.last_move = Some((
                (mv.from.x as u8, mv.from.y as u8),
                (mv.to.x as u8, mv.to.y as u8),
            ));

            // Check en passant capture
            if (piece.kind == PieceKind::Pawn || piece.kind == PieceKind::Brawn)
                && mv.from.x != mv.to.x
                && origin_board.get(mv.to.x, mv.to.y).is_none()
                && origin_board.en_passant_target == Some((mv.to.x as u8, mv.to.y as u8))
            {
                is_en_passant = true;
                captured = next_board.get(mv.to.x, mv.from.y);
                next_board.set(mv.to.x, mv.from.y, None);
            } else if is_castling {
                // Castling never captures (the path is verified empty during move generation).
                captured = None;
            } else {
                captured = next_board.get(mv.to.x, mv.to.y);
            }

            // Check 2D castling
            if is_castling {
                let width = next_board.width as i32;
                if mv.to.x > mv.from.x {
                    // Kingside
                    if let Some(mut rook) = next_board.get(width - 1, mv.from.y) {
                        rook.has_moved = true;
                        next_board.set(width - 1, mv.from.y, None);
                        next_board.set(mv.to.x - 1, mv.from.y, Some(rook));
                    }
                } else {
                    // Queenside
                    if let Some(mut rook) = next_board.get(0, mv.from.y) {
                        rook.has_moved = true;
                        next_board.set(0, mv.from.y, None);
                        next_board.set(mv.to.x + 1, mv.from.y, Some(rook));
                    }
                }
            }

            // Record en passant target if pawn double-stepped spatially
            if (piece.kind == PieceKind::Pawn || piece.kind == PieceKind::Brawn)
                && (mv.to.y - mv.from.y).abs() == 2
                && mv.from.x == mv.to.x
            {
                let mid_y = ((mv.from.y + mv.to.y) / 2) as u8;
                next_board.en_passant_target = Some((mv.from.x as u8, mid_y));
            }

            next_board.set(mv.from.x, mv.from.y, None);
            next_board.set(mv.to.x, mv.to.y, Some(moved_piece));

            self.timelines
                .get_mut(&mv.from.l)
                .unwrap()
                .boards
                .push(Arc::new(next_board));

            is_branching = false;
            created_timeline = None;
        } else {
            // Inter-timeline or time-travel move
            let mut source_next = origin_board.clone();
            source_next.en_passant_target = None;
            source_next.last_move = Some((
                (mv.from.x as u8, mv.from.y as u8),
                (mv.from.x as u8, mv.from.y as u8),
            ));
            source_next.set(mv.from.x, mv.from.y, None);

            let mut dest_next = dest_board.clone();
            dest_next.en_passant_target = None;
            dest_next.last_move = Some((
                (mv.to.x as u8, mv.to.y as u8),
                (mv.to.x as u8, mv.to.y as u8),
            ));
            captured = dest_next.get(mv.to.x, mv.to.y);
            dest_next.set(mv.to.x, mv.to.y, Some(moved_piece));

            // Advance source timeline
            self.timelines
                .get_mut(&mv.from.l)
                .unwrap()
                .boards
                .push(Arc::new(source_next));

            let non_branching_inter_timeline = mv.from.l != mv.to.l && mv.to.t == dest_head;
            if non_branching_inter_timeline {
                // Non-branching jump onto the head board of another timeline
                self.timelines
                    .get_mut(&mv.to.l)
                    .unwrap()
                    .boards
                    .push(Arc::new(dest_next));
                is_branching = false;
                created_timeline = None;
            } else {
                // Branching jump: spawns a new parallel timeline starting at to.t + 1
                let new_id = match piece.color {
                    Color::White => (self.max_timeline_id() + 1).max(1),
                    Color::Black => (self.min_timeline_id() - 1).min(-1),
                };
                self.timelines.insert(
                    new_id,
                    Timeline {
                        id: new_id,
                        start_ply: mv.to.t + 1,
                        boards: vec![Arc::new(dest_next)],
                        parent_timeline: Some(mv.to.l),
                        branch_from_ply: Some(mv.to.t),
                        created_by: Some(piece.color),
                    },
                );
                is_branching = true;
                created_timeline = Some(new_id);
            }
        }

        let notation = format_move(
            normalized_mv,
            piece,
            captured,
            is_branching,
            is_castling,
            self.turn_display_offset,
        );

        Ok(MoveRecord {
            mv: normalized_mv,
            piece,
            captured,
            is_branching,
            created_timeline,
            is_castling,
            is_en_passant,
            notation,
            turn_index,
        })
    }
}
