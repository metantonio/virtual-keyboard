import type { KeyboardLayout, KeyRect } from '../types/keyboard';

const ROW_GAP = 0.018;
const COL_GAP = 0.008;
const PAD_X = 0.02;
const PAD_Y = 0.03;

/**
 * Computes normalized [0..1]x[0..1] rectangles for every key in a layout.
 */
export function buildKeyRects(layout: KeyboardLayout): KeyRect[] {
  const rects: KeyRect[] = [];
  const rowCount = layout.rows.length;
  const usableH = 1 - PAD_Y * 2 - ROW_GAP * (rowCount - 1);
  const rowH = usableH / rowCount;

  layout.rows.forEach((row, rowIndex) => {
    const v0 = PAD_Y + rowIndex * (rowH + ROW_GAP);
    const v1 = v0 + rowH;

    const totalWeight = row.reduce((sum, key) => sum + key.width, 0);
    const usableW = 1 - PAD_X * 2 - COL_GAP * (row.length - 1);

    let cursorU = PAD_X;
    row.forEach((key, colIndex) => {
      const keyW = (key.width / totalWeight) * usableW;
      rects.push({
        key,
        rowIndex,
        colIndex,
        u0: cursorU,
        v0,
        u1: cursorU + keyW,
        v1,
      });
      cursorU += keyW + COL_GAP;
    });
  });

  return rects;
}

/**
 * Finds the key containing normalized surface coordinates (u, v).
 */
export function findKeyAt(rects: KeyRect[], u: number, v: number): KeyRect | null {
  if (u < 0 || u > 1 || v < 0 || v > 1) return null;
  for (const rect of rects) {
    if (u >= rect.u0 && u <= rect.u1 && v >= rect.v0 && v <= rect.v1) {
      return rect;
    }
  }
  return null;
}
