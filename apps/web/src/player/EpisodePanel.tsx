import { useEffect, useMemo, useState } from 'react';
import type { BangumiComment, BangumiEpisode, ChapterRoad } from '@kazumi/shared';
import { api } from '../api/client';

interface EpisodePanelProps {
  bangumiId: number;
  roads: ChapterRoad[];
  roadIndex: number;
  episodeIndex: number;
  setRoadIndex: (index: number) => void;
  setEpisodeIndex: (index: number) => void;
}

export function EpisodePanel({
  bangumiId, roads, roadIndex, episodeIndex, setRoadIndex, setEpisodeIndex,
}: EpisodePanelProps) {
  const currentRoad = roads[roadIndex];
  const [activeTab, setActiveTab] = useState<'episodes' | 'comments'>('episodes');
  const [epRangeIdx, setEpRangeIdx] = useState(Math.floor(episodeIndex / 50));
  const [bgmEpisodes, setBgmEpisodes] = useState<BangumiEpisode[]>([]);
  const [epComments, setEpComments] = useState<BangumiComment[]>([]);

  // Load Bangumi episodes for comments tab
  useEffect(() => {
    let cancelled = false;
    setBgmEpisodes([]);
    if (!bangumiId) return;
    api
      .getSubjectEpisodes(bangumiId)
      .then((res) => {
        if (!cancelled) setBgmEpisodes(res.data ?? []);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [bangumiId]);

  // Load episode comments when switching episode
  useEffect(() => {
    let cancelled = false;
    setEpComments([]);
    if (!bgmEpisodes.length) return;
    const epObj = bgmEpisodes[episodeIndex] ?? bgmEpisodes.find((e) => e.sort === episodeIndex + 1);
    if (!epObj) return;
    api
      .getEpisodeComments(epObj.id)
      .then((res) => {
        if (!cancelled) setEpComments(res.data ?? res.list ?? []);
      })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [bgmEpisodes, episodeIndex]);

  // Episode chunks of 50
  const episodeChunks = useMemo(() => {
    const total = currentRoad?.identifier.length ?? 0;
    const chunks: Array<{ label: string; start: number; end: number }> = [];
    for (let i = 0; i < total; i += 50) {
      const end = Math.min(total, i + 50);
      chunks.push({ label: `${i + 1}-${end}`, start: i, end });
    }
    return chunks;
  }, [currentRoad]);

  return (
    <div className="flex flex-col h-full">
      <div className="flex border-b border-[var(--md-sys-color-outline-variant)]/40 px-3">
        <button
          type="button"
          onClick={() => setActiveTab('episodes')}
          className={`flex-1 py-3 text-sm font-semibold border-b-2 cursor-pointer ${
            activeTab === 'episodes'
              ? 'border-[var(--md-sys-color-primary)] text-[var(--md-sys-color-primary)]'
              : 'border-transparent text-[var(--md-sys-color-on-surface-variant)]'
          }`}
        >
          选集
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('comments')}
          className={`flex-1 py-3 text-sm font-semibold border-b-2 cursor-pointer ${
            activeTab === 'comments'
              ? 'border-[var(--md-sys-color-primary)] text-[var(--md-sys-color-primary)]'
              : 'border-transparent text-[var(--md-sys-color-on-surface-variant)]'
          }`}
        >
          评论 ({epComments.length})
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
        {activeTab === 'episodes' ? (
          <>
            {/* Road selector */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
              {roads.map((r, idx) => (
                <button
                  key={r.name + idx}
                  type="button"
                  onClick={() => {
                    setRoadIndex(idx);
                    setEpisodeIndex(0);
                    setEpRangeIdx(0);
                  }}
                  className={`px-3 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
                    roadIndex === idx
                      ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                      : 'bg-[var(--md-sys-color-surface-container-high)]'
                  }`}
                >
                  {r.name}
                </button>
              ))}
            </div>

            {/* Range chunks */}
            {episodeChunks.length > 1 && (
              <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                {episodeChunks.map((ch, idx) => (
                  <button
                    key={ch.label}
                    type="button"
                    onClick={() => setEpRangeIdx(idx)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                      epRangeIdx === idx
                        ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                        : 'bg-[var(--md-sys-color-surface-container)]'
                    }`}
                  >
                    {ch.label}
                  </button>
                ))}
              </div>
            )}

            {/* Episode grid */}
            <div className="grid grid-cols-3 gap-2">
              {(currentRoad?.identifier ?? [])
                .slice(
                  episodeChunks[epRangeIdx]?.start ?? 0,
                  episodeChunks[epRangeIdx]?.end ?? undefined,
                )
                .map((epTitle, localIdx) => {
                  const realIdx = (episodeChunks[epRangeIdx]?.start ?? 0) + localIdx;
                  const active = realIdx === episodeIndex;
                  return (
                    <button
                      key={realIdx}
                      type="button"
                      onClick={() => setEpisodeIndex(realIdx)}
                      className={`px-2.5 py-2.5 rounded-xl text-xs font-medium truncate cursor-pointer transition-colors ${
                        active
                          ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                          : 'bg-[var(--md-sys-color-surface-container-high)] hover:bg-[var(--md-sys-color-primary-container)]/50'
                      }`}
                      title={epTitle}
                    >
                      {epTitle}
                    </button>
                  );
                })}
            </div>
          </>
        ) : epComments.length === 0 ? (
          <div className="py-10 text-center text-xs text-[var(--md-sys-color-on-surface-variant)]">
            暂无单集评论
          </div>
        ) : (
          <div className="space-y-2.5">
            {epComments.map((c, idx) => (
              <div
                key={c.id ?? idx}
                className="p-3 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] space-y-1"
              >
                <div className="text-xs font-semibold">
                  {c.user?.nickname || c.user?.username || '匿名'}
                </div>
                <p className="text-xs leading-relaxed">{c.comment || c.content}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
