import type { Color, Coord4D, EngineSnapshot, MoveRecord, Timeline } from '../engine/types';

export function timelineLabel(l: number): string {
  if (l === 0) return '0L';
  return l > 0 ? `+${l}L` : `${l}L`;
}

export function turnNumber(ply: number, offset: number): number {
  return Math.floor(ply / 2) + offset;
}

export function colorOfPly(ply: number): Color {
  return ply % 2 === 0 ? 'White' : 'Black';
}

export function headPly(tl: Timeline): number {
  return tl.start_ply + tl.boards.length - 1;
}

export function squareName(x: number, y: number): string {
  return `${String.fromCharCode(97 + x)}${y + 1}`;
}

/** Board coordinate in the same `(LTn)` form the engine uses for move notation. */
export function boardName(l: number, ply: number, offset: number): string {
  const ls = l > 0 ? `+${l}` : `${l}`;
  return `(${ls}T${turnNumber(ply, offset)})`;
}

export function coordName(c: Coord4D, offset: number): string {
  return `${boardName(c.l, c.t, offset)}${squareName(c.x, c.y)}`;
}

export function sameCoord(a: Coord4D | null | undefined, b: Coord4D | null | undefined): boolean {
  return !!a && !!b && a.l === b.l && a.t === b.t && a.x === b.x && a.y === b.y;
}

export function isJump(rec: MoveRecord): boolean {
  return rec.mv.from.l !== rec.mv.to.l || rec.mv.from.t !== rec.mv.to.t;
}

/** The board that shows the result of a move (the new head it produced). */
export function resultBoard(rec: MoveRecord): { l: number; ply: number } {
  return { l: rec.created_timeline ?? rec.mv.to.l, ply: rec.mv.to.t + 1 };
}

export interface TurnGroup {
  /** Full-move number shown to players (1., 2., …). */
  number: number;
  white: MoveRecord[];
  black: MoveRecord[];
}

/**
 * Groups committed moves into full moves. The engine numbers player turns 1, 2, 3… with
 * White always moving on odd turns.
 */
export function groupMovesByTurn(moves: MoveRecord[]): TurnGroup[] {
  const groups = new Map<number, TurnGroup>();
  for (const rec of moves) {
    const number = Math.ceil(rec.turn_index / 2);
    let g = groups.get(number);
    if (!g) {
      g = { number, white: [], black: [] };
      groups.set(number, g);
    }
    (rec.turn_index % 2 === 1 ? g.white : g.black).push(rec);
  }
  return [...groups.values()].sort((a, b) => a.number - b.number);
}

/** Exports the committed game as 5DPGN-style text (one line per full move). */
export function exportGameText(snapshot: EngineSnapshot): string {
  const header = [`[Board "${snapshot.variant}"]`, '[Mode "5D"]', ''];
  const lines = groupMovesByTurn(snapshot.committed_moves).map((g) => {
    const white = g.white.map((m) => m.notation).join(' ');
    const black = g.black.map((m) => m.notation).join(' ');
    return black ? `${g.number}. ${white} / ${black}` : `${g.number}. ${white}`;
  });
  return [...header, ...lines].join('\n');
}

/** Translates the engine's submit-block reason into player-facing guidance. */
export function friendlyBlockReason(snapshot: EngineSnapshot): string | null {
  if (snapshot.can_submit || snapshot.status !== 'Ongoing') return null;
  const left = snapshot.required_timelines.length;
  if (left > 0) {
    return left === 1
      ? 'Make a move on the glowing board at The Present, then submit.'
      : `Make a move on each of the ${left} glowing boards at The Present, then submit.`;
  }
  if (snapshot.check_rays.length > 0) {
    return 'Your King would still be capturable. Use another board or undo a move to fix it.';
  }
  return snapshot.submit_block_reason;
}
