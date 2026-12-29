import React, { useCallback, useMemo, useRef, useState } from 'react';
import type { HandLandmarkerResult, NormalizedLandmark } from '@mediapipe/tasks-vision';
import rawLayouts from '@shared/layouts/keyboard-layouts.json';
import type {
  DetectionMode,
  FingerState,
  KeyDefinition,
  LayoutId,
  LayoutsConfig,
  SurfaceQuad,
} from './types/keyboard';
import {
  applyHomography,
  computeHomography,
  DEFAULT_SURFACE_QUAD,
  UNIT_QUAD,
} from './utils/homography';
import { buildKeyRects, findKeyAt } from './utils/keyboardGeometry';
import { MultiFingerTapDetector } from './utils/tapDetector';
import { playKeyClick } from './utils/sound';
import { useHandTracker } from './hooks/useHandTracker';
import { SurfaceProjectionView } from './components/SurfaceProjectionView';
import { FlatKeyboardPreview } from './components/FlatKeyboardPreview';

const layoutsConfig = rawLayouts as LayoutsConfig;

type FingerPreset = 'index' | 'index-middle' | 'all';

const FINGER_INDICES: Record<FingerPreset, Array<{ idx: number; name: string }>> = {
  index: [{ idx: 8, name: 'index' }],
  'index-middle': [
    { idx: 8, name: 'index' },
    { idx: 12, name: 'middle' },
  ],
  all: [
    { idx: 4, name: 'thumb' },
    { idx: 8, name: 'index' },
    { idx: 12, name: 'middle' },
    { idx: 16, name: 'ring' },
    { idx: 20, name: 'pinky' },
  ],
};

