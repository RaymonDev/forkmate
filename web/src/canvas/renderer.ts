import type { Coord4D, EngineSnapshot, Move, Piece } from '../engine/types';
import { headPly, timelineLabel, turnNumber } from '../lib/format';
import type { Theme } from '../lib/theme';
import {
  squareCenter,
  visibleWorldRect,
  worldToScreen,
  type Camera,
  type LayoutMetrics,
  type Rect,
  type Viewport,
} from './layout';
import { getPieceSprite } from './pieces';

export interface Scene {
  snapshot: EngineSnapshot;
  layout: LayoutMetrics;
  camera: Camera;
  viewport: Viewport;
  dpr: number;
  theme: Theme;
  selected: Coord4D | null;
  legalMoves: Move[];
  hovered: Coord4D | null;
  hint: Move | null;
  /** False while the AI is thinking or it is not the local player's turn. */
  interactive: boolean;
}

/** Every colour the canvas uses, per theme. Mirrors the CSS tokens in index.css. */
interface CanvasTheme {
  bg: string;
  grid: string;
  lightSq: string;
  darkSq: string;
  frame: string;
  shadow: string;
  link: string;
  historyAlpha: number;
  laneActiveFill: string;
  laneActiveStroke: string;
  laneInactiveFill: string;
  laneInactiveStroke: string;
  presentFill: string;
  presentStroke: string;
  presentPillBg: string;
  presentPillText: string;
  accent: string;
  optional: string;
  branch: string;
  jump: string;
  danger: string;
  hint: string;
  lastMove: string;
  selected: string;
  hintSq: string;
  moveDot: string;
  text: string;
  textMuted: string;
  labelActive: string;
  pillBg: string;
  pillBorder: string;
}

const THEMES: Record<Theme, CanvasTheme> = {
  light: {
    bg: '#e8e7e1',
    grid: '#d3d1c8',
    lightSq: '#e9e4cd',
    darkSq: '#7f9a6c',
    frame: '#b9b5a8',
    shadow: 'rgba(28, 31, 27, 0.14)',
    link: '#c2beb2',
    historyAlpha: 0.62,
    laneActiveFill: 'rgba(31, 92, 64, 0.04)',
    laneActiveStroke: 'rgba(31, 92, 64, 0.2)',
    laneInactiveFill: 'rgba(110, 106, 96, 0.035)',
    laneInactiveStroke: 'rgba(110, 106, 96, 0.35)',
    presentFill: 'rgba(183, 121, 31, 0.08)',
    presentStroke: 'rgba(183, 121, 31, 0.6)',
    presentPillBg: '#f6ead0',
    presentPillText: '#7a4e0e',
    accent: '#1f5c40',
    optional: '#767b71',
    branch: '#93582d',
    jump: '#1e7a87',
    danger: '#c1272d',
    hint: '#2f7d52',
    lastMove: 'rgba(214, 178, 52, 0.5)',
    selected: 'rgba(31, 92, 64, 0.42)',
    hintSq: 'rgba(47, 125, 82, 0.45)',
    moveDot: 'rgba(28, 31, 27, 0.34)',
    text: '#1c1f1b',
    textMuted: '#6d7268',
    labelActive: '#1d5a3e',
    pillBg: '#fbfaf7',
    pillBorder: '#c7c3b7',
  },
  dark: {
    bg: '#111311',
    grid: '#232723',
    lightSq: '#d8d3bb',
    darkSq: '#6e895d',
    frame: '#323832',
    shadow: 'rgba(0, 0, 0, 0.5)',
    link: '#363c36',
    historyAlpha: 0.52,
    laneActiveFill: 'rgba(95, 165, 126, 0.05)',
    laneActiveStroke: 'rgba(95, 165, 126, 0.22)',
    laneInactiveFill: 'rgba(150, 150, 140, 0.035)',
    laneInactiveStroke: 'rgba(150, 150, 140, 0.28)',
    presentFill: 'rgba(217, 164, 65, 0.06)',
    presentStroke: 'rgba(217, 164, 65, 0.5)',
    presentPillBg: '#2b2416',
    presentPillText: '#e9c27a',
    accent: '#5fa57e',
    optional: '#868b80',
    branch: '#c98b5a',
    jump: '#4fb3bf',
    danger: '#ef6b6b',
    hint: '#6fb48c',
    lastMove: 'rgba(214, 178, 52, 0.45)',
    selected: 'rgba(95, 165, 126, 0.5)',
    hintSq: 'rgba(111, 180, 140, 0.5)',
    moveDot: 'rgba(15, 18, 15, 0.42)',
    text: '#e7e6df',
    textMuted: '#80857a',
    labelActive: '#8ec8a6',
    pillBg: '#1b1e1b',
    pillBorder: '#3e453e',
  },
};

