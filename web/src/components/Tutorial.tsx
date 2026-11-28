import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight, GraduationCap, X } from 'lucide-react';

interface TutorialStep {
  title: string;
  body: ReactNode;
  /** `data-tour` value of the element to spotlight; omitted for centred steps. */
  target?: string;
  illustration?: ReactNode;
}

const STEPS: TutorialStep[] = [
  {
    title: 'Welcome to Forkmate',
    body: (
      <>
        This is chess with two extra dimensions: <strong>time</strong> and <strong>parallel
        timelines</strong>. This short tour covers everything you need for your first game.
      </>
    ),
    illustration: <TimelineSketch />,
  },
  {
    title: 'The multiverse',
    target: 'canvas',
    body: (
      <>
        Each board is one moment of one timeline. Time flows <strong>left to right</strong>; parallel
        timelines stack top to bottom. Drag to pan, scroll or pinch to zoom, and press <kbd>F</kbd> to fit
        everything on screen.
      </>
    ),
  },
  {
    title: 'The Present',
    target: 'present',
    body: (
      <>
        The amber column is <strong>The Present</strong>: the earliest moment any active timeline has
        reached. Boards tagged <span className="tag-inline accent">YOUR MOVE</span> need a move from you this
        turn; <span className="tag-inline">OPTIONAL</span> boards are ahead of it. This button (or{' '}
        <kbd>C</kbd>) brings you back to The Present.
      </>
    ),
  },
  {
    title: 'Moving pieces',
    body: (
      <>
        Click one of your pieces. <span className="dot-inline move" /> Dots are ordinary moves on the same
        board. <span className="dot-inline jump" /> Teal squares are <strong>4D moves</strong>: back in time
        or onto another timeline. Hover one to preview the jump.
      </>
    ),
    illustration: <MovesSketch />,
  },
  {
    title: 'Time travel creates timelines',
    body: (
      <>
        Landing on a <strong>past</strong> board forks a new timeline (brown line) from that moment. It can
        pull The Present back in time, giving your opponent new boards to answer.
      </>
    ),
    illustration: <TimelineSketch highlightBranch />,
  },
  {
    title: 'Check works across time',
    body: (
      <>
        A King is in check if an enemy piece could capture it on <strong>any</strong> board, in the past or on
        another timeline. <span className="dot-inline danger" /> Red arrows show every threat, and you can’t
        submit until they’re gone. Escaping by time travel is allowed!
      </>
    ),
    illustration: <CheckSketch />,
  },
  {
    title: 'Submit your turn',
    target: 'submit',
    body: (
      <>
        Once every required board has a move, press <strong>Submit</strong> (or <kbd>Enter</kbd>). Changed your
        mind? <kbd>Z</kbd> undoes one move; <strong>Undo turn</strong> rewinds the whole turn.
      </>
    ),
  },
  {
    title: 'Stuck? Ask for a hint',
    target: 'hint',
    body: (
      <>
        <strong>Hint</strong> (<kbd>H</kbd>) asks the engine for a good move and highlights it in green. The{' '}
        <strong>Rules</strong> tab below is a full reference whenever you need it.
      </>
    ),
  },
  {
    title: 'You’re ready',
    target: 'setup',
    body: (
      <>
        Start a new game here to pick a variant and an opponent. New to 5D? <strong>Miniature 5×5</strong>{' '}
        against the <strong>Casual</strong> computer is the gentlest start. Replay this tour any time with the{' '}
        <GraduationCap size={13} className="inline-icon" /> button.
      </>
    ),
  },
];

interface Props {
  onClose: () => void;
  /** Starts a 5×5 game against the Casual AI. */
  onPractice: () => void;
}

interface Placement {
  left: number;
  top: number;
}

const MARGIN = 12;
const GAP = 14;

