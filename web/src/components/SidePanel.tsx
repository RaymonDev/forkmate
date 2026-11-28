import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleDot,
  Copy,
  CornerUpLeft,
  Crown,
  Flag,
  GraduationCap,
  Lightbulb,
  Loader2,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import type { EngineBackend } from '../engine/bridge';
import {
  AI_LEVELS,
  gameResult,
  type Color,
  type EngineSnapshot,
  type MoveRecord,
} from '../engine/types';
import type { GameSettings } from '../hooks/useGame';
import {
  exportGameText,
  friendlyBlockReason,
  groupMovesByTurn,
  isJump,
  resultBoard,
  timelineLabel,
} from '../lib/format';

interface Props {
  snapshot: EngineSnapshot;
  settings: GameSettings;
  backend: EngineBackend;
  aiThinking: boolean;
  hintLoading: boolean;
  autoSubmitPending: boolean;
  onAutoSubmitChange: (v: boolean) => void;
  onSubmitTurn: () => void;
  onUndoMove: () => void;
  onUndoTurn: () => void;
  onHint: () => void;
  onResign: () => void;
  onTriggerAiMove?: () => void;
  onFocusBoard: (l: number, ply: number) => void;
  onOpenTutorial: () => void;
  onCopied: (ok: boolean) => void;
}

const BACKEND_LABEL: Record<EngineBackend, string> = {
  'tauri-native': 'Native engine',
  'wasm-worker': 'WebAssembly engine',
  wasm: 'WebAssembly engine',
};

