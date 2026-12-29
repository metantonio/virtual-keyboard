import React, { useEffect, useRef, useState } from 'react';
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';
import type { FingerState, KeyRect, SurfaceQuad } from '../types/keyboard';
import { applyHomography, computeHomography, UNIT_QUAD } from '../utils/homography';

const HAND_CONNECTIONS: Array<[number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17],
];

const CORNER_LABELS = ['TL', 'TR', 'BR', 'BL'];

interface SurfaceProjectionViewProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  surfaceQuad: SurfaceQuad;
  onSurfaceQuadChange: (quad: SurfaceQuad) => void;
  keyRects: KeyRect[];
  shiftActive: boolean;
  mirrorCamera: boolean;
  calibrateMode: boolean;
  handsRef: React.MutableRefObject<NormalizedLandmark[][]>;
  fingersRef: React.MutableRefObject<FingerState[]>;
  flashedKeysRef: React.MutableRefObject<Map<string, number>>;
  cameraReady: boolean;
  statusMessage: string;
}

export const SurfaceProjectionView: React.FC<SurfaceProjectionViewProps> = ({
  videoRef,
  surfaceQuad,
  onSurfaceQuadChange,
  keyRects,
  shiftActive,
  mirrorCamera,
  calibrateMode,
  handsRef,
  fingersRef,
  flashedKeysRef,
  cameraReady,
  statusMessage,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [draggingCorner, setDraggingCorner] = useState<number | null>(null);

  // Render loop for AR surface keyboard projection + hand skeleton overlay
  useEffect(() => {
    let rafId = 0;

    const render = () => {
      const canvas = canvasRef.current;
      const container = containerRef.current;
      if (canvas && container) {
        const dpr = window.devicePixelRatio || 1;
        const rect = container.getBoundingClientRect();
        const targetW = Math.max(1, Math.round(rect.width * dpr));
        const targetH = Math.max(1, Math.round(rect.height * dpr));

        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          const w = rect.width;
          const h = rect.height;
          ctx.clearRect(0, 0, w, h);

          const H = computeHomography(UNIT_QUAD, surfaceQuad);
          const now = performance.now();

          if (H) {
            const toPx = (u: number, v: number) => {
              const p = applyHomography(H, { x: u, y: v });
              return { x: p.x * w, y: p.y * h };
            };

            // 1. Projected keyboard deck base on flat surface
            const c0 = toPx(0, 0);
            const c1 = toPx(1, 0);
            const c2 = toPx(1, 1);
            const c3 = toPx(0, 1);

            ctx.beginPath();
            ctx.moveTo(c0.x, c0.y);
            ctx.lineTo(c1.x, c1.y);
            ctx.lineTo(c2.x, c2.y);
            ctx.lineTo(c3.x, c3.y);
            ctx.closePath();
            ctx.fillStyle = 'rgba(10, 18, 34, 0.58)';
            ctx.fill();
            ctx.lineWidth = calibrateMode ? 2.5 : 1.8;
            ctx.strokeStyle = calibrateMode
              ? 'rgba(250, 204, 21, 0.95)'
              : 'rgba(56, 189, 248, 0.72)';
            ctx.stroke();

            // Subtle surface alignment label
            ctx.font = '600 11px Inter, system-ui, sans-serif';
            ctx.fillStyle = calibrateMode ? '#fde047' : 'rgba(125, 211, 252, 0.85)';
            ctx.textAlign = 'left';
            ctx.textBaseline = 'bottom';
            ctx.fillText(
              calibrateMode
                ? 'CALIBRATING SURFACE — DRAG CORNERS TO MATCH YOUR DESK'
                : 'PROJECTED DESK SURFACE',
              c0.x + 6,
              c0.y - 6
            );

            // Hovered key codes
            const hoveredCodes = new Set<string>();
            for (const f of fingersRef.current) {
              if (f.hoveredKeyCode) hoveredCodes.add(f.hoveredKeyCode);
            }

            // 2. Draw every key in true perspective
            for (const kr of keyRects) {
              const pTL = toPx(kr.u0, kr.v0);
              const pTR = toPx(kr.u1, kr.v0);
              const pBR = toPx(kr.u1, kr.v1);
              const pBL = toPx(kr.u0, kr.v1);

              const isHovered = hoveredCodes.has(kr.key.code);
              const flashTime = flashedKeysRef.current.get(kr.key.code) ?? 0;
              const isFlashing = now - flashTime < 220;
              const isShiftLit = kr.key.action === 'shift' && shiftActive;

              ctx.beginPath();
              ctx.moveTo(pTL.x, pTL.y);
              ctx.lineTo(pTR.x, pTR.y);
              ctx.lineTo(pBR.x, pBR.y);
              ctx.lineTo(pBL.x, pBL.y);
              ctx.closePath();

              if (isFlashing) {
                ctx.fillStyle = 'rgba(16, 185, 129, 0.85)';
                ctx.strokeStyle = '#6ee7b7';
                ctx.lineWidth = 2;
              } else if (isHovered) {
                ctx.fillStyle = 'rgba(56, 189, 248, 0.55)';
                ctx.strokeStyle = '#7dd3fc';
                ctx.lineWidth = 1.8;
              } else if (isShiftLit) {
                ctx.fillStyle = 'rgba(139, 92, 246, 0.65)';
                ctx.strokeStyle = '#c4b5fd';
                ctx.lineWidth = 1.5;
              } else if (kr.key.action) {
                ctx.fillStyle = 'rgba(30, 41, 59, 0.72)';
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.45)';
                ctx.lineWidth = 1;
              } else {
                ctx.fillStyle = 'rgba(15, 23, 42, 0.68)';
                ctx.strokeStyle = 'rgba(148, 163, 184, 0.4)';
                ctx.lineWidth = 1;
              }

              ctx.fill();
              ctx.stroke();

              // Key label centered in perspective quad
              const center = toPx((kr.u0 + kr.u1) * 0.5, (kr.v0 + kr.v1) * 0.5);
              const keyWidthPx = Math.hypot(pTR.x - pTL.x, pTR.y - pTL.y);
              const fontSize = Math.max(9, Math.min(18, keyWidthPx * 0.34));
              ctx.font = `600 ${fontSize}px Inter, system-ui, sans-serif`;
              ctx.fillStyle = isFlashing || isHovered ? '#ffffff' : '#e2e8f0';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';

              const label =
                shiftActive && kr.key.shiftLabel ? kr.key.shiftLabel : kr.key.label;
              ctx.fillText(label, center.x, center.y);
            }
          }

          // 3. Draw hand skeletons
          for (const landmarks of handsRef.current) {
            ctx.strokeStyle = 'rgba(148, 163, 184, 0.5)';
            ctx.lineWidth = 2;
            for (const [a, b] of HAND_CONNECTIONS) {
              const la = landmarks[a];
              const lb = landmarks[b];
              if (!la || !lb) continue;
              const ax = (mirrorCamera ? 1 - la.x : la.x) * w;
              const ay = la.y * h;
              const bx = (mirrorCamera ? 1 - lb.x : lb.x) * w;
              const by = lb.y * h;
              ctx.beginPath();
              ctx.moveTo(ax, ay);
              ctx.lineTo(bx, by);
              ctx.stroke();
            }
          }

          // 4. Draw tracked fingertip reticles & dwell rings
          for (const finger of fingersRef.current) {
            const fx = finger.screenX * w;
            const fy = finger.screenY * h;

            // Dwell progress ring
            if (finger.dwellProgress > 0.02) {
              ctx.beginPath();
              ctx.arc(
                fx,
                fy,
                16,
                -Math.PI / 2,
                -Math.PI / 2 + Math.PI * 2 * finger.dwellProgress
              );
              ctx.strokeStyle = '#34d399';
              ctx.lineWidth = 3;
              ctx.stroke();
            }

            // Outer ring
            ctx.beginPath();
            ctx.arc(fx, fy, finger.justTapped ? 14 : 9, 0, Math.PI * 2);
            ctx.strokeStyle = finger.justTapped
              ? '#34d399'
              : finger.isOverSurface
              ? '#38bdf8'
              : '#f472b6';
            ctx.lineWidth = 2.2;
            ctx.stroke();

            // Inner dot
            ctx.beginPath();
            ctx.arc(fx, fy, 3.5, 0, Math.PI * 2);
            ctx.fillStyle = '#ffffff';
            ctx.fill();
          }

          // 5. Calibration corner handles
          if (calibrateMode) {
            surfaceQuad.forEach((pt, idx) => {
              const cx = pt.x * w;
              const cy = pt.y * h;
              ctx.beginPath();
              ctx.arc(cx, cy, 12, 0, Math.PI * 2);
              ctx.fillStyle = draggingCorner === idx ? '#facc15' : 'rgba(250, 204, 21, 0.28)';
              ctx.fill();
              ctx.lineWidth = 2;
              ctx.strokeStyle = '#fde047';
              ctx.stroke();

              ctx.font = '700 10px Inter, system-ui, sans-serif';
              ctx.fillStyle = draggingCorner === idx ? '#0f172a' : '#fef08a';
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.fillText(CORNER_LABELS[idx], cx, cy);
            });
          }

          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [
    surfaceQuad,
    keyRects,
    shiftActive,
    mirrorCamera,
    calibrateMode,
    draggingCorner,
    handsRef,
    fingersRef,
    flashedKeysRef,
  ]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!calibrateMode || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;

    let closestIdx = -1;
    let minDist = 0.055;
    surfaceQuad.forEach((pt, idx) => {
      const d = Math.hypot(pt.x - nx, pt.y - ny);
      if (d < minDist) {
        minDist = d;
        closestIdx = idx;
      }
    });

    if (closestIdx !== -1) {
      setDraggingCorner(closestIdx);
      e.currentTarget.setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingCorner === null || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const nx = Math.max(0.02, Math.min(0.98, (e.clientX - rect.left) / rect.width));
    const ny = Math.max(0.02, Math.min(0.98, (e.clientY - rect.top) / rect.height));

    const next: SurfaceQuad = [...surfaceQuad] as SurfaceQuad;
    next[draggingCorner] = { x: nx, y: ny };
    onSurfaceQuadChange(next);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (draggingCorner !== null) {
      setDraggingCorner(null);
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div ref={containerRef} className="projection-viewport">
      <video
        ref={videoRef}
        playsInline
        muted
        className={`camera-video ${mirrorCamera ? 'mirrored' : ''}`}
      />
      <canvas
        ref={canvasRef}
        className={`projection-canvas ${calibrateMode ? 'calibrating' : ''}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
      />
      {!cameraReady && (
        <div className="camera-placeholder">
          <div className="placeholder-badge">{statusMessage}</div>
        </div>
      )}
    </div>
  );
};
