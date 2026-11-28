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

export const VARIANTS: { id: VariantId; name: string; desc: string }[] = [
  { id: 'Standard', name: 'Standard 8×8', desc: 'Classic 5D Chess starting on Timeline 0.' },
  {
    id: 'StandardTurnZero',
    name: 'Turn Zero 8×8',
    desc: 'Includes Turn 0 history so you can time-travel on move 1.',
  },
  { id: 'Small6x6', name: 'Small 6×6', desc: 'Compact 6×6 board for rapid multiverse tactics.' },
  { id: 'Small5x5', name: 'Miniature 5×5', desc: 'Ultra-fast 5×5 arena ideal for learning & blitz.' },
  {
    id: 'FairyMultiverse',
    name: 'Fairy 8×8',
    desc: 'Features Unicorn (3D), Dragon (4D), Princess, and Brawn.',
  },
  {
    id: 'SimpleNoBishops',
    name: 'Simple 6×6',
    desc: 'Rooks, Knights, Queen, King, and Pawns — beginner friendly.',
  },
];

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