export function SidePanel(props: Props) {
  const {
    snapshot,
    settings,
    backend,
    aiThinking,
    hintLoading,
    autoSubmitPending,
    onAutoSubmitChange,
    onSubmitTurn,
    onUndoMove,
    onUndoTurn,
    onHint,
    onResign,
    onTriggerAiMove,
    onFocusBoard,
    onOpenTutorial,
    onCopied,
  } = props;
  const [tab, setTab] = useState<'moves' | 'rules'>('moves');

  const result = gameResult(snapshot.status);
  const ongoing = result.kind === 'ongoing';
  const vsAi = settings.gameMode === 'ai';
  const isAiTurn = vsAi && snapshot.turn_color !== settings.playerColor;
  const myTurn = ongoing && !isAiTurn && !aiThinking;
  const level = AI_LEVELS.find((l) => l.id === settings.aiDifficulty)?.name;
  const activeCount = snapshot.timelines.filter(
    (t) => t.id >= snapshot.active_min_l && t.id <= snapshot.active_max_l,
  ).length;

  const playerName = (c: Color) => {
    if (!vsAi) return c;
    return c === settings.playerColor ? 'You' : `Computer · ${level}`;
  };
  const winner = result.kind === 'checkmate' || result.kind === 'resigned' ? result.winner : null;

  const copyNotation = async () => {
    try {
      await navigator.clipboard.writeText(exportGameText(snapshot));
      onCopied(true);
    } catch {
      onCopied(false);
    }
  };

  return (
    <aside className="sidebar" aria-label="Game panel">
      <section className="panel" data-tour="turn-card">
        <div className="players">
          {(['White', 'Black'] as Color[]).map((c) => {
            const toMove = ongoing && snapshot.turn_color === c;
            return (
              <div key={c} className={`player ${toMove ? 'to-move' : ''}`}>
                <span className={`piece-dot ${c.toLowerCase()}`} />
                <span className="player-name">{playerName(c)}</span>
                {vsAi && c === settings.playerColor && <span className="player-side">{c}</span>}
                <span className="player-state">
                  {toMove && aiThinking && (
                    <>
                      <Loader2 size={13} className="spin" /> thinking
                    </>
                  )}
                  {toMove && !aiThinking && 'to move'}
                  {winner === c && (
                    <>
                      <Crown size={13} /> winner
                    </>
                  )}
                </span>
              </div>
            );
          })}
        </div>

        <div className="game-meta">
          <span>Turn {Math.ceil(snapshot.turn_number / 2)}</span>
          <span>Present T{Math.floor(snapshot.present_ply / 2) + snapshot.turn_display_offset}</span>
          <span>
            {snapshot.timelines.length} timeline{snapshot.timelines.length === 1 ? '' : 's'}
            {activeCount < snapshot.timelines.length ? ` (${activeCount} active)` : ''}
          </span>
        </div>

        <StatusMessage snapshot={snapshot} myTurn={myTurn} aiThinking={aiThinking} isAiTurn={isAiTurn} />

        {myTurn && <BoardChecklist snapshot={snapshot} onFocusBoard={onFocusBoard} />}

        <button
          className="btn btn-primary btn-lg"
          disabled={!snapshot.can_submit || !myTurn}
          onClick={onSubmitTurn}
          data-tour="submit"
        >
          {autoSubmitPending ? (
            <>
              <Loader2 size={17} className="spin" /> Submitting…
            </>
          ) : (
            <>
              <Check size={17} /> Submit turn <kbd className="kbd-on-accent">Enter</kbd>
            </>
          )}
        </button>

        <div className="action-grid" data-tour="undo">
          <button
            className="btn"
            disabled={!snapshot.can_undo_move || aiThinking}
            onClick={onUndoMove}
            title="Take back the last move (Z)"
          >
            <CornerUpLeft size={15} /> Undo move
          </button>
          <button
            className="btn"
            disabled={!snapshot.can_undo_turn || aiThinking}
            onClick={onUndoTurn}
            title="Rewind the whole turn (Shift+Z)"
          >
            <RotateCcw size={15} /> Undo turn
          </button>
          <button
            className="btn"
            disabled={!myTurn || hintLoading}
            onClick={onHint}
            title="Suggest a move (H)"
            data-tour="hint"
          >
            {hintLoading ? <Loader2 size={15} className="spin" /> : <Lightbulb size={15} />} Hint
          </button>
        </div>

        {onTriggerAiMove && ongoing && (
          <button className="btn btn-soft" disabled={aiThinking} onClick={onTriggerAiMove}>
            <Sparkles size={15} /> Let the computer play this turn
          </button>
        )}

        <div className="panel-foot">
          <label
            className="toggle"
            title="Submit your turn automatically once every required board has a move"
          >
            <input
              type="checkbox"
              className="switch"
              checked={settings.autoSubmit}
              onChange={(e) => onAutoSubmitChange(e.target.checked)}
              data-testid="auto-submit"
            />
            Submit automatically
          </label>
          <button className="btn btn-text danger" disabled={!myTurn} onClick={onResign}>
            <Flag size={14} /> Resign
          </button>
        </div>
      </section>

      <div className="tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'moves'}
          className={tab === 'moves' ? 'active' : ''}
          onClick={() => setTab('moves')}
        >
          Moves <span className="tab-count">{snapshot.committed_moves.length + snapshot.staged_moves.length}</span>
        </button>
        <button
          role="tab"
          aria-selected={tab === 'rules'}
          className={tab === 'rules' ? 'active' : ''}
          onClick={() => setTab('rules')}
        >
          Rules
        </button>
      </div>

      <div className="sidebar-scroll">
        {tab === 'moves' ? (
          <MoveList snapshot={snapshot} onFocusBoard={onFocusBoard} onCopy={copyNotation} />
        ) : (
          <RulesGuide onOpenTutorial={onOpenTutorial} />
        )}
      </div>

      <div className="sidebar-foot">
        <span title="Where the rules engine runs">{BACKEND_LABEL[backend]}</span>
        <span>MIT licensed</span>
      </div>
    </aside>
  );
}

