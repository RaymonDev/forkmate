export type Color = 'White' | 'Black';

export type PieceKind =
  | 'King'
  | 'Queen'
  | 'Rook'
  | 'Bishop'
  | 'Knight'
  | 'Pawn'
  | 'Unicorn'
  | 'Dragon'
  | 'Princess'
  | 'Brawn';

export interface Piece {
  kind: PieceKind;
  color: Color;
  has_moved: boolean;
}

export interface Coord4D {
  l: number;
  t: number;
  x: number;
  y: number;
}

export interface Move {
  from: Coord4D;
  to: Coord4D;
  promotion?: PieceKind | null;
}

export interface MoveRecord {
  mv: Move;
  piece: Piece;
  captured: Piece | null;
  is_branching: boolean;
  created_timeline: number | null;
  is_castling: boolean;
  is_en_passant: boolean;
  notation: string;
  turn_index: number;
}

export interface CheckRay {
  attacker: Coord4D;
  king: Coord4D;
  attacker_piece: Piece;
}

export interface Board {
  width: number;
  height: number;
  squares: (Piece | null)[];
  en_passant_target: [number, number] | null;
  last_move: [[number, number], [number, number]] | null;
}

export interface Timeline {
  id: number;
  start_ply: number;
  boards: Board[];
  parent_timeline: number | null;
  branch_from_ply: number | null;
  created_by: Color | null;
}

export type VariantId =
  | 'Standard'
  | 'StandardTurnZero'
  | 'Small6x6'
  | 'Small5x5'
  | 'FairyMultiverse'
  | 'SimpleNoBishops';

export type AiDifficulty = 'Easy' | 'Medium' | 'Hard';

export type GameMode = 'hotseat' | 'ai';

export type GameStatus =
  | 'Ongoing'
  | 'Stalemate'
  | { Checkmate: { winner: Color } }
  | { Resigned: { winner: Color } };

export interface EngineSnapshot {
  variant: VariantId;
  timelines: Timeline[];
  active_min_l: number;
  active_max_l: number;
  present_ply: number;
  turn_display_offset: number;
  turn_color: Color;
  turn_number: number;
  required_timelines: number[];
  staged_moves: MoveRecord[];
  committed_moves: MoveRecord[];
  check_rays: CheckRay[];
  can_submit: boolean;
  submit_block_reason: string | null;
  can_undo_move: boolean;
  can_undo_turn: boolean;
  status: GameStatus;
}

export const VARIANTS: { id: VariantId; name: string; size: string; desc: string }[] = [
  { id: 'Standard', name: 'Standard', size: '8×8', desc: 'The classic setup on a single timeline.' },
  {
    id: 'StandardTurnZero',
    name: 'Turn Zero',
    size: '8×8',
    desc: 'Starts with one turn of history, so you can time-travel on move one.',
  },
  { id: 'Small5x5', name: 'Miniature', size: '5×5', desc: 'Tiny and fast. The best way to learn.' },
  { id: 'Small6x6', name: 'Small', size: '6×6', desc: 'A compact board for quick tactics.' },
  {
    id: 'SimpleNoBishops',
    name: 'Simple',
    size: '6×6',
    desc: 'No bishops: rooks, knights, queen and pawns only.',
  },
  {
    id: 'FairyMultiverse',
    name: 'Fairy',
    size: '8×8',
    desc: 'Adds the Unicorn, Dragon, Princess and Brawn.',
  },
];

export function variantLabel(id: VariantId): string {
  const v = VARIANTS.find((x) => x.id === id);
  return v ? `${v.name} ${v.size}` : id;
}

export const AI_LEVELS: { id: AiDifficulty; name: string }[] = [
  { id: 'Easy', name: 'Casual' },
  { id: 'Medium', name: 'Club' },
  { id: 'Hard', name: 'Master' },
];

export type GameResult =
  | { kind: 'ongoing' }
  | { kind: 'stalemate' }
  | { kind: 'checkmate' | 'resigned'; winner: Color };

export function gameResult(status: GameStatus): GameResult {
  if (status === 'Ongoing') return { kind: 'ongoing' };
  if (status === 'Stalemate') return { kind: 'stalemate' };
  if ('Checkmate' in status) return { kind: 'checkmate', winner: status.Checkmate.winner };
  return { kind: 'resigned', winner: status.Resigned.winner };
}
