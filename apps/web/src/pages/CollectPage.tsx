import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { LayoutGrid, List, Search, Trash2 } from 'lucide-react';
import { COLLECT_TYPE_LABELS, type CollectType } from '@kazumi/shared';
import { api, getProxyImageUrl } from '../api/client';
import { BangumiCard } from '../components/BangumiCard';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';

const TABS: CollectType[] = [1, 2, 3, 4, 5];

export function CollectPage() {
  const navigate = useNavigate();
  const { collections, refreshCollections } = useApp();
  const [activeType, setActiveType] = useState<CollectType>(1);
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [sortBy, setSortBy] = useState<'recent' | 'score'>('recent');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = collections.filter((c) => c.collectType === activeType);
    if (q) {
      list = list.filter(
        (c) =>
          (c.bangumi.name_cn || '').toLowerCase().includes(q) ||
          c.bangumi.name.toLowerCase().includes(q),
      );
    }
    if (sortBy === 'score') {
      list = [...list].sort((a, b) => (b.bangumi.rating?.score ?? 0) - (a.bangumi.rating?.score ?? 0));
    } else {
      list = [...list].sort((a, b) => b.updatedAt - a.updatedAt);
    }
    return list;
  }, [collections, activeType, query, sortBy]);

  const handleChangeStatus = async (bangumiId: number, collectType: CollectType) => {
    const existing = collections.find((c) => c.bangumiId === bangumiId);
    if (!existing) return;
    await api.upsertCollection(bangumiId, collectType, existing.bangumi);
    await refreshCollections();
  };

  const handleRemove = async (bangumiId: number) => {
    await api.deleteCollection(bangumiId);
    await refreshCollections();
  };

  return (
    <div className="min-h-full flex flex-col">
      <PageHeader
        title="追番"
        showPortraitSearch
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSortBy((s) => (s === 'recent' ? 'score' : 'recent'))}
              className="px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
            >
              {sortBy === 'recent' ? '最近更新' : '评分优先'}
            </button>
            <button
              type="button"
              onClick={() => setViewMode((v) => (v === 'grid' ? 'list' : 'grid'))}
              aria-label="切换视图"
              className="w-9 h-9 rounded-full flex items-center justify-center bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
            >
              {viewMode === 'grid' ? <List className="w-4 h-4" /> : <LayoutGrid className="w-4 h-4" />}
            </button>
          </div>
        }
      />

      {/* Category tabs + search */}
      <div className="px-4 py-3 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {TABS.map((t) => {
            const count = collections.filter((c) => c.collectType === t).length;
            const active = activeType === t;
            return (
              <button
                key={t}
                type="button"
                onClick={() => setActiveType(t)}
                className={`px-4 py-1.5 rounded-full text-xs font-medium whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                    : 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                }`}
              >
                {COLLECT_TYPE_LABELS[t]} ({count})
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] w-full sm:w-56">
          <Search className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="筛选追番..."
            className="bg-transparent text-xs outline-none w-full"
          />
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center py-16 text-sm text-[var(--md-sys-color-on-surface-variant)]">
          暂无「{COLLECT_TYPE_LABELS[activeType]}」番剧
        </div>
      ) : viewMode === 'grid' ? (
        <div className="px-4 pb-8 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-3.5">
          {filtered.map((item) => (
            <BangumiCard
              key={item.bangumiId}
              subject={item.bangumi}
              onClick={() => navigate(`/info/${item.bangumiId}`, { state: { subject: item.bangumi } })}
            />
          ))}
        </div>
      ) : (
        <div className="px-4 pb-8 space-y-2.5">
          {filtered.map((item) => {
            const title = item.bangumi.name_cn || item.bangumi.name;
            const cover = getProxyImageUrl(item.bangumi.images?.medium || item.bangumi.images?.common);
            return (
              <div
                key={item.bangumiId}
                className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]"
              >
                <img
                  src={cover}
                  alt={title}
                  onClick={() => navigate(`/info/${item.bangumiId}`, { state: { subject: item.bangumi } })}
                  className="w-16 h-22 object-cover rounded-xl cursor-pointer shrink-0 bg-[var(--md-sys-color-surface-container-high)]"
                />
                <div
                  className="flex-1 min-w-0 cursor-pointer"
                  onClick={() => navigate(`/info/${item.bangumiId}`, { state: { subject: item.bangumi } })}
                >
                  <div className="font-semibold text-sm truncate">{title}</div>
                  <div className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-1">
                    {item.bangumi.date || '未知日期'} · 评分 {item.bangumi.rating?.score?.toFixed(1) ?? '-'}
                  </div>
                </div>
                <select
                  value={item.collectType}
                  onChange={(e) => void handleChangeStatus(item.bangumiId, Number(e.target.value) as CollectType)}
                  className="px-2.5 py-1.5 rounded-full text-xs bg-[var(--md-sys-color-surface-container-high)] outline-none cursor-pointer"
                >
                  {TABS.map((t) => (
                    <option key={t} value={t}>
                      {COLLECT_TYPE_LABELS[t]}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => void handleRemove(item.bangumiId)}
                  aria-label="移出收藏"
                  className="p-2 rounded-full text-[var(--md-sys-color-error)] hover:bg-[var(--md-sys-color-error)]/10 cursor-pointer"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
