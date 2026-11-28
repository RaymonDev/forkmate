use std::sync::OnceLock;

use crate::multiverse::Multiverse;
use crate::types::{Color, Coord4D, Move, Piece, PieceKind};

const AXES_4D: [i32; 3] = [-1, 0, 1];

type Dir4 = (i32, i32, i32, i32);

/// Direction tables are pure functions of the piece type, so they are built once and shared
/// instead of being re-allocated for every piece on every move-generation call.
struct DirectionTables {
    rook: Vec<Dir4>,
    bishop: Vec<Dir4>,
    unicorn: Vec<Dir4>,
    dragon: Vec<Dir4>,
    princess: Vec<Dir4>,
    royal: Vec<Dir4>,
    knight: Vec<Dir4>,
}

fn tables() -> &'static DirectionTables {
    static TABLES: OnceLock<DirectionTables> = OnceLock::new();
    TABLES.get_or_init(|| DirectionTables {
        rook: directions_for_dims(&[1]),
        bishop: directions_for_dims(&[2]),
        unicorn: directions_for_dims(&[3]),
        dragon: directions_for_dims(&[4]),
        princess: directions_for_dims(&[1, 2]),
        royal: directions_for_dims(&[1, 2, 3, 4]),
        knight: knight_offsets(),
    })
}

/// Generates all non-zero 4D direction vectors (dl, dt, dx, dy) with each component in {-1, 0, 1}
/// where the number of non-zero components matches one of `allowed_dims`.
fn directions_for_dims(allowed_dims: &[u8]) -> Vec<Dir4> {
    let mut dirs = Vec::new();
    for &dl in &AXES_4D {
        for &dt in &AXES_4D {
            for &dx in &AXES_4D {
                for &dy in &AXES_4D {
                    let count = (dl != 0) as u8
                        + (dt != 0) as u8
                        + (dx != 0) as u8
                        + (dy != 0) as u8;
                    if allowed_dims.contains(&count) {
                        dirs.push((dl, dt, dx, dy));
                    }
                }
            }
        }
    }
    dirs
}

/// Generates all 48 4D knight offsets: 2 along one axis, 1 along another axis.
fn knight_offsets() -> Vec<Dir4> {
    let mut offsets = Vec::with_capacity(48);
    for a in 0..4 {
        for b in 0..4 {
            if a == b {
                continue;
            }
            for &sa in &[-2, 2] {
                for &sb in &[-1, 1] {
                    let mut v = [0i32; 4];
                    v[a] = sa;
                    v[b] = sb;
                    offsets.push((v[0], v[1], v[2], v[3]));
                }
            }
        }
    }
    offsets
}

/// Returns pseudo-legal destination moves for a piece at `from`.
/// Note: Does NOT filter for king safety (handled at turn / submission level).
/// When `include_all_promotions` is false, pawns promote to Queen by default (used for fast attack queries).
pub fn pseudo_legal_moves_for_piece(
    mv_state: &Multiverse,
    from: Coord4D,
    piece: Piece,
    include_castling: bool,
    include_all_promotions: bool,
) -> Vec<Move> {
    let mut moves = Vec::new();
    let Some(origin_board) = mv_state.get_board(from.l, from.t) else {
        return moves;
    };
    let width = origin_board.width as i32;
    let height = origin_board.height as i32;

    let dirs = tables();
    match piece.kind {
        PieceKind::Rook => emit_sliding(mv_state, from, piece.color, &dirs.rook, &mut moves),
        PieceKind::Bishop => emit_sliding(mv_state, from, piece.color, &dirs.bishop, &mut moves),
        PieceKind::Unicorn => emit_sliding(mv_state, from, piece.color, &dirs.unicorn, &mut moves),
        PieceKind::Dragon => emit_sliding(mv_state, from, piece.color, &dirs.dragon, &mut moves),
        PieceKind::Princess => {
            emit_sliding(mv_state, from, piece.color, &dirs.princess, &mut moves)
        }
        PieceKind::Queen => emit_sliding(mv_state, from, piece.color, &dirs.royal, &mut moves),
        PieceKind::Knight => {
            for &(dl, dt, dx, dy) in &dirs.knight {
                let to = Coord4D::new(from.l + dl, from.t + dt * 2, from.x + dx, from.y + dy);
                if to.x < 0 || to.y < 0 || to.x >= width || to.y >= height {
                    continue;
                }
                if let Some(board) = mv_state.get_board(to.l, to.t) {
                    match board.get(to.x, to.y) {
                        None => moves.push(Move::new(from, to)),
                        Some(target) if target.color != piece.color => {
                            moves.push(Move::new(from, to))
                        }
                        _ => {}
                    }
                }
            }
        }
        PieceKind::King => {
            for &(dl, dt, dx, dy) in &dirs.royal {
                let to = Coord4D::new(from.l + dl, from.t + dt * 2, from.x + dx, from.y + dy);
                if to.x < 0 || to.y < 0 || to.x >= width || to.y >= height {
                    continue;
                }
                if let Some(board) = mv_state.get_board(to.l, to.t) {
                    match board.get(to.x, to.y) {
                        None => moves.push(Move::new(from, to)),
                        Some(target) if target.color != piece.color => {
                            moves.push(Move::new(from, to))
                        }
                        _ => {}
                    }
                }
            }
            if include_castling && !piece.has_moved {
                emit_castling_moves(mv_state, from, piece.color, &mut moves);
            }
        }
        PieceKind::Pawn => {
            emit_pawn_moves(
                mv_state,
                from,
                piece,
                false,
                include_all_promotions,
                &mut moves,
            );
        }
        PieceKind::Brawn => {
            emit_pawn_moves(
                mv_state,
                from,
                piece,
                true,
                include_all_promotions,
                &mut moves,
            );
        }
    }

    moves
}

