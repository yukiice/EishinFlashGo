import { useCallback, useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react';

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function usePlayerGestures(
  videoRef: RefObject<HTMLVideoElement | null>,
  duration: number,
  toggleFullscreen: () => Promise<void>,
) {
  const [controlsVisible, setControlsVisible] = useState(true);
  const [brightnessOverlay, setBrightnessOverlay] = useState(0); // 0..0.75 dark mask
  const [hudText, setHudText] = useState('');
  const [isLongPress2x, setIsLongPress2x] = useState(false);

  // Gesture & timers
  const hideTimerRef = useRef<number | undefined>(undefined);
  const hudTimerRef = useRef<number | undefined>(undefined);
  const lastTapRef = useRef<number>(0);
  const tapTimerRef = useRef<number | undefined>(undefined);
  const longPressTimerRef = useRef<number | undefined>(undefined);
  const preLongPressRateRef = useRef<number>(1.0);
  const gestureRef = useRef<{
    active: boolean;
    pointerId: number | null;
    pointerType: string;
    startX: number;
    startY: number;
    mode: 'none' | 'seek' | 'brightness';
    startTime: number;
    startBrightness: number;
  }>({
    active: false,
    pointerId: null,
    pointerType: 'mouse',
    startX: 0,
    startY: 0,
    mode: 'none',
    startTime: 0,
    startBrightness: 0,
  });

  useEffect(() => {
    return () => {
      window.clearTimeout(hideTimerRef.current);
      window.clearTimeout(hudTimerRef.current);
      window.clearTimeout(tapTimerRef.current);
      window.clearTimeout(longPressTimerRef.current);
    };
  }, []);

  const showHud = useCallback((text: string, durationMs = 1200) => {
    setHudText(text);
    window.clearTimeout(hudTimerRef.current);
    hudTimerRef.current = window.setTimeout(() => setHudText(''), durationMs);
  }, []);

  const showControlsTemporarily = useCallback(() => {
    setControlsVisible(true);
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) {
        setControlsVisible(false);
      }
    }, 3200);
  }, []);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play();
    else video.pause();
    showControlsTemporarily();
  };

  // Pointer gestures on video surface (touch/pen swipe gestures; desktop mouse uses hover/click)
  const resetGesture = () => {
    window.clearTimeout(longPressTimerRef.current);
    if (isLongPress2x && videoRef.current) {
      videoRef.current.playbackRate = preLongPressRateRef.current;
      setIsLongPress2x(false);
    }
    gestureRef.current.active = false;
    gestureRef.current.pointerId = null;
    gestureRef.current.mode = 'none';
  };

  const handlePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (gestureRef.current.active || (e.pointerType === 'mouse' && e.button !== 0)) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    // Ignore extreme edges to preserve iPad Safari edge-back gesture
    if (e.pointerType !== 'mouse' && (x < 24 || x > rect.width - 24)) return;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if unsupported
    }

    gestureRef.current = {
      active: true,
      pointerId: e.pointerId,
      pointerType: e.pointerType,
      startX: x,
      startY: y,
      mode: 'none',
      startTime: videoRef.current?.currentTime || 0,
      startBrightness: brightnessOverlay,
    };

    if (e.pointerType !== 'mouse') {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = window.setTimeout(() => {
        if (gestureRef.current.active && gestureRef.current.mode === 'none' && videoRef.current) {
          preLongPressRateRef.current = videoRef.current.playbackRate;
          videoRef.current.playbackRate = 2.0;
          setIsLongPress2x(true);
        }
      }, 500);
    }
  };

  const handlePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    // Desktop mouse hover simply shows controls; never triggers seek/brightness!
    if (!gestureRef.current.active || gestureRef.current.pointerId !== e.pointerId) {
      if (e.pointerType === 'mouse') {
        showControlsTemporarily();
      }
      return;
    }

    // Swipe seek / brightness only for touch/pen so desktop mouse drags never misfire
    if (gestureRef.current.pointerType === 'mouse') {
      return;
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const dx = x - gestureRef.current.startX;
    const dy = y - gestureRef.current.startY;

    if (gestureRef.current.mode === 'none') {
      if (Math.abs(dx) > 14 || Math.abs(dy) > 14) {
        window.clearTimeout(longPressTimerRef.current);
        if (Math.abs(dx) > Math.abs(dy)) {
          gestureRef.current.mode = 'seek';
        } else if (gestureRef.current.startX < rect.width * 0.45) {
          gestureRef.current.mode = 'brightness';
        }
      }
    }

    if (gestureRef.current.mode === 'seek' && videoRef.current) {
      const deltaSec = (dx / rect.width) * 120;
      const target = Math.max(0, Math.min(duration || 0, gestureRef.current.startTime + deltaSec));
      videoRef.current.currentTime = target;
      showHud(`${formatTime(target)} (${deltaSec >= 0 ? '+' : ''}${Math.round(deltaSec)}s)`);
    } else if (gestureRef.current.mode === 'brightness') {
      const delta = dy / rect.height;
      const next = Math.max(0, Math.min(0.75, gestureRef.current.startBrightness + delta));
      setBrightnessOverlay(next);
      showHud(`画面亮度 ${Math.round((1 - next / 0.75) * 100)}%`);
    }
  };

  const handlePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!gestureRef.current.active || gestureRef.current.pointerId !== e.pointerId) return;
    const pType = gestureRef.current.pointerType;
    const wasGesture = gestureRef.current.mode !== 'none' || isLongPress2x;
    resetGesture();

    if (wasGesture) {
      return;
    }

    // Desktop mouse: click toggles play/pause, double-click toggles fullscreen
    if (pType === 'mouse') {
      const now = Date.now();
      if (now - lastTapRef.current < 260) {
        window.clearTimeout(tapTimerRef.current);
        lastTapRef.current = 0;
        void toggleFullscreen();
      } else {
        lastTapRef.current = now;
        window.clearTimeout(tapTimerRef.current);
        tapTimerRef.current = window.setTimeout(() => {
          togglePlay();
        }, 260);
      }
      return;
    }

    // Touch / iPad: single tap toggles controls, double tap toggles play/pause
    const now = Date.now();
    if (now - lastTapRef.current < 280) {
      window.clearTimeout(tapTimerRef.current);
      togglePlay();
      lastTapRef.current = 0;
    } else {
      lastTapRef.current = now;
      if (controlsVisible) {
        setControlsVisible(false);
      } else {
        showControlsTemporarily();
      }
    }
  };

  const handlePointerLeave = () => {
    if (gestureRef.current.active) return;
    window.clearTimeout(hideTimerRef.current);
    hideTimerRef.current = window.setTimeout(() => {
      if (videoRef.current && !videoRef.current.paused) setControlsVisible(false);
    }, 1500);
  };

  return {
    controlsVisible, setControlsVisible, brightnessOverlay, isLongPress2x, hudText, showHud, togglePlay,
    pointerHandlers: {
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerUp,
      onPointerCancel: resetGesture,
      onPointerLeave: handlePointerLeave,
    },
  };
}
