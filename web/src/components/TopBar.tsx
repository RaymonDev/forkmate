import { Bot, GraduationCap, Keyboard, Moon, Plus, Sun, Users } from 'lucide-react';
import { AI_LEVELS, variantLabel } from '../engine/types';
import type { GameSettings } from '../hooks/useGame';
import type { Theme } from '../lib/theme';

interface Props {
  settings: GameSettings;
  theme: Theme;
  onToggleTheme: () => void;
  onNewGame: () => void;
  onOpenTutorial: () => void;
  onOpenShortcuts: () => void;
}

export function TopBar({ settings, theme, onToggleTheme, onNewGame, onOpenTutorial, onOpenShortcuts }: Props) {
  const level = AI_LEVELS.find((l) => l.id === settings.aiDifficulty)?.name ?? settings.aiDifficulty;
  const vsAi = settings.gameMode === 'ai';

  return (
    <header className="topbar">
      <div className="brand">
        <Logo />
        <span className="brand-name">Forkmate</span>
      </div>

      <button className="game-chip" onClick={onNewGame} title="Change variant or opponent">
        <span className="game-chip-variant">{variantLabel(settings.variant)}</span>
        <span className="game-chip-sep" aria-hidden="true" />
        {vsAi ? <Bot size={14} /> : <Users size={14} />}
        <span className="game-chip-mode">
          {vsAi ? `vs computer · ${level} · you play ${settings.playerColor}` : 'Two players'}
        </span>
      </button>

      <div className="topbar-actions">
        <button className="btn btn-primary" onClick={onNewGame} data-tour="setup">
          <Plus size={15} /> <span className="hide-sm">New game</span>
        </button>
        <button
          className="btn btn-icon"
          onClick={onOpenTutorial}
          title="How to play"
          aria-label="Open the tutorial"
          data-tour="help"
        >
          <GraduationCap size={17} />
        </button>
        <button
          className="btn btn-icon hide-touch"
          onClick={onOpenShortcuts}
          title="Keyboard shortcuts (?)"
          aria-label="Keyboard shortcuts"
        >
          <Keyboard size={17} />
        </button>
        <button
          className="btn btn-icon"
          onClick={onToggleTheme}
          title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          data-testid="theme-toggle"
        >
          {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
        </button>
      </div>
    </header>
  );
}

/** A pawn moving through time (same mark as public/favicon.svg). */
function Logo() {
  const pawn = (
    <>
      <circle cx="40" cy="19" r="7" />
      <rect x="31.5" y="28" width="17" height="4.5" rx="2.25" />
      <path d="M33.5 32.5C33.5 39.5 31 44 28 47.5H52C49 44 46.5 39.5 46.5 32.5Z" />
      <rect x="25" y="47.5" width="30" height="7" rx="2.5" />
    </>
  );
  return (
    <svg className="logo" width="30" height="30" viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="14" fill="#1F5C40" />
      <g fill="#EFE9D2">
        <g opacity="0.17" transform="translate(-19 0)">{pawn}</g>
        <g opacity="0.4" transform="translate(-10 0)">{pawn}</g>
        {pawn}
      </g>
    </svg>
  );
}