/// Checks directly whether a piece at `from` attacks `target` square (fast ray/offset check).
/// Used heavily by check detection to avoid allocating move vectors.
pub fn piece_attacks_coord(
    mv_state: &Multiverse,
    from: Coord4D,
    piece: Piece,
    target: Coord4D,
) -> bool {
    if from == target {
        return false;
    }
    // 1 unit in time is 2 plies; pieces can only travel between same-parity boards.
    let dt_ply = target.t - from.t;
    if dt_ply % 2 != 0 {
        return false;
    }
    let dt = dt_ply / 2;
    let dl = target.l - from.l;
    let dx = target.x - from.x;
    let dy = target.y - from.y;

    let adl = dl.abs();
    let adt = dt.abs();
    let adx = dx.abs();
    let ady = dy.abs();

    match piece.kind {
        PieceKind::Knight => {
            let mut vals = [adl, adt, adx, ady];
            vals.sort_unstable();
            vals == [0, 0, 1, 2]
        }
        PieceKind::King => adl <= 1 && adt <= 1 && adx <= 1 && ady <= 1,
        PieceKind::Pawn => {
            let fy = piece.color.sign_y();
            let fl = piece.color.sign_l();
            // Spatial diagonal capture: (dl=0, dt=0, |dx|=1, dy=fy)
            let spatial_cap = dl == 0 && dt == 0 && adx == 1 && dy == fy;
            // Multiverse diagonal capture: (dl=fl, |dt|=1, dx=0, dy=0)
            let multi_cap = dl == fl && adt == 1 && dx == 0 && dy == 0;
            spatial_cap || multi_cap
        }
        PieceKind::Brawn => {
            let fy = piece.color.sign_y();
            let fl = piece.color.sign_l();
            let spatial_cap = dl == 0 && dt == 0 && adx == 1 && dy == fy;
            let multi_cap = dl == fl && adt == 1 && dx == 0 && dy == 0;
            let cross_1 = dl == fl && dt == 0 && adx == 1 && dy == 0;
            let cross_2 = dl == 0 && adt == 1 && dx == 0 && dy == fy;
            let cross_3 = dl == fl && dt == 0 && dx == 0 && dy == fy;
            spatial_cap || multi_cap || cross_1 || cross_2 || cross_3
        }
        PieceKind::Rook
        | PieceKind::Bishop
        | PieceKind::Unicorn
        | PieceKind::Dragon
        | PieceKind::Princess
        | PieceKind::Queen => {
            // Every non-zero axis delta must share the exact same magnitude `dist`.
            let non_zero: Vec<i32> = [adl, adt, adx, ady].into_iter().filter(|&v| v > 0).collect();
            if non_zero.is_empty() {
                return false;
            }
            let dist = non_zero[0];
            if !non_zero.iter().all(|&v| v == dist) {
                return false;
            }
            let dims = non_zero.len() as u8;
            let allowed = match piece.kind {
                PieceKind::Rook => dims == 1,
                PieceKind::Bishop => dims == 2,
                PieceKind::Unicorn => dims == 3,
                PieceKind::Dragon => dims == 4,
                PieceKind::Princess => dims == 1 || dims == 2,
                PieceKind::Queen => (1..=4).contains(&dims),
                _ => false,
            };
            if !allowed {
                return false;
            }
            // Verify clear ray between `from` and `target` (exclusive).
            let step_l = dl.signum();
            let step_t = dt.signum() * 2;
            let step_x = dx.signum();
            let step_y = dy.signum();
            for k in 1..dist {
                let mid = Coord4D::new(
                    from.l + step_l * k,
                    from.t + step_t * k,
                    from.x + step_x * k,
                    from.y + step_y * k,
                );
                let Some(board) = mv_state.get_board(mid.l, mid.t) else {
                    return false;
                };
                if !board.in_bounds(mid.x, mid.y) || board.get(mid.x, mid.y).is_some() {
                    return false;
                }
            }
            true
        }
    }
}