const FONT_SANS = '"IBM Plex Sans Variable", "IBM Plex Sans", "Segoe UI", system-ui, sans-serif';
const FONT_MONO = '"IBM Plex Mono", ui-monospace, "Cascadia Code", Menlo, Consolas, monospace';

const coordKey = (l: number, t: number, x: number, y: number) => `${l},${t},${x},${y}`;
const sameSquare = (c: Coord4D, l: number, t: number, x: number, y: number) =>
  c.l === l && c.t === t && c.x === x && c.y === y;

/** `#rrggbb` + alpha → `rgba()`. */
function withAlpha(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

interface Extents {
  top: number;
  bottom: number;
  minPly: number;
  maxPly: number;
}

function extentsOf(snapshot: EngineSnapshot, m: LayoutMetrics): Extents {
  let top = Infinity;
  let bottom = -Infinity;
  let minPly = Infinity;
  let maxPly = -Infinity;
  for (const tl of snapshot.timelines) {
    top = Math.min(top, tl.id * m.rowStep);
    bottom = Math.max(bottom, tl.id * m.rowStep + m.boardPixelH);
    minPly = Math.min(minPly, tl.start_ply);
    maxPly = Math.max(maxPly, headPly(tl));
  }
  return { top, bottom, minPly, maxPly };
}

function pieceAt(snapshot: EngineSnapshot, c: Coord4D): Piece | null {
  const tl = snapshot.timelines.find((t) => t.id === c.l);
  const board = tl?.boards[c.t - tl.start_ply];
  return board?.squares[c.y * board.width + c.x] ?? null;
}

export function drawScene(ctx: CanvasRenderingContext2D, s: Scene): void {
  const { viewport: vp, dpr, camera: cam } = s;
  const th = THEMES[s.theme];
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  drawBackground(ctx, s, th);

  const ext = extentsOf(s.snapshot, s.layout);
  const view = visibleWorldRect(cam, vp, 60);

  ctx.save();
  ctx.translate(vp.width / 2, vp.height / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawLanes(ctx, s, th, view);
  drawPresentBand(ctx, s, th, ext);
  drawBoards(ctx, s, th, view);
  drawArrows(ctx, s, th);
  ctx.restore();

  drawScreenLabels(ctx, s, th, ext);
}

function drawBackground(ctx: CanvasRenderingContext2D, s: Scene, th: CanvasTheme) {
  const { width, height } = s.viewport;
  const cam = s.camera;
  ctx.fillStyle = th.bg;
  ctx.fillRect(0, 0, width, height);

  const step = 32 * cam.zoom;
  if (step < 12) return;
  const ox = (((width / 2 - cam.x * cam.zoom) % step) + step) % step;
  const oy = (((height / 2 - cam.y * cam.zoom) % step) + step) % step;
  ctx.fillStyle = th.grid;
  for (let gx = ox; gx < width; gx += step) {
    for (let gy = oy; gy < height; gy += step) {
      ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
    }
  }
}

function drawLanes(ctx: CanvasRenderingContext2D, s: Scene, th: CanvasTheme, view: Rect) {
  const { snapshot, layout: m } = s;
  for (const tl of snapshot.timelines) {
    const isActive = tl.id >= snapshot.active_min_l && tl.id <= snapshot.active_max_l;
    const laneY = tl.id * m.rowStep - 18;
    const laneH = m.boardPixelH + 36;
    const laneStartX = tl.start_ply * m.colStep - 20;
    const laneEndX = headPly(tl) * m.colStep + m.boardPixelW + 22;

    if (laneY <= view.bottom && laneY + laneH >= view.top) {
      ctx.save();
      ctx.fillStyle = isActive ? th.laneActiveFill : th.laneInactiveFill;
      ctx.strokeStyle = isActive ? th.laneActiveStroke : th.laneInactiveStroke;
      ctx.lineWidth = 1.25;
      if (!isActive) ctx.setLineDash([6, 6]);
      roundRect(ctx, laneStartX, laneY, laneEndX - laneStartX, laneH, 6);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Branch connector from the board it forked from (sienna: the colour of new timelines).
    if (tl.parent_timeline !== null && tl.branch_from_ply !== null) {
      const sx = tl.branch_from_ply * m.colStep + m.boardPixelW;
      const sy = tl.parent_timeline * m.rowStep + m.boardPixelH / 2;
      const ex = tl.start_ply * m.colStep;
      const ey = tl.id * m.rowStep + m.boardPixelH / 2;
      const midX = (sx + ex) / 2;
      ctx.save();
      ctx.strokeStyle = withAlpha(th.branch, 0.6);
      ctx.lineWidth = 2.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(midX, sy, midX, ey, ex, ey);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function presentBandTop(ext: Extents, zoom: number): number {
  // Reach up to the bottom of the "Present" pill, which keeps a minimum screen offset
  // (see drawScreenLabels), so the pill always sits on the band at every zoom level.
  return ext.top - (Math.max(64, 58 / zoom) - 11 / zoom);
}

function drawPresentBand(ctx: CanvasRenderingContext2D, s: Scene, th: CanvasTheme, ext: Extents) {
  const { snapshot, layout: m, camera: cam } = s;
  const x = snapshot.present_ply * m.colStep - 16;
  const w = m.boardPixelW + 32;
  const top = presentBandTop(ext, cam.zoom);
  const h = ext.bottom - top + 46;

  ctx.save();
  ctx.fillStyle = th.presentFill;
  roundRect(ctx, x, top, w, h, 4);
  ctx.fill();
  ctx.strokeStyle = th.presentStroke;
  ctx.lineWidth = 1.5;
  ctx.setLineDash([2, 5]);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x, top + 12);
  ctx.lineTo(x, top + h - 12);
  ctx.moveTo(x + w, top + 12);
  ctx.lineTo(x + w, top + h - 12);
  ctx.stroke();
  ctx.restore();
}

function drawBoards(ctx: CanvasRenderingContext2D, s: Scene, th: CanvasTheme, view: Rect) {
  const { snapshot, layout: m, camera: cam } = s;
  const sq = m.squareSize;

  const legal = new Map<string, Move>();
  for (const mv of s.legalMoves) legal.set(coordKey(mv.to.l, mv.to.t, mv.to.x, mv.to.y), mv);
  const checked = new Set(
    snapshot.check_rays.map((r) => coordKey(r.king.l, r.king.t, r.king.x, r.king.y)),
  );
  const required = new Set(snapshot.required_timelines);
  const turnParity = snapshot.turn_color === 'White' ? 0 : 1;
  const canAct = s.interactive && snapshot.status === 'Ongoing';
  const showCoords = sq * cam.zoom >= 16;
  const selectedPiece = s.selected ? pieceAt(snapshot, s.selected) : null;
  const hoverKey = s.hovered ? coordKey(s.hovered.l, s.hovered.t, s.hovered.x, s.hovered.y) : null;

  for (const tl of snapshot.timelines) {
    const top = tl.id * m.rowStep;
    if (top > view.bottom || top + m.boardPixelH < view.top) continue;
    const head = headPly(tl);

    for (let bi = 0; bi < tl.boards.length; bi++) {
      const ply = tl.start_ply + bi;
      const left = ply * m.colStep;
      if (left > view.right || left + m.boardPixelW + m.colGap < view.left) continue;

      const board = tl.boards[bi];
      const isHead = ply === head;
      const isPlayable = canAct && isHead && ply % 2 === turnParity;
      const isRequired = isPlayable && required.has(tl.id);

      // Link to the previous board of the same timeline.
      if (bi > 0) {
        ctx.save();
        ctx.strokeStyle = th.link;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(left - m.colGap, top + m.boardPixelH / 2);
        ctx.lineTo(left, top + m.boardPixelH / 2);
        ctx.stroke();
        ctx.restore();
      }

      // A thin edge and a small, tight shadow, like a board lying on a table.
      ctx.save();
      ctx.shadowColor = th.shadow;
      ctx.shadowBlur = 4;
      ctx.shadowOffsetY = 2;
      ctx.fillStyle = th.frame;
      ctx.fillRect(left - 2, top - 2, m.boardPixelW + 4, m.boardPixelH + 4);
      ctx.restore();

      // Frame: boards you must play get a solid accent frame; optional ones a dashed outline.
      if (isRequired || isPlayable) {
        ctx.save();
        if (isRequired) {
          ctx.strokeStyle = th.accent;
          ctx.lineWidth = 3;
        } else {
          ctx.strokeStyle = th.optional;
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 4]);
        }
        ctx.strokeRect(left - 5, top - 5, m.boardPixelW + 10, m.boardPixelH + 10);
        ctx.restore();
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(left, top, m.boardPixelW, m.boardPixelH);
      ctx.clip();
      // Fade history so the boards you can act on stand out.
      if (!isHead) ctx.globalAlpha = th.historyAlpha;

      for (let y = 0; y < board.height; y++) {
        for (let x = 0; x < board.width; x++) {
          const sx = left + x * sq;
          const sy = top + (board.height - 1 - y) * sq;
          const isLight = (x + y) % 2 === 1;
          ctx.fillStyle = isLight ? th.lightSq : th.darkSq;
          ctx.fillRect(sx, sy, sq, sq);

          if (board.last_move) {
            const [[lx1, ly1], [lx2, ly2]] = board.last_move;
            if ((lx1 === x && ly1 === y) || (lx2 === x && ly2 === y)) {
              ctx.fillStyle = th.lastMove;
              ctx.fillRect(sx, sy, sq, sq);
            }
          }
          if (s.selected && sameSquare(s.selected, tl.id, ply, x, y)) {
            ctx.fillStyle = th.selected;
            ctx.fillRect(sx, sy, sq, sq);
          }
          if (
            s.hint &&
            (sameSquare(s.hint.from, tl.id, ply, x, y) || sameSquare(s.hint.to, tl.id, ply, x, y))
          ) {
            ctx.fillStyle = th.hintSq;
            ctx.fillRect(sx, sy, sq, sq);
          }

          const key = coordKey(tl.id, ply, x, y);
          if (checked.has(key)) {
            // Glow under the threatened King (drawn before the piece so the King stays visible).
            const g = ctx.createRadialGradient(sx + sq / 2, sy + sq / 2, sq * 0.1, sx + sq / 2, sy + sq / 2, sq * 0.72);
            g.addColorStop(0, withAlpha(th.danger, 0.95));
            g.addColorStop(1, withAlpha(th.danger, 0));
            ctx.fillStyle = g;
            ctx.fillRect(sx, sy, sq, sq);
          }

          const piece = board.squares[y * board.width + x];
          if (piece) drawPiece(ctx, piece, sx, sy, sq);

          const mv = legal.get(key);
          if (mv) drawLegalMarker(ctx, th, mv, !!piece, sx, sy, sq, key === hoverKey, selectedPiece);

          if (showCoords && (x === 0 || y === 0)) {
            ctx.fillStyle = isLight ? th.darkSq : th.lightSq;
            ctx.font = `600 ${Math.max(8, Math.floor(sq * 0.26))}px ${FONT_SANS}`;
            if (x === 0) {
              ctx.textAlign = 'left';
              ctx.textBaseline = 'top';
              ctx.fillText(String(y + 1), sx + 2, sy + 2);
            }
            if (y === 0) {
              ctx.textAlign = 'right';
              ctx.textBaseline = 'bottom';
              ctx.fillText(String.fromCharCode(97 + x), sx + sq - 2, sy + sq - 1);
            }
          }
        }
      }
      ctx.restore();
    }
  }
}

function drawPiece(
  ctx: CanvasRenderingContext2D,
  piece: Piece,
  sx: number,
  sy: number,
  sq: number,
  alpha?: number,
) {
  const img = getPieceSprite(piece.kind, piece.color);
  if (!img.complete || img.naturalWidth === 0) return;
  const pad = sq * 0.06;
  ctx.save();
  if (alpha !== undefined) ctx.globalAlpha = alpha;
  ctx.drawImage(img, sx + pad, sy + pad, sq - pad * 2, sq - pad * 2);
  ctx.restore();
}

function drawLegalMarker(
  ctx: CanvasRenderingContext2D,
  th: CanvasTheme,
  mv: Move,
  occupied: boolean,
  sx: number,
  sy: number,
  sq: number,
  hovered: boolean,
  movingPiece: Piece | null,
) {
  const is4D = mv.from.l !== mv.to.l || mv.from.t !== mv.to.t;
  const cx = sx + sq / 2;
  const cy = sy + sq / 2;

  ctx.save();
  ctx.globalAlpha = 1;
  if (is4D) {
    ctx.fillStyle = withAlpha(hovered ? th.branch : th.jump, hovered ? 0.4 : 0.28);
    ctx.fillRect(sx, sy, sq, sq);
    ctx.strokeStyle = hovered ? th.branch : th.jump;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, sq - 2, sq - 2);
  } else if (hovered) {
    ctx.fillStyle = withAlpha(th.accent, 0.25);
    ctx.fillRect(sx, sy, sq, sq);
  }

  if (occupied) {
    ctx.strokeStyle = is4D ? th.branch : th.moveDot;
    ctx.lineWidth = sq * 0.1;
    ctx.beginPath();
    ctx.arc(cx, cy, sq * 0.42, 0, Math.PI * 2);
    ctx.stroke();
  } else if (hovered && movingPiece) {
    // Ghost preview of the piece on the square it would move to.
    drawPiece(ctx, movingPiece, sx, sy, sq, 0.55);
  } else {
    ctx.fillStyle = is4D ? th.jump : th.moveDot;
    ctx.beginPath();
    ctx.arc(cx, cy, sq * 0.15, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawArrows(ctx: CanvasRenderingContext2D, s: Scene, th: CanvasTheme) {
  const { snapshot, layout: m } = s;
  const committed = snapshot.committed_moves;
  const lastTurn = committed.length ? committed[committed.length - 1].turn_index : -1;

  // Time-travel / inter-timeline moves. The latest turn is emphasised, older ones fade back.
  for (const rec of committed) {
    const { from, to } = rec.mv;
    if (from.l === to.l && from.t === to.t) continue;
    const recent = rec.turn_index === lastTurn;
    const color = withAlpha(rec.is_branching ? th.branch : th.jump, recent ? 0.7 : 0.25);
    const p1 = squareCenter(from, m);
    const p2 = squareCenter(to, m);
    drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, color, recent ? 3.5 : 2.5);
  }
  for (const rec of snapshot.staged_moves) {
    const { from, to } = rec.mv;
    if (from.l === to.l && from.t === to.t) continue;
    const p1 = squareCenter(from, m);
    const p2 = squareCenter(to, m);
    drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, withAlpha(rec.is_branching ? th.branch : th.jump, 0.95), 4.5);
  }

  // Preview arrow for a hovered 4D destination.
  if (s.selected && s.hovered) {
    const h = s.hovered;
    const mv = s.legalMoves.find(
      (mm) => mm.to.l === h.l && mm.to.t === h.t && mm.to.x === h.x && mm.to.y === h.y,
    );
    if (mv && (mv.from.l !== mv.to.l || mv.from.t !== mv.to.t)) {
      const p1 = squareCenter(mv.from, m);
      const p2 = squareCenter(mv.to, m);
      drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, withAlpha(th.accent, 0.9), 4.5);
    }
  }

  if (s.hint) {
    const p1 = squareCenter(s.hint.from, m);
    const p2 = squareCenter(s.hint.to, m);
    drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, withAlpha(th.hint, 0.95), 5);
  }

  // Check rays: arrows across space, time and timelines.
  for (const ray of snapshot.check_rays) {
    const p1 = squareCenter(ray.attacker, m);
    const p2 = squareCenter(ray.king, m);
    drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, withAlpha(th.danger, 0.88), 5);
  }
}

/** Text drawn in screen space so it stays crisp and readable at every zoom level. */
function drawScreenLabels(ctx: CanvasRenderingContext2D, s: Scene, th: CanvasTheme, ext: Extents) {
  const { snapshot, layout: m, camera: cam, viewport: vp } = s;
  const boardScreenW = m.boardPixelW * cam.zoom;
  const offset = snapshot.turn_display_offset;

  ctx.save();
  ctx.textBaseline = 'middle';

  // Header rows keep a minimum on-screen distance above the top board so that, when zoomed out,
  // they don't collide with the "YOUR MOVE" tags drawn just above each board.
  const topY = worldToScreen(0, ext.top, cam, vp).y;
  const headerY = topY - Math.max(32 * cam.zoom, 36);
  const pillY = topY - Math.max(64 * cam.zoom, 60);

  // Turn column headers.
  if (boardScreenW >= 34) {
    const view = visibleWorldRect(cam, vp);
    const first = Math.max(ext.minPly, Math.floor(view.left / m.colStep));
    const last = Math.min(ext.maxPly, Math.ceil(view.right / m.colStep));
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    for (let ply = first; ply <= last; ply++) {
      const x = worldToScreen(ply * m.colStep + m.boardPixelW / 2, 0, cam, vp).x;
      const side = ply % 2 === 0 ? 'White' : 'Black';
      const label =
        boardScreenW >= 90
          ? `T${turnNumber(ply, offset)} · ${side}`
          : `T${turnNumber(ply, offset)}${side[0]}`;
      ctx.fillStyle = ply === snapshot.present_ply ? th.presentPillText : th.textMuted;
      ctx.fillText(label, x, headerY);
    }
  }

  // "The Present" pill above the band.
  {
    const p = worldToScreen(snapshot.present_ply * m.colStep + m.boardPixelW / 2, 0, cam, vp);
    const side = snapshot.present_ply % 2 === 0 ? 'White' : 'Black';
    const text = boardScreenW >= 120 ? `The Present · ${side}` : 'Present';
    ctx.font = `650 11.5px ${FONT_SANS}`;
    const w = ctx.measureText(text).width + 22;
    ctx.fillStyle = th.presentPillBg;
    ctx.strokeStyle = th.presentStroke;
    ctx.lineWidth = 1;
    roundRect(ctx, p.x - w / 2, pillY - 11, w, 22, 4);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = th.presentPillText;
    ctx.textAlign = 'center';
    ctx.fillText(text, p.x, pillY + 0.5);
  }

  // "Your move" / "Optional" tags above boards the player can act on.
  const canAct = s.interactive && snapshot.status === 'Ongoing';
  if (canAct && boardScreenW >= 70) {
    const turnParity = snapshot.turn_color === 'White' ? 0 : 1;
    const required = new Set(snapshot.required_timelines);
    ctx.font = `700 9.5px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    for (const tl of snapshot.timelines) {
      const head = headPly(tl);
      if (head % 2 !== turnParity) continue;
      const isRequired = required.has(tl.id);
      const p = worldToScreen(head * m.colStep, tl.id * m.rowStep, cam, vp);
      if (p.x > vp.width || p.y < -20 || p.y > vp.height + 20) continue;
      const text = isRequired ? 'YOUR MOVE' : 'OPTIONAL';
      const w = ctx.measureText(text).width + 14;
      const y = p.y - 16;
      ctx.fillStyle = isRequired ? th.accent : th.pillBg;
      ctx.strokeStyle = isRequired ? th.accent : th.pillBorder;
      ctx.lineWidth = 1;
      roundRect(ctx, p.x - 4, y - 7.5, w, 15, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isRequired ? (s.theme === 'dark' ? '#0f1410' : '#f7f4ea') : th.textMuted;
      ctx.fillText(text, p.x + 3, y + 0.5);
    }
  }

  // Timeline labels, pinned to the left edge when their lane start is scrolled off-screen.
  for (const tl of snapshot.timelines) {
    const cy = worldToScreen(0, tl.id * m.rowStep + m.boardPixelH / 2, cam, vp).y;
    if (cy < -20 || cy > vp.height + 20) continue;
    const isActive = tl.id >= snapshot.active_min_l && tl.id <= snapshot.active_max_l;
    const label = timelineLabel(tl.id);
    ctx.font = `700 12px ${FONT_SANS}`;
    const labelW = ctx.measureText(label).width;
    ctx.font = `700 8.5px ${FONT_SANS}`;
    const subW = isActive ? 0 : ctx.measureText('INACTIVE').width;
    const pillW = Math.max(labelW, subW) + 18;

    let right = worldToScreen(tl.start_ply * m.colStep - 20, 0, cam, vp).x - 8;
    const minRight = 8 + pillW;
    const pinned = right < minRight;
    if (pinned) right = minRight;
    if (right - pillW > vp.width) continue;

    if (pinned) {
      ctx.fillStyle = th.pillBg;
      ctx.strokeStyle = th.pillBorder;
      ctx.lineWidth = 1;
      roundRect(ctx, right - pillW, cy - (isActive ? 11 : 16), pillW, isActive ? 22 : 32, 4);
      ctx.fill();
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillStyle = isActive ? th.labelActive : th.textMuted;
    ctx.fillText(label, right - pillW / 2, cy - (isActive ? 0 : 6));
    if (!isActive) {
      ctx.font = `700 8.5px ${FONT_SANS}`;
      ctx.fillStyle = th.textMuted;
      ctx.fillText('INACTIVE', right - pillW / 2, cy + 7);
    }
  }

  ctx.restore();
}

export function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawArrow(
  ctx: CanvasRenderingContext2D,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  color: string,
  width: number,
) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 2) return;
  const headLen = Math.min(18, Math.max(10, width * 3.2));

  // Slight curve for readability when arrows overlap boards.
  const mx = (x1 + x2) / 2 - (dy / len) * Math.min(28, len * 0.08);
  const my = (y1 + y2) / 2 + (dx / len) * Math.min(28, len * 0.08);

  const endAngle = Math.atan2(y2 - my, x2 - mx);
  const shaftEndX = x2 - Math.cos(endAngle) * (headLen * 0.72);
  const shaftEndY = y2 - Math.sin(endAngle) * (headLen * 0.72);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = width;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.quadraticCurveTo(mx, my, shaftEndX, shaftEndY);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(x2, y2);
  ctx.lineTo(x2 - headLen * Math.cos(endAngle - Math.PI / 6), y2 - headLen * Math.sin(endAngle - Math.PI / 6));
  ctx.lineTo(x2 - headLen * Math.cos(endAngle + Math.PI / 6), y2 - headLen * Math.sin(endAngle + Math.PI / 6));
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
