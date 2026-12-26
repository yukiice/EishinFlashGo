import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2, RefreshCw } from 'lucide-react';
import type { BangumiSubject } from '@kazumi/shared';
import { api } from '../api/client';
import { BangumiCard } from '../components/BangumiCard';
import { PageHeader } from '../components/PageHeader';

const TAGS = [
  { key: '', label: '热门趋势' },
  { key: 'TV', label: 'TV' },
  { key: '剧场版', label: '剧场版' },
  { key: '科幻', label: '科幻' },
  { key: '搞笑', label: '搞笑' },
  { key: '治愈', label: '治愈' },
  { key: '恋爱', label: '恋爱' },
  { key: '奇幻', label: '奇幻' },
  { key: '校园', label: '校园' },
  { key: '悬疑', label: '悬疑' },
  { key: '音乐', label: '音乐' },
  { key: '日常', label: '日常' },
  { key: '运动', label: '运动' },
];

export function PopularPage() {
  const navigate = useNavigate();
  const [selectedTag, setSelectedTag] = useState('');
  const [items, setItems] = useState<BangumiSubject[]>([]);
  const [offset, setOffset] = useState(0);
  const [hasMore, setHasMore] = useState(true);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<{ message: string; offset: number } | null>(null);
  const pending = useRef<AbortController | null>(null);
  const sentinelRef = useRef<HTMLDivElement | null>(null);

  const fetchPage = useCallback(
    async (nextOffset: number, tag: string) => {
      if (pending.current && nextOffset !== 0) return;
      pending.current?.abort();
      const controller = new AbortController();
      pending.current = controller;
      const { signal } = controller;
      setLoading(true);
      setFailure(null);
      try {
        const limit = 24;
        const res = tag
          ? await api.getPopular({ tag, sort: 'heat', limit, offset: nextOffset }, signal)
          : await api.getTrending(limit, nextOffset, signal);
        if (signal.aborted) return;
        const list = (res.data ?? []).map((entry: unknown) => {
          const e = entry as { subject?: BangumiSubject } & BangumiSubject;
          return e.subject ? e.subject : e;
        });

        setItems((prev) => {
          if (nextOffset === 0) return list;
          const seen = new Set(prev.map((x) => x.id));
          return [...prev, ...list.filter((x) => !seen.has(x.id))];
        });
        setOffset(nextOffset + list.length);
        setHasMore(list.length >= limit);
      } catch (err) {
        if (!signal.aborted) {
          setFailure({ message: (err as Error).message, offset: nextOffset });
        }
      } finally {
        if (pending.current === controller) {
          pending.current = null;
          setLoading(false);
        }
      }
    },
    [],
  );

  useEffect(() => {
    setItems([]);
    setOffset(0);
    setHasMore(true);
    void fetchPage(0, selectedTag);
    return () => {
      pending.current?.abort();
      pending.current = null;
    };
  }, [selectedTag, fetchPage]);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el || failure || loading || !hasMore || offset === 0) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && !pending.current) {
          void fetchPage(offset, selectedTag);
        }
      },
      { rootMargin: '300px' },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [hasMore, loading, failure, offset, selectedTag, fetchPage]);

  return (
    <div className="min-h-full flex flex-col">
      <PageHeader
        title="推荐"
        showPortraitSearch
        actions={
          <button
            type="button"
            onClick={() => void fetchPage(0, selectedTag)}
            aria-label="刷新"
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        }
      />

      {/* Tag filter strip */}
      <div className="flex items-center gap-2 px-4 py-3 overflow-x-auto no-scrollbar shrink-0">
        {TAGS.map((tag) => {
          const active = selectedTag === tag.key;
          return (
            <button
              key={tag.label}
              type="button"
              onClick={() => setSelectedTag(tag.key)}
              className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                  : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)] hover:text-[var(--md-sys-color-on-surface)]'
              }`}
            >
              {tag.label}
            </button>
          );
        })}
      </div>

      {/* Grid */}
      <div className="px-4 pb-8 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-3.5">
        {items.map((subject) => (
          <BangumiCard
            key={subject.id}
            subject={subject}
            onClick={() => navigate(`/info/${subject.id}`, { state: { subject } })}
          />
        ))}
      </div>

      {failure && (
        <div className="mx-4 mb-3 p-3 rounded-2xl bg-[var(--md-sys-color-error)]/10 text-[var(--md-sys-color-error)] text-sm flex items-center justify-between">
          <span role="alert">{failure.message}</span>
          <button
            type="button"
            onClick={() => void fetchPage(failure.offset, selectedTag)}
            className="underline font-medium cursor-pointer"
          >
            重试
          </button>
        </div>
      )}

      <div ref={sentinelRef} className="py-6 flex justify-center">
        {loading && (
          <div className="flex items-center gap-2 text-sm text-[var(--md-sys-color-on-surface-variant)]">
            <Loader2 className="w-4 h-4 animate-spin" />
            <span>加载中...</span>
          </div>
        )}
      </div>
    </div>
  );
}