function placeCard(target: DOMRect | null, cw: number, ch: number, vw: number, vh: number): Placement {
  const clampX = (x: number) => Math.max(MARGIN, Math.min(vw - cw - MARGIN, x));
  const clampY = (y: number) => Math.max(MARGIN, Math.min(vh - ch - MARGIN, y));
  if (vw < 640) return { left: MARGIN, top: vh - ch - MARGIN };
  if (!target) return { left: (vw - cw) / 2, top: clampY((vh - ch) / 2) };

  const cx = target.left + target.width / 2 - cw / 2;
  const cy = target.top + target.height / 2 - ch / 2;
  const below = { left: clampX(cx), top: target.bottom + GAP };
  const above = { left: clampX(cx), top: target.top - GAP - ch };
  const leftOf = { left: target.left - GAP - cw, top: clampY(cy) };
  const rightOf = { left: target.right + GAP, top: clampY(cy) };
  const fits = {
    below: below.top + ch <= vh - MARGIN,
    above: above.top >= MARGIN,
    leftOf: leftOf.left >= MARGIN,
    rightOf: rightOf.left + cw <= vw - MARGIN,
  };
  // Elements on the right (the side panel) read best with the card beside them.
  const order: (keyof typeof fits)[] =
    target.left + target.width / 2 > vw * 0.6
      ? ['leftOf', 'below', 'above', 'rightOf']
      : ['below', 'rightOf', 'leftOf', 'above'];
  const options = { below, above, leftOf, rightOf };
  for (const side of order) if (fits[side]) return options[side];
  // The target is huge (e.g. the board canvas): float inside it, near the bottom.
  return { left: clampX(cx), top: clampY(target.bottom - ch - 72) };
}

