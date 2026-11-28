use crate::types::{Coord4D, Move, Piece, PieceKind};

pub fn format_square(x: i32, y: i32) -> String {
    let file = (b'a' + (x as u8)) as char;
    let rank = y + 1;
    format!("{file}{rank}")
}

/// Formats a board coordinate as `(LTn)`.
///
/// `turn_display_offset` is the turn number shown for ply 0: `1` for most variants, `0` for
/// variants that start with a pre-populated "Turn 0" (so the notation matches the board labels).
pub fn format_board_coord(l: i32, ply: i32, turn_display_offset: i32) -> String {
    let turn = ply.div_euclid(2) + turn_display_offset;
    let l_str = if l > 0 {
        format!("+{l}")
    } else {
        format!("{l}")
    };
    format!("({l_str}T{turn})")
}

pub fn format_move(
    mv: Move,
    piece: Piece,
    captured: Option<Piece>,
    is_branching: bool,
    is_castling: bool,
    turn_display_offset: i32,
) -> String {
    let from_board = format_board_coord(mv.from.l, mv.from.t, turn_display_offset);
    if is_castling {
        let side = if mv.to.x > mv.from.x { "O-O" } else { "O-O-O" };
        return format!("{from_board} {side}");
    }

    let sym = piece.kind.symbol();
    let from_sq = format_square(mv.from.x, mv.from.y);
    let to_sq = format_square(mv.to.x, mv.to.y);
    let promo = mv
        .promotion
        .map(|k| format!("={}", k.symbol()))
        .unwrap_or_default();

    if mv.from.l == mv.to.l && mv.from.t == mv.to.t {
        let sep = if captured.is_some() { "x" } else { "-" };
        format!("{from_board} {sym}{from_sq}{sep}{to_sq}{promo}")
    } else {
        let to_board = format_board_coord(mv.to.l, mv.to.t, turn_display_offset);
        let arrow = if is_branching { ">>" } else { ">" };
        let cap = if captured.is_some() { "x" } else { "" };
        format!("{from_board} {sym}{from_sq}{arrow}{to_board}{cap}{to_sq}{promo}")
    }
}

pub fn format_coord_short(c: Coord4D, turn_display_offset: i32) -> String {
    format!(
        "{}{}",
        format_board_coord(c.l, c.t, turn_display_offset),
        format_square(c.x, c.y)
    )
}

pub fn piece_name(kind: PieceKind) -> &'static str {
    match kind {
        PieceKind::King => "King",
        PieceKind::Queen => "Queen",
        PieceKind::Rook => "Rook",
        PieceKind::Bishop => "Bishop",
        PieceKind::Knight => "Knight",
        PieceKind::Pawn => "Pawn",
        PieceKind::Unicorn => "Unicorn",
        PieceKind::Dragon => "Dragon",
        PieceKind::Princess => "Princess",
        PieceKind::Brawn => "Brawn",
    }
}
