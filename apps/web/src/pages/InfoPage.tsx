import React, { useEffect, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  Bookmark,
  Loader2,
  Play,
  Star,
} from 'lucide-react';
import {
  COLLECT_TYPE_LABELS,
  type BangumiCharacter,
  type BangumiComment,
  type BangumiPerson,
  type BangumiRelation,
  type BangumiSubject,
  type CollectType,
} from '@kazumi/shared';
import { api, getProxyImageUrl } from '../api/client';
import { BangumiCard } from '../components/BangumiCard';
import { SourceSheet } from '../components/SourceSheet';
import { useApp } from '../context/AppContext';

type DetailTab = 'overview' | 'comments' | 'characters' | 'relations' | 'staff';

export function InfoPage() {
  const { bgmId } = useParams();
  const numericId = Number.parseInt(bgmId || '0', 10);
  const location = useLocation();
  const navigate = useNavigate();
  const { collections, refreshCollections } = useApp();

  const initialSubject = (location.state as { subject?: BangumiSubject } | null)?.subject ?? null;
  const [subject, setSubject] = useState<BangumiSubject | null>(initialSubject);
  const [activeTab, setActiveTab] = useState<DetailTab>('overview');
  const [comments, setComments] = useState<BangumiComment[]>([]);
  const [characters, setCharacters] = useState<BangumiCharacter[]>([]);
  const [relations, setRelations] = useState<BangumiRelation[]>([]);
  const [staff, setStaff] = useState<BangumiPerson[]>([]);
  const [loading, setLoading] = useState(!initialSubject);
  const [tabLoading, setTabLoading] = useState(false);
  const [sourceOpen, setSourceOpen] = useState(false);

  const collected = collections.find((c) => c.bangumiId === numericId);

  useEffect(() => {
    if (!numericId) return;
    let cancelled = false;
    (async () => {
      if (!initialSubject) setLoading(true);
      try {
        const full = await api.getSubject(numericId);
        if (!cancelled) setSubject(full);
      } catch (err) {
        console.error('Failed to load subject:', err);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [numericId]);

  useEffect(() => {
    if (!numericId || activeTab === 'overview') return;
    let cancelled = false;
    (async () => {
      setTabLoading(true);
      try {
        if (activeTab === 'comments' && comments.length === 0) {
          const res = await api.getSubjectComments(numericId, 24, 0);
          if (!cancelled) setComments(res.data ?? res.list ?? []);
        } else if (activeTab === 'characters' && characters.length === 0) {
          const res = await api.getSubjectCharacters(numericId);
          if (!cancelled) setCharacters(Array.isArray(res) ? res : []);
        } else if (activeTab === 'relations' && relations.length === 0) {
          const res = await api.getSubjectRelations(numericId);
          if (!cancelled) setRelations(Array.isArray(res) ? res : []);
        } else if (activeTab === 'staff' && staff.length === 0) {
          const res = await api.getSubjectStaff(numericId);
          if (!cancelled) setStaff(Array.isArray(res) ? res : []);
        }
      } catch (err) {
        console.error('Failed to load tab:', err);
      } finally {
        if (!cancelled) setTabLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [activeTab, numericId]);

  const handleCollectChange = async (val: string) => {
    if (!subject) return;
    if (val === '0') {
      await api.deleteCollection(subject.id);
    } else {
      await api.upsertCollection(subject.id, Number(val) as CollectType, subject);
    }
    await refreshCollections();
  };

  if (loading && !subject) {
    return (
      <div className="h-full flex items-center justify-center">
        <Loader2 className="w-7 h-7 animate-spin text-[var(--md-sys-color-primary)]" />
      </div>
    );
  }

  if (!subject) {
    return (
      <div className="p-6 text-center space-y-3">
        <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">未找到番剧详情</p>
        <button
          type="button"
          onClick={() => navigate(-1)}
          className="px-4 py-2 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] text-sm cursor-pointer"
        >
          返回
        </button>
      </div>
    );
  }

  const title = subject.name_cn?.trim() || subject.name;
  const cover = getProxyImageUrl(subject.images?.large || subject.images?.common || subject.images?.medium);
  const ratingCounts = subject.rating?.count ?? {};
  const maxVote = Math.max(1, ...Object.values(ratingCounts));

  return (
    <div className="min-h-full flex flex-col pb-10">
      {/* Blurred Hero Header */}
      <div className="relative overflow-hidden">
        {cover && (
          <div
            className="absolute inset-0 bg-cover bg-center scale-110 blur-2xl opacity-35 dark:opacity-25 pointer-events-none"
            style={{ backgroundImage: `url("${cover}")` }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-transparent via-[var(--md-sys-color-surface)]/75 to-[var(--md-sys-color-surface)] pointer-events-none" />

        <div className="relative z-10 px-4 pt-3 pb-5 space-y-4">
          <div className="flex items-center justify-between">
            <button
              type="button"
              onClick={() => navigate(-1)}
              aria-label="返回"
              className="w-10 h-10 rounded-full flex items-center justify-center bg-[var(--md-sys-color-surface)]/70 backdrop-blur cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
          </div>

          <div className="flex flex-col sm:flex-row gap-5 items-start">
            <img
              src={cover}
              alt={title}
              className="w-32 sm:w-40 aspect-[3/4] object-cover rounded-2xl shadow-lg bg-[var(--md-sys-color-surface-container-high)] shrink-0"
            />

            <div className="flex-1 min-w-0 space-y-3">
              <div>
                <h1 className="text-xl md:text-2xl font-bold leading-snug">{title}</h1>
                {subject.name_cn && subject.name !== subject.name_cn && (
                  <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    {subject.name}
                  </p>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--md-sys-color-on-surface-variant)]">
                {subject.date && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-high)]">
                    开播：{subject.date}
                  </span>
                )}
                {(subject.total_episodes || subject.eps) && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-high)]">
                    共 {subject.total_episodes || subject.eps} 话
                  </span>
                )}
                {subject.rating?.rank && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface-container-high)]">
                    Bangumi #{subject.rating.rank}
                  </span>
                )}
              </div>

              {/* Score + 1-10 Histogram */}
              {subject.rating?.score ? (
                <div className="flex items-center gap-4 p-3 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]/90 backdrop-blur max-w-md">
                  <div className="text-center shrink-0">
                    <div className="text-2xl font-bold text-amber-500 flex items-center gap-1">
                      <Star className="w-5 h-5 fill-amber-400 text-amber-400" />
                      {subject.rating.score.toFixed(1)}
                    </div>
                    <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      {subject.rating.total ?? 0} 人评分
                    </div>
                  </div>
                  <div className="flex-1 flex items-end gap-1 h-12">
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => {
                      const count = ratingCounts[String(n)] ?? 0;
                      const pct = Math.max(8, Math.round((count / maxVote) * 100));
                      return (
                        <div key={n} className="flex-1 flex flex-col items-center gap-0.5 h-full justify-end">
                          <div
                            className="w-full rounded-t bg-[var(--md-sys-color-primary)]/80"
                            style={{ height: `${pct}%` }}
                            title={`${n}分: ${count}人`}
                          />
                          <span className="text-[9px] text-[var(--md-sys-color-on-surface-variant)]">
                            {n}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* Action buttons */}
              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => setSourceOpen(true)}
                  className="inline-flex items-center gap-2 px-6 py-2.5 rounded-full font-semibold text-sm bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] shadow hover:shadow-md transition-all active:scale-95 cursor-pointer"
                >
                  <Play className="w-4 h-4 fill-current" />
                  <span>开始观看</span>
                </button>

                <div className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-sm">
                  <Bookmark className="w-4 h-4 text-[var(--md-sys-color-primary)]" />
                  <select
                    value={collected ? String(collected.collectType) : '0'}
                    onChange={(e) => void handleCollectChange(e.target.value)}
                    aria-label="追番状态"
                    className="bg-transparent outline-none text-xs font-medium cursor-pointer"
                  >
                    <option value="0">未追番</option>
                    {([1, 2, 3, 4, 5] as CollectType[]).map((t) => (
                      <option key={t} value={String(t)}>
                        {COLLECT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* 5 Tabs */}
      <div className="px-4 flex items-center gap-2 border-b border-[var(--md-sys-color-outline-variant)]/40 overflow-x-auto no-scrollbar">
        {(
          [
            { key: 'overview', label: '概览' },
            { key: 'comments', label: '吐槽' },
            { key: 'characters', label: '角色' },
            { key: 'relations', label: '关联' },
            { key: 'staff', label: '制作人员' },
          ] as Array<{ key: DetailTab; label: string }>
        ).map((tab) => {
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`px-4 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--md-sys-color-primary)] text-[var(--md-sys-color-primary)]'
                  : 'border-transparent text-[var(--md-sys-color-on-surface-variant)]'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* Tab Contents */}
      <div className="px-4 py-5 space-y-5">
        {tabLoading ? (
          <div className="py-12 flex justify-center">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--md-sys-color-primary)]" />
          </div>
        ) : activeTab === 'overview' ? (
          <div className="space-y-5">
            {subject.summary && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-[var(--md-sys-color-primary)]">简介</h2>
                <p className="text-sm leading-relaxed text-[var(--md-sys-color-on-surface)] whitespace-pre-line">
                  {subject.summary}
                </p>
              </section>
            )}

            {subject.tags && subject.tags.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-[var(--md-sys-color-primary)]">标签</h2>
                <div className="flex flex-wrap gap-2">
                  {subject.tags.slice(0, 18).map((tag) => (
                    <span
                      key={tag.name}
                      className="px-3 py-1 rounded-full text-xs bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]"
                    >
                      {tag.name} · {tag.count}
                    </span>
                  ))}
                </div>
              </section>
            )}

            {subject.infobox && subject.infobox.length > 0 && (
              <section className="space-y-2">
                <h2 className="text-sm font-semibold text-[var(--md-sys-color-primary)]">制作信息</h2>
                <div className="rounded-2xl bg-[var(--md-sys-color-surface-container-low)] divide-y divide-[var(--md-sys-color-outline-variant)]/30">
                  {subject.infobox.slice(0, 14).map((item, idx) => (
                    <div key={idx} className="px-4 py-2.5 flex gap-4 text-xs">
                      <span className="w-24 shrink-0 font-medium text-[var(--md-sys-color-on-surface-variant)]">
                        {item.key}
                      </span>
                      <span className="flex-1">
                        {Array.isArray(item.value)
                          ? item.value.map((v) => v.v).join(' / ')
                          : item.value}
                      </span>
                    </div>
                  ))}
                </div>
              </section>
            )}
          </div>
        ) : activeTab === 'comments' ? (
          <div className="space-y-3">
            {comments.length === 0 ? (
              <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">暂无吐槽</p>
            ) : (
              comments.map((c, idx) => (
                <div
                  key={c.id ?? idx}
                  className="p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold">{c.user?.nickname || c.user?.username || '匿名用户'}</span>
                    {typeof c.rate === 'number' && c.rate > 0 && (
                      <span className="text-amber-500 font-medium">★ {c.rate}</span>
                    )}
                  </div>
                  <p className="text-sm leading-relaxed">{c.comment || c.content}</p>
                </div>
              ))
            )}
          </div>
        ) : activeTab === 'characters' ? (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {characters.map((ch) => (
              <div
                key={ch.id}
                className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]"
              >
                <img
                  src={getProxyImageUrl(ch.images?.medium || ch.images?.small || ch.images?.grid)}
                  alt={ch.name}
                  className="w-12 h-12 rounded-full object-cover bg-[var(--md-sys-color-surface-container-high)] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{ch.name}</div>
                  <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate">
                    {ch.relation || ''} {ch.actors?.[0]?.name ? `· CV: ${ch.actors[0].name}` : ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : activeTab === 'relations' ? (
          <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-3.5">
            {relations.map((rel) => (
              <BangumiCard
                key={`${rel.id}-${rel.relation}`}
                subject={{
                  id: rel.id,
                  name: rel.name,
                  name_cn: rel.name_cn,
                  images: rel.images,
                }}
                subtitle={rel.relation}
                onClick={() => navigate(`/info/${rel.id}`)}
              />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {staff.map((p, idx) => (
              <div
                key={`${p.id}-${idx}`}
                className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)]"
              >
                <img
                  src={getProxyImageUrl(p.images?.medium || p.images?.small || p.images?.grid)}
                  alt={p.name}
                  className="w-11 h-11 rounded-full object-cover bg-[var(--md-sys-color-surface-container-high)] shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-semibold truncate">{p.name}</div>
                  <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] truncate">
                    {p.relation || p.career?.join(' / ') || ''}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <SourceSheet open={sourceOpen} onClose={() => setSourceOpen(false)} bangumi={subject} />
    </div>
  );
}
