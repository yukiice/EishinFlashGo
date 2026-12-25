import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertCircle,
  CheckCircle2,
  ChevronRight,
  Loader2,
  RefreshCw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type {
  BangumiSubject,
  CaptchaChallenge,
  ChapterRoad,
  SearchItem,
} from '@kazumi/shared';
import { api, streamSearchAllPlugins } from '../api/client';
import { useApp } from '../context/AppContext';

export interface PlaybackLaunchPayload {
  bangumi: BangumiSubject;
  pluginName: string;
  animeTitle: string;
  animeSrc: string;
  roads: ChapterRoad[];
  roadIndex: number;
  episodeIndex: number;
  resumeMs?: number;
}

export function savePlaybackPayload(payload: PlaybackLaunchPayload) {
  sessionStorage.setItem('kazumi_playback_payload', JSON.stringify(payload));
}

export function loadPlaybackPayload(): PlaybackLaunchPayload | null {
  try {
    const raw = sessionStorage.getItem('kazumi_playback_payload');
    return raw ? (JSON.parse(raw) as PlaybackLaunchPayload) : null;
  } catch {
    return null;
  }
}

interface PluginSearchState {
  pluginName: string;
  status: 'searching' | 'ok' | 'empty' | 'error' | 'captcha';
  items: SearchItem[];
  error?: string;
  challenge?: CaptchaChallenge;
}

interface SourceSheetProps {
  open: boolean;
  onClose: () => void;
  bangumi: BangumiSubject;
}

