import { useCallback, useEffect, useRef, useState } from 'react';
import {
  errorMessage,
  isCancelled,
  loadEngineBridge,
  type ForkmateBridge,
} from '../engine/bridge';
import {
  AI_LEVELS,
  VARIANTS,
  type AiDifficulty,
  type Color,
  type Coord4D,
  type EngineSnapshot,
  type GameMode,
  type Move,
  type MoveRecord,
  type VariantId,
} from '../engine/types';
import type { Notify } from '../components/Toasts';
import { colorOfPly, headPly, sameCoord, timelineLabel } from '../lib/format';

export interface GameSettings {
  variant: VariantId;
  gameMode: GameMode;
  aiDifficulty: AiDifficulty;
  playerColor: Color;
  /** Submit the turn automatically once every required board has a move. */
  autoSubmit: boolean;
}

export const DEFAULT_SETTINGS: GameSettings = {
  variant: 'Standard',
  gameMode: 'hotseat',
  aiDifficulty: 'Medium',
  playerColor: 'White',
  autoSubmit: true,
};

/** Grace period before an automatic submit, so an optional extra move can still be started. */
export const AUTO_SUBMIT_DELAY_MS = 700;

export function sanitizeSettings(raw: unknown): GameSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const pick = <T,>(value: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(value as T) ? (value as T) : fallback;
  return {
    variant: pick(r.variant, VARIANTS.map((v) => v.id), DEFAULT_SETTINGS.variant),
    gameMode: pick<GameMode>(r.gameMode, ['hotseat', 'ai'], DEFAULT_SETTINGS.gameMode),
    aiDifficulty: pick(r.aiDifficulty, AI_LEVELS.map((l) => l.id), DEFAULT_SETTINGS.aiDifficulty),
    playerColor: pick<Color>(r.playerColor, ['White', 'Black'], DEFAULT_SETTINGS.playerColor),
    autoSubmit: typeof r.autoSubmit === 'boolean' ? r.autoSubmit : DEFAULT_SETTINGS.autoSubmit,
  };
}

/** Hints come from the engine's "Club" search: quick, and much better than Casual's randomness. */
const HINT_STRENGTH: AiDifficulty = 'Medium';

/**
 * Owns the engine bridge and all game state. Every engine call goes through here so that:
 * - only one user action runs at a time (no double submits from fast clicks),
 * - results that arrive after a New Game are discarded,
 * - errors surface as toasts instead of unhandled promise rejections.
 */
