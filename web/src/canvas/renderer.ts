import type { Coord4D, EngineSnapshot, Move, Piece } from '../engine/types';
import { headPly, timelineLabel, turnNumber } from '../lib/format';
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
  selected: Coord4D | null;
  legalMoves: Move[];
  hovered: Coord4D | null;
  hint: Move | null;
  /** False while the AI is thinking or it is not the local player's turn. */
  interactive: boolean;
}

export const PALETTE = {
  bg: '#161512',
  grid: '#25231e',
  lightSq: '#f0d9b5',
  darkSq: '#b58863',
  lastMove: 'rgba(155, 199, 0, 0.42)',
  selected: 'rgba(20, 85, 30, 0.55)',
  hintSq: 'rgba(212, 163, 89, 0.6)',
  green: '#81b64c',
  gold: '#d4a359',
  goldSoft: '#e7c27d',
  blue: '#38bdf8',
  purple: '#a855f7',
  purpleSoft: '#c084fc',
  red: '#ef4444',
  muted: '#767168',
  text: '#eae6dc',
  surface: 'rgba(31, 30, 27, 0.92)',
  border: '#46433c',
};

const FONT_SANS = 'Inter, "Segoe UI", system-ui, -apple-system, Roboto, sans-serif';
const FONT_MONO = '"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

const coordKey = (l: number, t: number, x: number, y: number) => `${l},${t},${x},${y}`;
const sameSquare = (c: Coord4D, l: number, t: number, x: number, y: number) =>
  c.l === l && c.t === t && c.x === x && c.y === y;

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
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.imageSmoothingEnabled = true;
  drawBackground(ctx, s);

  const ext = extentsOf(s.snapshot, s.layout);
  const view = visibleWorldRect(cam, vp, 60);

  ctx.save();
  ctx.translate(vp.width / 2, vp.height / 2);
  ctx.scale(cam.zoom, cam.zoom);
  ctx.translate(-cam.x, -cam.y);
  drawLanes(ctx, s, view);
  drawPresentBand(ctx, s, ext);
  drawBoards(ctx, s, view);
  drawArrows(ctx, s);
  ctx.restore();

  drawScreenLabels(ctx, s, ext);
}

function drawBackground(ctx: CanvasRenderingContext2D, s: Scene) {
  const { width, height } = s.viewport;
  const cam = s.camera;
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, width, height);

  const step = 40 * cam.zoom;
  if (step < 14) return;
  const ox = (((width / 2 - cam.x * cam.zoom) % step) + step) % step;
  const oy = (((height / 2 - cam.y * cam.zoom) % step) + step) % step;
  ctx.fillStyle = PALETTE.grid;
  for (let gx = ox; gx < width; gx += step) {
    for (let gy = oy; gy < height; gy += step) {
      ctx.fillRect(gx - 0.75, gy - 0.75, 1.5, 1.5);
    }
  }
}