fn emit_sliding(
    mv_state: &Multiverse,
    from: Coord4D,
    color: Color,
    dirs: &[Dir4],
    out: &mut Vec<Move>,
) {
    let Some(origin) = mv_state.get_board(from.l, from.t) else {
        return;
    };
    let width = origin.width as i32;
    let height = origin.height as i32;

    for &(dl, dt, dx, dy) in dirs {
        let mut step = 1;
        loop {
            let nx = from.x + dx * step;
            let ny = from.y + dy * step;
            if nx < 0 || ny < 0 || nx >= width || ny >= height {
                break;
            }
            let nl = from.l + dl * step;
            let nt = from.t + dt * 2 * step;
            let Some(board) = mv_state.get_board(nl, nt) else {
                break;
            };
            let to = Coord4D::new(nl, nt, nx, ny);
            match board.get(nx, ny) {
                None => {
                    out.push(Move::new(from, to));
                }
                Some(occ) => {
                    if occ.color != color {
                        out.push(Move::new(from, to));
                    }
                    break;
                }
            }
            step += 1;
        }
    }
}

fn emit_pawn_moves(
    mv_state: &Multiverse,
    from: Coord4D,
    piece: Piece,
    is_brawn: bool,
    include_all_promotions: bool,
    out: &mut Vec<Move>,
) {
    let Some(origin) = mv_state.get_board(from.l, from.t) else {
        return;
    };
    let height = origin.height as i32;
    let fy = piece.color.sign_y();
    let fl = piece.color.sign_l();
    let promo_rank = if piece.color == Color::White {
        height - 1
    } else {
        0
    };

    let mut push_pawn = |to: Coord4D| {
        if to.y == promo_rank {
            if include_all_promotions {
                for kind in [
                    PieceKind::Queen,
                    PieceKind::Rook,
                    PieceKind::Bishop,
                    PieceKind::Knight,
                ] {
                    out.push(Move::with_promotion(from, to, kind));
                }
            } else {
                out.push(Move::with_promotion(from, to, PieceKind::Queen));
            }
        } else {
            out.push(Move::new(from, to));
        }
    };

    // 1. Spatial forward 1 (and 2 if unmoved)
    let y1 = from.y + fy;
    if origin.in_bounds(from.x, y1) && origin.get(from.x, y1).is_none() {
        push_pawn(Coord4D::new(from.l, from.t, from.x, y1));
        if !piece.has_moved {
            let y2 = from.y + 2 * fy;
            if origin.in_bounds(from.x, y2) && origin.get(from.x, y2).is_none() {
                push_pawn(Coord4D::new(from.l, from.t, from.x, y2));
            }
        }
    }

    // 2. Timeline forward 1 (and 2 if unmoved)
    let l1 = from.l + fl;
    if let Some(b1) = mv_state.get_board(l1, from.t) {
        if b1.get(from.x, from.y).is_none() {
            push_pawn(Coord4D::new(l1, from.t, from.x, from.y));
            if !piece.has_moved {
                let l2 = from.l + 2 * fl;
                if let Some(b2) = mv_state.get_board(l2, from.t) {
                    if b2.get(from.x, from.y).is_none() {
                        push_pawn(Coord4D::new(l2, from.t, from.x, from.y));
                    }
                }
            }
        }
    }

    // 3. Spatial diagonal captures + 2D en passant
    for dx in [-1, 1] {
        let nx = from.x + dx;
        let ny = from.y + fy;
        if !origin.in_bounds(nx, ny) {
            continue;
        }
        let enemy_here = origin
            .get(nx, ny)
            .map(|p| p.color != piece.color)
            .unwrap_or(false);
        let is_ep = origin.en_passant_target == Some((nx as u8, ny as u8));
        if enemy_here || is_ep {
            push_pawn(Coord4D::new(from.l, from.t, nx, ny));
        }
    }

    // 4. Multiverse diagonal captures: (dl = fl, dt = ±1, dx = 0, dy = 0)
    for dt in [-1, 1] {
        let nl = from.l + fl;
        let nt = from.t + dt * 2;
        if let Some(tb) = mv_state.get_board(nl, nt) {
            if let Some(occ) = tb.get(from.x, from.y) {
                if occ.color != piece.color {
                    push_pawn(Coord4D::new(nl, nt, from.x, from.y));
                }
            }
        }
    }

    // 5. Extra cross-plane captures for Brawn
    if is_brawn {
        let extra = [
            (fl, 0, -1, 0),
            (fl, 0, 1, 0),
            (0, -1, 0, fy),
            (0, 1, 0, fy),
            (fl, 0, 0, fy),
        ];
        for (dl, dt, dx, dy) in extra {
            let to = Coord4D::new(from.l + dl, from.t + dt * 2, from.x + dx, from.y + dy);
            if let Some(tb) = mv_state.get_board(to.l, to.t) {
                if let Some(occ) = tb.get(to.x, to.y) {
                    if occ.color != piece.color {
                        push_pawn(to);
                    }
                }
            }
        }
    }
}

