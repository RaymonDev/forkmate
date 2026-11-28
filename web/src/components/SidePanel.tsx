import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  CircleDot,
  Copy,
  CornerUpLeft,
  Flag,
  GraduationCap,
  History,
  Lightbulb,
  Loader2,
  RotateCcw,
  ScrollText,
  Sparkles,
} from 'lucide-react';
import type { EngineBackend } from '../engine/bridge';
import { gameResult, type Color, type EngineSnapshot, type GameMode, type MoveRecord } from '../engine/types';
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
  backend: EngineBackend;
  gameMode: GameMode;
  playerColor: Color;
  aiThinking: boolean;
  hintLoading: boolean;
  autoSubmitSingle: boolean;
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
  'tauri-native': 'Rust · native',
  'wasm-worker': 'Rust · WASM worker',
  wasm: 'Rust · WASM',
};

export function SidePanel(props: Props) {
  const {
    snapshot,
    backend,
    gameMode,
    playerColor,
    aiThinking,
    hintLoading,
    autoSubmitSingle,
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
  const [tab, setTab] = useState<'moves' | 'guide'>('moves');

  const result = gameResult(snapshot.status);
  const ongoing = result.kind === 'ongoing';
  const isAiTurn = gameMode === 'ai' && snapshot.turn_color !== playerColor;
  const myTurn = ongoing && !isAiTurn && !aiThinking;

  const activeTimelineCount = snapshot.timelines.filter(
    (t) => t.id >= snapshot.active_min_l && t.id <= snapshot.active_max_l,
  ).length;

  let title: string;
  if (!ongoing) title = 'Game over';
  else if (aiThinking) title = 'AI is thinking…';
  else if (gameMode === 'ai') title = isAiTurn ? 'AI to move' : 'Your move';
  else title = `${snapshot.turn_color} to move`;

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
      <section className="sidebar-section turn-card" data-tour="turn-card">
        <div className="turn-header">
          <div className="turn-indicator">
            {aiThinking ? (
              <Loader2 size={14} className="spin" />
            ) : (
              <span className={`turn-dot ${snapshot.turn_color.toLowerCase()}`} />
            )}
            <span>{title}</span>
          </div>
          <span className="turn-number" title="Player turns played so far">
            Turn {Math.ceil(snapshot.turn_number / 2)}
          </span>
        </div>

        <div className="turn-meta">
          <Stat
            label="Present"
            value={`T${Math.floor(snapshot.present_ply / 2) + snapshot.turn_display_offset}`}
            title="The earliest moment any active timeline has reached"
          />
          <Stat
            label="Timelines"
            value={`${activeTimelineCount}/${snapshot.timelines.length}`}
            title="Active / total timelines"
          />
          <Stat label="Moves" value={String(snapshot.staged_moves.length)} title="Moves staged this turn" />
        </div>

        {myTurn && <BoardChecklist snapshot={snapshot} onFocusBoard={onFocusBoard} />}

        <StatusBanner snapshot={snapshot} myTurn={myTurn} />

        <div className="action-stack">
          <button
            className="btn btn-primary submit-btn"
            disabled={!snapshot.can_submit || !myTurn}
            onClick={onSubmitTurn}
            data-tour="submit"
          >
            <Check size={16} /> Submit turn <kbd className="kbd-inline">Enter</kbd>
          </button>

          <div className="action-row" data-tour="undo">
            <button
              className="btn"
              disabled={!snapshot.can_undo_move || aiThinking}
              onClick={onUndoMove}
              title="Take back the last staged move (Z)"
            >
              <CornerUpLeft size={14} /> Undo move
            </button>
            <button
              className="btn"
              disabled={!snapshot.can_undo_turn || aiThinking}
              onClick={onUndoTurn}
              title="Rewind the whole turn (Shift+Z)"
            >
              <RotateCcw size={14} /> Undo turn
            </button>
          </div>

          <div className="action-row">
            <button
              className="btn"
              disabled={!myTurn || hintLoading}
              onClick={onHint}
              title="Ask the engine for a good move (H)"
              data-tour="hint"
            >
              {hintLoading ? <Loader2 size={14} className="spin" /> : <Lightbulb size={14} />} Hint
            </button>
            <button
              className="btn btn-quiet-danger"
              disabled={!myTurn}
              onClick={onResign}
              title="Resign this game"
            >
              <Flag size={14} /> Resign
            </button>
          </div>

          {onTriggerAiMove && ongoing && (
            <button className="btn btn-accent" disabled={aiThinking} onClick={onTriggerAiMove}>
              <Sparkles size={14} /> Let the AI play this turn
            </button>
          )}
        </div>

        <label className="toggle-row" title="Submit automatically when only one board exists and it has been played">
          <span>Auto-submit single-board turns</span>
          <input
            type="checkbox"
            className="switch"
            checked={autoSubmitSingle}
            onChange={(e) => onAutoSubmitChange(e.target.checked)}
          />
        </label>
      </section>

      <div className="sidebar-tabs" role="tablist">
        <button
          role="tab"
          aria-selected={tab === 'moves'}
          className={`sidebar-tab ${tab === 'moves' ? 'active' : ''}`}
          onClick={() => setTab('moves')}
        >
          <History size={13} /> Moves
          <span className="tab-count">{snapshot.committed_moves.length + snapshot.staged_moves.length}</span>
        </button>
        <button
          role="tab"
          aria-selected={tab === 'guide'}
          className={`sidebar-tab ${tab === 'guide' ? 'active' : ''}`}
          onClick={() => setTab('guide')}
        >
          <ScrollText size={13} /> Rules
        </button>
      </div>

      <div className="sidebar-scroll">
        {tab === 'moves' ? (
          <MoveList snapshot={snapshot} onFocusBoard={onFocusBoard} onCopy={copyNotation} />
        ) : (
          <RulesGuide onOpenTutorial={onOpenTutorial} />
        )}
      </div>

      <div className="footer-badge">
        <span title="Where the rules engine is running">Engine: {BACKEND_LABEL[backend]}</span>
        {backend === 'tauri-native' ? (
          <span>MIT licensed</span>
        ) : (
          <a href="https://github.com/RaymonDev/forkmate" target="_blank" rel="noreferrer">
            Source on GitHub
          </a>
        )}
      </div>
    </aside>
  );
}

