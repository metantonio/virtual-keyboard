import type { DetectionMode } from '../types/keyboard';

interface FingerHistory {
  lastY: number;
  lastZ: number;
  lastTime: number;
  smoothedVy: number;
  peakDownVy: number;
  peakDownTime: number;
  lastTriggerTime: number;
  dwellKeyCode: string | null;
  dwellStartTime: number;
  wasPinched: boolean;
}

export interface TapDetectorConfig {
  mode: DetectionMode;
  /** 0.2 (strict) .. 1.0 (very sensitive) */
  sensitivity: number;
  /** Cooldown per finger in milliseconds */
  cooldownMs: number;
  /** Hold duration for dwell mode in milliseconds */
  dwellMs: number;
}

export interface FingerSample {
  id: string;
  screenY: number;
  z: number;
  hoveredKeyCode: string | null;
  /** Distance between thumb tip and index tip in normalized coords (used in pinch mode) */
  pinchDistance: number;
  now: number;
}

export interface TapResult {
  triggered: boolean;
  dwellProgress: number;
}

export class MultiFingerTapDetector {
  private history = new Map<string, FingerHistory>();

  reset() {
    this.history.clear();
  }

  pruneInactive(activeIds: Set<string>) {
    for (const id of this.history.keys()) {
      if (!activeIds.has(id)) {
        this.history.delete(id);
      }
    }
  }

  update(sample: FingerSample, config: TapDetectorConfig): TapResult {
    const prev = this.history.get(sample.id);
    if (!prev) {
      this.history.set(sample.id, {
        lastY: sample.screenY,
        lastZ: sample.z,
        lastTime: sample.now,
        smoothedVy: 0,
        peakDownVy: 0,
        peakDownTime: 0,
        lastTriggerTime: 0,
        dwellKeyCode: sample.hoveredKeyCode,
        dwellStartTime: sample.hoveredKeyCode ? sample.now : 0,
        wasPinched: false,
      });
      return { triggered: false, dwellProgress: 0 };
    }

    const dt = Math.max(0.008, (sample.now - prev.lastTime) / 1000);
    const rawVy = (sample.screenY - prev.lastY) / dt; // +y is downward on screen
    const smoothedVy = prev.smoothedVy * 0.55 + rawVy * 0.45;

    const inCooldown = sample.now - prev.lastTriggerTime < config.cooldownMs;
    let triggered = false;
    let dwellProgress = 0;

    if (config.mode === 'tap') {
      // Sensitivity maps downward velocity threshold: lower threshold = easier tap
      const velocityThreshold = 0.55 - config.sensitivity * 0.34; // ~0.21..0.48 screen heights/sec
      const stopThreshold = velocityThreshold * 0.35;

      if (smoothedVy > velocityThreshold) {
        prev.peakDownVy = Math.max(prev.peakDownVy, smoothedVy);
        prev.peakDownTime = sample.now;
      }

      // Detect impact/rebound on flat surface: finger was moving down quickly and abruptly slowed/rebounded
      const recentDownstroke = sample.now - prev.peakDownTime < 160;
      const decelerated = smoothedVy < stopThreshold;

      if (
        !inCooldown &&
        sample.hoveredKeyCode &&
        prev.peakDownVy > velocityThreshold &&
        recentDownstroke &&
        decelerated
      ) {
        triggered = true;
        prev.lastTriggerTime = sample.now;
        prev.peakDownVy = 0;
        prev.peakDownTime = 0;
      } else if (sample.now - prev.peakDownTime > 220) {
        prev.peakDownVy = 0;
      }
    } else if (config.mode === 'dwell') {
      if (!sample.hoveredKeyCode) {
        prev.dwellKeyCode = null;
        prev.dwellStartTime = 0;
      } else if (prev.dwellKeyCode !== sample.hoveredKeyCode) {
        prev.dwellKeyCode = sample.hoveredKeyCode;
        prev.dwellStartTime = sample.now;
      } else if (!inCooldown) {
        const elapsed = sample.now - prev.dwellStartTime;
        dwellProgress = Math.min(1, elapsed / config.dwellMs);
        if (elapsed >= config.dwellMs) {
          triggered = true;
          prev.lastTriggerTime = sample.now;
          prev.dwellStartTime = sample.now + config.cooldownMs;
          dwellProgress = 1;
        }
      }
    } else if (config.mode === 'pinch') {
      const pinchThreshold = 0.035 + config.sensitivity * 0.03; // ~0.04..0.065
      const isPinched = sample.pinchDistance < pinchThreshold;
      if (!inCooldown && sample.hoveredKeyCode && isPinched && !prev.wasPinched) {
        triggered = true;
        prev.lastTriggerTime = sample.now;
      }
      prev.wasPinched = isPinched;
    }

    prev.lastY = sample.screenY;
    prev.lastZ = sample.z;
    prev.lastTime = sample.now;
    prev.smoothedVy = smoothedVy;

    return { triggered, dwellProgress };
  }
}