function StatusMessage({
  snapshot,
  myTurn,
  aiThinking,
  isAiTurn,
}: {
  snapshot: EngineSnapshot;
  myTurn: boolean;
  aiThinking: boolean;
  isAiTurn: boolean;
}) {
  const result = gameResult(snapshot.status);
  if (result.kind === 'checkmate') {
    return <div className="notice success">Checkmate. {result.winner} wins across the multiverse.</div>;
  }
  if (result.kind === 'resigned') {
    return <div className="notice success">{result.winner} wins by resignation.</div>;
  }
  if (result.kind === 'stalemate') {
    return <div className="notice">Stalemate. The game is drawn.</div>;
  }
  if (aiThinking || isAiTurn) {
    return <div className="notice">The computer is choosing its moves…</div>;
  }
  if (!myTurn) return null;

  const checks = snapshot.check_rays.length;
  if (checks > 0) {
    return (
      <div className="notice danger" role="alert">
        <strong>Check.</strong>{' '}
        {checks === 1
          ? 'Your King is under attack; the red arrow shows from where.'
          : `Your Kings are attacked from ${checks} places; follow the red arrows.`}{' '}
        Remove every threat before submitting. Escaping through time is allowed.
      </div>
    );
  }
  if (snapshot.can_submit) {
    return <div className="notice success">All set. Submit your turn when you’re happy with it.</div>;
  }
  const reason = friendlyBlockReason(snapshot);
  return reason ? <div className="notice">{reason}</div> : null;
}

/** Per-board progress for the current turn: what is still required and what was played. */
function BoardChecklist({
  snapshot,
  onFocusBoard,
}: {
  snapshot: EngineSnapshot;
  onFocusBoard: (l: number, ply: number) => void;
}) {
  const played = useMemo(() => {
    const seen = new Map<number, number>();
    for (const rec of snapshot.staged_moves) seen.set(rec.mv.from.l, rec.mv.from.t + 1);
    return [...seen.entries()].sort((a, b) => a[0] - b[0]);
  }, [snapshot.staged_moves]);

  const remaining = snapshot.required_timelines;
  // With a single timeline there's nothing to point out.
  if (remaining.length + played.length === 0 || (snapshot.timelines.length === 1 && played.length === 0)) {
    return null;
  }

  return (
    <div className="checklist">
      <span className="checklist-title">Boards this turn</span>
      <div className="chip-row">
        {played.map(([l, ply]) => (
          <button key={`p${l}`} className="board-chip done" onClick={() => onFocusBoard(l, ply)} title="Played. Click to view">
            <Check size={11} /> {timelineLabel(l)}
          </button>
        ))}
        {remaining.map((l) => (
          <button
            key={`r${l}`}
            className="board-chip todo"
            onClick={() => onFocusBoard(l, snapshot.present_ply)}
            title="Needs a move. Click to jump there"
          >
            <CircleDot size={11} /> {timelineLabel(l)}
          </button>
        ))}
      </div>
    </div>
  );
}

function MoveList({
  snapshot,
  onFocusBoard,
  onCopy,
}: {
  snapshot: EngineSnapshot;
  onFocusBoard: (l: number, ply: number) => void;
  onCopy: () => void;
}) {
  const groups = useMemo(() => groupMovesByTurn(snapshot.committed_moves), [snapshot.committed_moves]);
  const endRef = useRef<HTMLDivElement | null>(null);
  const total = snapshot.committed_moves.length + snapshot.staged_moves.length;

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: 'nearest' });
  }, [total]);

  if (total === 0) {
    return (
      <div className="empty-state">
        Click one of your pieces on a highlighted board to see where it can go: across the board, back in
        time, and onto other timelines.
      </div>
    );
  }

  const focus = (rec: MoveRecord) => {
    const b = resultBoard(rec);
    onFocusBoard(b.l, b.ply);
  };

  return (
    <>
      {snapshot.committed_moves.length > 0 && (
        <div className="move-toolbar">
          <span>Click a move to view its board</span>
          <button className="btn btn-text" onClick={onCopy} title="Copy the game as text">
            <Copy size={13} /> Copy
          </button>
        </div>
      )}
      <ol className="move-list">
        {groups.map((g) => (
          <li key={g.number} className="move-row">
            <span className="move-num">{g.number}</span>
            <div className="move-cell">
              {g.white.map((rec, i) => (
                <MoveChip key={i} rec={rec} onClick={() => focus(rec)} />
              ))}
            </div>
            <div className="move-cell">
              {g.black.map((rec, i) => (
                <MoveChip key={i} rec={rec} onClick={() => focus(rec)} />
              ))}
            </div>
          </li>
        ))}
      </ol>
      {snapshot.staged_moves.length > 0 && (
        <div className="staged-block">
          <span className="checklist-title">This turn, not yet submitted</span>
          {snapshot.staged_moves.map((rec, i) => (
            <MoveChip key={i} rec={rec} staged onClick={() => focus(rec)} />
          ))}
        </div>
      )}
      <div ref={endRef} />
    </>
  );
}

