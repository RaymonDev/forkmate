use std::sync::OnceLock;

use serde::{Deserialize, Serialize};

use crate::types::{Color, Piece, PieceKind, Variant};

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Board {
    pub width: u8,
    pub height: u8,
    /// Row-major storage: index = y * width + x, where y=0 is rank 1 (White's back rank).
    pub squares: Vec<Option<Piece>>,
    pub en_passant_target: Option<(u8, u8)>,
    pub last_move: Option<((u8, u8), (u8, u8))>,
    /// King positions, computed on first use. Check detection asks every board in the multiverse
    /// for its Kings on every search step; boards are immutable once played, so this is cached
    /// (and invalidated by [`Board::set`] while a board is still being built).
    #[serde(skip)]
    kings: OnceLock<Vec<(i32, i32, Color)>>,
}

impl PartialEq for Board {
    fn eq(&self, other: &Self) -> bool {
        self.width == other.width
            && self.height == other.height
            && self.squares == other.squares
            && self.en_passant_target == other.en_passant_target
            && self.last_move == other.last_move
    }
}

impl Eq for Board {}

impl Board {
    pub fn empty(width: u8, height: u8) -> Self {
        Self {
            width,
            height,
            squares: vec![None; (width as usize) * (height as usize)],
            en_passant_target: None,
            last_move: None,
            kings: OnceLock::new(),
        }
    }

    #[inline]
    pub fn in_bounds(&self, x: i32, y: i32) -> bool {
        x >= 0 && y >= 0 && x < self.width as i32 && y < self.height as i32
    }

    #[inline]
    fn idx(&self, x: i32, y: i32) -> usize {
        (y as usize) * (self.width as usize) + (x as usize)
    }

    #[inline]
    pub fn get(&self, x: i32, y: i32) -> Option<Piece> {
        if !self.in_bounds(x, y) {
            return None;
        }
        self.squares[self.idx(x, y)]
    }

    #[inline]
    pub fn set(&mut self, x: i32, y: i32, piece: Option<Piece>) {
        if self.in_bounds(x, y) {
            let i = self.idx(x, y);
            self.squares[i] = piece;
            self.kings.take();
        }
    }

    /// Positions of `color`'s Kings on this board.
    pub fn kings_of(&self, color: Color) -> impl Iterator<Item = (i32, i32)> + '_ {
        let all = self.kings.get_or_init(|| {
            let mut kings = Vec::new();
            for y in 0..self.height as i32 {
                for x in 0..self.width as i32 {
                    if let Some(p) = self.get(x, y) {
                        if p.kind == PieceKind::King {
                            kings.push((x, y, p.color));
                        }
                    }
                }
            }
            kings
        });
        all.iter()
            .filter(move |&&(_, _, c)| c == color)
            .map(|&(x, y, _)| (x, y))
    }

    pub fn find_kings(&self, color: Color) -> Vec<(i32, i32)> {
        self.kings_of(color).collect()
    }

    pub fn for_variant(variant: Variant) -> Self {
        match variant {
            Variant::Standard | Variant::StandardTurnZero => Self::standard_8x8(),
            Variant::Small5x5 => Self::small_5x5(),
            Variant::Small6x6 => Self::small_6x6(),
            Variant::FairyMultiverse => Self::fairy_8x8(),
            Variant::SimpleNoBishops => Self::simple_6x6(),
        }
    }

    pub fn standard_8x8() -> Self {
        let mut b = Self::empty(8, 8);
        let back = [
            PieceKind::Rook,
            PieceKind::Knight,
            PieceKind::Bishop,
            PieceKind::Queen,
            PieceKind::King,
            PieceKind::Bishop,
            PieceKind::Knight,
            PieceKind::Rook,
        ];
        for (x, &kind) in back.iter().enumerate() {
            let x = x as i32;
            b.set(x, 0, Some(Piece::new(kind, Color::White)));
            b.set(x, 1, Some(Piece::new(PieceKind::Pawn, Color::White)));
            b.set(x, 6, Some(Piece::new(PieceKind::Pawn, Color::Black)));
            b.set(x, 7, Some(Piece::new(kind, Color::Black)));
        }
        b
    }

    pub fn fairy_8x8() -> Self {
        let mut b = Self::empty(8, 8);
        let back = [
            PieceKind::Rook,
            PieceKind::Unicorn,
            PieceKind::Princess,
            PieceKind::Queen,
            PieceKind::King,
            PieceKind::Dragon,
            PieceKind::Knight,
            PieceKind::Rook,
        ];
        for (x, &kind) in back.iter().enumerate() {
            let x = x as i32;
            let pawn_kind = if x == 0 || x == 7 {
                PieceKind::Brawn
            } else {
                PieceKind::Pawn
            };
            b.set(x, 0, Some(Piece::new(kind, Color::White)));
            b.set(x, 1, Some(Piece::new(pawn_kind, Color::White)));
            b.set(x, 6, Some(Piece::new(pawn_kind, Color::Black)));
            b.set(x, 7, Some(Piece::new(kind, Color::Black)));
        }
        b
    }

    pub fn small_6x6() -> Self {
        let mut b = Self::empty(6, 6);
        let back = [
            PieceKind::Rook,
            PieceKind::Knight,
            PieceKind::Queen,
            PieceKind::King,
            PieceKind::Bishop,
            PieceKind::Rook,
        ];
        for (x, &kind) in back.iter().enumerate() {
            let x = x as i32;
            b.set(x, 0, Some(Piece::new(kind, Color::White)));
            b.set(x, 1, Some(Piece::new(PieceKind::Pawn, Color::White)));
            b.set(x, 4, Some(Piece::new(PieceKind::Pawn, Color::Black)));
            b.set(x, 5, Some(Piece::new(kind, Color::Black)));
        }
        b
    }

    pub fn simple_6x6() -> Self {
        let mut b = Self::empty(6, 6);
        let back = [
            PieceKind::Rook,
            PieceKind::Knight,
            PieceKind::Queen,
            PieceKind::King,
            PieceKind::Knight,
            PieceKind::Rook,
        ];
        for (x, &kind) in back.iter().enumerate() {
            let x = x as i32;
            b.set(x, 0, Some(Piece::new(kind, Color::White)));
            b.set(x, 1, Some(Piece::new(PieceKind::Pawn, Color::White)));
            b.set(x, 4, Some(Piece::new(PieceKind::Pawn, Color::Black)));
            b.set(x, 5, Some(Piece::new(kind, Color::Black)));
        }
        b
    }

    pub fn small_5x5() -> Self {
        let mut b = Self::empty(5, 5);
        let back = [
            PieceKind::Rook,
            PieceKind::Knight,
            PieceKind::Bishop,
            PieceKind::Queen,
            PieceKind::King,
        ];
        for (x, &kind) in back.iter().enumerate() {
            let x = x as i32;
            b.set(x, 0, Some(Piece::new(kind, Color::White)));
            b.set(x, 1, Some(Piece::new(PieceKind::Pawn, Color::White)));
            b.set(x, 3, Some(Piece::new(PieceKind::Pawn, Color::Black)));
            b.set(x, 4, Some(Piece::new(kind, Color::Black)));
        }
        b
    }
}
