import { Bot, GraduationCap, Keyboard, RotateCcw, Users } from 'lucide-react';
import {
  AI_LEVELS,
  VARIANTS,
  type AiDifficulty,
  type Color,
  type GameMode,
  type VariantId,
} from '../engine/types';

interface Props {
  variant: VariantId;
  onVariantChange: (v: VariantId) => void;
  gameMode: GameMode;
  onGameModeChange: (m: GameMode) => void;
  aiDifficulty: AiDifficulty;
  onAiDifficultyChange: (d: AiDifficulty) => void;
  playerColor: Color;
  onPlayerColorChange: (c: Color) => void;
  onNewGame: () => void;
  onOpenTutorial: () => void;
  onOpenShortcuts: () => void;
}

export function TopBar({
  variant,
  onVariantChange,
  gameMode,
  onGameModeChange,
  aiDifficulty,
  onAiDifficultyChange,
  playerColor,
  onPlayerColorChange,
  onNewGame,
  onOpenTutorial,
  onOpenShortcuts,
}: Props) {
  const variantInfo = VARIANTS.find((v) => v.id === variant);

  return (
    <header className="topbar">
      <div className="brand">
        <svg width="26" height="26" viewBox="0 0 64 64" aria-hidden="true">
          <rect width="64" height="64" rx="14" fill="#282622" stroke="#46433c" strokeWidth="2" />
          <path d="M18 46h28v4H18zm4-4 3-16 7 6 7-6 3 16z" fill="#d4a359" />
          <circle cx="32" cy="18" r="5" fill="#81b64c" />
          <path
            d="M14 26c6-8 14-12 18-12M50 26c-6-8-14-12-18-12"
            stroke="#81b64c"
            strokeWidth="3"
            fill="none"
            strokeLinecap="round"
          />
        </svg>
        <span className="brand-name">Forkmate</span>
        <span className="brand-badge">5D Chess</span>
      </div>

      <div className="topbar-controls" data-tour="setup">
        <select
          className="control-select"
          value={variant}
          onChange={(e) => onVariantChange(e.target.value as VariantId)}
          aria-label="Game variant"
          title={variantInfo?.desc}
        >
          {VARIANTS.map((v) => (
            <option key={v.id} value={v.id}>
              {v.name}
            </option>
          ))}
        </select>

        <div className="segmented" role="group" aria-label="Opponent">
          <button
            className={gameMode === 'hotseat' ? 'active' : ''}
            onClick={() => onGameModeChange('hotseat')}
            aria-pressed={gameMode === 'hotseat'}
            title="Two players on this device"
          >
            <Users size={13} /> <span className="hide-sm">2 Players</span>
          </button>
          <button
            className={gameMode === 'ai' ? 'active' : ''}
            onClick={() => onGameModeChange('ai')}
            aria-pressed={gameMode === 'ai'}
            title="Play against the engine"
          >
            <Bot size={13} /> <span className="hide-sm">vs AI</span>
          </button>
        </div>

        {gameMode === 'ai' && (
          <>
            <select
              className="control-select"
              value={aiDifficulty}
              onChange={(e) => onAiDifficultyChange(e.target.value as AiDifficulty)}
              aria-label="AI strength"
            >
              {AI_LEVELS.map((lvl) => (
                <option key={lvl.id} value={lvl.id}>
                  AI: {lvl.name}
                </option>
              ))}
            </select>

            <div className="segmented" role="group" aria-label="Your colour">
              {(['White', 'Black'] as Color[]).map((c) => (
                <button
                  key={c}
                  className={playerColor === c ? 'active' : ''}
                  onClick={() => onPlayerColorChange(c)}
                  aria-pressed={playerColor === c}
                  title={`Play as ${c}`}
                >
                  <span className={`turn-dot small ${c.toLowerCase()}`} />
                  <span className="hide-sm">{c}</span>
                </button>
              ))}
            </div>
          </>
        )}

        <button className="btn" onClick={onNewGame} title="Start a new game">
          <RotateCcw size={13} /> <span className="hide-sm">New game</span>
        </button>
      </div>

      <div className="topbar-actions">
        <button
          className="btn icon-btn"
          onClick={onOpenTutorial}
          title="How to play (tutorial)"
          aria-label="Open the tutorial"
          data-tour="help"
        >
          <GraduationCap size={16} />
        </button>
        <button
          className="btn icon-btn hide-touch"
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
        >
          <Keyboard size={16} />
        </button>
      </div>
    </header>
  );
}
