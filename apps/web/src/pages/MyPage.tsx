import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Clock,
  Cloud,
  FileCode2,
  Globe,
  History,
  Info,
  MessageSquare,
  Palette,
  Play,
  SlidersHorizontal,
  Terminal,
  Trash2,
} from 'lucide-react';
import type { DailyWatchStat, WatchHistoryItem } from '@kazumi/shared';
import { api, getProxyImageUrl } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { savePlaybackPayload } from '../components/SourceSheet';
import { useApp } from '../context/AppContext';

function formatDurationMinutes(sec: number): string {
  if (sec < 60) return `${sec}秒`;
  const m = Math.round(sec / 60);
  if (m < 60) return `${m}分钟`;
  return `${(m / 60).toFixed(1)}小时`;
}

export function MyPage() {
  const navigate = useNavigate();
  const { plugins } = useApp();
  const [history, setHistory] = useState<WatchHistoryItem[]>([]);
  const [stats, setStats] = useState<DailyWatchStat[]>([]);
  const [resumingKey, setResumingKey] = useState<string | null>(null);

  const loadData = async () => {
    const [hRes, sRes] = await Promise.all([api.listHistory(), api.getWeeklyStats()]);
    setHistory(hRes.history);
    setStats(sRes.stats);
  };

  useEffect(() => {
    void loadData().catch(() => {});
  }, []);

  const totalWeeklySec = stats.reduce((acc, s) => acc + s.watchedSeconds, 0);
  const maxDailySec = Math.max(60, ...stats.map((s) => s.watchedSeconds));

  const resumePlayback = async (item: WatchHistoryItem) => {
    setResumingKey(item.historyKey);
    try {
      const ch = await api.getChapters(item.adapterName, item.lastSrc);
      if (ch.roads.length === 0) {
        alert('未能加载到该源的剧集列表');
        return;
      }
      const roadIdx = Math.min(item.lastRoad, ch.roads.length - 1);
      const epIdx = Math.max(0, Math.min(item.lastEpisode - 1, ch.roads[roadIdx]!.data.length - 1));
      const payload = {
        bangumi: item.bangumi,
        pluginName: item.adapterName,
        animeTitle: item.bangumi.name_cn || item.bangumi.name,
        animeSrc: item.lastSrc,
        roads: ch.roads,
        roadIndex: roadIdx,
        episodeIndex: epIdx,
        resumeMs: item.progressMs,
      };
      savePlaybackPayload(payload);
      navigate('/video', { state: payload });
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setResumingKey(null);
    }
  };

  const quickEntries = [
    { path: '/settings/plugin', label: '规则管理', sub: `${plugins.length} 条已装`, icon: FileCode2 },
    { path: '/settings/appearance', label: '外观主题', sub: 'Material 3 取色', icon: Palette },
    { path: '/settings/playback', label: '播放设置', sub: '倍速 / 跳过片头', icon: SlidersHorizontal },
    { path: '/settings/danmaku', label: '弹幕与屏蔽', sub: '字号 / 屏蔽词', icon: MessageSquare },
    { path: '/settings/network', label: '网络加速', sub: '仓库镜像设置', icon: Globe },
    { path: '/settings/sync', label: '同步与备份', sub: 'Bangumi / WebDAV', icon: Cloud },
    { path: '/settings/logs', label: '运行日志', sub: '系统诊断日志', icon: Terminal },
    { path: '/settings/about', label: '关于', sub: 'Kazumi Web', icon: Info },
  ];

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader title="我的" showPortraitSearch />

      <div className="px-4 py-4 space-y-6">
        {/* Top Landscape Wide Grid: Weekly Stats + Quick Entry Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          {/* Weekly Watch Stats Card */}
          <div className="lg:col-span-5 rounded-3xl p-5 bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/30 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Clock className="w-5 h-5 text-[var(--md-sys-color-primary)]" />
                <h2 className="font-bold text-base">近 7 天观看时长</h2>
              </div>
              <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]">
                共 {formatDurationMinutes(totalWeeklySec)}
              </span>
            </div>

            <div className="flex items-end gap-2 h-32 pt-2">
              {stats.map((s) => {
                const pct = Math.max(6, Math.round((s.watchedSeconds / maxDailySec) * 100));
                return (
                  <div key={s.dateStr} className="flex-1 flex flex-col items-center gap-1.5 h-full justify-end">
                    <div
                      className="w-full max-w-[28px] rounded-t-xl bg-[var(--md-sys-color-primary)] transition-all"
                      style={{ height: `${pct}%` }}
                      title={`${s.dateStr}: ${formatDurationMinutes(s.watchedSeconds)}`}
                    />
                    <span className="text-[10px] text-[var(--md-sys-color-on-surface-variant)]">
                      {s.dateStr.slice(5)}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Quick Settings Grid */}
          <div className="lg:col-span-7 grid grid-cols-2 sm:grid-cols-4 gap-3">
            {quickEntries.map((entry) => {
              const Icon = entry.icon;
              return (
                <button
                  key={entry.path}
                  type="button"
                  onClick={() => navigate(entry.path)}
                  className="flex flex-col justify-between p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container-high)] text-left transition-colors cursor-pointer"
                >
                  <div className="w-10 h-10 rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center mb-3">
                    <Icon className="w-5 h-5" />
                  </div>
                  <div>
                    <div className="font-semibold text-sm">{entry.label}</div>
                    <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate mt-0.5">
                      {entry.sub}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Watch History */}
        <section className="space-y-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <History className="w-5 h-5 text-[var(--md-sys-color-primary)]" />
              <h2 className="font-bold text-base">历史记录 ({history.length})</h2>
            </div>
            {history.length > 0 && (
              <button
                type="button"
                onClick={async () => {
                  if (confirm('清空全部历史记录？')) {
                    await api.clearHistory();
                    setHistory([]);
                  }
                }}
                className="text-xs text-[var(--md-sys-color-error)] hover:underline cursor-pointer"
              >
                清空历史
              </button>
            )}
          </div>

          {history.length === 0 ? (
            <div className="p-8 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] text-center text-sm text-[var(--md-sys-color-on-surface-variant)]">
              暂无观看记录
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {history.map((item) => {
                const title = item.bangumi.name_cn || item.bangumi.name;
                const cover = getProxyImageUrl(item.bangumi.images?.medium || item.bangumi.images?.common);
                const pct =
                  item.durationMs && item.durationMs > 0
                    ? Math.min(100, Math.round(((item.progressMs ?? 0) / item.durationMs) * 100))
                    : 0;
                const progSec = Math.floor((item.progressMs ?? 0) / 1000);
                const min = Math.floor(progSec / 60);
                const sec = progSec % 60;
                return (
                  <div
                    key={item.historyKey}
                    className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]"
                  >
                    <img
                      src={cover}
                      alt={title}
                      onClick={() => navigate(`/info/${item.bangumiId}`, { state: { subject: item.bangumi } })}
                      className="w-16 h-22 object-cover rounded-xl bg-[var(--md-sys-color-surface-container-high)] shrink-0 cursor-pointer"
                    />
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="font-semibold text-sm truncate">{title}</div>
                      <div className="text-xs text-[var(--md-sys-color-on-surface-variant)] truncate">
                        {item.adapterName} · {item.lastEpisodeName}
                        {progSec > 0 ? ` (${min}:${String(sec).padStart(2, '0')})` : ''}
                      </div>
                      <div className="w-full h-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--md-sys-color-primary)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                      <div className="flex items-center justify-between pt-0.5">
                        <button
                          type="button"
                          disabled={resumingKey === item.historyKey}
                          onClick={() => void resumePlayback(item)}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer disabled:opacity-50"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>{resumingKey === item.historyKey ? '加载中...' : '续播'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await api.deleteHistory(item.historyKey);
                            setHistory((h) => h.filter((x) => x.historyKey !== item.historyKey));
                          }}
                          aria-label="删除记录"
                          className="p-1.5 rounded-full text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-error)] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
