import { Crown, Flag, Handshake, Keyboard } from 'lucide-react';
import type { Color, GameMode, GameResult } from '../engine/types';
import { Modal } from './Modal';

interface ConfirmProps {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ title, message, confirmLabel, danger, onConfirm, onCancel }: ConfirmProps) {
  return (
    <Modal
      title={title}
      onClose={onCancel}
      footer={
        <>
          <button className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`} onClick={onConfirm} data-autofocus>
            {confirmLabel}
          </button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  );
}

interface GameOverProps {
  result: Exclude<GameResult, { kind: 'ongoing' }>;
  gameMode: GameMode;
  playerColor: Color;
  canUndo: boolean;
  onPlayAgain: () => void;
  onNewGame: () => void;
  onUndo: () => void;
  onClose: () => void;
}

export function GameOverDialog({
  result,
  gameMode,
  playerColor,
  canUndo,
  onPlayAgain,
  onNewGame,
  onUndo,
  onClose,
}: GameOverProps) {
  let title: string;
  let message: string;
  let icon = <Crown size={18} />;

  if (result.kind === 'stalemate') {
    title = 'Stalemate';
    message = 'No legal turn remains, but no King is in check. The game is drawn.';
    icon = <Handshake size={18} />;
  } else {
    const loser = result.winner === 'White' ? 'Black' : 'White';
    const youWon = gameMode === 'ai' && result.winner === playerColor;
    const youLost = gameMode === 'ai' && result.winner !== playerColor;
    if (result.kind === 'checkmate') {
      title = youWon ? 'Checkmate. You win!' : youLost ? 'Checkmate. The computer wins' : 'Checkmate';
      message = `${result.winner} wins: every ${loser} turn leaves a King capturable somewhere in the multiverse.`;
    } else {
      title = youWon ? 'The computer resigns. You win!' : youLost ? 'You resigned' : `${loser} resigns`;
      message = `${result.winner} wins by resignation.`;
      icon = <Flag size={18} />;
    }
  }

  return (
    <Modal
      title={title}
      icon={icon}
      onClose={onClose}
      footer={
        <>
          <button className="btn btn-text" onClick={onClose}>
            Review board
          </button>
          {canUndo && (
            <button className="btn" onClick={onUndo}>
              Undo last turn
            </button>
          )}
          <button className="btn" onClick={onNewGame}>
            New game…
          </button>
          <button className="btn btn-primary" onClick={onPlayAgain} data-autofocus>
            Play again
          </button>
        </>
      }
    >
      <p>{message}</p>
    </Modal>
  );
}

const SHORTCUTS: [string, string][] = [
  ['Enter / Space', 'Submit your turn'],
  ['Z', 'Undo last staged move'],
  ['Shift + Z', 'Undo the whole turn'],
  ['H', 'Ask for a hint'],
  ['C', 'Center on The Present'],
  ['F', 'Fit the whole multiverse'],
  ['Arrow keys', 'Pan the view'],
  ['+ / −', 'Zoom in / out'],
  ['Esc', 'Clear selection / close dialogs'],
  ['?', 'Show this list'],
];

export function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      title="Keyboard & mouse"
      icon={<Keyboard size={18} />}
      onClose={onClose}
      footer={
        <button className="btn btn-primary" onClick={onClose} data-autofocus>
          Got it
        </button>
      }
    >
      <table className="shortcut-table">
        <tbody>
          {SHORTCUTS.map(([key, action]) => (
            <tr key={key}>
              <td>
                <kbd>{key}</kbd>
              </td>
              <td>{action}</td>
            </tr>
          ))}
          <tr>
            <td>
              <kbd>Drag</kbd>
            </td>
            <td>Pan (one finger on touch screens)</td>
          </tr>
          <tr>
            <td>
              <kbd>Wheel / pinch</kbd>
            </td>
            <td>Zoom toward the cursor</td>
          </tr>
        </tbody>
      </table>
    </Modal>
  );
}
