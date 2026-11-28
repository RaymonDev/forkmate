use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum Color {
    White,
    Black,
}

impl Color {
    #[inline]
    pub fn opposite(self) -> Self {
        match self {
            Color::White => Color::Black,
            Color::Black => Color::White,
        }
    }

    /// Spatial forward direction along ranks (y): White moves +1, Black moves -1.
    #[inline]
    pub fn sign_y(self) -> i32 {
        match self {
            Color::White => 1,
            Color::Black => -1,
        }
    }

    /// Multiverse forward direction along timelines (l):
    /// Black timelines are negative (-1, -2...), White timelines are positive (+1, +2...).
    /// Moving "forward" toward opponent timelines means -1 for White, +1 for Black.
    #[inline]
    pub fn sign_l(self) -> i32 {
        match self {
            Color::White => -1,
            Color::Black => 1,
        }
    }

    #[inline]
    pub fn from_ply(ply: i32) -> Self {
        if ply.rem_euclid(2) == 0 {
            Color::White
        } else {
            Color::Black
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub enum PieceKind {
    King,
    Queen,
    Rook,
    Bishop,
    Knight,
    Pawn,
    /// Moves equally along any 3 of the 4 axes (3D diagonal).
    Unicorn,
    /// Moves equally along all 4 axes (4D diagonal).
    Dragon,
    /// Combines Rook (1D) and Bishop (2D) movement.
    Princess,
    /// Multiverse pawn that can also capture diagonally combining spatial and temporal axes.
    Brawn,
}

impl PieceKind {
    pub fn symbol(self) -> &'static str {
        match self {
            PieceKind::King => "K",
            PieceKind::Queen => "Q",
            PieceKind::Rook => "R",
            PieceKind::Bishop => "B",
            PieceKind::Knight => "N",
            PieceKind::Pawn => "",
            PieceKind::Unicorn => "U",
            PieceKind::Dragon => "D",
            PieceKind::Princess => "S",
            PieceKind::Brawn => "W",
        }
    }

    pub fn value(self) -> i32 {
        match self {
            PieceKind::Pawn => 100,
            PieceKind::Brawn => 150,
            PieceKind::Knight => 320,
            PieceKind::Bishop => 340,
            PieceKind::Unicorn => 360,
            PieceKind::Dragon => 260,
            PieceKind::Rook => 520,
            PieceKind::Princess => 760,
            PieceKind::Queen => 980,
            PieceKind::King => 20000,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Piece {
    pub kind: PieceKind,
    pub color: Color,
    pub has_moved: bool,
}

impl Piece {
    pub fn new(kind: PieceKind, color: Color) -> Self {
        Self {
            kind,
            color,
            has_moved: false,
        }
    }
}

/// 4D coordinate in the multiverse:
/// - `l`: timeline index (0 = origin, +1/+2... = White branches, -1/-2... = Black branches)
/// - `t`: ply index (0 = Turn 1 White, 1 = Turn 1 Black, 2 = Turn 2 White, ...).
///   Note: 1 full turn along the Time axis equals 2 plies.
/// - `x`: file (0..width-1, a..h)
/// - `y`: rank (0..height-1, 1..8)
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Coord4D {
    pub l: i32,
    pub t: i32,
    pub x: i32,
    pub y: i32,
}

impl Coord4D {
    #[inline]
    pub fn new(l: i32, t: i32, x: i32, y: i32) -> Self {
        Self { l, t, x, y }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash, Serialize, Deserialize)]
pub struct Move {
    pub from: Coord4D,
    pub to: Coord4D,
    pub promotion: Option<PieceKind>,
}

impl Move {
    pub fn new(from: Coord4D, to: Coord4D) -> Self {
        Self {
            from,
            to,
            promotion: None,
        }
    }

    pub fn with_promotion(from: Coord4D, to: Coord4D, promotion: PieceKind) -> Self {
        Self {
            from,
            to,
            promotion: Some(promotion),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MoveRecord {
    pub mv: Move,
    pub piece: Piece,
    pub captured: Option<Piece>,
    pub is_branching: bool,
    pub created_timeline: Option<i32>,
    pub is_castling: bool,
    pub is_en_passant: bool,
    pub notation: String,
    pub turn_index: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CheckRay {
    pub attacker: Coord4D,
    pub king: Coord4D,
    pub attacker_piece: Piece,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum Variant {
    Standard,
    StandardTurnZero,
    Small5x5,
    Small6x6,
    FairyMultiverse,
    SimpleNoBishops,
}

impl Variant {
    pub fn all() -> &'static [Variant] {
        &[
            Variant::Standard,
            Variant::StandardTurnZero,
            Variant::Small6x6,
            Variant::Small5x5,
            Variant::FairyMultiverse,
            Variant::SimpleNoBishops,
        ]
    }

    pub fn id(self) -> &'static str {
        match self {
            Variant::Standard => "Standard",
            Variant::StandardTurnZero => "StandardTurnZero",
            Variant::Small5x5 => "Small5x5",
            Variant::Small6x6 => "Small6x6",
            Variant::FairyMultiverse => "FairyMultiverse",
            Variant::SimpleNoBishops => "SimpleNoBishops",
        }
    }

    pub fn from_id(id: &str) -> Option<Self> {
        match id {
            "Standard" => Some(Variant::Standard),
            "StandardTurnZero" => Some(Variant::StandardTurnZero),
            "Small5x5" => Some(Variant::Small5x5),
            "Small6x6" => Some(Variant::Small6x6),
            "FairyMultiverse" => Some(Variant::FairyMultiverse),
            "SimpleNoBishops" => Some(Variant::SimpleNoBishops),
            _ => None,
        }
    }

    pub fn dimensions(self) -> (u8, u8) {
        match self {
            Variant::Standard | Variant::StandardTurnZero | Variant::FairyMultiverse => (8, 8),
            Variant::Small6x6 | Variant::SimpleNoBishops => (6, 6),
            Variant::Small5x5 => (5, 5),
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum AiDifficulty {
    Easy,
    Medium,
    Hard,
}

impl AiDifficulty {
    pub fn parse(s: &str) -> Self {
        match s.to_ascii_lowercase().as_str() {
            "easy" | "casual" => AiDifficulty::Easy,
            "hard" | "master" => AiDifficulty::Hard,
            _ => AiDifficulty::Medium,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum GameStatus {
    Ongoing,
    Checkmate { winner: Color },
    Stalemate,
    /// The side to move gave up (a human pressing Resign, or the AI finding no legal turn).
    Resigned { winner: Color },
}
