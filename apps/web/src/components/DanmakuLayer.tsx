import React, { useEffect, useMemo, useRef } from 'react';
import {
  filterDanmakuByShields,
  type AppSettings,
  type DanmakuEntry,
  type DanmakuShieldRule,
} from '@kazumi/shared';

interface ActiveDanmaku {
  entry: DanmakuEntry;
  x: number;
  y: number;
  width: number;
  startTime: number;
  duration: number;
  lane: number;
}

interface DanmakuLayerProps {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  entries: DanmakuEntry[];
  shields: DanmakuShieldRule[];
  settings: AppSettings;
  onQuickShield?: (entry: DanmakuEntry) => void;
}

export function DanmakuLayer({
  videoRef,
  entries,
  shields,
  settings,
  onQuickShield,
}: DanmakuLayerProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const activeRef = useRef<ActiveDanmaku[]>([]);
  const lastIndexRef = useRef(0);
  const lastVideoTimeRef = useRef(0);

  const filteredEntries = useMemo(() => {
    let list = filterDanmakuByShields(entries, shields);
    list = list.filter((e) => {
      if (e.type === 1 && !settings.danmakuShowScroll) return false;
      if (e.type === 5 && !settings.danmakuShowTop) return false;
      if (e.type === 4 && !settings.danmakuShowBottom) return false;
      return true;
    });

    if (settings.danmakuDeduplicate) {
      const seen = new Map<string, number>();
      list = list.filter((e) => {
        const key = e.message;
        const prevTime = seen.get(key);
        if (prevTime !== undefined && Math.abs(e.time - prevTime) < 5) {
          return false;
        }
        seen.set(key, e.time);
        return true;
      });
    }
    return list;
  }, [
    entries,
    shields,
    settings.danmakuShowScroll,
    settings.danmakuShowTop,
    settings.danmakuShowBottom,
    settings.danmakuDeduplicate,
  ]);

  // Reset cursor when danmaku source or offset changes
  useEffect(() => {
    activeRef.current = [];
    lastIndexRef.current = 0;
  }, [filteredEntries, settings.danmakuOffsetSeconds]);

  useEffect(() => {
    if (!settings.danmakuEnabled) {
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      if (canvas && ctx) {
        ctx.clearRect(0, 0, canvas.width, canvas.height);
      }
      return;
    }

    let rafId = 0;
    const render = () => {
      const canvas = canvasRef.current;
      const video = videoRef.current;
      if (canvas && video) {
        const rect = canvas.getBoundingClientRect();
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const targetW = Math.max(1, Math.floor(rect.width * dpr));
        const targetH = Math.max(1, Math.floor(rect.height * dpr));
        if (canvas.width !== targetW || canvas.height !== targetH) {
          canvas.width = targetW;
          canvas.height = targetH;
        }

        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.save();
          ctx.scale(dpr, dpr);
          ctx.clearRect(0, 0, rect.width, rect.height);

          const fontSize = settings.danmakuFontSize || 22;
          const lineHeight = fontSize * 1.35;
          const maxAreaH = rect.height * (settings.danmakuArea || 0.75);
          const totalLanes = Math.max(1, Math.floor(maxAreaH / lineHeight));
          const scrollDuration = settings.danmakuSpeed || 8;
          const staticDuration = 4;

          ctx.font = `600 ${fontSize}px -apple-system, BlinkMacSystemFont, "PingFang SC", sans-serif`;
          ctx.textBaseline = 'top';
          ctx.globalAlpha = settings.danmakuOpacity ?? 1;

          const currentTime = video.currentTime + (settings.danmakuOffsetSeconds || 0);

          // Handle seek backward or large jump forward
          if (
            currentTime < lastVideoTimeRef.current - 0.5 ||
            currentTime > lastVideoTimeRef.current + 2.5
          ) {
            activeRef.current = [];
            let idx = 0;
            while (idx < filteredEntries.length && filteredEntries[idx]!.time < currentTime - 0.2) {
              idx++;
            }
            lastIndexRef.current = idx;
          }
          lastVideoTimeRef.current = currentTime;

          // Spawn newly entered danmaku
          while (lastIndexRef.current < filteredEntries.length) {
            const entry = filteredEntries[lastIndexRef.current]!;
            if (entry.time > currentTime) break;
            lastIndexRef.current++;

            if (currentTime - entry.time > 1.5) continue;

            const width = ctx.measureText(entry.message).width;
            const duration = entry.type === 1 ? scrollDuration : staticDuration;

            let chosenLane = -1;
            if (entry.type === 1) {
              for (let lane = 0; lane < totalLanes; lane++) {
                const sameLane = activeRef.current.filter(
                  (a) => a.entry.type === 1 && a.lane === lane,
                );
                if (sameLane.length === 0) {
                  chosenLane = lane;
                  break;
                }
                const last = sameLane[sameLane.length - 1]!;
                const elapsed = currentTime - last.startTime;
                const lastSpeed = (rect.width + last.width) / last.duration;
                const lastRightEdge = rect.width - elapsed * lastSpeed + last.width;
                const thisSpeed = (rect.width + width) / duration;
                const timeToCatch =
                  thisSpeed > lastSpeed
                    ? (rect.width - lastRightEdge) / (thisSpeed - lastSpeed)
                    : Infinity;
                if (lastRightEdge < rect.width - 24 && timeToCatch > duration * 0.85) {
                  chosenLane = lane;
                  break;
                }
              }
            } else if (entry.type === 5) {
              // Top static
              for (let lane = 0; lane < totalLanes; lane++) {
                const occupied = activeRef.current.some(
                  (a) => a.entry.type === 5 && a.lane === lane,
                );
                if (!occupied) {
                  chosenLane = lane;
                  break;
                }
              }
            } else {
              // Bottom static
              for (let lane = 0; lane < totalLanes; lane++) {
                const occupied = activeRef.current.some(
                  (a) => a.entry.type === 4 && a.lane === lane,
                );
                if (!occupied) {
                  chosenLane = lane;
                  break;
                }
              }
            }

            if (chosenLane === -1) {
              if (!settings.danmakuMassive) continue;
              chosenLane = Math.floor(Math.random() * totalLanes);
            }

            const y =
              entry.type === 4
                ? rect.height - (chosenLane + 1) * lineHeight - 16
                : 8 + chosenLane * lineHeight;

            activeRef.current.push({
              entry,
              x: entry.type === 1 ? rect.width : (rect.width - width) / 2,
              y,
              width,
              startTime: entry.time,
              duration,
              lane: chosenLane,
            });
          }

          // Update & draw active danmaku
          const nextActive: ActiveDanmaku[] = [];
          for (const item of activeRef.current) {
            const elapsed = currentTime - item.startTime;
            if (elapsed < 0 || elapsed > item.duration) continue;

            if (item.entry.type === 1) {
              const progress = elapsed / item.duration;
              item.x = rect.width - progress * (rect.width + item.width);
            } else {
              item.x = (rect.width - item.width) / 2;
            }

            if (settings.danmakuStroke) {
              ctx.lineWidth = (settings.danmakuStrokeWidth || 1.5) * 2;
              ctx.strokeStyle = 'rgba(0, 0, 0, 0.85)';
              ctx.lineJoin = 'round';
              ctx.strokeText(item.entry.message, item.x, item.y);
            }
            ctx.fillStyle = item.entry.color || '#ffffff';
            ctx.fillText(item.entry.message, item.x, item.y);
            nextActive.push(item);
          }
          activeRef.current = nextActive;
          ctx.restore();
        }
      }

      rafId = requestAnimationFrame(render);
    };

    rafId = requestAnimationFrame(render);
    return () => cancelAnimationFrame(rafId);
  }, [filteredEntries, settings, videoRef]);

  const handleDoubleClickOrContext = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (!onQuickShield || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const clickY = e.clientY - rect.top;
    const fontSize = settings.danmakuFontSize || 22;

    const hit = activeRef.current.find(
      (item) =>
        clickX >= item.x &&
        clickX <= item.x + item.width &&
        clickY >= item.y &&
        clickY <= item.y + fontSize * 1.4,
    );
    if (hit) {
      e.preventDefault();
      e.stopPropagation();
      onQuickShield(hit.entry);
    }
  };

  return (
    <canvas
      ref={canvasRef}
      onContextMenu={handleDoubleClickOrContext}
      className="pointer-events-none absolute inset-0 w-full h-full z-10"
    />
  );
}