export function SourceSheet({ open, onClose, bangumi }: SourceSheetProps) {
  const navigate = useNavigate();
  const { plugins } = useApp();
  const defaultKeyword = (bangumi.name_cn || bangumi.name || '').trim();
  const [keyword, setKeyword] = useState(defaultKeyword);
  const [states, setStates] = useState<PluginSearchState[]>([]);
  const [selectedMatch, setSelectedMatch] = useState<{
    pluginName: string;
    item: SearchItem;
  } | null>(null);
  const [roads, setRoads] = useState<ChapterRoad[]>([]);
  const [roadIndex, setRoadIndex] = useState(0);
  const [loadingChapters, setLoadingChapters] = useState(false);
  const [chapterError, setChapterError] = useState('');

  // Captcha modal state
  const [activeCaptcha, setActiveCaptcha] = useState<CaptchaChallenge | null>(null);
  const [captchaCode, setCaptchaCode] = useState('');
  const [submittingCaptcha, setSubmittingCaptcha] = useState(false);

  const abortRef = useRef<AbortController | null>(null);

  const runSearch = async (searchKw: string) => {
    abortRef.current?.abort();
    const ac = new AbortController();
    abortRef.current = ac;

    setSelectedMatch(null);
    setRoads([]);
    setChapterError('');

    if (plugins.length === 0) {
      setStates([]);
      return;
    }

    setStates(
      plugins.map((p) => ({
        pluginName: p.name,
        status: 'searching',
        items: [],
      })),
    );

    try {
      await streamSearchAllPlugins(
        searchKw,
        (ev) => {
          if (ev.event === 'plugin_result') {
            const d = ev.data;
            setStates((prev) =>
              prev.map((s) => {
                if (s.pluginName !== d.pluginName) return s;
                if (d.status === 'captcha') {
                  return { ...s, status: 'captcha', items: [], challenge: d.challenge };
                }
                if (d.status === 'error') {
                  return { ...s, status: 'error', items: [], error: d.error };
                }
                return {
                  ...s,
                  status: d.items.length > 0 ? 'ok' : 'empty',
                  items: d.items,
                };
              }),
            );
          }
        },
        ac.signal,
      );
    } catch (err) {
      if ((err as Error).name !== 'AbortError') {
        console.error('Search error:', err);
      }
    }
  };

  useEffect(() => {
    if (open) {
      const kw = (bangumi.name_cn || bangumi.name || '').trim();
      setKeyword(kw);
      if (kw) {
        void runSearch(kw);
      }
    } else {
      abortRef.current?.abort();
    }
    return () => {
      abortRef.current?.abort();
    };
  }, [open, bangumi.id]);

  const retrySinglePlugin = async (pluginName: string) => {
    setStates((prev) =>
      prev.map((s) => (s.pluginName === pluginName ? { ...s, status: 'searching', error: undefined } : s)),
    );
    try {
      const res = await api.searchPlugin(pluginName, keyword);
      setStates((prev) =>
        prev.map((s) =>
          s.pluginName === pluginName
            ? { ...s, status: res.items.length > 0 ? 'ok' : 'empty', items: res.items }
            : s,
        ),
      );
    } catch (err) {
      const e = err as Error & { status?: number; payload?: CaptchaChallenge };
      if (e.status === 428 && e.payload) {
        setStates((prev) =>
          prev.map((s) =>
            s.pluginName === pluginName ? { ...s, status: 'captcha', challenge: e.payload } : s,
          ),
        );
        setActiveCaptcha(e.payload);
      } else {
        setStates((prev) =>
          prev.map((s) =>
            s.pluginName === pluginName ? { ...s, status: 'error', error: e.message } : s,
          ),
        );
      }
    }
  };

  const handleCaptchaSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCaptcha || !captchaCode.trim()) return;
    setSubmittingCaptcha(true);
    try {
      const res = await api.submitCaptcha(activeCaptcha.sessionId, captchaCode.trim());
      setStates((prev) =>
        prev.map((s) =>
          s.pluginName === res.pluginName
            ? {
                ...s,
                status: res.items.length > 0 ? 'ok' : 'empty',
                items: res.items,
                challenge: undefined,
              }
            : s,
        ),
      );
      setActiveCaptcha(null);
      setCaptchaCode('');
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSubmittingCaptcha(false);
    }
  };

  const selectResultItem = async (pluginName: string, item: SearchItem) => {
    setSelectedMatch({ pluginName, item });
    setLoadingChapters(true);
    setChapterError('');
    setRoads([]);
    setRoadIndex(0);
    try {
      const res = await api.getChapters(pluginName, item.src);
      setRoads(res.roads);
      if (res.roads.length === 0) {
        setChapterError('该线路暂无可播放剧集');
      }
    } catch (err) {
      setChapterError((err as Error).message);
    } finally {
      setLoadingChapters(false);
    }
  };

  const launchEpisode = (epIdx: number) => {
    if (!selectedMatch) return;
    const payload: PlaybackLaunchPayload = {
      bangumi,
      pluginName: selectedMatch.pluginName,
      animeTitle: selectedMatch.item.name,
      animeSrc: selectedMatch.item.src,
      roads,
      roadIndex,
      episodeIndex: epIdx,
    };
    savePlaybackPayload(payload);
    onClose();
    navigate('/video', { state: payload });
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center bg-black/55 backdrop-blur-xs">
      <div className="w-full md:max-w-3xl max-h-[90vh] flex flex-col rounded-t-3xl md:rounded-3xl bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 px-5 py-4 border-b border-[var(--md-sys-color-outline-variant)]/40">
          <div>
            <h2 className="text-lg font-bold">选择播放源</h2>
            <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
              已启用 {plugins.length} 条规则 · 支持别名微调重搜
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭选源"
            className="w-9 h-9 rounded-full flex items-center justify-center hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Keyword search bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (keyword.trim()) void runSearch(keyword.trim());
          }}
          className="px-5 py-3 flex items-center gap-2 bg-[var(--md-sys-color-surface-container-low)]"
        >
          <div className="flex-1 flex items-center gap-2 px-3 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)]">
            <Search className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="输入番剧别名重新搜索..."
              className="w-full bg-transparent text-sm outline-none"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-full text-sm font-medium bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
          >
            重搜
          </button>
        </form>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {plugins.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
                尚未安装任何规则，请先前往规则商店安装。
              </p>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  navigate('/settings/plugin/shop');
                }}
                className="px-5 py-2 rounded-full text-sm font-medium bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
              >
                前往规则商店
              </button>
            </div>
          ) : selectedMatch ? (
            <div className="space-y-4">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setSelectedMatch(null)}
                  className="text-sm font-medium text-[var(--md-sys-color-primary)] hover:underline cursor-pointer"
                >
                  ← 返回所有规则结果
                </button>
                <span className="text-xs px-2.5 py-1 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]">
                  {selectedMatch.pluginName}
                </span>
              </div>

              <div className="text-base font-semibold">{selectedMatch.item.name}</div>

              {loadingChapters ? (
                <div className="py-10 flex items-center justify-center gap-2 text-sm text-[var(--md-sys-color-on-surface-variant)]">
                  <Loader2 className="w-5 h-5 animate-spin" />
                  <span>正在解析线路与集数...</span>
                </div>
              ) : chapterError ? (
                <div className="p-4 rounded-2xl bg-[var(--md-sys-color-error)]/10 text-[var(--md-sys-color-error)] text-sm">
                  {chapterError}
                </div>
              ) : (
                <div className="space-y-3">
                  {/* Road selector */}
                  <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                    {roads.map((road, idx) => (
                      <button
                        key={road.name + idx}
                        type="button"
                        onClick={() => setRoadIndex(idx)}
                        className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
                          roadIndex === idx
                            ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                            : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                        }`}
                      >
                        {road.name} ({road.data.length})
                      </button>
                    ))}
                  </div>

                  {/* Episode grid */}
                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                    {(roads[roadIndex]?.identifier ?? []).map((epTitle, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => launchEpisode(idx)}
                        className="px-3 py-2.5 rounded-xl text-xs font-medium truncate bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-primary-container)] hover:text-[var(--md-sys-color-on-primary-container)] transition-colors cursor-pointer"
                        title={epTitle}
                      >
                        {epTitle}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {states.map((st) => (
                <div
                  key={st.pluginName}
                  className="rounded-2xl border border-[var(--md-sys-color-outline-variant)]/50 bg-[var(--md-sys-color-surface-container-low)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm">{st.pluginName}</span>
                      {st.status === 'searching' && (
                        <span className="inline-flex items-center gap-1 text-xs text-[var(--md-sys-color-primary)]">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          搜索中
                        </span>
                      )}
                      {st.status === 'ok' && (
                        <span className="inline-flex items-center gap-1 text-xs text-emerald-600 dark:text-emerald-400">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          {st.items.length} 条结果
                        </span>
                      )}
                      {st.status === 'empty' && (
                        <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">无结果</span>
                      )}
                      {st.status === 'error' && (
                        <span
                          className="inline-flex items-center gap-1 text-xs text-[var(--md-sys-color-error)]"
                          title={st.error}
                        >
                          <AlertCircle className="w-3.5 h-3.5" />
                          失败
                        </span>
                      )}
                      {st.status === 'captcha' && (
                        <span className="inline-flex items-center gap-1 text-xs text-amber-600">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          需人机验证
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {st.status === 'captcha' && st.challenge && (
                        <button
                          type="button"
                          onClick={() => setActiveCaptcha(st.challenge!)}
                          className="px-3 py-1 rounded-full text-xs font-medium bg-amber-500 text-white cursor-pointer"
                        >
                          去验证
                        </button>
                      )}
                      {st.status !== 'searching' && (
                        <button
                          type="button"
                          onClick={() => void retrySinglePlugin(st.pluginName)}
                          aria-label={`重试 ${st.pluginName}`}
                          className="p-1.5 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  {st.items.length > 0 && (
                    <div className="flex flex-col gap-1.5">
                      {st.items.map((item) => (
                        <button
                          key={item.src}
                          type="button"
                          onClick={() => void selectResultItem(st.pluginName, item)}
                          className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-left text-sm bg-[var(--md-sys-color-surface)] hover:bg-[var(--md-sys-color-primary-container)]/50 transition-colors cursor-pointer"
                        >
                          <span className="truncate">{item.name}</span>
                          <ChevronRight className="w-4 h-4 shrink-0 text-[var(--md-sys-color-on-surface-variant)]" />
                        </button>
                      ))}
                    </div>
                  )}

                  {st.status === 'error' && st.error && (
                    <p className="text-xs text-[var(--md-sys-color-error)] line-clamp-2">{st.error}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Captcha Challenge Modal */}
      {activeCaptcha && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/60 p-4">
          <form
            onSubmit={handleCaptchaSubmit}
            className="w-full max-w-sm rounded-3xl bg-[var(--md-sys-color-surface)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">人机验证 · {activeCaptcha.pluginName}</h3>
              <button
                type="button"
                onClick={() => setActiveCaptcha(null)}
                className="p-1 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {activeCaptcha.imageBase64 && (
              <img
                src={activeCaptcha.imageBase64}
                alt="验证码"
                className="w-full max-h-32 object-contain rounded-xl bg-white p-2"
              />
            )}
            <input
              type="text"
              value={captchaCode}
              onChange={(e) => setCaptchaCode(e.target.value)}
              placeholder="请输入验证码"
              autoFocus
              className="w-full px-4 py-2.5 rounded-xl bg-[var(--md-sys-color-surface-container-high)] text-sm outline-none"
            />
            <button
              type="submit"
              disabled={submittingCaptcha}
              className="w-full py-2.5 rounded-full font-medium text-sm bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer disabled:opacity-50"
            >
              {submittingCaptcha ? '提交验证中...' : '提交并继续搜索'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