export const App: React.FC = () => {
  const isElectron = Boolean(window.electronAPI?.isElectron);

  const [cameraEnabled, setCameraEnabled] = useState(true);
  const [layoutId, setLayoutId] = useState<LayoutId>(layoutsConfig.defaultLayout);
  const [shiftActive, setShiftActive] = useState(false);
  const [mirrorCamera, setMirrorCamera] = useState(true);
  const [calibrateMode, setCalibrateMode] = useState(false);
  const [surfaceQuad, setSurfaceQuad] = useState<SurfaceQuad>(DEFAULT_SURFACE_QUAD);

  const [detectionMode, setDetectionMode] = useState<DetectionMode>('tap');
  const [fingerPreset, setFingerPreset] = useState<FingerPreset>('index');
  const [sensitivity, setSensitivity] = useState(0.65);
  const [soundEnabled, setSoundEnabled] = useState(true);

  const [osInjectionEnabled, setOsInjectionEnabled] = useState(false);
  const [alwaysOnTop, setAlwaysOnTop] = useState(false);

  const [typedText, setTypedText] = useState('');
  const [hoveredKeyCodes, setHoveredKeyCodes] = useState<string[]>([]);
  const [lastPressedCode, setLastPressedCode] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const handsRef = useRef<NormalizedLandmark[][]>([]);
  const fingersRef = useRef<FingerState[]>([]);
  const flashedKeysRef = useRef<Map<string, number>>(new Map());
  const detectorRef = useRef(new MultiFingerTapDetector());

  const activeLayout = layoutsConfig.layouts[layoutId];
  const keyRects = useMemo(() => buildKeyRects(activeLayout), [activeLayout]);
  const inverseHomography = useMemo(
    () => computeHomography(surfaceQuad, UNIT_QUAD),
    [surfaceQuad]
  );

  // Refs for latest values inside high-frequency MediaPipe callback
  const stateRef = useRef({
    keyRects,
    inverseHomography,
    mirrorCamera,
    detectionMode,
    fingerPreset,
    sensitivity,
    shiftActive,
    soundEnabled,
    osInjectionEnabled,
  });
  stateRef.current = {
    keyRects,
    inverseHomography,
    mirrorCamera,
    detectionMode,
    fingerPreset,
    sensitivity,
    shiftActive,
    soundEnabled,
    osInjectionEnabled,
  };

  const triggerKey = useCallback((key: KeyDefinition) => {
    const now = performance.now();
    flashedKeysRef.current.set(key.code, now);
    setLastPressedCode(key.code);
    setTimeout(() => {
      setLastPressedCode((curr) => (curr === key.code ? null : curr));
    }, 180);

    if (stateRef.current.soundEnabled) {
      playKeyClick(Boolean(key.action));
    }

    if (key.action === 'shift') {
      setShiftActive((s) => !s);
      return;
    }

    if (key.action === 'toggle_layout') {
      setLayoutId((prev) => (prev === 'en-US' ? 'es-ES' : 'en-US'));
      return;
    }

    if (key.action === 'clear') {
      setTypedText('');
      return;
    }

    if (key.action === 'backspace') {
      setTypedText((prev) => prev.slice(0, -1));
      if (stateRef.current.osInjectionEnabled && window.electronAPI) {
        void window.electronAPI.injectKey({ action: 'backspace' });
      }
      return;
    }

    if (key.action === 'enter') {
      setTypedText((prev) => prev + '\n');
      if (stateRef.current.osInjectionEnabled && window.electronAPI) {
        void window.electronAPI.injectKey({ action: 'enter' });
      }
      return;
    }

    if (key.action === 'space') {
      setTypedText((prev) => prev + ' ');
      if (stateRef.current.osInjectionEnabled && window.electronAPI) {
        void window.electronAPI.injectKey({ action: 'space' });
      }
      return;
    }

    const useShift = stateRef.current.shiftActive;
    const outputChar = useShift && key.shiftLabel ? key.shiftLabel : key.label;
    setTypedText((prev) => prev + outputChar);
    if (useShift) {
      setShiftActive(false);
    }

    if (stateRef.current.osInjectionEnabled && window.electronAPI) {
      void window.electronAPI.injectKey({ text: outputChar });
    }
  }, []);

  const handleHandResults = useCallback(
    (result: HandLandmarkerResult, now: number) => {
      const {
        keyRects: rects,
        inverseHomography: Hinv,
        mirrorCamera: mirrored,
        detectionMode: mode,
        fingerPreset: preset,
        sensitivity: sens,
      } = stateRef.current;

      const landmarksList = result.landmarks ?? [];
      handsRef.current = landmarksList;

      const trackedFingers = FINGER_INDICES[preset];
      const nextFingers: FingerState[] = [];
      const activeIds = new Set<string>();
      const hovered: string[] = [];

      landmarksList.forEach((hand, handIndex) => {
        const thumbTip = hand[4];
        const indexTip = hand[8];
        const pinchDist =
          thumbTip && indexTip
            ? Math.hypot(thumbTip.x - indexTip.x, thumbTip.y - indexTip.y)
            : 1;

        for (const f of trackedFingers) {
          const lm = hand[f.idx];
          if (!lm) continue;

          const screenX = mirrored ? 1 - lm.x : lm.x;
          const screenY = lm.y;
          const id = `h${handIndex}-${f.name}`;
          activeIds.add(id);

          let u = -1;
          let v = -1;
          let isOverSurface = false;
          let hoveredKey: KeyDefinition | null = null;

          if (Hinv) {
            const surfacePt = applyHomography(Hinv, { x: screenX, y: screenY });
            u = surfacePt.x;
            v = surfacePt.y;
            isOverSurface = u >= 0 && u <= 1 && v >= 0 && v <= 1;
            if (isOverSurface) {
              const hit = findKeyAt(rects, u, v);
              if (hit) {
                hoveredKey = hit.key;
                hovered.push(hit.key.code);
              }
            }
          }

          const tapResult = detectorRef.current.update(
            {
              id,
              screenY,
              z: lm.z,
              hoveredKeyCode: hoveredKey?.code ?? null,
              pinchDistance: pinchDist,
              now,
            },
            {
              mode,
              sensitivity: sens,
              cooldownMs: mode === 'dwell' ? 420 : 280,
              dwellMs: Math.round(620 - sens * 320), // ~300..560ms
            }
          );

          if (tapResult.triggered && hoveredKey) {
            triggerKey(hoveredKey);
          }

          nextFingers.push({
            id,
            handIndex,
            fingerName: f.name,
            screenX,
            screenY,
            z: lm.z,
            u,
            v,
            isOverSurface,
            hoveredKeyCode: hoveredKey?.code ?? null,
            dwellProgress: tapResult.dwellProgress,
            justTapped: tapResult.triggered,
          });
        }
      });

      detectorRef.current.pruneInactive(activeIds);
      fingersRef.current = nextFingers;
      setHoveredKeyCodes((prev) => {
        if (prev.length === hovered.length && prev.every((v, i) => v === hovered[i])) {
          return prev;
        }
        return hovered;
      });
    },
    [triggerKey]
  );

  const { status, errorMessage, fps } = useHandTracker({
    enabled: cameraEnabled,
    videoRef,
    onResults: handleHandResults,
  });

  const handleToggleAlwaysOnTop = async () => {
    const next = !alwaysOnTop;
    setAlwaysOnTop(next);
    if (window.electronAPI) {
      await window.electronAPI.setAlwaysOnTop(next);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(typedText);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 1400);
    } catch {
      // Clipboard may be unavailable in restricted context
    }
  };

  const statusText =
    status === 'loading-model'
      ? 'Loading MediaPipe Hand Landmarker…'
      : status === 'starting-camera'
      ? 'Starting webcam…'
      : status === 'error'
      ? errorMessage ?? 'Camera error'
      : status === 'idle'
      ? 'Camera paused'
      : `Live • ${fps} FPS`;

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="brand">
          <span className="brand-dot" data-ready={status === 'ready'} />
          <div>
            <h1>Virtual Surface Keyboard</h1>
            <span className="subtitle">Windows Camera Projection &amp; Hand Tracking</span>
          </div>
        </div>

        <div className="topbar-controls">
          <div className="pill-status">{statusText}</div>

          <div className="segmented" role="group" aria-label="Keyboard layout">
            <button
              type="button"
              className={layoutId === 'en-US' ? 'active' : ''}
              onClick={() => setLayoutId('en-US')}
            >
              QWERTY US
            </button>
            <button
              type="button"
              className={layoutId === 'es-ES' ? 'active' : ''}
              onClick={() => setLayoutId('es-ES')}
            >
              QWERTY ES (Ñ)
            </button>
          </div>

          <button
            type="button"
            className={`btn ${cameraEnabled ? 'btn-secondary' : 'btn-primary'}`}
            onClick={() => setCameraEnabled((v) => !v)}
          >
            {cameraEnabled ? 'Pause Camera' : 'Start Camera'}
          </button>
        </div>
      </header>

      <main className="workspace">
        <section className="stage-column">
          <div className="stage-header">
            <div className="stage-title">
              <strong>Surface Projection Preview</strong>
              <span className="hint">
                Align the projected grid with your desk so you know where to tap.
              </span>
            </div>
            <div className="stage-actions">
              <button
                type="button"
                className={`btn ${calibrateMode ? 'btn-warning' : 'btn-secondary'}`}
                onClick={() => setCalibrateMode((c) => !c)}
              >
                {calibrateMode ? 'Done Calibrating' : 'Calibrate Surface'}
              </button>
              <button
                type="button"
                className="btn btn-ghost"
                onClick={() => setSurfaceQuad(DEFAULT_SURFACE_QUAD)}
              >
                Reset Perspective
              </button>
              <button
                type="button"
                className={`btn ${mirrorCamera ? 'btn-secondary' : 'btn-ghost'}`}
                onClick={() => setMirrorCamera((m) => !m)}
              >
                Mirror: {mirrorCamera ? 'ON' : 'OFF'}
              </button>
            </div>
          </div>

          <SurfaceProjectionView
            videoRef={videoRef}
            surfaceQuad={surfaceQuad}
            onSurfaceQuadChange={setSurfaceQuad}
            keyRects={keyRects}
            shiftActive={shiftActive}
            mirrorCamera={mirrorCamera}
            calibrateMode={calibrateMode}
            handsRef={handsRef}
            fingersRef={fingersRef}
            flashedKeysRef={flashedKeysRef}
            cameraReady={status === 'ready'}
            statusMessage={statusText}
          />
        </section>

        <aside className="controls-column">
          <div className="card">
            <h2>Tap Detection</h2>
            <label className="field-label">Mode</label>
            <div className="segmented full">
              <button
                type="button"
                className={detectionMode === 'tap' ? 'active' : ''}
                onClick={() => {
                  detectorRef.current.reset();
                  setDetectionMode('tap');
                }}
              >
                Desk Tap
              </button>
              <button
                type="button"
                className={detectionMode === 'dwell' ? 'active' : ''}
                onClick={() => {
                  detectorRef.current.reset();
                  setDetectionMode('dwell');
                }}
              >
                Dwell
              </button>
              <button
                type="button"
                className={detectionMode === 'pinch' ? 'active' : ''}
                onClick={() => {
                  detectorRef.current.reset();
                  setDetectionMode('pinch');
                }}
              >
                Pinch
              </button>
            </div>

            <label className="field-label">Tracked Fingers</label>
            <div className="segmented full">
              <button
                type="button"
                className={fingerPreset === 'index' ? 'active' : ''}
                onClick={() => setFingerPreset('index')}
              >
                Index
              </button>
              <button
                type="button"
                className={fingerPreset === 'index-middle' ? 'active' : ''}
                onClick={() => setFingerPreset('index-middle')}
              >
                Index+Mid
              </button>
              <button
                type="button"
                className={fingerPreset === 'all' ? 'active' : ''}
                onClick={() => setFingerPreset('all')}
              >
                All 10
              </button>
            </div>

            <label className="field-label">
              Sensitivity <span>{Math.round(sensitivity * 100)}%</span>
            </label>
            <input
              type="range"
              min={0.2}
              max={1}
              step={0.05}
              value={sensitivity}
              onChange={(e) => setSensitivity(Number(e.target.value))}
            />

            <label className="toggle-row">
              <input
                type="checkbox"
                checked={soundEnabled}
                onChange={(e) => setSoundEnabled(e.target.checked)}
              />
              <span>Key click audio feedback</span>
            </label>
          </div>

          <div className="card">
            <h2>Windows Output</h2>
            <label className="toggle-row">
              <input
                type="checkbox"
                disabled={!isElectron}
                checked={osInjectionEnabled}
                onChange={(e) => setOsInjectionEnabled(e.target.checked)}
              />
              <span>Inject keystrokes into Windows</span>
            </label>

            <label className="toggle-row">
              <input
                type="checkbox"
                disabled={!isElectron}
                checked={alwaysOnTop}
                onChange={handleToggleAlwaysOnTop}
              />
              <span>Always on top window</span>
            </label>

            <p className="card-note">
              {isElectron
                ? 'Enable OS injection + Always on Top, then click into Notepad, Word, or your browser to type directly from your desk surface.'
                : 'Running in browser mode. Launch via "npm run electron:dev" to enable system-wide Windows keystroke injection.'}
            </p>
          </div>
        </aside>
      </main>

      <section className="bottom-deck">
        <div className="output-bar">
          <textarea
            className="text-output"
            value={typedText}
            onChange={(e) => setTypedText(e.target.value)}
            placeholder="Typed text appears here… (or enable Windows OS Injection in Electron to type into any app)"
            rows={2}
          />
          <div className="output-actions">
            <button type="button" className="btn btn-primary" onClick={handleCopy}>
              {copiedNotice ? 'Copied!' : 'Copy'}
            </button>
            <button
              type="button"
              className="btn btn-ghost"
              onClick={() => setTypedText('')}
            >
              Clear
            </button>
          </div>
        </div>

        <FlatKeyboardPreview
          layout={activeLayout}
          shiftActive={shiftActive}
          hoveredKeyCodes={hoveredKeyCodes}
          lastPressedCode={lastPressedCode}
          onKeyClick={triggerKey}
        />
      </section>
    </div>
  );
};

export default App;
