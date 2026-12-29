import { useEffect, useRef, useState } from 'react';
import { FilesetResolver, HandLandmarker, type HandLandmarkerResult } from '@mediapipe/tasks-vision';

export type TrackerStatus = 'idle' | 'loading-model' | 'starting-camera' | 'ready' | 'error';

const WASM_CDN = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304/wasm';
const HAND_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export interface UseHandTrackerOptions {
  enabled: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  onResults: (result: HandLandmarkerResult, now: number) => void;
}

export function useHandTracker({ enabled, videoRef, onResults }: UseHandTrackerOptions) {
  const [status, setStatus] = useState<TrackerStatus>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fps, setFps] = useState<number>(0);

  const landmarkerRef = useRef<HandLandmarker | null>(null);
  const onResultsRef = useRef(onResults);
  onResultsRef.current = onResults;

  useEffect(() => {
    if (!enabled) {
      setStatus('idle');
      return;
    }

    let cancelled = false;
    let stream: MediaStream | null = null;
    let rafId = 0;
    let lastVideoTime = -1;
    let frameCount = 0;
    let lastFpsTick = performance.now();

    async function init() {
      try {
        setErrorMessage(null);
        setStatus('loading-model');

        if (!landmarkerRef.current) {
          const vision = await FilesetResolver.forVisionTasks(WASM_CDN);
          try {
            landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: HAND_MODEL_URL,
                delegate: 'GPU',
              },
              runningMode: 'VIDEO',
              numHands: 2,
              minHandDetectionConfidence: 0.55,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
          } catch {
            // Fallback to CPU if GPU delegate is unavailable
            landmarkerRef.current = await HandLandmarker.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: HAND_MODEL_URL,
                delegate: 'CPU',
              },
              runningMode: 'VIDEO',
              numHands: 2,
              minHandDetectionConfidence: 0.55,
              minHandPresenceConfidence: 0.55,
              minTrackingConfidence: 0.55,
            });
          }
        }

        if (cancelled) return;
        setStatus('starting-camera');

        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            width: { ideal: 1280 },
            height: { ideal: 720 },
            facingMode: 'user',
          },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        const video = videoRef.current;
        if (!video) return;

        video.srcObject = stream;
        await video.play();
        if (cancelled) return;

        setStatus('ready');

        const loop = () => {
          if (cancelled) return;
          const v = videoRef.current;
          const landmarker = landmarkerRef.current;
          if (v && landmarker && v.readyState >= 2) {
            const now = performance.now();
            if (v.currentTime !== lastVideoTime) {
              lastVideoTime = v.currentTime;
              const result = landmarker.detectForVideo(v, now);
              onResultsRef.current(result, now);

              frameCount += 1;
              if (now - lastFpsTick >= 1000) {
                setFps(Math.round((frameCount * 1000) / (now - lastFpsTick)));
                frameCount = 0;
                lastFpsTick = now;
              }
            }
          }
          rafId = requestAnimationFrame(loop);
        };

        rafId = requestAnimationFrame(loop);
      } catch (err) {
        if (cancelled) return;
        setStatus('error');
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Could not initialize camera or MediaPipe Hand Landmarker.'
        );
      }
    }

    init();

    return () => {
      cancelled = true;
      cancelAnimationFrame(rafId);
      if (stream) {
        stream.getTracks().forEach((t) => t.stop());
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    };
  }, [enabled, videoRef]);

  return { status, errorMessage, fps };
}