function Stat({ label, value, title }: { label: string; value: string; title: string }) {
  return (
    <div className="stat-box" title={title}>
      <span className="stat-label">{label}</span>
      <span className="stat-value">{value}</span>
    </div>
  );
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
  if (remaining.length === 0 && played.length === 0) return null;

  return (
    <div className="board-checklist">
      <div className="checklist-title">
        {remaining.length > 0
          ? `Boards to play · ${remaining.length} left`
          : 'All required boards played'}
      </div>
      <div className="chip-row">
        {played.map(([l, ply]) => (
          <button key={`p${l}`} className="board-chip done" onClick={() => onFocusBoard(l, ply)} title="Played — click to view">
            <Check size={11} /> {timelineLabel(l)}
          </button>
        ))}
        {remaining.map((l) => (
          <button
            key={`r${l}`}
            className="board-chip todo"
            onClick={() => onFocusBoard(l, snapshot.present_ply)}
            title="Needs a move — click to jump there"
          >
            <CircleDot size={11} /> {timelineLabel(l)}
          </button>
        ))}
      </div>
    </div>
  );
}

function StatusBanner({ snapshot, myTurn }: { snapshot: EngineSnapshot; myTurn: boolean }) {
  const result = gameResult(snapshot.status);
  if (result.kind === 'checkmate') {
    return <div className="status-banner win">Checkmate — {result.winner} wins across the multiverse.</div>;
  }
  if (result.kind === 'resigned') {
    return <div className="status-banner win">{result.winner} wins by resignation.</div>;
  }
  if (result.kind === 'stalemate') {
    return <div className="status-banner">Stalemate — the game is drawn.</div>;
  }
  if (!myTurn) return null;

  const checks = snapshot.check_rays.length;
  if (checks > 0) {
    return (
      <div className="status-banner check" role="alert">
        <strong>Check!</strong>{' '}
        {checks === 1
          ? 'Your King is under attack — the red arrow shows from where.'
          : `Your Kings are under attack from ${checks} places — follow the red arrows.`}{' '}
        You can’t submit until every threat is gone. Escaping through time is allowed.
      </div>
    );
  }
  if (snapshot.can_submit) {
    return <div className="status-banner ready">All set — submit your turn when you’re happy with it.</div>;
  }
  const reason = friendlyBlockReason(snapshot);
  return reason ? <div className="status-banner">{reason}</div> : null;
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
        <p>No moves yet.</p>
        <p>
          Click one of your pieces on a glowing board to see where it can go — across space, back in time,
          and onto other timelines.
        </p>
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
          <span className="muted">Click a move to view its board</span>
          <button className="btn btn-xs" onClick={onCopy} title="Copy the game in 5DPGN-style notation">
            <Copy size={12} /> Copy PGN
          </button>
        </div>
      )}
      <ol className="move-list">
        {groups.map((g) => (
          <li key={g.number} className="move-row">
            <span className="move-num">{g.number}.</span>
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
          <div className="checklist-title">This turn (not submitted)</div>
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
        <span className="move-tag branch">→ {timelineLabel(rec.created_timeline)}</span>
      )}
      {!rec.is_branching && jump && <span className="move-tag jump">jump</span>}
    </button>
  );
}

