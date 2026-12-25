import React, { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Camera, ChevronRight, History, Loader2, Search, Trash2 } from 'lucide-react';
import type { BangumiSubject, SearchItem } from '@kazumi/shared';
import { api, streamSearchAllPlugins } from '../api/client';
import { BangumiCard } from '../components/BangumiCard';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';

export function SearchPage() {
  const navigate = useNavigate();
  const { plugins } = useApp();
  const [keyword, setKeyword] = useState('');
  const [mode, setMode] = useState<'bangumi' | 'plugins'>('bangumi');
  const [history, setHistory] = useState<string[]>([]);
  const [bgmResults, setBgmResults] = useState<BangumiSubject[]>([]);
  const [pluginResults, setPluginResults] = useState<
    Array<{ pluginName: string; items: SearchItem[]; error?: string }>
  >([]);
  const [traceResults, setTraceResults] = useState<
    Array<{
      title: string;
      similarity: number;
      episode: number | string | null;
      image?: string;
    }>
  >([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    api.listSearchHistory().then((r) => setHistory(r.keywords)).catch(() => {});
  }, []);

  const executeSearch = async (kw: string, targetMode = mode) => {
    const trimmed = kw.trim();
    if (!trimmed) return;
    setKeyword(trimmed);
    setTraceResults([]);
    setLoading(true);
    setError('');
    api.addSearchHistory(trimmed).then((r) => setHistory(r.keywords)).catch(() => {});

    try {
      if (targetMode === 'bangumi') {
        const res = await api.searchBangumi({ keyword: trimmed, limit: 24, offset: 0 });
        setBgmResults(res.data ?? []);
      } else {
        setPluginResults([]);
        await streamSearchAllPlugins(trimmed, (ev) => {
          if (ev.event === 'plugin_result') {
            setPluginResults((prev) => [
              ...prev,
              {
                pluginName: ev.data.pluginName,
                items: ev.data.items,
                error: ev.data.error,
              },
            ]);
          }
        });
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  const handleImageSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    setError('');
    try {
      const reader = new FileReader();
      const base64 = await new Promise<string>((resolve, reject) => {
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('读取图片失败'));
        reader.readAsDataURL(file);
      });
      const res = await api.traceImage(base64);
      const mapped = (res.result ?? []).slice(0, 6).map((r) => ({
        title:
          r.anilist?.title?.native ||
          r.anilist?.title?.romaji ||
          r.anilist?.title?.english ||
          r.filename,
        similarity: r.similarity,
        episode: r.episode,
        image: r.image,
      }));
      setTraceResults(mapped);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
      e.target.value = '';
    }
  };

  return (
    <div className="min-h-full flex flex-col">
      <PageHeader title="搜索" showBack />

      <div className="px-4 py-3 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void executeSearch(keyword);
          }}
          className="flex items-center gap-2"
        >
          <div className="flex-1 flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--md-sys-color-surface-container-high)]">
            <Search className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]" />
            <input
              type="text"
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="输入番剧名称、英文或日文..."
              autoFocus
              className="w-full bg-transparent text-sm outline-none"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title="以图搜番 (trace.moe)"
              aria-label="以图搜番"
              className="p-1 rounded-full hover:bg-[var(--md-sys-color-surface)] cursor-pointer text-[var(--md-sys-color-primary)]"
            >
              <Camera className="w-5 h-5" />
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageSelect}
              className="hidden"
            />
          </div>
          <button
            type="submit"
            className="px-5 py-2.5 rounded-full text-sm font-medium bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
          >
            搜索
          </button>
        </form>

        {/* Mode switch */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setMode('bangumi');
              if (keyword.trim()) void executeSearch(keyword, 'bangumi');
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
              mode === 'bangumi'
                ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                : 'bg-[var(--md-sys-color-surface-container-high)]'
            }`}
          >
            Bangumi 条目
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('plugins');
              if (keyword.trim()) void executeSearch(keyword, 'plugins');
            }}
            className={`px-4 py-1.5 rounded-full text-xs font-medium cursor-pointer ${
              mode === 'plugins'
                ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                : 'bg-[var(--md-sys-color-surface-container-high)]'
            }`}
          >
            规则直搜 ({plugins.length})
          </button>
        </div>

        {/* Search History */}
        {history.length > 0 && bgmResults.length === 0 && pluginResults.length === 0 && (
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-xs text-[var(--md-sys-color-on-surface-variant)]">
              <span className="inline-flex items-center gap-1">
                <History className="w-3.5 h-3.5" /> 搜索历史
              </span>
              <button
                type="button"
                onClick={() => {
                  api.clearSearchHistory().then(() => setHistory([])).catch(() => {});
                }}
                className="inline-flex items-center gap-1 hover:text-[var(--md-sys-color-error)] cursor-pointer"
              >
                <Trash2 className="w-3 h-3" /> 清空
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {history.map((kw) => (
                <button
                  key={kw}
                  type="button"
                  onClick={() => void executeSearch(kw)}
                  className="px-3 py-1 rounded-full text-xs bg-[var(--md-sys-color-surface-container)] hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
                >
                  {kw}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {error && (
        <div className="mx-4 my-2 p-3 rounded-2xl bg-[var(--md-sys-color-error)]/10 text-[var(--md-sys-color-error)] text-sm">
          {error}
        </div>
      )}

      {/* Trace.moe Results */}
      {traceResults.length > 0 && (
        <div className="px-4 pb-4 space-y-2">
          <div className="text-xs font-semibold text-[var(--md-sys-color-primary)]">
            以图搜番匹配结果（点击搜索 Bangumi 条目）
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {traceResults.map((tr, i) => (
              <button
                key={i}
                type="button"
                onClick={() => {
                  setMode('bangumi');
                  void executeSearch(tr.title, 'bangumi');
                }}
                className="flex items-center gap-3 p-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container-high)] text-left cursor-pointer"
              >
                {tr.image && (
                  <img src={tr.image} alt={tr.title} className="w-24 h-14 object-cover rounded-xl shrink-0" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-sm truncate">{tr.title}</div>
                  <div className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                    相似度 {(tr.similarity * 100).toFixed(1)}% · 第 {tr.episode ?? '?'} 集
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 shrink-0" />
              </button>
            ))}
          </div>
        </div>
      )}

      {loading && (
        <div className="py-10 flex items-center justify-center gap-2 text-sm text-[var(--md-sys-color-on-surface-variant)]">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span>搜索中...</span>
        </div>
      )}

      {mode === 'bangumi' ? (
        <div className="px-4 pb-8 grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 xl:grid-cols-6 gap-3.5">
          {bgmResults.map((subject) => (
            <BangumiCard
              key={subject.id}
              subject={subject}
              onClick={() => navigate(`/info/${subject.id}`, { state: { subject } })}
            />
          ))}
        </div>
      ) : (
        <div className="px-4 pb-8 space-y-3">
          {pluginResults.map((pr) => (
            <div
              key={pr.pluginName}
              className="p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] space-y-2"
            >
              <div className="flex items-center justify-between text-sm font-semibold">
                <span>{pr.pluginName}</span>
                <span className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
                  {pr.error ? `失败: ${pr.error}` : `${pr.items.length} 条`}
                </span>
              </div>
              {pr.items.map((item) => (
                <button
                  key={item.src}
                  type="button"
                  onClick={async () => {
                    try {
                      const ch = await api.getChapters(pr.pluginName, item.src);
                      if (ch.roads.length === 0) {
                        alert('暂无可播放集数');
                        return;
                      }
                      const payload = {
                        bangumi: { id: 0, name: item.name, name_cn: item.name },
                        pluginName: pr.pluginName,
                        animeTitle: item.name,
                        animeSrc: item.src,
                        roads: ch.roads,
                        roadIndex: 0,
                        episodeIndex: 0,
                      };
                      sessionStorage.setItem('kazumi_playback_payload', JSON.stringify(payload));
                      navigate('/video', { state: payload });
                    } catch (err) {
                      alert((err as Error).message);
                    }
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--md-sys-color-surface)] hover:bg-[var(--md-sys-color-primary-container)]/40 text-sm text-left cursor-pointer"
                >
                  <span className="truncate">{item.name}</span>
                  <ChevronRight className="w-4 h-4 shrink-0" />
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