fn emit_castling_moves(mv_state: &Multiverse, from: Coord4D, color: Color, out: &mut Vec<Move>) {
    let Some(board) = mv_state.get_board(from.l, from.t) else {
        return;
    };
    let width = board.width as i32;
    let back_rank = if color == Color::White {
        0
    } else {
        board.height as i32 - 1
    };
    if from.y != back_rank || width < 6 {
        return;
    }

    // Helper: check if a square on this board is attacked by any opponent piece on this board
    // (full cross-timeline check safety is verified at turn validation).
    let attacked_locally = |sq_x: i32| -> bool {
        let target = Coord4D::new(from.l, from.t, sq_x, from.y);
        for y in 0..board.height as i32 {
            for x in 0..board.width as i32 {
                if let Some(p) = board.get(x, y) {
                    if p.color != color
                        && piece_attacks_coord(
                            mv_state,
                            Coord4D::new(from.l, from.t, x, y),
                            p,
                            target,
                        )
                    {
                        return true;
                    }
                }
            }
        }
        false
    };

    if attacked_locally(from.x) {
        return;
    }

    // Kingside castling (toward width - 1). The King's destination must lie strictly between
    // its start and the Rook, otherwise (e.g. on 6-wide boards) it would land on the Rook itself.
    let rook_right_x = width - 1;
    if let Some(r) = board.get(rook_right_x, from.y) {
        if r.kind == PieceKind::Rook
            && r.color == color
            && !r.has_moved
            && from.x + 2 < rook_right_x
        {
            let clear = ((from.x + 1)..rook_right_x).all(|x| board.get(x, from.y).is_none());
            if clear && !attacked_locally(from.x + 1) && !attacked_locally(from.x + 2) {
                out.push(Move::new(from, Coord4D::new(from.l, from.t, from.x + 2, from.y)));
            }
        }
    }

    // Queenside castling (toward 0), with the same "don't land on the Rook" constraint.
    if let Some(r) = board.get(0, from.y) {
        if r.kind == PieceKind::Rook && r.color == color && !r.has_moved && from.x - 2 > 0 {
            let clear = (1..from.x).all(|x| board.get(x, from.y).is_none());
            if clear && !attacked_locally(from.x - 1) && !attacked_locally(from.x - 2) {
                out.push(Move::new(from, Coord4D::new(from.l, from.t, from.x - 2, from.y)));
            }
        }
    }
}