export function useGame(settings: GameSettings, notify: Notify) {
  const [bridge, setBridge] = useState<ForkmateBridge | null>(null);
  const [snapshot, setSnapshot] = useState<EngineSnapshot | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [gameId, setGameId] = useState(0);
  const [selected, setSelected] = useState<Coord4D | null>(null);
  const [legalMoves, setLegalMoves] = useState<Move[]>([]);
  const [aiThinking, setAiThinking] = useState(false);
  const [hint, setHint] = useState<Move | null>(null);
  const [hintLoading, setHintLoading] = useState(false);
  const [autoSubmitPending, setAutoSubmitPending] = useState(false);

  const genRef = useRef(0);
  /** Set by a completed move; cleared by undo, submit and new game. */
  const autoArmedRef = useRef(false);
  const busyRef = useRef(false);
  const aiBusyRef = useRef(false);
  const hintBusyRef = useRef(false);
  const selectSeqRef = useRef(0);
  /** Snapshot on which the AI failed; it won't auto-retry until the position changes. */
  const aiBlockedRef = useRef<EngineSnapshot | null>(null);
  const snapshotRef = useRef<EngineSnapshot | null>(null);
  const settingsRef = useRef(settings);
  snapshotRef.current = snapshot;
  settingsRef.current = settings;

  useEffect(() => {
    let alive = true;
    loadEngineBridge(settingsRef.current.variant)
      .then(async (b) => {
        const snap = await b.getSnapshot();
        if (!alive) return;
        setBridge(b);
        setSnapshot(snap);
      })
      .catch((err) => {
        if (alive) setLoadError(errorMessage(err));
      });
    return () => {
      alive = false;
    };
  }, []);

  const clearSelection = useCallback(() => {
    selectSeqRef.current += 1;
    setSelected(null);
    setLegalMoves([]);
  }, []);

  const clearHint = useCallback(() => setHint(null), []);

  const announceBranches = useCallback(
    (records: MoveRecord[], snap: EngineSnapshot, actor: string) => {
      for (const rec of records) {
        if (rec.created_timeline === null) continue;
        const id = rec.created_timeline;
        const active = id >= snap.active_min_l && id <= snap.active_max_l;
        notify(
          'branch',
          `${actor} created timeline ${timelineLabel(id)}${
            active ? '' : ' — inactive until the other side branches too'
          }`,
        );
      }
    },
    [notify],
  );

  /** Runs one user-initiated engine call and applies the resulting snapshot. */
  const runAction = useCallback(
    async (fn: (b: ForkmateBridge) => Promise<EngineSnapshot>): Promise<EngineSnapshot | null> => {
      const b = bridge;
      if (!b || busyRef.current) return null;
      busyRef.current = true;
      const gen = genRef.current;
      try {
        const next = await fn(b);
        if (gen !== genRef.current) return null;
        setSnapshot(next);
        setHint(null);
        return next;
      } catch (err) {
        if (!isCancelled(err) && gen === genRef.current) notify('error', errorMessage(err));
        return null;
      } finally {
        busyRef.current = false;
      }
    },
    [bridge, notify],
  );

  const isPlayersTurn = (snap: EngineSnapshot) => {
    const s = settingsRef.current;
    return s.gameMode === 'hotseat' || snap.turn_color === s.playerColor;
  };

  const executeMove = useCallback(
    async (mv: Move) => {
      clearSelection();
      const next = await runAction((b) => b.makeMove(mv));
      if (!next) return;
      const s = settingsRef.current;
      const rec = next.staged_moves[next.staged_moves.length - 1];
      if (rec) announceBranches([rec], next, s.gameMode === 'ai' ? 'You' : next.turn_color);
      // A real move (not an undo) may complete the turn: let auto-submit consider it.
      autoArmedRef.current = true;
    },
    [clearSelection, runAction, announceBranches],
  );

  const clickSquare = useCallback(
    async (coord: Coord4D | null) => {
      const snap = snapshotRef.current;
      if (!bridge || !snap || snap.status !== 'Ongoing' || aiBusyRef.current) return;
      if (!isPlayersTurn(snap)) return;
      if (!coord) {
        clearSelection();
        return;
      }

      if (selected) {
        // Pawns always promote to a Queen, so there is at most one move per destination.
        const move = legalMoves.find((m) => sameCoord(m.to, coord));
        if (move) {
          await executeMove(move);
          return;
        }
      }

      const tl = snap.timelines.find((t) => t.id === coord.l);
      const board = tl?.boards[coord.t - tl.start_ply];
      const piece = board?.squares[coord.y * board.width + coord.x] ?? null;
      const isHead = !!tl && coord.t === headPly(tl);
      const ownPiece = piece?.color === snap.turn_color;

      if (isHead && colorOfPly(coord.t) === snap.turn_color && ownPiece) {
        if (sameCoord(selected, coord)) {
          clearSelection();
          return;
        }
        const seq = ++selectSeqRef.current;
        setSelected(coord);
        setLegalMoves([]);
        try {
          const moves = await bridge.legalMovesFor(coord);
          if (seq !== selectSeqRef.current) return;
          setLegalMoves(moves);
          if (moves.length === 0) notify('info', 'That piece has no legal moves right now.');
        } catch (err) {
          notify('error', errorMessage(err));
        }
        return;
      }

      // Gentle nudges for the most common 5D mix-ups.
      if (ownPiece && !isHead) {
        notify('info', 'Only the newest board of each timeline can be played.');
      } else if (ownPiece && isHead) {
        notify('info', `That board is waiting for ${snap.turn_color === 'White' ? 'Black' : 'White'}.`);
      }
      clearSelection();
    },
    [bridge, selected, legalMoves, executeMove, clearSelection, notify],
  );

  const submit = useCallback(async () => {
    const snap = snapshotRef.current;
    if (!snap?.can_submit || aiBusyRef.current || !isPlayersTurn(snap)) return;
    autoArmedRef.current = false;
    clearSelection();
    await runAction((b) => b.submitTurn());
  }, [clearSelection, runAction]);

  const undoMove = useCallback(async () => {
    if (aiBusyRef.current || !snapshotRef.current?.can_undo_move) return;
    // Undoing never triggers an automatic submit; the next real move re-arms it.
    autoArmedRef.current = false;
    clearSelection();
    await runAction((b) => b.undoMove());
  }, [clearSelection, runAction]);

  const undoTurn = useCallback(async () => {
    if (aiBusyRef.current || !snapshotRef.current?.can_undo_turn) return;
    autoArmedRef.current = false;
    clearSelection();
    aiBlockedRef.current = null;
    await runAction(async (b) => {
      let next = await b.undoTurn();
      const s = settingsRef.current;
      // Against the AI, rewind to the human's turn rather than handing the move back to the AI.
      if (s.gameMode === 'ai' && next.turn_color !== s.playerColor && next.can_undo_turn) {
        next = await b.undoTurn();
      }
      return next;
    });
  }, [clearSelection, runAction]);

  const resign = useCallback(async () => {
    clearSelection();
    await runAction((b) => b.resign());
  }, [clearSelection, runAction]);

  const newGame = useCallback(
    async (variant: VariantId) => {
      const b = bridge;
      if (!b) return;
      const gen = ++genRef.current;
      autoArmedRef.current = false;
      clearSelection();
      setHint(null);
      setHintLoading(false);
      hintBusyRef.current = false;
      aiBusyRef.current = false;
      setAiThinking(false);
      aiBlockedRef.current = null;
      try {
        const snap = await b.reset(variant);
        if (gen !== genRef.current) return;
        setSnapshot(snap);
        setGameId(gen);
      } catch (err) {
        if (gen === genRef.current) notify('error', errorMessage(err));
      }
    },
    [bridge, clearSelection, notify],
  );

  const runAi = useCallback(async () => {
    const b = bridge;
    const snap = snapshotRef.current;
    if (!b || !snap || snap.status !== 'Ongoing' || aiBusyRef.current || busyRef.current) return;
    const gen = genRef.current;
    aiBusyRef.current = true;
    setAiThinking(true);
    clearSelection();
    setHint(null);
    // Let the "thinking" indicator paint before a main-thread search blocks rendering.
    if (b.backend === 'wasm') await new Promise((r) => setTimeout(r, 60));
    try {
      const next = await b.playAiTurn(settingsRef.current.aiDifficulty);
      if (gen !== genRef.current) return;
      setSnapshot(next);
      const actor = settingsRef.current.gameMode === 'ai' ? 'The AI' : snap.turn_color;
      announceBranches(next.committed_moves.slice(snap.committed_moves.length), next, actor);
    } catch (err) {
      if (isCancelled(err) || gen !== genRef.current) return;
      aiBlockedRef.current = snap;
      notify('error', `The AI couldn’t finish its turn: ${errorMessage(err)}`);
    } finally {
      if (gen === genRef.current) {
        aiBusyRef.current = false;
        setAiThinking(false);
      }
    }
  }, [bridge, clearSelection, announceBranches, notify]);

  const requestHint = useCallback(async (): Promise<Move | null> => {
    const b = bridge;
    const snap = snapshotRef.current;
    if (!b || !snap || snap.status !== 'Ongoing' || aiBusyRef.current || hintBusyRef.current) return null;
    if (!isPlayersTurn(snap)) return null;
    const gen = genRef.current;
    hintBusyRef.current = true;
    setHintLoading(true);
    try {
      const mv = await b.hint(HINT_STRENGTH);
      if (gen !== genRef.current || snapshotRef.current !== snap) return null;
      if (!mv) {
        notify(
          'info',
          snap.can_submit
            ? 'Every required board has a move — submit your turn, or undo to try something else.'
            : 'No hint available here — try undoing a move.',
        );
        return null;
      }
      setHint(mv);
      const seq = ++selectSeqRef.current;
      setSelected(mv.from);
      const moves = await b.legalMovesFor(mv.from);
      if (seq === selectSeqRef.current) setLegalMoves(moves);
      return mv;
    } catch (err) {
      if (!isCancelled(err) && gen === genRef.current) notify('error', errorMessage(err));
      return null;
    } finally {
      hintBusyRef.current = false;
      if (gen === genRef.current) setHintLoading(false);
    }
  }, [bridge, notify]);

  // The AI moves automatically when it's its turn in vs-AI mode.
  useEffect(() => {
    if (!bridge || !snapshot || aiThinking) return;
    if (settings.gameMode !== 'ai' || snapshot.status !== 'Ongoing') return;
    if (snapshot.turn_color === settings.playerColor) return;
    if (aiBlockedRef.current === snapshot) return;
    const timer = setTimeout(() => void runAi(), 280);
    return () => clearTimeout(timer);
  }, [bridge, snapshot, aiThinking, settings.gameMode, settings.playerColor, runAi]);

  // Auto-submit: once a move completes the turn, submit after a short grace period. Selecting a
  // piece during it (to play an optional board) postpones the submit until that move is made;
  // any other change to the position cancels the pending timer and re-evaluates.
  useEffect(() => {
    const ready =
      settings.autoSubmit &&
      !!snapshot &&
      snapshot.status === 'Ongoing' &&
      snapshot.can_submit &&
      snapshot.staged_moves.length > 0 &&
      !selected &&
      !aiThinking &&
      autoArmedRef.current &&
      isPlayersTurn(snapshot);
    setAutoSubmitPending(ready);
    if (!ready) return;
    const timer = setTimeout(() => {
      setAutoSubmitPending(false);
      void submit();
    }, AUTO_SUBMIT_DELAY_MS);
    return () => clearTimeout(timer);
  }, [settings.autoSubmit, snapshot, selected, aiThinking, submit]);

  return {
    bridge,
    snapshot,
    loadError,
    gameId,
    selected,
    legalMoves,
    aiThinking,
    hint,
    hintLoading,
    autoSubmitPending,
    clickSquare,
    clearSelection,
    clearHint,
    submit,
    undoMove,
    undoTurn,
    resign,
    newGame,
    runAi,
    requestHint,
  };
}
