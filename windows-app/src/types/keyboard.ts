export type LayoutId = 'en-US' | 'es-ES';

export type KeyAction = 'backspace' | 'enter' | 'shift' | 'space' | 'toggle_layout' | 'clear';

export interface KeyDefinition {
  code: string;
  label: string;
  shiftLabel?: string;
  action?: KeyAction;
  width: number;
}

export interface KeyboardLayout {
  id: LayoutId;
  name: string;
  shortLabel: string;
  rows: KeyDefinition[][];
}

export interface LayoutsConfig {
  version: number;
  defaultLayout: LayoutId;
  layouts: Record<LayoutId, KeyboardLayout>;
}

export interface KeyRect {
  key: KeyDefinition;
  rowIndex: number;
  colIndex: number;
  u0: number;
  v0: number;
  u1: number;
  v1: number;
}

export interface Point2D {
  x: number;
  y: number;
}

/** Four corners in normalized video space [0..1]: TL, TR, BR, BL */
export type SurfaceQuad = [Point2D, Point2D, Point2D, Point2D];

export type DetectionMode = 'tap' | 'dwell' | 'pinch';

export interface FingerState {
  id: string;
  handIndex: number;
  fingerName: string;
  /** Position in normalized display space (0..1) */
  screenX: number;
  screenY: number;
  z: number;
  /** Position in keyboard surface space (0..1), if inside or near */
  u: number;
  v: number;
  isOverSurface: boolean;
  hoveredKeyCode: string | null;
  dwellProgress: number; // 0..1
  justTapped: boolean;
}

export interface ElectronAPI {
  isElectron: boolean;
  injectKey: (payload: { action?: KeyAction; text?: string }) => Promise<boolean>;
  setAlwaysOnTop: (enabled: boolean) => Promise<boolean>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
}
