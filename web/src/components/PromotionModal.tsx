import { useEffect } from 'react';
import type { Color, PieceKind } from '../engine/types';
import { getPieceSprite } from '../canvas/pieces';
import { Modal } from './Modal';

interface Props {
  color: Color;
  onChoose: (kind: PieceKind) => void;
  onCancel: () => void;
}

const CHOICES: { kind: PieceKind; key: string }[] = [
  { kind: 'Queen', key: 'q' },
  { kind: 'Rook', key: 'r' },
  { kind: 'Bishop', key: 'b' },
  { kind: 'Knight', key: 'n' },
];

export function PromotionModal({ color, onChoose, onCancel }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const choice = CHOICES.find((c) => c.key === e.key.toLowerCase());
      if (choice) {
        e.preventDefault();
        e.stopPropagation();
        onChoose(choice.kind);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onChoose]);

  return (
    <Modal title="Promote pawn" onClose={onCancel}>
      <p>Choose the piece your pawn becomes.</p>
      <div className="promo-grid">
        {CHOICES.map(({ kind, key }, i) => (
          <button
            key={kind}
            className="promo-btn"
            onClick={() => onChoose(kind)}
            data-autofocus={i === 0 ? true : undefined}
          >
            <img src={getPieceSprite(kind, color).src} alt="" width={44} height={44} />
            <span>{kind}</span>
            <kbd>{key.toUpperCase()}</kbd>
          </button>
        ))}
      </div>
    </Modal>
  );
}
