import { useCallback, useEffect, useRef, useState } from 'react';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { MultiverseCanvas, type MultiverseCanvasHandle } from './canvas/MultiverseCanvas';
import { ConfirmDialog, GameOverDialog, ShortcutsDialog } from './components/Dialogs';
import { PromotionModal } from './components/PromotionModal';
import { SidePanel } from './components/SidePanel';
import { ToastViewport, useToasts } from './components/Toasts';
import { TopBar } from './components/TopBar';
import { Tutorial } from './components/Tutorial';
import { gameResult, VARIANTS, type Color, type GameMode, type VariantId } from './engine/types';
import { sanitizeSettings, useGame } from './hooks/useGame';
import { readStorage, usePersistentState, writeStorage } from './lib/storage';

const SETTINGS_KEY = 'forkmate.settings.v1';
const LEGEND_KEY = 'forkmate.legend.v1';
const TUTORIAL_KEY = 'forkmate.tutorialDone.v1';

interface ConfirmState {
  title: string;
  message: string;
  confirmLabel: string;
  danger?: boolean;
  onConfirm: () => void;
}

const PAN_STEP = 90;

export function App() {
  const [settings, setSettings] = usePersistentState(SETTINGS_KEY, sanitizeSettings);
  const [showLegend, setShowLegend] = usePersistentState(LEGEND_KEY, (v) =>
    typeof v === 'boolean' ? v : true,
  );
  const { toasts, notify, dismiss } = useToasts();
  const game = useGame(settings, notify);
  const { snapshot, bridge } = game;

  const canvasRef = useRef<MultiverseCanvasHandle | null>(null);
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [confirm, setConfirm] = useState<ConfirmState | null>(null);
  const [gameOverOpen, setGameOverOpen] = useState(false);

  const result = snapshot ? gameResult(snapshot.status) : null;
  const ongoing = result?.kind === 'ongoing';
  const isAiTurn = settings.gameMode === 'ai' && snapshot?.turn_color !== settings.playerColor;
  const interactive = !!snapshot && ongoing && !game.aiThinking && !isAiTurn;
  const overlayOpen =
    tutorialOpen || shortcutsOpen || !!confirm || gameOverOpen || !!game.pendingPromo;

  // Show the guided tour automatically the first time someone opens the app.
  const engineReady = !!snapshot;
  useEffect(() => {
    if (engineReady && readStorage(TUTORIAL_KEY) === null) setTutorialOpen(true);
  }, [engineReady]);

  const closeTutorial = useCallback(() => {
    writeStorage(TUTORIAL_KEY, '1');
    setTutorialOpen(false);
  }, []);

  const startPractice = useCallback(() => {
    closeTutorial();
    setSettings((s) => ({
      ...s,
      variant: 'Small5x5',
      gameMode: 'ai',
      aiDifficulty: 'Easy',
      playerColor: 'White',
    }));
    void game.newGame('Small5x5');
  }, [closeTutorial, setSettings, game.newGame]);

  // Open the result dialog when a game ends (not when reopening an already-finished game).
  const prevResultRef = useRef<string | null>(null);
  const resultKind = result?.kind ?? null;
  useEffect(() => {
    if (resultKind === null) return;
    if (prevResultRef.current === 'ongoing' && resultKind !== 'ongoing') setGameOverOpen(true);
    if (resultKind === 'ongoing') setGameOverOpen(false);
    prevResultRef.current = resultKind;
  }, [resultKind]);

  const hasProgress =
    !!snapshot && ongoing && (snapshot.committed_moves.length > 0 || snapshot.staged_moves.length > 0);

  const startNewGame = useCallback(
    (variant: VariantId) => {
      setSettings((s) => ({ ...s, variant }));
      void game.newGame(variant);
    },
    [setSettings, game.newGame],
  );

  const requestNewGame = (variant: VariantId) => {
    if (!hasProgress) {
      startNewGame(variant);
      return;
    }
    const name = VARIANTS.find((v) => v.id === variant)?.name ?? variant;
    setConfirm({
      title: 'Start a new game?',
      message: `The current game will be lost. Start a new ${name} game?`,
      confirmLabel: 'New game',
      onConfirm: () => startNewGame(variant),
    });
  };

  const requestResign = () => {
    if (!snapshot) return;
    setConfirm({
      title: 'Resign this game?',
      message:
        settings.gameMode === 'ai'
          ? 'The AI will be declared the winner. You can still take it back with Undo turn.'
          : `${snapshot.turn_color} resigns and ${
              snapshot.turn_color === 'White' ? 'Black' : 'White'
            } wins. You can still take it back with Undo turn.`,
      confirmLabel: 'Resign',
      danger: true,
      onConfirm: () => void game.resign(),
    });
  };

  const changeGameMode = (mode: GameMode) => {
    if (mode === settings.gameMode) return;
    setSettings((s) => ({ ...s, gameMode: mode }));
    if (mode === 'ai') {
      const other = settings.playerColor === 'White' ? 'Black' : 'White';
      notify('info', `You play ${settings.playerColor}; the AI plays ${other}.`);
    }
  };

  const changePlayerColor = (color: Color) => {
    if (color === settings.playerColor) return;
    setSettings((s) => ({ ...s, playerColor: color }));
    if (snapshot && ongoing && snapshot.turn_color !== color) {
      notify('info', `You now play ${color}. The AI will move for ${snapshot.turn_color}.`);
    }
  };

  const handleHint = useCallback(async () => {
    const mv = await game.requestHint();
    if (mv) canvasRef.current?.focusBoard(mv.from.l, mv.from.t);
  }, [game.requestHint]);

  // Mouse clicks shouldn't leave buttons focused, otherwise Enter/Space would re-press the last
  // clicked button instead of submitting the turn. Keyboard users keep normal focus behaviour.
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      if (e.detail === 0 || !(e.target instanceof Element)) return;
      const btn = e.target.closest('button');
      if (btn && !btn.closest('[role="dialog"]')) btn.blur();
    };
    document.addEventListener('click', onClick);
    return () => document.removeEventListener('click', onClick);
  }, []);

  // Keyboard shortcuts.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (overlayOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      const t = e.target;
      if (
        t instanceof HTMLInputElement ||
        t instanceof HTMLSelectElement ||
        t instanceof HTMLTextAreaElement
      ) {
        return;
      }
      const onButton = t instanceof HTMLButtonElement;
      const canvas = canvasRef.current;
      switch (e.key) {
        case 'Enter':
        case ' ':
          if (onButton) return; // let a focused button activate normally
          e.preventDefault();
          void game.submit();
          break;
        case 'z':
        case 'Z':
          if (e.shiftKey) void game.undoTurn();
          else void game.undoMove();
          break;
        case 'h':
        case 'H':
          void handleHint();
          break;
        case 'c':
        case 'C':
          canvas?.centerOnPresent();
          break;
        case 'f':
        case 'F':
          canvas?.fitMultiverse();
          break;
        case '?':
          setShortcutsOpen(true);
          break;
        case 'Escape':
          game.clearSelection();
          game.clearHint();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          canvas?.panBy(-PAN_STEP, 0);
          break;
        case 'ArrowRight':
          e.preventDefault();
          canvas?.panBy(PAN_STEP, 0);
          break;
        case 'ArrowUp':
          e.preventDefault();
          canvas?.panBy(0, -PAN_STEP);
          break;
        case 'ArrowDown':
          e.preventDefault();
          canvas?.panBy(0, PAN_STEP);
          break;
        case '+':
        case '=':
          canvas?.zoomBy(1.15);
          break;
        case '-':
        case '_':
          canvas?.zoomBy(1 / 1.15);
          break;
        default:
          return;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [overlayOpen, game.submit, game.undoMove, game.undoTurn, game.clearSelection, game.clearHint, handleHint]);

  if (game.loadError) {
    return (
      <div className="splash">
        <div className="splash-card error">
          <AlertTriangle size={22} />
          <h2>Forkmate couldn’t start its engine</h2>
          <p>
            Your browser may be blocking WebAssembly, or the page didn’t finish downloading. Try reloading
            — and if it keeps happening, please open an issue with the message below.
          </p>
          <pre>{game.loadError}</pre>
          <button className="btn btn-primary" onClick={() => window.location.reload()}>
            Reload
          </button>
        </div>
      </div>
    );
  }

  if (!snapshot || !bridge) {
    return (
      <div className="splash">
        <div className="splash-card">
          <Loader2 size={22} className="spin" />
          <p>Loading the 5D multiverse engine…</p>
        </div>
      </div>
    );
  }

  return (
    <div className="app-shell">
      <TopBar
        variant={settings.variant}
        onVariantChange={requestNewGame}
        gameMode={settings.gameMode}
        onGameModeChange={changeGameMode}
        aiDifficulty={settings.aiDifficulty}
        onAiDifficultyChange={(d) => setSettings((s) => ({ ...s, aiDifficulty: d }))}
        playerColor={settings.playerColor}
        onPlayerColorChange={changePlayerColor}
        onNewGame={() => requestNewGame(settings.variant)}
        onOpenTutorial={() => setTutorialOpen(true)}
        onOpenShortcuts={() => setShortcutsOpen(true)}
      />

      <main className="workspace">
        <div className="canvas-column">
          <MultiverseCanvas
            ref={canvasRef}
            snapshot={snapshot}
            gameId={game.gameId}
            selected={game.selected}
            legalMoves={game.legalMoves}
            hint={game.hint}
            interactive={interactive}
            aiThinking={game.aiThinking}
            showLegend={showLegend}
            onToggleLegend={() => setShowLegend((v) => !v)}
            onSquareClick={(c) => void game.clickSquare(c)}
          />
          <ToastViewport toasts={toasts} onDismiss={dismiss} />
        </div>

        <SidePanel
          snapshot={snapshot}
          backend={bridge.backend}
          gameMode={settings.gameMode}
          playerColor={settings.playerColor}
          aiThinking={game.aiThinking}
          hintLoading={game.hintLoading}
          autoSubmitSingle={settings.autoSubmitSingle}
          onAutoSubmitChange={(v) => setSettings((s) => ({ ...s, autoSubmitSingle: v }))}
          onSubmitTurn={() => void game.submit()}
          onUndoMove={() => void game.undoMove()}
          onUndoTurn={() => void game.undoTurn()}
          onHint={() => void handleHint()}
          onResign={requestResign}
          onTriggerAiMove={settings.gameMode === 'hotseat' ? () => void game.runAi() : undefined}
          onFocusBoard={(l, ply) => canvasRef.current?.focusBoard(l, ply)}
          onOpenTutorial={() => setTutorialOpen(true)}
          onCopied={(ok) =>
            notify(ok ? 'success' : 'error', ok ? 'Game copied to the clipboard.' : 'Clipboard is unavailable here.')
          }
        />
      </main>

      {game.pendingPromo && (
        <PromotionModal
          color={snapshot.turn_color}
          onChoose={game.choosePromotion}
          onCancel={game.cancelPromotion}
        />
      )}

      {confirm && (
        <ConfirmDialog
          title={confirm.title}
          message={confirm.message}
          confirmLabel={confirm.confirmLabel}
          danger={confirm.danger}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            setConfirm(null);
            confirm.onConfirm();
          }}
        />
      )}

      {gameOverOpen && result && result.kind !== 'ongoing' && (
        <GameOverDialog
          result={result}
          gameMode={settings.gameMode}
          playerColor={settings.playerColor}
          canUndo={snapshot.can_undo_turn}
          onClose={() => setGameOverOpen(false)}
          onUndo={() => {
            setGameOverOpen(false);
            void game.undoTurn();
          }}
          onNewGame={() => {
            setGameOverOpen(false);
            startNewGame(settings.variant);
          }}
        />
      )}

      {shortcutsOpen && <ShortcutsDialog onClose={() => setShortcutsOpen(false)} />}

      {tutorialOpen && <Tutorial onClose={closeTutorial} onPractice={startPractice} />}
    </div>
  );
}
