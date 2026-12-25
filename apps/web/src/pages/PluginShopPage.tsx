import React, { useEffect, useMemo, useState } from 'react';
import { Check, Download, Loader2, RefreshCw, Search } from 'lucide-react';
import type { PluginCatalogItem, RuleMirrorType } from '@kazumi/shared';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';

export function PluginShopPage() {
  const { settings, updateSettings, refreshPlugins } = useApp();
  const [items, setItems] = useState<PluginCatalogItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [installingName, setInstallingName] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [sortBy, setSortBy] = useState<'update' | 'name'>('update');
  const [customRepoInput, setCustomRepoInput] = useState(settings.customRepoUrl || '');
  const [error, setError] = useState('');

  const loadCatalog = async (refresh = false) => {
    setLoading(true);
    setError('');
    try {
      const res = await api.getRulesCatalog(refresh);
      setItems(res.items);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadCatalog(false);
  }, [settings.mirrorType, settings.customRepoUrl]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let list = items.filter((i) => i.name.toLowerCase().includes(q));
    if (sortBy === 'name') {
      list = [...list].sort((a, b) => a.name.localeCompare(b.name));
    } else {
      list = [...list].sort((a, b) => (b.lastUpdate ?? 0) - (a.lastUpdate ?? 0));
    }
    return list;
  }, [items, query, sortBy]);

  const handleInstall = async (name: string) => {
    setInstallingName(name);
    try {
      await api.installPlugin(name);
      await refreshPlugins();
      await loadCatalog(false);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setInstallingName(null);
    }
  };

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader
        title="规则商店"
        showBack
        actions={
          <button
            type="button"
            onClick={() => void loadCatalog(true)}
            aria-label="刷新仓库"
            className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            <RefreshCw className={`w-5 h-5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        }
      />

      <div className="px-4 py-3 space-y-3">
        {/* Mirror & Custom Repo */}
        <div className="p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2 text-xs">
            <span className="font-medium">加速镜像：</span>
            <select
              value={settings.mirrorType}
              onChange={(e) => void updateSettings({ mirrorType: e.target.value as RuleMirrorType })}
              className="px-3 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] outline-none cursor-pointer"
            >
              <option value="ghProxy">gh-proxy.org</option>
              <option value="ghfast">ghfast.top</option>
              <option value="gitcode">GitCode</option>
              <option value="direct">GitHub 直连</option>
            </select>
          </div>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              try {
                await updateSettings({ customRepoUrl: customRepoInput.trim() });
              } catch (err) {
                alert((err as Error).message);
              }
            }}
            className="flex-1 min-w-[240px] flex items-center gap-2"
          >
            <input
              type="text"
              value={customRepoInput}
              onChange={(e) => setCustomRepoInput(e.target.value)}
              placeholder="可选：自定义仓库 raw 目录地址（留空用官方仓库）"
              className="flex-1 px-3 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs outline-none"
            />
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-secondary-container)] cursor-pointer"
            >
              应用
            </button>
          </form>
        </div>

        {/* Search & Sort */}
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)]">
            <Search className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索仓库规则..."
              className="w-full bg-transparent text-xs outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'update' ? 'name' : 'update'))}
            className="px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
          >
            {sortBy === 'update' ? '按更新时间' : '按名称'}
          </button>
        </div>
      </div>

      {error && (
        <div className="mx-4 p-3 rounded-2xl bg-[var(--md-sys-color-error)]/10 text-[var(--md-sys-color-error)] text-sm">
          {error}
        </div>
      )}

      {loading ? (
        <div className="py-16 flex justify-center">
          <Loader2 className="w-6 h-6 animate-spin text-[var(--md-sys-color-primary)]" />
        </div>
      ) : (
        <div className="px-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
          {filtered.map((item) => (
            <div
              key={item.name}
              className="flex items-center justify-between gap-3 p-3.5 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/30"
            >
              <div className="min-w-0">
                <div className="font-semibold text-sm truncate">{item.name}</div>
                <div className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                  v{item.version}
                  {item.author ? ` · ${item.author}` : ''}
                  {item.installedVersion ? ` (本地 v${item.installedVersion})` : ''}
                </div>
              </div>

              <button
                type="button"
                disabled={installingName === item.name || item.status === 'installed'}
                onClick={() => void handleInstall(item.name)}
                className={`inline-flex items-center gap-1 px-3.5 py-1.5 rounded-full text-xs font-medium shrink-0 cursor-pointer disabled:opacity-70 ${
                  item.status === 'installed'
                    ? 'bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface-variant)]'
                    : item.status === 'update'
                      ? 'bg-amber-500 text-white'
                      : 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                }`}
              >
                {installingName === item.name ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : item.status === 'installed' ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> 已安装
                  </>
                ) : item.status === 'update' ? (
                  <>
                    <Download className="w-3.5 h-3.5" /> 更新
                  </>
                ) : (
                  <>
                    <Download className="w-3.5 h-3.5" /> 安装
                  </>
                )}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
