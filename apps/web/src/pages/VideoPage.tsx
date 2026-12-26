import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { EpisodePanel } from '../player/EpisodePanel';
import { formatTime, usePlayerGestures } from '../player/usePlayerGestures';
import { useResolvedStream } from '../player/useResolvedStream';
import { attachMediaSource } from '../player/attachMediaSource';
import {
  Airplay,
  ArrowLeft,
  FastForward,
  ListVideo,
  Loader2,
  Maximize,
  MessageSquare,
  MessageSquareOff,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RefreshCw,
  Settings2,
  SkipForward,
  Terminal,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { DanmakuEntry } from '@kazumi/shared';
import { DanmakuSearchDialog, DanmakuSettingsDialog } from '../player/DanmakuDialogs';
import { api } from '../api/client';
import { DanmakuLayer } from '../components/DanmakuLayer';
import {
  SourceSheet,
  loadPlaybackPayload,
  savePlaybackPayload,
  type PlaybackLaunchPayload,
} from '../components/SourceSheet';
import { useApp } from '../context/AppContext';
import { useIsLandscape } from '../layouts/ScaffoldMenu';

export function VideoPage() {
  const location = useLocation();
  const navigate = useNavigate();
  const isLandscape = useIsLandscape();
  const { settings, updateSettings, shields, refreshShields } = useApp();

  const initialPayload =
    (location.state as PlaybackLaunchPayload | null) ?? loadPlaybackPayload();

  const [payload, setPayload] = useState<PlaybackLaunchPayload | null>(initialPayload);
  const [roadIndex, setRoadIndex] = useState(initialPayload?.roadIndex ?? 0);
  const [episodeIndex, setEpisodeIndex] = useState(initialPayload?.episodeIndex ?? 0);

  // Player DOM & playback state
  const containerRef = useRef<HTMLDivElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [bufferedEnd, setBufferedEnd] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(settings.defaultPlaybackRate || 1.0);
  const [aspectRatio, setAspectRatio] = useState(settings.defaultAspectRatio || 'auto');
  const [isWebFullscreen, setIsWebFullscreen] = useState(false);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [sourceSheetOpen, setSourceSheetOpen] = useState(false);

  // Side / Bottom panels & drawers
  const [sidePanelOpen, setSidePanelOpen] = useState(false);
  const [showLogsDrawer, setShowLogsDrawer] = useState(false);
  const [showDanmakuDrawer, setShowDanmakuDrawer] = useState(false);
  const [showDanmakuSearch, setShowDanmakuSearch] = useState(false);

  const [danmakuEntries, setDanmakuEntries] = useState<DanmakuEntry[]>([]);
  const watchedAccRef = useRef<number>(0);
  const lastWatchTickRef = useRef<number>(Date.now());

  const currentRoad = payload?.roads[roadIndex];
  const currentEpisodeUrl = currentRoad?.data[episodeIndex] ?? '';
  const currentEpisodeName = currentRoad?.identifier[episodeIndex] ?? `第${episodeIndex + 1}集`;
  const historyKey = payload ? `${payload.pluginName}${payload.bangumi.id}::online` : '';

  const toggleFullscreen = useCallback(async () => {
    const el = containerRef.current as (HTMLDivElement & {
      webkitRequestFullscreen?: () => Promise<void> | void;
    }) | null;
    const doc = document as Document & {
      webkitFullscreenElement?: Element | null;
      webkitExitFullscreen?: () => Promise<void> | void;
    };

    if (isLandscape) {
      const fsEl = document.fullscreenElement || doc.webkitFullscreenElement;
      if (!fsEl) {
        if (el?.requestFullscreen) {
          await el.requestFullscreen().catch(() => setIsWebFullscreen((v) => !v));
        } else if (el?.webkitRequestFullscreen) {
          await Promise.resolve(el.webkitRequestFullscreen()).catch(() =>
            setIsWebFullscreen((v) => !v),
          );
        } else {
          setIsWebFullscreen((v) => !v);
        }
      } else if (document.exitFullscreen) {
        await document.exitFullscreen().catch(() => {});
      } else if (doc.webkitExitFullscreen) {
        await Promise.resolve(doc.webkitExitFullscreen()).catch(() => {});
      } else {
        setIsWebFullscreen((v) => !v);
      }
    } else {
      setIsWebFullscreen((v) => !v);
    }
  }, [isLandscape]);

  const {
    controlsVisible, setControlsVisible, brightnessOverlay, isLongPress2x,
    hudText, showHud, togglePlay, pointerHandlers,
  } = usePlayerGestures(videoRef, duration, toggleFullscreen);

  // Sync payload if navigated to /video with new state (e.g., switching source via SourceSheet)
  useEffect(() => {
    const incoming = location.state as PlaybackLaunchPayload | null;
    if (incoming && incoming !== payload) {
      setPayload(incoming);
      setRoadIndex(incoming.roadIndex ?? 0);
      setEpisodeIndex(incoming.episodeIndex ?? 0);
    }
  }, [location.state]);

  useEffect(() => {
    if (!payload) return;
    const updatedPayload: PlaybackLaunchPayload = { ...payload, roadIndex, episodeIndex };
    savePlaybackPayload(updatedPayload);

    // Record watch history
    api
      .upsertHistory({
        historyKey,
        bangumiId: payload.bangumi.id,
        adapterName: payload.pluginName,
        lastEpisode: episodeIndex + 1,
        lastEpisodeName: currentEpisodeName,
        lastRoad: roadIndex,
        lastSrc: payload.animeSrc,
        episodePageUrl: currentEpisodeUrl,
        bangumi: payload.bangumi,
      })
      .catch(() => {});

    // Ignore stale matches if the user switches episodes before the response arrives.
    let cancelled = false;
    setDanmakuEntries([]);
    if (payload.bangumi.id > 0) {
      api
        .matchDanmaku(payload.bangumi.id, episodeIndex + 1, settings.danmakuChConvert)
        .then((res) => {
          if (!cancelled) setDanmakuEntries(res.comments ?? []);
        })
        .catch(() => {});
    }
    return () => { cancelled = true; };
  }, [roadIndex, episodeIndex, payload?.animeSrc, payload?.pluginName, currentEpisodeUrl]);

  const { resolving, resolveError, setResolveError, streamUrl, streamFormat, snifferLogs, retry } =
    useResolvedStream(payload?.pluginName ?? '', currentEpisodeUrl);

  // Attach streamUrl to <video> (Safari native HLS or hls.js)
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (!streamUrl) {
      setPlaying(false);
      setCurrentTime(0);
      setDuration(0);
      setBufferedEnd(0);
      return;
    }

    let disposed = false;

    const seekToSaved = async () => {
      if (payload?.resumeMs && payload.resumeMs > 2000 && payload.episodeIndex === episodeIndex) {
        video.currentTime = payload.resumeMs / 1000;
        setPayload((p) => (p ? { ...p, resumeMs: undefined } : p));
        return;
      }
      if (historyKey) {
        try {
          const res = await api.getHistoryProgress(historyKey);
          const epProg = res.progress.find((p) => p.episode === episodeIndex + 1);
          if (!disposed && epProg && epProg.progressMs > 2000) {
            video.currentTime = epProg.progressMs / 1000;
          }
        } catch {
          // ignore
        }
      }
    };

    const onLoadedMetadata = () => {
      video.playbackRate = playbackRate;
      void seekToSaved();
      video.play().catch(() => {
        // Safari may block unmuted autoplay after async SSE delay; show play overlay
        if (!disposed) setControlsVisible(true);
      });
    };

    const detach = attachMediaSource(video, streamUrl, streamFormat, onLoadedMetadata, setResolveError);
    return () => {
      disposed = true;
      detach();
    };
  }, [streamUrl, streamFormat]);

  // Persist playback progress periodically
  const flushProgress = useCallback(() => {
    const video = videoRef.current;
    if (!video || !historyKey || video.readyState < 1) return;
    const delta = watchedAccRef.current;
    watchedAccRef.current = 0;
    api
      .upsertProgress({
        historyKey,
        episode: episodeIndex + 1,
        road: roadIndex,
        progressMs: Math.round((video.currentTime || 0) * 1000),
        durationMs: Math.round((video.duration || 0) * 1000),
        watchedDeltaSeconds: delta > 0 ? Math.round(delta) : undefined,
      })
      .catch(() => {});
  }, [historyKey, episodeIndex, roadIndex]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (playing) {
        flushProgress();
      }
    }, 5000);
    return () => {
      window.clearInterval(id);
      flushProgress();
    };
  }, [playing, flushProgress]);

  // Sync playbackRate
  useEffect(() => {
    if (videoRef.current && !isLongPress2x) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate, isLongPress2x]);

  // Keyboard shortcuts (iPad Magic Keyboard & Mac)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      const video = videoRef.current;
      if (!video) return;

      if (e.code === 'Space') {
        e.preventDefault();
        if (video.paused) void video.play();
        else video.pause();
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        video.currentTime = Math.min(video.duration || Infinity, video.currentTime + 10);
        showHud('+10s');
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        video.currentTime = Math.max(0, video.currentTime - 10);
        showHud('-10s');
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'd' || e.key === 'D') {
        e.preventDefault();
        void updateSettings({ danmakuEnabled: !settings.danmakuEnabled });
      } else if (e.key === '>') {
        e.preventDefault();
        if (currentRoad && episodeIndex + 1 < currentRoad.data.length) {
          setEpisodeIndex((i) => i + 1);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settings.danmakuEnabled, currentRoad, episodeIndex, updateSettings, showHud, toggleFullscreen]);

  const skipIntro = () => {
    const video = videoRef.current;
    if (!video) return;
    const skip = settings.defaultSkipSeconds || 80;
    video.currentTime = Math.min(video.duration || Infinity, video.currentTime + skip);
    showHud(`跳过 +${skip}s`);
  };

  const togglePip = async () => {
    const video = videoRef.current as HTMLVideoElement & {
      webkitPresentationMode?: string;
      webkitSetPresentationMode?: (mode: string) => void;
    };
    if (!video) return;
    try {
      if (typeof video.webkitSetPresentationMode === 'function') {
        video.webkitSetPresentationMode(
          video.webkitPresentationMode === 'picture-in-picture' ? 'inline' : 'picture-in-picture',
        );
      } else if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (video.requestPictureInPicture) {
        await video.requestPictureInPicture();
      }
    } catch (err) {
      console.warn('PiP unavailable:', err);
    }
  };

  const triggerAirPlay = () => {
    const video = videoRef.current as HTMLVideoElement & {
      webkitShowPlaybackTargetPicker?: () => void;
    };
    if (video && typeof video.webkitShowPlaybackTargetPicker === 'function') {
      video.webkitShowPlaybackTargetPicker();
    } else {
      showHud('当前浏览器不支持 AirPlay', 1500);
    }
  };

  const objectFitClass = useMemo(() => {
    switch (aspectRatio) {
      case 'cover':
        return 'object-cover';
      case 'contain':
        return 'object-contain';
      case '16:9':
      case '4:3':
        return 'object-fill';
      default:
        return 'object-contain';
    }
  }, [aspectRatio]);

  if (!payload) {
    return (
      <div className="h-full flex flex-col items-center justify-center gap-4 p-6">
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">未选择播放剧集</p>
        <button
          type="button"
          onClick={() => navigate('/popular')}
          className="px-5 py-2.5 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] text-sm cursor-pointer"
        >
          返回推荐页
        </button>
      </div>
    );
  }

  const episodesAndCommentsContent = (
    <EpisodePanel
      key={payload.animeSrc}
      bangumiId={payload.bangumi.id}
      roads={payload.roads}
      roadIndex={roadIndex}
      episodeIndex={episodeIndex}
      setRoadIndex={setRoadIndex}
      setEpisodeIndex={setEpisodeIndex}
    />
  );

  const playerBlock = (
    <div
      ref={containerRef}
      className={`relative bg-black overflow-hidden select-none ${
        isLandscape || isWebFullscreen ? 'w-full h-full' : 'w-full aspect-video'
      }`}
    >
      <video
        ref={videoRef}
        playsInline
        webkit-playsinline="true"
        x-webkit-airplay="allow"
        onPlay={() => {
          setPlaying(true);
          lastWatchTickRef.current = Date.now();
        }}
        onPause={() => {
          setPlaying(false);
          flushProgress();
        }}
        onTimeUpdate={() => {
          const v = videoRef.current;
          if (!v) return;
          setCurrentTime(v.currentTime || 0);
          setDuration(v.duration || 0);
          if (v.buffered.length > 0) {
            setBufferedEnd(v.buffered.end(v.buffered.length - 1));
          }
          const now = Date.now();
          const dt = (now - lastWatchTickRef.current) / 1000;
          lastWatchTickRef.current = now;
          if (!v.paused && dt > 0 && dt < 5) {
            watchedAccRef.current += dt;
          }
        }}
        onEnded={() => {
          flushProgress();
          if (settings.autoPlayNext && currentRoad && episodeIndex + 1 < currentRoad.data.length) {
            setEpisodeIndex((i) => i + 1);
          }
        }}
        onError={() => {
          const mediaErr = videoRef.current?.error;
          if (mediaErr && streamUrl) {
            setResolveError(`视频解码/加载失败 (code ${mediaErr.code})，可点击重试或切换线路`);
          }
        }}
        className={`w-full h-full ${objectFitClass}`}
      />

      {/* Brightness overlay */}
      {brightnessOverlay > 0 && (
        <div
          className="pointer-events-none absolute inset-0 bg-black z-10"
          style={{ opacity: brightnessOverlay }}
        />
      )}

      {/* Danmaku Canvas Layer */}
      <DanmakuLayer
        videoRef={videoRef}
        entries={danmakuEntries}
        shields={shields}
        settings={settings}
        onQuickShield={async (entry) => {
          if (confirm(`屏蔽弹幕关键词 "${entry.message}"？`)) {
            await api.addDanmakuShield('keyword', entry.message);
            await refreshShields();
          }
        }}
      />

      {/* Touch / Pointer gesture layer */}
      <div
        {...pointerHandlers}
        className="player-touch-area absolute inset-0 z-20"
      />

      {/* Center Status / Loading / HUD */}
      {resolving && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center gap-2 bg-black/50 text-white">
          <Loader2 className="w-8 h-8 animate-spin" />
          <span className="text-sm font-medium">正在通过规则嗅探视频流...</span>
        </div>
      )}

      {!resolving && !resolveError && streamUrl && !playing && (
        <button
          type="button"
          onClick={togglePlay}
          aria-label="点击播放"
          className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 w-16 h-16 rounded-full bg-black/65 hover:bg-black/80 text-white flex items-center justify-center backdrop-blur shadow-xl cursor-pointer transition-transform active:scale-95"
        >
          <Play className="w-8 h-8 fill-current translate-x-0.5" />
        </button>
      )}

      {resolveError && !resolving && (
        <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-black/75 text-white p-4 text-center">
          <p className="text-sm text-red-300 max-w-md">{resolveError}</p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={retry}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-[var(--md-sys-color-primary)] text-xs font-medium cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" /> 重试嗅探
            </button>
            <button
              type="button"
              onClick={() => setShowLogsDrawer(true)}
              className="px-4 py-2 rounded-full bg-white/15 text-xs font-medium cursor-pointer"
            >
              查看嗅探日志
            </button>
          </div>
        </div>
      )}

      {isLongPress2x && (
        <div className="pointer-events-none absolute top-14 left-1/2 -translate-x-1/2 z-30 px-4 py-1 rounded-full bg-black/70 text-white text-xs font-semibold">
          2.0x 倍速播放中
        </div>
      )}

      {hudText && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 z-30 px-4 py-2 rounded-2xl bg-black/75 text-white text-sm font-semibold">
          {hudText}
        </div>
      )}

      {/* Controls Overlay */}
      {controlsVisible && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col justify-between bg-gradient-to-b from-black/75 via-transparent to-black/80 text-white p-3 md:p-4 safe-pt safe-pb">
          {/* Top bar */}
          <div className="pointer-events-auto flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button
                type="button"
                onClick={() => navigate(-1)}
                aria-label="返回"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-5 h-5" />
              </button>
              <div className="min-w-0">
                <div className="text-sm font-semibold truncate">
                  {payload.bangumi.name_cn || payload.bangumi.name || payload.animeTitle}
                </div>
                <div className="flex items-center gap-2 text-[11px] text-white/75 truncate">
                  <span>{currentEpisodeName}</span>
                  <button
                    type="button"
                    onClick={() => setSourceSheetOpen(true)}
                    className="px-2 py-0.5 rounded-full bg-white/15 hover:bg-white/25 text-white text-[10px] font-medium cursor-pointer"
                    title="切换播放源"
                  >
                    {payload.pluginName} · 换源
                  </button>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowDanmakuSearch(true)}
                title="弹幕搜索 / 切源"
                className="px-2.5 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs cursor-pointer"
              >
                弹幕 ({danmakuEntries.length})
              </button>
              <button
                type="button"
                onClick={() => setShowLogsDrawer(true)}
                title="嗅探调试日志"
                className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
              >
                <Terminal className="w-4 h-4" />
              </button>
              {isLandscape && (
                <button
                  type="button"
                  onClick={() => setSidePanelOpen((v) => !v)}
                  title="选集 / 评论"
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 text-xs font-medium cursor-pointer"
                >
                  <ListVideo className="w-4 h-4" />
                  <span>选集</span>
                </button>
              )}
            </div>
          </div>

          {/* Bottom bar */}
          <div className="pointer-events-auto space-y-2">
            {/* Scrubber */}
            <div className="flex items-center gap-2 text-xs">
              <span className="w-12 text-right tabular-nums">{formatTime(currentTime)}</span>
              <div className="relative flex-1 h-5 flex items-center">
                <div className="w-full h-1.5 rounded-full bg-white/25 overflow-hidden">
                  <div
                    className="h-full bg-white/40"
                    style={{ width: `${duration > 0 ? Math.min(100, (bufferedEnd / duration) * 100) : 0}%` }}
                  />
                </div>
                <input
                  type="range"
                  min={0}
                  max={duration || 100}
                  step={0.5}
                  value={currentTime}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    if (videoRef.current) videoRef.current.currentTime = t;
                    setCurrentTime(t);
                  }}
                  aria-label="播放进度"
                  className="absolute inset-0 w-full opacity-0 cursor-pointer"
                />
                <div
                  className="pointer-events-none absolute left-0 h-1.5 rounded-full bg-[var(--md-sys-color-primary)]"
                  style={{ width: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%` }}
                />
                <div
                  className="pointer-events-none absolute -translate-x-1/2 w-3.5 h-3.5 rounded-full bg-white shadow"
                  style={{ left: `${duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0}%` }}
                />
              </div>
              <span className="w-12 tabular-nums">{formatTime(duration)}</span>
            </div>

            {/* Control buttons */}
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={togglePlay}
                  aria-label={playing ? '暂停' : '播放'}
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  {playing ? <Pause className="w-5 h-5" /> : <Play className="w-5 h-5 fill-current" />}
                </button>
                {currentRoad && episodeIndex + 1 < currentRoad.data.length && (
                  <button
                    type="button"
                    onClick={() => setEpisodeIndex((i) => i + 1)}
                    title="下一集"
                    className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    <SkipForward className="w-5 h-5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={skipIntro}
                  title={`跳过片头 +${settings.defaultSkipSeconds}s`}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/15 hover:bg-white/25 text-xs cursor-pointer"
                >
                  <FastForward className="w-3.5 h-3.5" />
                  <span>+{settings.defaultSkipSeconds}s</span>
                </button>

                {/* Desktop / non-iOS volume control */}
                <div className="hidden sm:flex items-center gap-1.5 ml-1">
                  <button
                    type="button"
                    onClick={() => {
                      const v = videoRef.current;
                      if (!v) return;
                      v.muted = !v.muted;
                      setMuted(v.muted);
                    }}
                    title={muted ? '取消静音' : '静音'}
                    className="w-8 h-8 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                  >
                    {muted || volume === 0 ? (
                      <VolumeX className="w-4 h-4" />
                    ) : (
                      <Volume2 className="w-4 h-4" />
                    )}
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={1}
                    step={0.05}
                    value={muted ? 0 : volume}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setVolume(val);
                      if (videoRef.current) {
                        videoRef.current.volume = val;
                        videoRef.current.muted = val === 0;
                        setMuted(val === 0);
                      }
                    }}
                    aria-label="音量"
                    className="w-16 accent-[var(--md-sys-color-primary)] cursor-pointer"
                  />
                </div>
              </div>

              <div className="flex items-center gap-1.5 flex-wrap">
                <select
                  value={playbackRate}
                  onChange={(e) => setPlaybackRate(Number(e.target.value))}
                  aria-label="倍速"
                  className="px-2 py-1 rounded-full bg-white/15 text-xs outline-none cursor-pointer"
                >
                  {[0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3].map((r) => (
                    <option key={r} value={r} className="text-black">
                      {r}x
                    </option>
                  ))}
                </select>

                <select
                  value={aspectRatio}
                  onChange={(e) => setAspectRatio(e.target.value as typeof aspectRatio)}
                  aria-label="画面比例"
                  className="px-2 py-1 rounded-full bg-white/15 text-xs outline-none cursor-pointer"
                >
                  <option value="auto" className="text-black">自动</option>
                  <option value="contain" className="text-black">适应</option>
                  <option value="cover" className="text-black">裁切</option>
                  <option value="16:9" className="text-black">16:9</option>
                  <option value="4:3" className="text-black">4:3</option>
                </select>

                <button
                  type="button"
                  onClick={() => void updateSettings({ danmakuEnabled: !settings.danmakuEnabled })}
                  title="开关弹幕"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  {settings.danmakuEnabled ? (
                    <MessageSquare className="w-4 h-4" />
                  ) : (
                    <MessageSquareOff className="w-4 h-4 text-white/50" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setShowDanmakuDrawer(true)}
                  title="弹幕设置"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  <Settings2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={togglePip}
                  title="画中画"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  <PictureInPicture2 className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={triggerAirPlay}
                  title="AirPlay"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  <Airplay className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={toggleFullscreen}
                  title="全屏"
                  className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-white/15 cursor-pointer"
                >
                  {isWebFullscreen ? <Minimize className="w-4 h-4" /> : <Maximize className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="h-full w-full flex flex-col bg-[var(--md-sys-color-surface)] overflow-hidden">
      {isLandscape ? (
        <div className="relative flex-1 h-full w-full flex overflow-hidden">
          <div className="flex-1 h-full min-w-0">{playerBlock}</div>
          {sidePanelOpen && (
            <aside className="w-[380px] shrink-0 h-full bg-[var(--md-sys-color-surface)] border-l border-[var(--md-sys-color-outline-variant)]/40 flex flex-col">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-[var(--md-sys-color-outline-variant)]/30">
                <span className="font-semibold text-sm">剧集与评论</span>
                <button
                  type="button"
                  onClick={() => setSidePanelOpen(false)}
                  className="p-1 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="flex-1 min-h-0">{episodesAndCommentsContent}</div>
            </aside>
          )}
        </div>
      ) : (
        <div className="flex-1 flex flex-col h-full overflow-hidden">
          <div className={isWebFullscreen ? 'fixed inset-0 z-50 bg-black' : 'shrink-0'}>
            {playerBlock}
          </div>
          {!isWebFullscreen && (
            <div className="flex-1 min-h-0">{episodesAndCommentsContent}</div>
          )}
        </div>
      )}

      {/* Sniffer Logs Modal */}
      {showLogsDrawer && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg max-h-[80vh] rounded-3xl bg-[var(--md-sys-color-surface)] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[var(--md-sys-color-outline-variant)]/40">
              <h3 className="font-bold text-sm">视频流嗅探日志</h3>
              <button
                type="button"
                onClick={() => setShowLogsDrawer(false)}
                className="p-1 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto p-4 font-mono text-xs space-y-1.5">
              {snifferLogs.map((l, i) => (
                <div key={i} className="break-all text-[var(--md-sys-color-on-surface-variant)]">
                  [{i + 1}] {l}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showDanmakuDrawer && (
        <DanmakuSettingsDialog onClose={() => setShowDanmakuDrawer(false)} />
      )}
      {showDanmakuSearch && (
        <DanmakuSearchDialog
          title={payload.bangumi.name_cn || payload.bangumi.name || payload.animeTitle}
          episodeIndex={episodeIndex}
          onEntries={setDanmakuEntries}
          onClose={() => setShowDanmakuSearch(false)}
        />
      )}
      {/* Source switcher sheet inside player */}
      <SourceSheet
        open={sourceSheetOpen}
        onClose={() => setSourceSheetOpen(false)}
        bangumi={payload.bangumi}
      />
    </div>
  );
}
