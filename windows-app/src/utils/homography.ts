import type { Point2D, SurfaceQuad } from '../types/keyboard';

/** 3x3 homography matrix stored in row-major order (9 numbers) */
export type Matrix3x3 = [
  number, number, number,
  number, number, number,
  number, number, number,
];

function solveLinearSystem(A: number[][], b: number[]): number[] | null {
  const n = b.length;
  const M = A.map((row, i) => [...row, b[i]]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxVal = Math.abs(M[col][col]);
    for (let r = col + 1; r < n; r++) {
      const val = Math.abs(M[r][col]);
      if (val > maxVal) {
        maxVal = val;
        pivotRow = r;
      }
    }
    if (maxVal < 1e-10) return null;
    if (pivotRow !== col) {
      const tmp = M[col];
      M[col] = M[pivotRow];
      M[pivotRow] = tmp;
    }

    const pivot = M[col][col];
    for (let j = col; j <= n; j++) {
      M[col][j] /= pivot;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) {
        M[r][j] -= factor * M[col][j];
      }
    }
  }

  return M.map((row) => row[n]);
}

/**
 * Computes homography H mapping source 4 points -> destination 4 points.
 */
export function computeHomography(src: SurfaceQuad, dst: SurfaceQuad): Matrix3x3 | null {
  const A: number[][] = [];
  const b: number[] = [];

  for (let i = 0; i < 4; i++) {
    const { x, y } = src[i];
    const { x: u, y: v } = dst[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]);
    b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]);
    b.push(v);
  }

  const h = solveLinearSystem(A, b);
  if (!h) return null;
  return [h[0], h[1], h[2], h[3], h[4], h[5], h[6], h[7], 1];
}

export const UNIT_QUAD: SurfaceQuad = [
  { x: 0, y: 0 }, // TL
  { x: 1, y: 0 }, // TR
  { x: 1, y: 1 }, // BR
  { x: 0, y: 1 }, // BL
];

/**
 * Applies a 3x3 homography matrix to a 2D point.
 */
export function applyHomography(H: Matrix3x3, p: Point2D): Point2D {
  const w = H[6] * p.x + H[7] * p.y + H[8];
  if (Math.abs(w) < 1e-8) {
    return { x: -1, y: -1 };
  }
  return {
    x: (H[0] * p.x + H[1] * p.y + H[2]) / w,
    y: (H[3] * p.x + H[4] * p.y + H[5]) / w,
  };
}

/**
 * Default perspective trapezoid positioned at the lower half of the camera frame
 * to simulate a keyboard projected flat onto a desk in front of a laptop.
 */
export const DEFAULT_SURFACE_QUAD: SurfaceQuad = [
  { x: 0.2, y: 0.56 },  // Top-Left (farther on desk)
  { x: 0.8, y: 0.56 },  // Top-Right (farther on desk)
  { x: 0.93, y: 0.92 }, // Bottom-Right (closer to laptop)
  { x: 0.07, y: 0.92 }, // Bottom-Left (closer to laptop)
];