function RulesGuide({ onOpenTutorial }: { onOpenTutorial: () => void }) {
  return (
    <div className="guide-list">
      <button className="btn btn-accent guide-tour-btn" onClick={onOpenTutorial}>
        <GraduationCap size={14} /> Replay the interactive tour
      </button>
      <div className="guide-card">
        <h4>Boards, time and timelines</h4>
        Every board is one moment of one timeline. Time runs left → right (each column is one player’s
        turn); parallel timelines are stacked vertically and labelled <code>0L</code>, <code>+1L</code>,{' '}
        <code>−1L</code>…
      </div>
      <div className="guide-card">
        <h4>The Present &amp; your turn</h4>
        The gold column is <strong>The Present</strong>: the earliest moment any active timeline has reached.
        You must move on every board marked <strong>YOUR MOVE</strong>; boards marked{' '}
        <strong>OPTIONAL</strong> are ahead of The Present and can be played if you like. Then submit.
      </div>
      <div className="guide-card">
        <h4>Time travel &amp; branching</h4>
        Moving a piece onto a past board (<code>&gt;&gt;</code>) forks a brand-new timeline from that moment
        and can pull The Present back. Moving onto the latest board of another timeline (<code>&gt;</code>)
        advances both timelines without branching.
      </div>
      <div className="guide-card">
        <h4>Active timelines</h4>
        A player may only have one more active timeline than their opponent. Extra branches are shown as{' '}
        <strong>Inactive</strong> and don’t count toward The Present until the opponent branches too.
      </div>
      <div className="guide-card">
        <h4>4D piece movement</h4>
        Pieces move along four axes: file, rank, time and timeline.
        <br />
        <strong>Rook</strong> 1 axis · <strong>Bishop</strong> 2 axes equally · <strong>Knight</strong> 2
        along one axis + 1 along another · <strong>Queen/King</strong> any number of axes (King 1 step) ·{' '}
        <strong>Pawn</strong> forward on the board or toward the enemy’s timelines, capturing diagonally.
        <br />
        Fairy pieces: <strong>Unicorn</strong> 3 axes, <strong>Dragon</strong> 4 axes,{' '}
        <strong>Princess</strong> Rook + Bishop, <strong>Brawn</strong> a pawn with extra diagonal captures.
      </div>
      <div className="guide-card">
        <h4>Check &amp; checkmate</h4>
        A King is in check if an enemy piece could capture it on any board — including in the past or on
        another timeline. Red arrows show every threat. If every possible turn leaves a King capturable, it’s
        checkmate.
      </div>
    </div>
  );
}