export function Tutorial({ onClose, onPractice }: Props) {
  const [index, setIndex] = useState(0);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const [pos, setPos] = useState<Placement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);
  const step = STEPS[index];
  const isLast = index === STEPS.length - 1;

  const measure = useCallback(() => {
    const el = step.target
      ? document.querySelector<HTMLElement>(`[data-tour="${step.target}"]`)
      : null;
    let r = el?.getBoundingClientRect() ?? null;
    if (el && r && (r.bottom < 0 || r.top > window.innerHeight)) {
      el.scrollIntoView({ block: 'nearest' });
      r = el.getBoundingClientRect();
    }
    setRect(r && r.width > 0 && r.height > 0 ? r : null);
  }, [step.target]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [measure]);

  useLayoutEffect(() => {
    const card = cardRef.current;
    if (!card) return;
    setPos(placeCard(rect, card.offsetWidth, card.offsetHeight, window.innerWidth, window.innerHeight));
  }, [rect, index]);

  const next = useCallback(() => {
    if (isLast) onClose();
    else setIndex((i) => i + 1);
  }, [isLast, onClose]);
  const back = useCallback(() => setIndex((i) => Math.max(0, i - 1)), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      // Enter is left to the focused button (the primary action is focused on every step).
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') next();
      else if (e.key === 'ArrowLeft') back();
      else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [next, back, onClose]);

  useEffect(() => {
    cardRef.current?.querySelector<HTMLElement>('[data-primary]')?.focus();
  }, [index]);

  const pad = 6;
  return (
    <div className="tour-root" role="dialog" aria-modal="true" aria-label="Forkmate tutorial">
      {rect ? (
        <div
          className="tour-spotlight"
          style={{
            left: rect.left - pad,
            top: rect.top - pad,
            width: rect.width + pad * 2,
            height: rect.height + pad * 2,
          }}
        />
      ) : (
        <div className="tour-dim" />
      )}

      <div
        ref={cardRef}
        className="tour-card"
        style={pos ? { left: pos.left, top: pos.top } : { visibility: 'hidden' }}
      >
        <button className="tour-close" onClick={onClose} aria-label="Close tutorial">
          <X size={16} />
        </button>
        <div className="tour-step-count">
          Step {index + 1} of {STEPS.length}
        </div>
        <h3>{step.title}</h3>
        {step.illustration && <div className="tour-illustration">{step.illustration}</div>}
        <p>{step.body}</p>

        <div className="tour-progress" aria-hidden="true">
          {STEPS.map((_, i) => (
            <span key={i} className={i === index ? 'active' : i < index ? 'done' : ''} />
          ))}
        </div>

        <div className="tour-actions">
          {index === 0 ? (
            <button className="btn btn-text" onClick={onClose}>
              Skip tour
            </button>
          ) : (
            <button className="btn btn-text" onClick={back}>
              <ChevronLeft size={15} /> Back
            </button>
          )}
          <div className="tour-actions-right">
            {isLast && (
              <button className="btn" onClick={onPractice}>
                Practice 5×5 vs computer
              </button>
            )}
            <button className="btn btn-primary" onClick={next} data-primary>
              {index === 0 ? 'Start tour' : isLast ? 'Let’s play' : 'Next'}
              {!isLast && <ChevronRight size={15} />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- Small inline illustrations (coloured via CSS classes, so they follow the theme) ---------- */

function MiniBoard({ x, y, size = 34, dim = false }: { x: number; y: number; size?: number; dim?: boolean }) {
  const h = size / 2;
  return (
    <g opacity={dim ? 0.55 : 1}>
      <rect x={x} y={y} width={size} height={size} className="sk-light" rx="2" />
      <rect x={x + h} y={y} width={h} height={h} className="sk-dark" />
      <rect x={x} y={y + h} width={h} height={h} className="sk-dark" />
    </g>
  );
}

function TimelineSketch({ highlightBranch = false }: { highlightBranch?: boolean }) {
  const cols = [44, 96, 148, 200];
  return (
    <svg viewBox="0 0 260 118" width="100%" height="118" role="img" aria-label="Boards along two timelines">
      <rect x="192" y="6" width="50" height="104" rx="6" className="sk-present" />
      <text x="217" y="17" textAnchor="middle" fontSize="7.5" fontWeight="700" className="sk-present-text">
        PRESENT
      </text>
      <text x="18" y="43" textAnchor="middle" fontSize="9" fontWeight="700" className="sk-label">
        0L
      </text>
      <text x="18" y="95" textAnchor="middle" fontSize="9" fontWeight="700" className="sk-label">
        +1L
      </text>
      {cols.slice(0, 3).map((x, i) => (
        <line key={i} x1={x + 34} y1="40" x2={cols[i + 1]} y2="40" className="sk-link" />
      ))}
      {cols.map((x, i) => (
        <MiniBoard key={x} x={x} y={23} dim={i < 3} />
      ))}
      <path
        d={`M ${cols[1] + 34} 40 C 140 40, 128 92, ${cols[2]} 92`}
        className={`sk-branch ${highlightBranch ? 'strong' : ''}`}
      />
      <line x1={cols[2] + 34} y1="92" x2={cols[3]} y2="92" className="sk-link" />
      <MiniBoard x={cols[2]} y={75} dim />
      <MiniBoard x={cols[3]} y={75} />
      <text x="130" y="115" textAnchor="middle" fontSize="8" className="sk-muted">
        time →
      </text>
    </svg>
  );
}

function MovesSketch() {
  return (
    <svg viewBox="0 0 260 100" width="100%" height="100" role="img" aria-label="Normal and 4D moves">
      <defs>
        <marker id="sk-arrow-accent" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="sk-accent-fill" />
        </marker>
      </defs>
      <MiniBoard x={40} y={24} size={52} dim />
      <MiniBoard x={150} y={24} size={52} />
      <line x1="92" y1="50" x2="150" y2="50" className="sk-link" />
      <circle cx="176" cy="50" r="7" className="sk-piece" />
      <circle cx="176" cy="34" r="3.5" className="sk-dot" />
      <circle cx="192" cy="50" r="3.5" className="sk-dot" />
      <circle cx="160" cy="66" r="3.5" className="sk-dot" />
      <rect x="54" y="38" width="24" height="24" className="sk-jump" />
      <path d="M 170 44 Q 122 6 80 40" className="sk-arrow-accent" markerEnd="url(#sk-arrow-accent)" />
      <text x="66" y="92" textAnchor="middle" fontSize="8" className="sk-muted">
        past board
      </text>
      <text x="176" y="92" textAnchor="middle" fontSize="8" className="sk-muted">
        your board
      </text>
    </svg>
  );
}

function CheckSketch() {
  return (
    <svg viewBox="0 0 260 100" width="100%" height="100" role="img" aria-label="A check from another board">
      <defs>
        <marker id="sk-arrow-danger" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto">
          <path d="M0 0 L10 5 L0 10 z" className="sk-danger-fill" />
        </marker>
      </defs>
      <MiniBoard x={40} y={24} size={52} dim />
      <MiniBoard x={150} y={24} size={52} />
      <line x1="92" y1="50" x2="150" y2="50" className="sk-link" />
      <circle cx="66" cy="50" r="14" className="sk-danger-glow" />
      <text x="66" y="55" textAnchor="middle" fontSize="15" className="sk-glyph">
        ♔
      </text>
      <text x="176" y="55" textAnchor="middle" fontSize="15" className="sk-glyph">
        ♜
      </text>
      <path d="M 168 42 Q 122 6 78 42" className="sk-arrow-danger" markerEnd="url(#sk-arrow-danger)" />
      <text x="130" y="95" textAnchor="middle" fontSize="8" className="sk-muted">
        a Rook threatens a King in the past
      </text>
    </svg>
  );
}
