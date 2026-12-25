import React, { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Loader2, Play } from 'lucide-react';
import type { ChapterRoad, PluginTraceStep, SearchItem } from '@kazumi/shared';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';

export function PluginTestPage() {
  const [searchParams] = useSearchParams();
  const { plugins } = useApp();
  const [selectedPlugin, setSelectedPlugin] = useState(
    searchParams.get('name') || plugins[0]?.name || '',
  );
  const [keyword, setKeyword] = useState('葬送的芙莉莲');
  const [running, setRunning] = useState(false);
  const [items, setItems] = useState<SearchItem[]>([]);
  const [roads, setRoads] = useState<ChapterRoad[]>([]);
  const [traces, setTraces] = useState<PluginTraceStep[]>([]);
  const [error, setError] = useState('');

  const runSearchTest = async () => {
    if (!selectedPlugin || !keyword.trim()) return;
    setRunning(true);
    setError('');
    setItems([]);
    setRoads([]);
    setTraces([]);
    try {
      const res = await api.searchPlugin(selectedPlugin, keyword.trim(), true);
      setItems(res.items);
      setTraces(res.trace ?? []);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  const runChapterTest = async (src: string) => {
    if (!selectedPlugin) return;
    setRunning(true);
    setError('');
    try {
      const res = await api.getChapters(selectedPlugin, src, true);
      setRoads(res.roads);
      setTraces((prev) => [...prev, ...(res.trace ?? [])]);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col pb-12">
      <PageHeader title="规则调试测试" showBack />

      <div className="px-4 py-4 max-w-4xl w-full mx-auto space-y-4">
        <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] flex flex-wrap items-center gap-3">
          <select
            value={selectedPlugin}
            onChange={(e) => setSelectedPlugin(e.target.value)}
            className="px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] outline-none"
          >
            {plugins.map((p) => (
              <option key={p.name} value={p.name}>
                {p.name}
              </option>
            ))}
          </select>

          <input
            type="text"
            value={keyword}
            onChange={(e) => setKeyword(e.target.value)}
            placeholder="测试搜索关键词..."
            className="flex-1 min-w-[200px] px-4 py-2 rounded-full text-xs bg-[var(--md-sys-color-surface-container-high)] outline-none"
          />

          <button
            type="button"
            disabled={running}
            onClick={runSearchTest}
            className="inline-flex items-center gap-1.5 px-5 py-2 rounded-full text-xs font-semibold bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer disabled:opacity-50"
          >
            {running ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
            <span>运行搜索测试</span>
          </button>
        </div>

        {error && (
          <div className="p-3.5 rounded-2xl bg-[var(--md-sys-color-error)]/10 text-[var(--md-sys-color-error)] text-xs">
            {error}
          </div>
        )}

        {/* Trace steps */}
        {traces.length > 0 && (
          <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-2">
            <h2 className="text-xs font-bold text-[var(--md-sys-color-primary)]">执行 Trace</h2>
            {traces.map((t, idx) => (
              <div key={idx} className="text-xs font-mono p-2.5 rounded-xl bg-[var(--md-sys-color-surface)] space-y-0.5">
                <div>
                  [{t.stage}] HTTP {t.statusCode ?? '-'} · 命中 {t.matchedCount ?? 0} · 耗时 {t.durationMs}ms
                </div>
                {t.url && <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] break-all">{t.url}</div>}
                {t.message && <div className="text-amber-600">{t.message}</div>}
              </div>
            ))}
          </div>
        )}

        {/* Search Items */}
        {items.length > 0 && (
          <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-2">
            <h2 className="text-xs font-bold text-[var(--md-sys-color-primary)]">
              搜索结果 ({items.length}) — 点击条目测试选集解析
            </h2>
            <div className="space-y-1.5">
              {items.map((item) => (
                <button
                  key={item.src}
                  type="button"
                  onClick={() => void runChapterTest(item.src)}
                  className="w-full text-left p-2.5 rounded-xl bg-[var(--md-sys-color-surface)] hover:bg-[var(--md-sys-color-primary-container)]/40 text-xs cursor-pointer"
                >
                  <div className="font-semibold">{item.name}</div>
                  <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)] break-all">{item.src}</div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Roads */}
        {roads.length > 0 && (
          <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3">
            <h2 className="text-xs font-bold text-[var(--md-sys-color-primary)]">
              分集解析结果 ({roads.length} 条线路)
            </h2>
            {roads.map((r, i) => (
              <div key={i} className="space-y-1.5">
                <div className="text-xs font-semibold">{r.name} ({r.data.length} 集)</div>
                <div className="flex flex-wrap gap-1.5">
                  {r.identifier.slice(0, 20).map((ep, idx) => (
                    <span
                      key={idx}
                      className="px-2.5 py-1 rounded-lg bg-[var(--md-sys-color-surface)] text-[11px]"
                      title={r.data[idx]}
                    >
                      {ep}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
