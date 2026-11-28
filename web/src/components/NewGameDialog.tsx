import { useState } from 'react';
import { Bot, Play, Users } from 'lucide-react';
import { AI_LEVELS, VARIANTS, type Color, type GameMode } from '../engine/types';
import type { GameSettings } from '../hooks/useGame';
import { Modal } from './Modal';

interface Props {
  initial: GameSettings;
  /** A game with moves is in progress and will be lost. */
  inProgress: boolean;
  onStart: (settings: GameSettings) => void;
  onClose: () => void;
}

export function NewGameDialog({ initial, inProgress, onStart, onClose }: Props) {
  const [draft, setDraft] = useState<GameSettings>(initial);
  const set = <K extends keyof GameSettings>(key: K, value: GameSettings[K]) =>
    setDraft((d) => ({ ...d, [key]: value }));

  return (
    <Modal
      title="New game"
      wide
      onClose={onClose}
      footer={
        <>
          {inProgress && <span className="modal-note">This ends the current game.</span>}
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={() => onStart(draft)} data-autofocus>
            <Play size={14} /> Start game
          </button>
        </>
      }
    >
      <div className="field-label">Variant</div>
      <div className="variant-list" role="radiogroup" aria-label="Variant">
        {VARIANTS.map((v) => (
          <button
            key={v.id}
            role="radio"
            aria-checked={draft.variant === v.id}
            className={`variant-option ${draft.variant === v.id ? 'selected' : ''}`}
            onClick={() => set('variant', v.id)}
          >
            <span className="radio-mark" aria-hidden="true" />
            <span className="variant-name">{v.name}</span>
            <span className="variant-size">{v.size}</span>
            <span className="variant-desc">{v.desc}</span>
          </button>
        ))}
      </div>

      <div className="field-label">Opponent</div>
      <div className="segmented wide" role="radiogroup" aria-label="Opponent">
        {(
          [
            ['hotseat', 'Two players', <Users size={15} key="u" />],
            ['ai', 'Computer', <Bot size={15} key="b" />],
          ] as [GameMode, string, JSX.Element][]
        ).map(([mode, label, icon]) => (
          <button
            key={mode}
            role="radio"
            aria-checked={draft.gameMode === mode}
            className={draft.gameMode === mode ? 'active' : ''}
            onClick={() => set('gameMode', mode)}
          >
            {icon} {label}
          </button>
        ))}
      </div>

      {draft.gameMode === 'ai' && (
        <div className="field-row">
          <div>
            <div className="field-label">Strength</div>
            <div className="segmented wide" role="radiogroup" aria-label="Computer strength">
              {AI_LEVELS.map((lvl) => (
                <button
                  key={lvl.id}
                  role="radio"
                  aria-checked={draft.aiDifficulty === lvl.id}
                  className={draft.aiDifficulty === lvl.id ? 'active' : ''}
                  onClick={() => set('aiDifficulty', lvl.id)}
                >
                  {lvl.name}
                </button>
              ))}
            </div>
          </div>
          <div>
            <div className="field-label">You play</div>
            <div className="segmented wide" role="radiogroup" aria-label="Your colour">
              {(['White', 'Black'] as Color[]).map((c) => (
                <button
                  key={c}
                  role="radio"
                  aria-checked={draft.playerColor === c}
                  className={draft.playerColor === c ? 'active' : ''}
                  onClick={() => set('playerColor', c)}
                >
                  <span className={`piece-dot ${c.toLowerCase()}`} /> {c}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}
