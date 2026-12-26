import React, { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  ArrowDown,
  ArrowUp,
  ClipboardPaste,
  Edit3,
  FileUp,
  FlaskConical,
  GripVertical,
  Plus,
  RefreshCw,
  Search,
  Share2,
  Store,
  Trash2,
  X,
} from 'lucide-react';
import { encodeKazumiLink, type Plugin } from '@kazumi/shared';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';
import { useIsLandscape } from '../layouts/ScaffoldMenu';

export function PluginManagePage() {
  const navigate = useNavigate();
  const isLandscape = useIsLandscape();
  const { plugins, refreshPlugins } = useApp();

  const [query, setQuery] = useState('');
  const [selectedName, setSelectedName] = useState<string | null>(plugins[0]?.name ?? null);
  const [batchSelected, setBatchSelected] = useState<Set<string>>(new Set());
  const [batchMode, setBatchMode] = useState(false);
  const [updatingAll, setUpdatingAll] = useState(false);
  const [fabOpen, setFabOpen] = useState(false);
  const [importModalOpen, setImportModalOpen] = useState(false);
  const [importText, setImportText] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filtered = plugins.filter((p) =>
    p.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const activePlugin = plugins.find((p) => p.name === selectedName) ?? filtered[0] ?? null;

  const movePlugin = async (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= plugins.length) return;
    const reordered = [...plugins];
    const [moved] = reordered.splice(idx, 1);
    reordered.splice(targetIdx, 0, moved!);
    await api.reorderPlugins(reordered.map((p) => p.name));
    await refreshPlugins();
  };

  const handleDrop = async (dropIdx: number) => {
    if (dragIndex === null || dragIndex === dropIdx) {
      setDragIndex(null);
      return;
    }
    const reordered = [...plugins];
    const [moved] = reordered.splice(dragIndex, 1);
    reordered.splice(dropIdx, 0, moved!);
    setDragIndex(null);
    await api.reorderPlugins(reordered.map((p) => p.name));
    await refreshPlugins();
  };

  const handleUpdateAll = async () => {
    setUpdatingAll(true);
    setStatusMsg('');
    try {
      const res = await api.updateAllPlugins();
      await refreshPlugins();
      setStatusMsg(
        res.updated.length > 0
          ? `已更新 ${res.updated.length} 条规则: ${res.updated.join(', ')}`
          : '所有已安装规则均为最新版本',
      );
    } catch (err) {
      setStatusMsg((err as Error).message);
    } finally {
      setUpdatingAll(false);
    }
  };

  const handleImportSubmit = async () => {
    if (!importText.trim()) return;
    try {
      const res = await api.importPlugins(importText);
      await refreshPlugins();
      setImportModalOpen(false);
      setImportText('');
      setStatusMsg(`成功导入 ${res.count} 条规则: ${res.imported.join(', ')}`);
    } catch (err) {
      alert((err as Error).message);
    }
  };

  const handleFileImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    try {
      const res = await api.importPlugins(text);
      await refreshPlugins();
      setStatusMsg(`从文件导入 ${res.count} 条规则`);
    } catch (err) {
      alert((err as Error).message);
    } finally {
      e.target.value = '';
    }
  };

  const copyToClipboard = async (text: string) => {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return;
    }
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  };

  const copyShareLink = async (p: Plugin) => {
    const link = encodeKazumiLink(p);
    await copyToClipboard(link).catch(() => {});
    setStatusMsg(`已复制 ${p.name} 的 kazumi:// 分享链接`);
  };

  const copyJson = async (p: Plugin) => {
    await copyToClipboard(JSON.stringify(p, null, 2)).catch(() => {});
    setStatusMsg(`已复制 ${p.name} 的 JSON 配置`);
  };

  const detailCard = activePlugin ? (
    <div className="p-5 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold">{activePlugin.name}</h2>
          <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
            版本 {activePlugin.version} · API v{activePlugin.api} ·{' '}
            {activePlugin.searchMode === 'api' ? 'API 模式' : 'XPath 模式'}
          </p>
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => navigate(`/settings/plugin/test?name=${encodeURIComponent(activePlugin.name)}`)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] cursor-pointer"
          >
            <FlaskConical className="w-3.5 h-3.5" /> 测试
          </button>
          <button
            type="button"
            onClick={() => navigate(`/settings/plugin/editor?name=${encodeURIComponent(activePlugin.name)}`)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" /> 编辑
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 text-xs">
        <div className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface)]">
          <span className="text-[var(--md-sys-color-on-surface-variant)]">BaseURL：</span>
          <span className="break-all">{activePlugin.baseURL || '-'}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface)]">
          <span className="text-[var(--md-sys-color-on-surface-variant)]">广告过滤：</span>
          <span>{activePlugin.adBlocker ? '已开启' : '关闭'}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface)]">
          <span className="text-[var(--md-sys-color-on-surface-variant)]">传统解析：</span>
          <span>{activePlugin.useLegacyParser ? '是' : '否'}</span>
        </div>
        <div className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface)]">
          <span className="text-[var(--md-sys-color-on-surface-variant)]">POST 搜索：</span>
          <span>{activePlugin.usePost ? '是' : '否'}</span>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void copyShareLink(activePlugin)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
        >
          <Share2 className="w-3.5 h-3.5" /> 导出 kazumi:// 链接
        </button>
        <button
          type="button"
          onClick={() => void copyJson(activePlugin)}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
        >
          复制 JSON
        </button>
        <button
          type="button"
          onClick={async () => {
            if (confirm(`确认删除规则 "${activePlugin.name}"？`)) {
              await api.deletePlugin(activePlugin.name);
              await refreshPlugins();
            }
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full text-xs font-medium text-[var(--md-sys-color-error)] bg-[var(--md-sys-color-error)]/10 cursor-pointer"
        >
          <Trash2 className="w-3.5 h-3.5" /> 删除规则
        </button>
      </div>
    </div>
  ) : null;

  return (
    <div className="min-h-full flex flex-col pb-24">
      <PageHeader
        title="规则管理"
        showBack
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleUpdateAll}
              disabled={updatingAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${updatingAll ? 'animate-spin' : ''}`} />
              <span>一键更新</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setBatchMode((b) => !b);
                setBatchSelected(new Set());
              }}
              className="px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
            >
              {batchMode ? '取消多选' : '批量管理'}
            </button>
          </div>
        }
      />

      {statusMsg && (
        <div className="mx-4 mt-3 px-4 py-2.5 rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] text-xs flex items-center justify-between">
          <span>{statusMsg}</span>
          <button type="button" onClick={() => setStatusMsg('')} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <div className="px-4 py-3 flex items-center gap-3">
        <div className="flex-1 flex items-center gap-2 px-3.5 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)]">
          <Search className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="搜索已安装规则..."
            className="w-full bg-transparent text-xs outline-none"
          />
        </div>

        {batchMode && batchSelected.size > 0 && (
          <button
            type="button"
            onClick={async () => {
              await api.bulkDeletePlugins(Array.from(batchSelected));
              setBatchSelected(new Set());
              setBatchMode(false);
              await refreshPlugins();
            }}
            className="px-4 py-2 rounded-full text-xs font-medium bg-[var(--md-sys-color-error)] text-[var(--md-sys-color-on-error)] cursor-pointer"
          >
            删除所选 ({batchSelected.size})
          </button>
        )}
      </div>

      {/* TwoPaneLayout in landscape */}
      <div className={`px-4 flex-1 ${isLandscape ? 'grid grid-cols-12 gap-5 items-start' : 'space-y-4'}`}>
        <div className={`${isLandscape ? 'col-span-5' : ''} space-y-2`}>
          {filtered.length === 0 ? (
            <div className="p-8 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] text-center text-sm text-[var(--md-sys-color-on-surface-variant)]">
              暂无匹配规则，点击右下角 + 安装或导入
            </div>
          ) : (
            filtered.map((p, idx) => {
              const isSelected = activePlugin?.name === p.name;
              const checked = batchSelected.has(p.name);
              return (
                <div
                  key={p.name}
                  draggable={!query.trim()}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={() => void handleDrop(idx)}
                  onClick={() => {
                    if (batchMode) {
                      const next = new Set(batchSelected);
                      if (next.has(p.name)) next.delete(p.name);
                      else next.add(p.name);
                      setBatchSelected(next);
                    } else {
                      setSelectedName(p.name);
                    }
                  }}
                  className={`flex items-center gap-2.5 p-3 rounded-2xl border transition-colors cursor-pointer ${
                    isSelected && isLandscape
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/30'
                      : 'border-[var(--md-sys-color-outline-variant)]/40 bg-[var(--md-sys-color-surface-container-low)]'
                  }`}
                >
                  {batchMode ? (
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => {}}
                      className="w-4 h-4 accent-[var(--md-sys-color-primary)]"
                    />
                  ) : (
                    <GripVertical className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)] shrink-0" />
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="font-semibold text-sm truncate">{p.name}</div>
                    <div className="text-[11px] text-[var(--md-sys-color-on-surface-variant)]">
                      v{p.version} · API {p.api}
                    </div>
                  </div>

                  {!query.trim() && !batchMode && (
                    <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => void movePlugin(idx, -1)}
                        disabled={idx === 0}
                        aria-label="上移"
                        className="p-1.5 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void movePlugin(idx, 1)}
                        disabled={idx === filtered.length - 1}
                        aria-label="下移"
                        className="p-1.5 rounded-full hover:bg-[var(--md-sys-color-surface-container-high)] disabled:opacity-30 cursor-pointer"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className={isLandscape ? 'col-span-7 sticky top-20' : ''}>{detailCard}</div>
      </div>

      {/* FAB Menu */}
      <div className={`fixed ${isLandscape ? 'bottom-6' : 'bottom-24'} right-6 z-30 flex flex-col items-end gap-2`}>
        {fabOpen && (
          <div className="flex flex-col items-end gap-2 mb-1">
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                navigate('/settings/plugin/shop');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] shadow-lg text-xs font-semibold cursor-pointer"
            >
              <Store className="w-4 h-4" /> 规则商店
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                setImportModalOpen(true);
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] shadow-lg text-xs font-semibold cursor-pointer"
            >
              <ClipboardPaste className="w-4 h-4" /> 从文本 / kazumi:// 导入
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                fileInputRef.current?.click();
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] shadow-lg text-xs font-semibold cursor-pointer"
            >
              <FileUp className="w-4 h-4" /> 从文件导入
            </button>
            <button
              type="button"
              onClick={() => {
                setFabOpen(false);
                navigate('/settings/plugin/editor');
              }}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] shadow-lg text-xs font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" /> 新建规则
            </button>
          </div>
        )}

        <button
          type="button"
          onClick={() => setFabOpen((v) => !v)}
          aria-label="添加规则"
          className="w-14 h-14 rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] shadow-xl flex items-center justify-center cursor-pointer transition-transform active:scale-95"
        >
          <Plus className={`w-6 h-6 transition-transform ${fabOpen ? 'rotate-45' : ''}`} />
        </button>
        <input
          ref={fileInputRef}
          type="file"
          accept=".json,.txt"
          onChange={handleFileImport}
          className="hidden"
        />
      </div>

      {/* Import Modal */}
      {importModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4">
          <div className="w-full max-w-lg rounded-3xl bg-[var(--md-sys-color-surface)] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-base">导入规则 (JSON / kazumi://)</h3>
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="p-1 rounded-full cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <textarea
              rows={8}
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="粘贴单个 JSON 对象、JSON 数组，或一条/多条 kazumi:// 分享链接..."
              className="w-full p-3 rounded-2xl bg-[var(--md-sys-color-surface-container-high)] text-xs font-mono outline-none"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setImportModalOpen(false)}
                className="px-4 py-2 rounded-full text-xs bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
              >
                取消
              </button>
              <button
                type="button"
                onClick={handleImportSubmit}
                className="px-5 py-2 rounded-full text-xs font-semibold bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
              >
                解析并导入
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