function drawLanes(ctx: CanvasRenderingContext2D, s: Scene, view: Rect) {
  const { snapshot, layout: m } = s;
  for (const tl of snapshot.timelines) {
    const isActive = tl.id >= snapshot.active_min_l && tl.id <= snapshot.active_max_l;
    const laneY = tl.id * m.rowStep - 16;
    const laneH = m.boardPixelH + 32;
    const laneStartX = tl.start_ply * m.colStep - 20;
    const laneEndX = headPly(tl) * m.colStep + m.boardPixelW + 24;

    if (laneY <= view.bottom && laneY + laneH >= view.top) {
      ctx.save();
      ctx.fillStyle = isActive ? 'rgba(129, 182, 76, 0.045)' : 'rgba(118, 113, 104, 0.04)';
      ctx.strokeStyle = isActive ? 'rgba(129, 182, 76, 0.24)' : 'rgba(118, 113, 104, 0.25)';
      ctx.lineWidth = 1.5;
      if (!isActive) ctx.setLineDash([6, 6]);
      roundRect(ctx, laneStartX, laneY, laneEndX - laneStartX, laneH, 10);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Branch connector curve from the parent timeline.
    if (tl.parent_timeline !== null && tl.branch_from_ply !== null) {
      const sx = tl.branch_from_ply * m.colStep + m.boardPixelW;
      const sy = tl.parent_timeline * m.rowStep + m.boardPixelH / 2;
      const ex = tl.start_ply * m.colStep;
      const ey = tl.id * m.rowStep + m.boardPixelH / 2;
      const midX = (sx + ex) / 2;
      ctx.save();
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.55)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.bezierCurveTo(midX, sy, midX, ey, ex, ey);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawPresentBand(ctx: CanvasRenderingContext2D, s: Scene, ext: Extents) {
  const { snapshot, layout: m, camera: cam } = s;
  const x = snapshot.present_ply * m.colStep - 14;
  const w = m.boardPixelW + 28;
  // Reach up to the bottom of the "Present" pill, which keeps a minimum screen offset
  // (see drawScreenLabels), so the pill always sits on the band at every zoom level.
  const top = ext.top - (Math.max(64, 58 / cam.zoom) - 11 / cam.zoom);
  const h = ext.bottom - top + 44;

  ctx.save();
  ctx.fillStyle = 'rgba(212, 163, 89, 0.075)';
  ctx.fillRect(x, top, w, h);
  ctx.strokeStyle = 'rgba(212, 163, 89, 0.5)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, top);
  ctx.lineTo(x, top + h);
  ctx.moveTo(x + w, top);
  ctx.lineTo(x + w, top + h);
  ctx.stroke();
  ctx.restore();
}

function drawBoards(ctx: CanvasRenderingContext2D, s: Scene, view: Rect) {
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
        ctx.strokeStyle = '#3a3731';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(left - m.colGap, top + m.boardPixelH / 2);
        ctx.lineTo(left, top + m.boardPixelH / 2);
        ctx.stroke();
        ctx.restore();
      }

      // Frame: required boards glow green, other playable boards get a turn-coloured outline.
      ctx.save();
      if (isRequired) {
        ctx.shadowColor = 'rgba(129, 182, 76, 0.55)';
        ctx.shadowBlur = 18;
        ctx.strokeStyle = PALETTE.green;
        ctx.lineWidth = 3;
      } else if (isPlayable) {
        ctx.strokeStyle = snapshot.turn_color === 'White' ? '#e6dcc8' : '#7ea8e8';
        ctx.lineWidth = 2.5;
      } else {
        ctx.strokeStyle = '#2d2b26';
        ctx.lineWidth = 1.5;
      }
      roundRect(ctx, left - 3, top - 3, m.boardPixelW + 6, m.boardPixelH + 6, 4);
      ctx.stroke();
      ctx.restore();

      ctx.save();
      // Dim history so the boards you can act on stand out.
      if (!isHead) ctx.globalAlpha = 0.7;

      for (let y = 0; y < board.height; y++) {
        for (let x = 0; x < board.width; x++) {
          const sx = left + x * sq;
          const sy = top + (board.height - 1 - y) * sq;
          const isLight = (x + y) % 2 === 1;
          ctx.fillStyle = isLight ? PALETTE.lightSq : PALETTE.darkSq;
          ctx.fillRect(sx, sy, sq, sq);

          if (board.last_move) {
            const [[lx1, ly1], [lx2, ly2]] = board.last_move;
            if ((lx1 === x && ly1 === y) || (lx2 === x && ly2 === y)) {
              ctx.fillStyle = PALETTE.lastMove;
              ctx.fillRect(sx, sy, sq, sq);
            }
          }
          if (s.selected && sameSquare(s.selected, tl.id, ply, x, y)) {
            ctx.fillStyle = PALETTE.selected;
            ctx.fillRect(sx, sy, sq, sq);
          }
          if (
            s.hint &&
            (sameSquare(s.hint.from, tl.id, ply, x, y) || sameSquare(s.hint.to, tl.id, ply, x, y))
          ) {
            ctx.fillStyle = PALETTE.hintSq;
            ctx.fillRect(sx, sy, sq, sq);
          }

          const key = coordKey(tl.id, ply, x, y);
          if (checked.has(key)) {
            // Red glow under the threatened King (drawn before the piece so the King stays visible).
            const g = ctx.createRadialGradient(
              sx + sq / 2,
              sy + sq / 2,
              sq * 0.1,
              sx + sq / 2,
              sy + sq / 2,
              sq * 0.72,
            );
            g.addColorStop(0, 'rgba(239, 68, 68, 0.95)');
            g.addColorStop(1, 'rgba(239, 68, 68, 0)');
            ctx.fillStyle = g;
            ctx.fillRect(sx, sy, sq, sq);
          }

          const piece = board.squares[y * board.width + x];
          if (piece) drawPiece(ctx, piece, sx, sy, sq);

          const mv = legal.get(key);
          if (mv) drawLegalMarker(ctx, mv, !!piece, sx, sy, sq, key === hoverKey, selectedPiece);

          if (showCoords && (x === 0 || y === 0)) {
            ctx.fillStyle = isLight ? PALETTE.darkSq : PALETTE.lightSq;
            ctx.font = `700 ${Math.max(8, Math.floor(sq * 0.27))}px ${FONT_SANS}`;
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
    ctx.fillStyle = hovered ? 'rgba(168, 85, 247, 0.45)' : 'rgba(56, 189, 248, 0.28)';
    ctx.fillRect(sx, sy, sq, sq);
    ctx.strokeStyle = hovered ? PALETTE.purpleSoft : PALETTE.blue;
    ctx.lineWidth = 2;
    ctx.strokeRect(sx + 1, sy + 1, sq - 2, sq - 2);
  } else if (hovered) {
    ctx.fillStyle = 'rgba(20, 85, 30, 0.35)';
    ctx.fillRect(sx, sy, sq, sq);
  }

  if (occupied) {
    ctx.strokeStyle = is4D ? PALETTE.purpleSoft : 'rgba(20, 85, 30, 0.7)';
    ctx.lineWidth = sq * 0.11;
    ctx.beginPath();
    ctx.arc(cx, cy, sq * 0.41, 0, Math.PI * 2);
    ctx.stroke();
  } else if (hovered && movingPiece) {
    // Ghost preview of the piece on the square it would move to.
    drawPiece(ctx, movingPiece, sx, sy, sq, 0.55);
  } else {
    ctx.fillStyle = is4D ? 'rgba(56, 189, 248, 0.85)' : 'rgba(20, 85, 30, 0.5)';
    ctx.beginPath();
    ctx.arc(cx, cy, sq * 0.16, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawArrows(ctx: CanvasRenderingContext2D, s: Scene) {
  const { snapshot, layout: m } = s;
  const committed = snapshot.committed_moves;
  const lastTurn = committed.length ? committed[committed.length - 1].turn_index : -1;

  // Time-travel / inter-timeline moves. The latest turn is emphasised, older ones fade back.
  for (const rec of committed) {
    const { from, to } = rec.mv;
    if (from.l === to.l && from.t === to.t) continue;
    const recent = rec.turn_index === lastTurn;
    const alpha = recent ? 0.62 : 0.22;
    const color = rec.is_branching
      ? `rgba(168, 85, 247, ${alpha})`
      : `rgba(56, 189, 248, ${alpha})`;
    const p1 = squareCenter(from, m);
    const p2 = squareCenter(to, m);
    drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, color, recent ? 3.5 : 2.5);
  }
  for (const rec of snapshot.staged_moves) {
    const { from, to } = rec.mv;
    if (from.l === to.l && from.t === to.t) continue;
    const p1 = squareCenter(from, m);
    const p2 = squareCenter(to, m);
    drawArrow(
      ctx,
      p1.x,
      p1.y,
      p2.x,
      p2.y,
      rec.is_branching ? 'rgba(192, 132, 252, 0.92)' : 'rgba(56, 189, 248, 0.92)',
      4.5,
    );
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
      drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, 'rgba(129, 182, 76, 0.9)', 4.5);
    }
  }

  if (s.hint) {
    const p1 = squareCenter(s.hint.from, m);
    const p2 = squareCenter(s.hint.to, m);
    drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, 'rgba(231, 194, 125, 0.95)', 5);
  }

  // Check rays: crimson arrows across space, time and timelines.
  for (const ray of snapshot.check_rays) {
    const p1 = squareCenter(ray.attacker, m);
    const p2 = squareCenter(ray.king, m);
    drawArrow(ctx, p1.x, p1.y, p2.x, p2.y, 'rgba(239, 68, 68, 0.88)', 5);
  }
}

/** Text drawn in screen space so it stays crisp and readable at every zoom level. */
function drawScreenLabels(ctx: CanvasRenderingContext2D, s: Scene, ext: Extents) {
  const { snapshot, layout: m, camera: cam, viewport: vp } = s;
  const boardScreenW = m.boardPixelW * cam.zoom;
  const offset = snapshot.turn_display_offset;

  ctx.save();
  ctx.textBaseline = 'middle';

  // Header rows keep a minimum on-screen distance above the top board so that, when zoomed out,
  // they don't collide with the "YOUR MOVE" tags drawn just above each board.
  const topY = worldToScreen(0, ext.top, cam, vp).y;
  const headerY = topY - Math.max(30 * cam.zoom, 34);
  const pillY = topY - Math.max(64 * cam.zoom, 58);

  // Turn column headers.
  if (boardScreenW >= 34) {
    const view = visibleWorldRect(cam, vp);
    const first = Math.max(ext.minPly, Math.floor(view.left / m.colStep));
    const last = Math.min(ext.maxPly, Math.ceil(view.right / m.colStep));
    const y = headerY;
    ctx.font = `600 11px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    for (let ply = first; ply <= last; ply++) {
      const x = worldToScreen(ply * m.colStep + m.boardPixelW / 2, 0, cam, vp).x;
      const side = ply % 2 === 0 ? 'White' : 'Black';
      const label =
        boardScreenW >= 90 ? `T${turnNumber(ply, offset)} · ${side}` : `T${turnNumber(ply, offset)}${side[0]}`;
      ctx.fillStyle = ply === snapshot.present_ply ? PALETTE.gold : PALETTE.muted;
      ctx.fillText(label, x, y);
    }
  }

  // "The Present" pill above the gold band.
  {
    const p = worldToScreen(snapshot.present_ply * m.colStep + m.boardPixelW / 2, 0, cam, vp);
    const side = snapshot.present_ply % 2 === 0 ? 'WHITE' : 'BLACK';
    const text = boardScreenW >= 120 ? `THE PRESENT · ${side}` : 'PRESENT';
    ctx.font = `700 11px ${FONT_SANS}`;
    const w = ctx.measureText(text).width + 20;
    const py = pillY;
    ctx.fillStyle = '#2a2419';
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 1.5;
    roundRect(ctx, p.x - w / 2, py - 11, w, 22, 11);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = PALETTE.goldSoft;
    ctx.textAlign = 'center';
    ctx.fillText(text, p.x, py);
  }

  // "Your move" / "Optional" tags above boards the player can act on.
  const canAct = s.interactive && snapshot.status === 'Ongoing';
  if (canAct && boardScreenW >= 70) {
    const turnParity = snapshot.turn_color === 'White' ? 0 : 1;
    const required = new Set(snapshot.required_timelines);
    ctx.font = `800 9.5px ${FONT_SANS}`;
    ctx.textAlign = 'left';
    for (const tl of snapshot.timelines) {
      const head = headPly(tl);
      if (head % 2 !== turnParity) continue;
      const isRequired = required.has(tl.id);
      const p = worldToScreen(head * m.colStep, tl.id * m.rowStep, cam, vp);
      if (p.x > vp.width || p.y < -20 || p.y > vp.height + 20) continue;
      const text = isRequired ? 'YOUR MOVE' : 'OPTIONAL';
      const w = ctx.measureText(text).width + 12;
      const y = p.y - 6 - 8;
      ctx.fillStyle = isRequired ? 'rgba(36, 56, 20, 0.95)' : PALETTE.surface;
      ctx.strokeStyle = isRequired ? PALETTE.green : PALETTE.border;
      ctx.lineWidth = 1;
      roundRect(ctx, p.x - 3, y - 7, w, 14, 7);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = isRequired ? '#d9f99d' : '#a8a296';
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
    const pillW = Math.max(labelW, subW) + 16;

    let right = worldToScreen(tl.start_ply * m.colStep - 20, 0, cam, vp).x - 8;
    const minRight = 8 + pillW;
    const pinned = right < minRight;
    if (pinned) right = minRight;
    if (right - pillW > vp.width) continue;

    if (pinned) {
      ctx.fillStyle = PALETTE.surface;
      ctx.strokeStyle = isActive ? 'rgba(129, 182, 76, 0.5)' : PALETTE.border;
      ctx.lineWidth = 1;
      roundRect(ctx, right - pillW, cy - (isActive ? 11 : 16), pillW, isActive ? 22 : 32, 8);
      ctx.fill();
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.font = `700 12px ${FONT_SANS}`;
    ctx.fillStyle = isActive ? PALETTE.green : '#857f75';
    ctx.fillText(label, right - pillW / 2, cy - (isActive ? 0 : 6));
    if (!isActive) {
      ctx.font = `700 8.5px ${FONT_SANS}`;
      ctx.fillStyle = PALETTE.muted;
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
  ctx.lineTo(
    x2 - headLen * Math.cos(endAngle - Math.PI / 6),
    y2 - headLen * Math.sin(endAngle - Math.PI / 6),
  );
  ctx.lineTo(
    x2 - headLen * Math.cos(endAngle + Math.PI / 6),
    y2 - headLen * Math.sin(endAngle + Math.PI / 6),
  );
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}
