import type { Coord4D, EngineSnapshot } from '../engine/types';

export interface LayoutMetrics {
  squareSize: number;
  boardW: number;
  boardH: number;
  boardPixelW: number;
  boardPixelH: number;
  colGap: number;
  rowGap: number;
  colStep: number;
  rowStep: number;
}

/** Camera in world space: (x, y) is the world point at the viewport centre. */
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}

export interface Viewport {
  width: number;
  height: number;
}

export interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const MIN_ZOOM = 0.18;
export const MAX_ZOOM = 2.6;

export function clampZoom(z: number): number {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, z));
}

export function computeLayout(snapshot: EngineSnapshot): LayoutMetrics {
  const sample = snapshot.timelines[0]?.boards[0];
  const boardW = sample?.width ?? 8;
  const boardH = sample?.height ?? 8;
  const squareSize = boardW <= 5 ? 38 : boardW <= 6 ? 34 : 30;
  const boardPixelW = boardW * squareSize;
  const boardPixelH = boardH * squareSize;
  const colGap = 54;
  const rowGap = 72;
  return {
    squareSize,
    boardW,
    boardH,
    boardPixelW,
    boardPixelH,
    colGap,
    rowGap,
    colStep: boardPixelW + colGap,
    rowStep: boardPixelH + rowGap,
  };
}

/** World top-left pixel coordinate of board (l, ply).
 *  Timelines: negative (Black) are above 0 (negative Y), positive (White) below 0 (positive Y).
 *  Plies: increase left-to-right along X.
 */
export function boardOrigin(l: number, ply: number, m: LayoutMetrics): { x: number; y: number } {
  return {
    x: ply * m.colStep,
    y: l * m.rowStep,
  };
}

export function boardRect(l: number, ply: number, m: LayoutMetrics): Rect {
  const o = boardOrigin(l, ply, m);
  return { left: o.x, top: o.y, right: o.x + m.boardPixelW, bottom: o.y + m.boardPixelH };
}

/** World center pixel coordinate of square (l, t, x, y). Rank y=0 is bottom of board. */
export function squareCenter(c: Coord4D, m: LayoutMetrics): { x: number; y: number } {
  const origin = boardOrigin(c.l, c.t, m);
  return {
    x: origin.x + (c.x + 0.5) * m.squareSize,
    y: origin.y + (m.boardH - 1 - c.y + 0.5) * m.squareSize,
  };
}

/** Bounding box of every board in the multiverse (world space). */
export function multiverseRect(snapshot: EngineSnapshot, m: LayoutMetrics): Rect | null {
  let r: Rect | null = null;
  for (const tl of snapshot.timelines) {
    const top = tl.id * m.rowStep;
    const left = tl.start_ply * m.colStep;
    const right = (tl.start_ply + tl.boards.length - 1) * m.colStep + m.boardPixelW;
    const bottom = top + m.boardPixelH;
    r = r
      ? {
          left: Math.min(r.left, left),
          top: Math.min(r.top, top),
          right: Math.max(r.right, right),
          bottom: Math.max(r.bottom, bottom),
        }
      : { left, top, right, bottom };
  }
  return r;
}

/**
 * The area a player should look at right now: the boards at The Present that still need a move
 * (or, if none, the whole active column at The Present).
 */
export function presentRect(snapshot: EngineSnapshot, m: LayoutMetrics): Rect {
  const ids = snapshot.required_timelines.length
    ? snapshot.required_timelines
    : snapshot.timelines
        .map((t) => t.id)
        .filter((id) => id >= snapshot.active_min_l && id <= snapshot.active_max_l);
  const minL = ids.length ? Math.min(...ids) : 0;
  const maxL = ids.length ? Math.max(...ids) : 0;
  const left = snapshot.present_ply * m.colStep;
  return {
    left,
    right: left + m.boardPixelW,
    top: minL * m.rowStep,
    bottom: maxL * m.rowStep + m.boardPixelH,
  };
}

export function worldToScreen(
  wx: number,
  wy: number,
  cam: Camera,
  vp: Viewport,
): { x: number; y: number } {
  return {
    x: (wx - cam.x) * cam.zoom + vp.width / 2,
    y: (wy - cam.y) * cam.zoom + vp.height / 2,
  };
}

export function screenToWorld(
  sx: number,
  sy: number,
  cam: Camera,
  vp: Viewport,
): { x: number; y: number } {
  return {
    x: (sx - vp.width / 2) / cam.zoom + cam.x,
    y: (sy - vp.height / 2) / cam.zoom + cam.y,
  };
}

/** The world-space rectangle currently visible through the viewport. */
export function visibleWorldRect(cam: Camera, vp: Viewport, margin = 0): Rect {
  const hw = vp.width / 2 / cam.zoom;
  const hh = vp.height / 2 / cam.zoom;
  return {
    left: cam.x - hw - margin,
    right: cam.x + hw + margin,
    top: cam.y - hh - margin,
    bottom: cam.y + hh + margin,
  };
}

/** Camera that centres `r` and fits it inside the viewport with `pad` screen pixels around it. */
export function cameraForRect(
  r: Rect,
  vp: Viewport,
  pad: number,
  maxZoom = MAX_ZOOM,
  minZoom = MIN_ZOOM,
): Camera {
  const w = Math.max(1, r.right - r.left);
  const h = Math.max(1, r.bottom - r.top);
  const availW = Math.max(80, vp.width - pad * 2);
  const availH = Math.max(80, vp.height - pad * 2);
  const zoom = Math.max(minZoom, Math.min(maxZoom, availW / w, availH / h));
  return { x: (r.left + r.right) / 2, y: (r.top + r.bottom) / 2, zoom };
}

/** Converts a world point into a 4D coordinate if it lands inside an existing board. */
export function hitTestWorld(
  worldX: number,
  worldY: number,
  snapshot: EngineSnapshot,
  m: LayoutMetrics,
): Coord4D | null {
  for (const tl of snapshot.timelines) {
    const oy = tl.id * m.rowStep;
    if (worldY < oy || worldY >= oy + m.boardPixelH) continue;

    for (let i = 0; i < tl.boards.length; i++) {
      const ply = tl.start_ply + i;
      const ox = ply * m.colStep;
      if (worldX < ox || worldX >= ox + m.boardPixelW) continue;

      const fx = Math.floor((worldX - ox) / m.squareSize);
      const fyFromTop = Math.floor((worldY - oy) / m.squareSize);
      const fy = m.boardH - 1 - fyFromTop;
      if (fx >= 0 && fx < m.boardW && fy >= 0 && fy < m.boardH) {
        return { l: tl.id, t: ply, x: fx, y: fy };
      }
    }
  }
  return null;
}
