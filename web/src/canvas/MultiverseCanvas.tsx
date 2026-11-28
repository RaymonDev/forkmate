import React, { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from 'react';
import { Crosshair, Info, Loader2, Maximize2, Minus, Plus } from 'lucide-react';
import type { Coord4D, EngineSnapshot, Move } from '../engine/types';
import { colorOfPly, coordName, headPly } from '../lib/format';
import {
  boardRect,
  cameraForRect,
  clampZoom,
  computeLayout,
  hitTestWorld,
  multiverseRect,
  presentRect,
  screenToWorld,
  visibleWorldRect,
  type Camera,
  type Rect,
  type Viewport,
} from './layout';
import type { Theme } from '../lib/theme';
import { preloadAllSprites } from './pieces';
import { drawScene } from './renderer';

export interface MultiverseCanvasHandle {
  centerOnPresent: () => void;
  fitMultiverse: () => void;
  focusBoard: (l: number, ply: number) => void;
  panBy: (dx: number, dy: number) => void;
  zoomBy: (factor: number) => void;
}

interface Props {
  snapshot: EngineSnapshot;
  /** Changes whenever a new game starts, so the camera re-frames the opening position. */
  gameId: number;
  selected: Coord4D | null;
  legalMoves: Move[];
  hint: Move | null;
  theme: Theme;
  interactive: boolean;
  aiThinking: boolean;
  autoSubmitPending: boolean;
  showLegend: boolean;
  onToggleLegend: () => void;
  onSquareClick: (coord: Coord4D | null) => void;
}

interface DragState {
  active: boolean;
  moved: boolean;
  startX: number;
  startY: number;
  camX: number;
  camY: number;
}

interface PinchState {
  startDist: number;
  startZoom: number;
  anchorWorld: { x: number; y: number };
}

/** Following The Present never zooms out further than this unless already zoomed out. */
const PRESENT_MIN_ZOOM = 0.45;

const easeInOutCubic = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export const MultiverseCanvas = React.forwardRef<MultiverseCanvasHandle, Props>(
  function MultiverseCanvas(props, ref) {
    const {
      snapshot,
      gameId,
      selected,
      legalMoves,
      hint,
      theme,
      interactive,
      aiThinking,
      autoSubmitPending,
      showLegend,
      onToggleLegend,
      onSquareClick,
    } = props;

    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const containerRef = useRef<HTMLDivElement | null>(null);
    const cameraRef = useRef<Camera>({ x: 120, y: 120, zoom: 1.1 });
    const hoverRef = useRef<Coord4D | null>(null);
    const propsRef = useRef(props);
    const frameRef = useRef<number | null>(null);
    const animRef = useRef<number | null>(null);
    const pointersRef = useRef(new Map<number, { x: number; y: number }>());
    const dragRef = useRef<DragState>({
      active: false,
      moved: false,
      startX: 0,
      startY: 0,
      camX: 0,
      camY: 0,
    });
    const pinchRef = useRef<PinchState | null>(null);
    const lastGameIdRef = useRef<number | null>(null);

    const [zoomPct, setZoomPct] = useState(110);
    const [hoverText, setHoverText] = useState<string | null>(null);

    propsRef.current = props;

    const viewport = useCallback((): Viewport => {
      const el = containerRef.current;
      return { width: el?.clientWidth || 800, height: el?.clientHeight || 600 };
    }, []);

    const draw = useCallback(() => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (!canvas || !container) return;
      const p = propsRef.current;
      const vp = viewport();
      const dpr = window.devicePixelRatio || 1;
      const w = Math.floor(vp.width * dpr);
      const h = Math.floor(vp.height * dpr);
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      drawScene(ctx, {
        snapshot: p.snapshot,
        layout: computeLayout(p.snapshot),
        camera: cameraRef.current,
        viewport: vp,
        dpr,
        theme: p.theme,
        selected: p.selected,
        legalMoves: p.legalMoves,
        hovered: hoverRef.current,
        hint: p.hint,
        interactive: p.interactive,
      });
    }, [viewport]);

    /** Coalesces any number of redraw requests into one per animation frame. */
    const requestRender = useCallback(() => {
      if (frameRef.current !== null) return;
      frameRef.current = requestAnimationFrame(() => {
        frameRef.current = null;
        draw();
      });
    }, [draw]);

    const setCamera = useCallback(
      (cam: Camera) => {
        cameraRef.current = { x: cam.x, y: cam.y, zoom: clampZoom(cam.zoom) };
        setZoomPct(Math.round(cameraRef.current.zoom * 100));
        requestRender();
      },
      [requestRender],
    );

    const cancelAnimation = useCallback(() => {
      if (animRef.current !== null) {
        cancelAnimationFrame(animRef.current);
        animRef.current = null;
      }
    }, []);

    const animateTo = useCallback(
      (target: Camera, duration = 380) => {
        cancelAnimation();
        const from = { ...cameraRef.current };
        const to = { ...target, zoom: clampZoom(target.zoom) };
        const reduceMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
        if (reduceMotion || duration <= 0) {
          setCamera(to);
          return;
        }
        const start = performance.now();
        const step = (now: number) => {
          const t = Math.min(1, (now - start) / duration);
          const e = easeInOutCubic(t);
          setCamera({
            x: from.x + (to.x - from.x) * e,
            y: from.y + (to.y - from.y) * e,
            // Interpolate zoom geometrically so zooming feels uniform.
            zoom: Math.exp(Math.log(from.zoom) + (Math.log(to.zoom) - Math.log(from.zoom)) * e),
          });
          animRef.current = t < 1 ? requestAnimationFrame(step) : null;
        };
        animRef.current = requestAnimationFrame(step);
      },
      [cancelAnimation, setCamera],
    );

    const isRectVisible = useCallback(
      (r: Rect, margin: number) => {
        const v = visibleWorldRect(cameraRef.current, viewport(), -margin / cameraRef.current.zoom);
        return r.left >= v.left && r.right <= v.right && r.top >= v.top && r.bottom <= v.bottom;
      },
      [viewport],
    );

    /** Camera showing the boards that need a move: zooms out to fit them (never in), but not
     *  below a readable size. The margin shrinks on small screens such as phones. */
    const presentCamera = useCallback((): Camera => {
      const s = propsRef.current.snapshot;
      const vp = viewport();
      const pad = Math.min(90, Math.min(vp.width, vp.height) * 0.1);
      const fit = cameraForRect(presentRect(s, computeLayout(s)), vp, pad, cameraRef.current.zoom, 0.3);
      return { ...fit, zoom: Math.max(fit.zoom, Math.min(cameraRef.current.zoom, PRESENT_MIN_ZOOM)) };
    }, [viewport]);

    const centerOnPresent = useCallback(() => {
      animateTo(presentCamera());
    }, [animateTo, presentCamera]);

    const fitMultiverse = useCallback(() => {
      const s = propsRef.current.snapshot;
      const r = multiverseRect(s, computeLayout(s));
      if (!r) return;
      // Leave room for the column headers and Present pill above the top lane.
      animateTo(cameraForRect({ ...r, top: r.top - 70 }, viewport(), 60, 1.35));
    }, [animateTo, viewport]);

    const focusBoard = useCallback(
      (l: number, ply: number) => {
        const s = propsRef.current.snapshot;
        const tl = s.timelines.find((t) => t.id === l);
        if (!tl) return;
        const clampedPly = Math.max(tl.start_ply, Math.min(headPly(tl), ply));
        const r = boardRect(l, clampedPly, computeLayout(s));
        animateTo({
          x: (r.left + r.right) / 2,
          y: (r.top + r.bottom) / 2,
          zoom: Math.max(cameraRef.current.zoom, 0.85),
        });
      },
      [animateTo],
    );

    const panBy = useCallback(
      (dx: number, dy: number) => {
        cancelAnimation();
        const cam = cameraRef.current;
        setCamera({ ...cam, x: cam.x + dx / cam.zoom, y: cam.y + dy / cam.zoom });
      },
      [cancelAnimation, setCamera],
    );

    const zoomBy = useCallback(
      (factor: number) => {
        cancelAnimation();
        const cam = cameraRef.current;
        setCamera({ ...cam, zoom: cam.zoom * factor });
      },
      [cancelAnimation, setCamera],
    );

    useImperativeHandle(ref, () => ({ centerOnPresent, fitMultiverse, focusBoard, panBy, zoomBy }), [
      centerOnPresent,
      fitMultiverse,
      focusBoard,
      panBy,
      zoomBy,
    ]);

    // Frame the opening position on a new game; otherwise follow The Present when it moves
    // off-screen (after a submitted turn, an AI turn, or a branch that pulls it back).
    useLayoutEffect(() => {
      const s = propsRef.current.snapshot;
      const m = computeLayout(s);
      const vp = viewport();
      if (lastGameIdRef.current !== gameId) {
        lastGameIdRef.current = gameId;
        cancelAnimation();
        const r = multiverseRect(s, m);
        if (r) setCamera(cameraForRect({ ...r, top: r.top - 70 }, vp, Math.min(vp.width, vp.height) * 0.12, 1.5, 0.4));
        return;
      }
      if (!isRectVisible(presentRect(s, m), 24)) animateTo(presentCamera());
    }, [gameId, snapshot.turn_number, snapshot.present_ply, snapshot.timelines.length]);

    // Redraw whenever anything visible changes.
    useEffect(() => {
      requestRender();
    }, [snapshot, selected, legalMoves, hint, theme, interactive, requestRender]);

    useEffect(() => {
      preloadAllSprites(requestRender);
      // Canvas text can't reflow by itself: redraw once the web fonts have loaded.
      document.fonts?.ready.then(() => requestRender());
      const container = containerRef.current;
      if (!container) return;
      const ro = new ResizeObserver(() => draw());
      ro.observe(container);
      return () => {
        ro.disconnect();
        // Clear the handle too: React dev mode mounts components twice, and a stale handle
        // would make requestRender() believe a frame is still pending, so it never drew again.
        if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
        frameRef.current = null;
        cancelAnimation();
      };
    }, [draw, requestRender, cancelAnimation]);

    const hitAt = useCallback(
      (clientX: number, clientY: number): Coord4D | null => {
        const canvas = canvasRef.current;
        if (!canvas) return null;
        const rect = canvas.getBoundingClientRect();
        const s = propsRef.current.snapshot;
        const w = screenToWorld(clientX - rect.left, clientY - rect.top, cameraRef.current, viewport());
        return hitTestWorld(w.x, w.y, s, computeLayout(s));
      },
      [viewport],
    );

    const updateHover = useCallback(
      (hit: Coord4D | null) => {
        const prev = hoverRef.current;
        const same =
          prev === hit ||
          (prev && hit && prev.l === hit.l && prev.t === hit.t && prev.x === hit.x && prev.y === hit.y);
        if (same) return;
        hoverRef.current = hit;
        const p = propsRef.current;
        const canvas = canvasRef.current;

        let clickable = false;
        if (hit && p.interactive) {
          const isTarget = p.legalMoves.some(
            (m) => m.to.l === hit.l && m.to.t === hit.t && m.to.x === hit.x && m.to.y === hit.y,
          );
          const tl = p.snapshot.timelines.find((t) => t.id === hit.l);
          const board = tl?.boards[hit.t - tl.start_ply];
          const piece = board?.squares[hit.y * board.width + hit.x];
          const ownPlayable =
            !!tl &&
            hit.t === headPly(tl) &&
            colorOfPly(hit.t) === p.snapshot.turn_color &&
            piece?.color === p.snapshot.turn_color;
          clickable = isTarget || ownPlayable;
        }
        if (canvas && !dragRef.current.moved) canvas.style.cursor = clickable ? 'pointer' : 'grab';

        setHoverText(
          hit
            ? `${coordName(hit, p.snapshot.turn_display_offset)} · ${colorOfPly(hit.t)} board`
            : null,
        );
        requestRender();
      },
      [requestRender],
    );

    // Wheel: zoom toward the cursor (ctrl/pinch on trackpads too); horizontal swipes pan.
    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const onWheel = (e: WheelEvent) => {
        e.preventDefault();
        cancelAnimation();
        const scale = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
        const dx = e.deltaX * scale;
        const dy = e.deltaY * scale;
        const cam = cameraRef.current;
        if (!e.ctrlKey && Math.abs(dx) > Math.abs(dy)) {
          setCamera({ ...cam, x: cam.x + dx / cam.zoom });
          return;
        }
        const rect = canvas.getBoundingClientRect();
        const vp = viewport();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const before = screenToWorld(sx, sy, cam, vp);
        const factor = Math.exp(-dy * (e.ctrlKey ? 0.01 : 0.0015));
        const zoom = clampZoom(cam.zoom * factor);
        setCamera({
          zoom,
          x: before.x - (sx - vp.width / 2) / zoom,
          y: before.y - (sy - vp.height / 2) / zoom,
        });
      };
      canvas.addEventListener('wheel', onWheel, { passive: false });
      return () => canvas.removeEventListener('wheel', onWheel);
    }, [cancelAnimation, setCamera, viewport]);

    const beginPinch = () => {
      const pts = [...pointersRef.current.values()];
      if (pts.length < 2) return;
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const mid = { x: (pts[0].x + pts[1].x) / 2 - rect.left, y: (pts[0].y + pts[1].y) / 2 - rect.top };
      pinchRef.current = {
        startDist: Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1,
        startZoom: cameraRef.current.zoom,
        anchorWorld: screenToWorld(mid.x, mid.y, cameraRef.current, viewport()),
      };
    };

    const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
      cancelAnimation();
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Synthetic or already-released pointers can't be captured; panning still works.
      }
      if (pointersRef.current.size >= 2) {
        dragRef.current.moved = true; // a pinch is never a click
        beginPinch();
        return;
      }
      dragRef.current = {
        active: true,
        moved: false,
        startX: e.clientX,
        startY: e.clientY,
        camX: cameraRef.current.x,
        camY: cameraRef.current.y,
      };
    };

    const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (pointersRef.current.has(e.pointerId)) {
        pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }

      const pinch = pinchRef.current;
      if (pinch && pointersRef.current.size >= 2) {
        const pts = [...pointersRef.current.values()];
        const rect = e.currentTarget.getBoundingClientRect();
        const vp = viewport();
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) || 1;
        const mid = { x: (pts[0].x + pts[1].x) / 2 - rect.left, y: (pts[0].y + pts[1].y) / 2 - rect.top };
        const zoom = clampZoom(pinch.startZoom * (dist / pinch.startDist));
        setCamera({
          zoom,
          x: pinch.anchorWorld.x - (mid.x - vp.width / 2) / zoom,
          y: pinch.anchorWorld.y - (mid.y - vp.height / 2) / zoom,
        });
        return;
      }

      const drag = dragRef.current;
      if (drag.active) {
        const dx = e.clientX - drag.startX;
        const dy = e.clientY - drag.startY;
        const threshold = e.pointerType === 'mouse' ? 4 : 9;
        if (!drag.moved && Math.hypot(dx, dy) > threshold) {
          drag.moved = true;
          e.currentTarget.style.cursor = 'grabbing';
        }
        if (drag.moved) {
          const zoom = cameraRef.current.zoom;
          setCamera({ zoom, x: drag.camX - dx / zoom, y: drag.camY - dy / zoom });
          return;
        }
      }

      if (e.pointerType === 'mouse') updateHover(hitAt(e.clientX, e.clientY));
    };

    const endPointer = (e: React.PointerEvent<HTMLCanvasElement>, allowClick: boolean) => {
      pointersRef.current.delete(e.pointerId);
      if (pinchRef.current) {
        if (pointersRef.current.size < 2) {
          pinchRef.current = null;
          const rest = [...pointersRef.current.values()][0];
          if (rest) {
            // Continue panning with the remaining finger without jumping.
            dragRef.current = {
              active: true,
              moved: true,
              startX: rest.x,
              startY: rest.y,
              camX: cameraRef.current.x,
              camY: cameraRef.current.y,
            };
          } else {
            dragRef.current.active = false;
          }
        }
        return;
      }
      const drag = dragRef.current;
      if (!drag.active) return;
      drag.active = false;
      e.currentTarget.style.cursor = 'grab';
      const wasClick = !drag.moved && (e.pointerType !== 'mouse' || e.button === 0);
      drag.moved = false;
      if (allowClick && wasClick) {
        const hit = hitAt(e.clientX, e.clientY);
        if (e.pointerType === 'mouse') updateHover(hit);
        onSquareClick(hit);
      }
    };

    const zoomButton = (factor: number) => {
      const cam = cameraRef.current;
      animateTo({ ...cam, zoom: cam.zoom * factor }, 200);
    };

    return (
      <div className="canvas-pane" ref={containerRef} data-tour="canvas">
        <canvas
          ref={canvasRef}
          className="multiverse-canvas"
          aria-label="Multiverse board view. Drag to pan, scroll or pinch to zoom."
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={(e) => endPointer(e, true)}
          onPointerCancel={(e) => endPointer(e, false)}
          onPointerLeave={(e) => {
            if (e.pointerType === 'mouse' && !dragRef.current.active) updateHover(null);
          }}
          onContextMenu={(e) => e.preventDefault()}
        />

        <div className="canvas-hud-top">
          {aiThinking && (
            <div className="hud-pill">
              <Loader2 size={13} className="spin" /> The computer is thinking…
            </div>
          )}
          {snapshot.check_rays.length > 0 && snapshot.status === 'Ongoing' && (
            <div className="hud-pill red">
              Check! {snapshot.check_rays.length} threat{snapshot.check_rays.length > 1 ? 's' : ''}
            </div>
          )}
          {autoSubmitPending ? (
            <div className="hud-pill green">
              <Loader2 size={13} className="spin" /> Submitting… click a piece to keep playing
            </div>
          ) : (
            snapshot.can_submit &&
            snapshot.status === 'Ongoing' &&
            interactive && <div className="hud-pill green">Ready: press Enter to submit</div>
          )}
        </div>

        <div className="canvas-hud-bottom">
          <button className="btn icon-btn" onClick={() => zoomButton(1 / 1.2)} title="Zoom out (−)" aria-label="Zoom out">
            <Minus size={14} />
          </button>
          <span className="zoom-label" aria-live="off">
            {zoomPct}%
          </span>
          <button className="btn icon-btn" onClick={() => zoomButton(1.2)} title="Zoom in (+)" aria-label="Zoom in">
            <Plus size={14} />
          </button>
          <span className="hud-divider" />
          <button
            className="btn btn-compact present-btn"
            onClick={centerOnPresent}
            title={`The Present is ${snapshot.present_ply % 2 === 0 ? 'White' : 'Black'}'s turn ${
              Math.floor(snapshot.present_ply / 2) + snapshot.turn_display_offset
            }. Click (or press C) to center on it.`}
            data-tour="present"
          >
            <Crosshair size={14} /> <span className="hide-sm">Present</span>
            <span className="present-turn">
              T{Math.floor(snapshot.present_ply / 2) + snapshot.turn_display_offset}
            </span>
          </button>
          <button className="btn btn-compact" onClick={fitMultiverse} title="Fit the whole multiverse (F)">
            <Maximize2 size={14} /> <span className="hide-sm">Fit</span>
          </button>
          <button
            className={`btn icon-btn ${showLegend ? 'is-on' : ''}`}
            onClick={onToggleLegend}
            title="Show colour legend"
            aria-pressed={showLegend}
            aria-label="Toggle legend"
          >
            <Info size={14} />
          </button>
          {hoverText && <span className="hover-readout hide-sm">{hoverText}</span>}
        </div>

        {showLegend && (
          <div className="canvas-legend" role="note" aria-label="Legend">
            <div className="legend-row">
              <span className="legend-swatch present" /> The Present
            </div>
            <div className="legend-row">
              <span className="legend-swatch required" /> Board you must play
            </div>
            <div className="legend-row">
              <span className="legend-swatch optional" /> Board you may play
            </div>
            <div className="legend-row">
              <span className="legend-swatch dot" /> Move on the same board
            </div>
            <div className="legend-row">
              <span className="legend-swatch jump" /> 4D move (time / timeline)
            </div>
            <div className="legend-row">
              <span className="legend-swatch branch" /> New timeline (branch)
            </div>
            <div className="legend-row">
              <span className="legend-swatch check" /> Check threat
            </div>
          </div>
        )}
      </div>
    );
  },
);