function MoveChip({ rec, staged, onClick }: { rec: MoveRecord; staged?: boolean; onClick: () => void }) {
  const jump = isJump(rec);
  const kind = rec.is_branching ? 'branch' : jump ? 'jump' : '';
  return (
    <button className={`move-chip ${kind} ${staged ? 'staged' : ''}`} onClick={onClick} title={rec.notation}>
      <span className="move-notation">{rec.notation}</span>
      {rec.is_branching && rec.created_timeline !== null && (
        <span className="move-tag branch">{timelineLabel(rec.created_timeline)}</span>
      )}
      {!rec.is_branching && jump && <span className="move-tag jump">jump</span>}
    </button>
  );
}

function RulesGuide({ onOpenTutorial }: { onOpenTutorial: () => void }) {
  return (
    <div className="rules">
      <button className="btn btn-soft" onClick={onOpenTutorial}>
        <GraduationCap size={15} /> Replay the guided tour
      </button>
      <section>
        <h4>Boards, time and timelines</h4>
        <p>
          Every board is one moment of one timeline. Time runs left to right, one column per player’s turn.
          Parallel timelines stack vertically and are labelled <code>0L</code>, <code>+1L</code>,{' '}
          <code>−1L</code>, and so on.
        </p>
      </section>
      <section>
        <h4>The Present and your turn</h4>
        <p>
          The amber column is <strong>The Present</strong>: the earliest moment any active timeline has
          reached. Move on every board marked <strong>YOUR MOVE</strong>, then submit. Boards marked{' '}
          <strong>OPTIONAL</strong> are ahead of The Present; you may play them too.
        </p>
      </section>
      <section>
        <h4>Time travel</h4>
        <p>
          Moving onto a past board creates a new timeline from that moment, and can pull The Present back.
          Moving onto the newest board of another timeline advances both without branching.
        </p>
      </section>
      <section>
        <h4>Active timelines</h4>
        <p>
          You can have at most one more active timeline than your opponent has created. Extra branches are{' '}
          <strong>inactive</strong>: they don’t hold back The Present until your opponent branches too.
        </p>
      </section>
      <section>
        <h4>How pieces move</h4>
        <p>
          Pieces move along four axes: file, rank, time and timeline. <strong>Rook</strong>: one axis.{' '}
          <strong>Bishop</strong>: two axes equally. <strong>Knight</strong>: two along one axis and one along
          another. <strong>Queen</strong> and <strong>King</strong>: any number of axes (the King one step).{' '}
          <strong>Pawn</strong>: forward on the board or toward the enemy’s timelines, capturing diagonally;
          it always promotes to a Queen.
        </p>
        <p>
          Fairy pieces: <strong>Unicorn</strong> three axes, <strong>Dragon</strong> four axes,{' '}
          <strong>Princess</strong> one or two axes, <strong>Brawn</strong> a pawn with extra captures.
        </p>
      </section>
      <section>
        <h4>Check and checkmate</h4>
        <p>
          A King is in check if an enemy piece could capture it on any board, in the past or on another
          timeline. If every possible turn leaves a King capturable, it’s checkmate; if you have no legal
          turn but aren’t in check, it’s a draw.
        </p>
      </section>
    </div>
  );
}
