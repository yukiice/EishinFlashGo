import React, { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FlaskConical, Save } from 'lucide-react';
import type { Plugin } from '@kazumi/shared';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';

const EMPTY_PLUGIN: Plugin = {
  api: '10',
  type: 'anime',
  name: '',
  version: '1.0',
  muliSources: true,
  useWebview: true,
  useNativePlayer: true,
  usePost: false,
  useLegacyParser: false,
  adBlocker: false,
  userAgent: '',
  referer: '',
  baseURL: '',
  searchURL: '',
  searchList: '',
  searchName: '',
  searchResult: '',
  chapterRoads: '',
  chapterResult: '',
  searchMode: 'xpath',
  chapterMode: 'xpath',
};

export function PluginEditorPage() {
  const [searchParams] = useSearchParams();
  const editName = searchParams.get('name');
  const navigate = useNavigate();
  const { plugins, refreshPlugins } = useApp();

  const [plugin, setPlugin] = useState<Plugin>(EMPTY_PLUGIN);
  const [rawMode, setRawMode] = useState(false);
  const [rawJson, setRawJson] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (editName) {
      const found = plugins.find((p) => p.name === editName);
      if (found) {
        setPlugin(found);
        setRawJson(JSON.stringify(found, null, 2));
      }
    } else {
      setRawJson(JSON.stringify(EMPTY_PLUGIN, null, 2));
    }
  }, [editName, plugins]);

  const handleSave = async () => {
    setSaving(true);
    try {
      const toSave = rawMode ? (JSON.parse(rawJson) as Plugin) : plugin;
      await api.savePlugin(editName || toSave.name, toSave);
      await refreshPlugins();
      navigate('/settings/plugin');
    } catch (err) {
      alert((err as Error).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-full flex flex-col pb-12">
      <PageHeader
        title={editName ? `编辑规则 · ${editName}` : '新建规则'}
        showBack
        actions={
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!rawMode) {
                  setRawJson(JSON.stringify(plugin, null, 2));
                  setRawMode(true);
                } else {
                  try {
                    setPlugin(JSON.parse(rawJson) as Plugin);
                    setRawMode(false);
                  } catch (err) {
                    alert(`JSON 格式错误: ${(err as Error).message}`);
                  }
                }
              }}
              className="px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
            >
              {rawMode ? '表单模式' : 'JSON 源码'}
            </button>
            {editName && (
              <button
                type="button"
                onClick={() => navigate(`/settings/plugin/test?name=${encodeURIComponent(editName)}`)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-[var(--md-sys-color-secondary-container)] cursor-pointer"
              >
                <FlaskConical className="w-3.5 h-3.5" /> 测试
              </button>
            )}
            <button
              type="button"
              disabled={saving}
              onClick={handleSave}
              className="inline-flex items-center gap-1 px-4 py-1.5 rounded-full text-xs font-semibold bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" /> 保存
            </button>
          </div>
        }
      />

      <div className="px-4 py-4 max-w-3xl w-full mx-auto space-y-5">
        {rawMode ? (
          <textarea
            rows={24}
            value={rawJson}
            onChange={(e) => setRawJson(e.target.value)}
            className="w-full p-4 rounded-2xl bg-[var(--md-sys-color-surface-container-low)] font-mono text-xs outline-none border border-[var(--md-sys-color-outline-variant)]/40"
          />
        ) : (
          <>
            <section className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3">
              <h2 className="text-sm font-bold text-[var(--md-sys-color-primary)]">基础信息</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                {(
                  [
                    ['name', '规则名称 (name)'],
                    ['version', '版本 (version)'],
                    ['api', 'API 等级 (<=10)'],
                    ['baseURL', '站点根地址 (baseURL)'],
                    ['searchURL', '搜索地址 (含 @keyword)'],
                    ['referer', 'Referer (可选)'],
                    ['userAgent', 'User-Agent (可选)'],
                  ] as Array<[keyof Plugin, string]>
                ).map(([field, label]) => (
                  <label key={field} className="space-y-1">
                    <span className="text-[var(--md-sys-color-on-surface-variant)]">{label}</span>
                    <input
                      type="text"
                      value={String(plugin[field] ?? '')}
                      onChange={(e) => setPlugin({ ...plugin, [field]: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--md-sys-color-surface)] outline-none"
                    />
                  </label>
                ))}
              </div>

              <div className="flex flex-wrap gap-3 pt-2 text-xs">
                {(
                  [
                    ['usePost', 'POST 表单搜索'],
                    ['useLegacyParser', '传统 iframe 解析'],
                    ['adBlocker', 'M3U8 广告过滤'],
                    ['muliSources', '多线路支持'],
                  ] as Array<[keyof Plugin, string]>
                ).map(([field, label]) => (
                  <label key={field} className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(plugin[field])}
                      onChange={(e) => setPlugin({ ...plugin, [field]: e.target.checked })}
                      className="accent-[var(--md-sys-color-primary)]"
                    />
                    <span>{label}</span>
                  </label>
                ))}
              </div>
            </section>

            <section className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--md-sys-color-primary)]">XPath 解析规则</h2>
                <div className="flex gap-2 text-xs">
                  <select
                    value={plugin.searchMode || 'xpath'}
                    onChange={(e) =>
                      setPlugin({ ...plugin, searchMode: e.target.value as 'xpath' | 'api' })
                    }
                    className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface)]"
                  >
                    <option value="xpath">搜索: XPath</option>
                    <option value="api">搜索: API</option>
                  </select>
                  <select
                    value={plugin.chapterMode || 'xpath'}
                    onChange={(e) =>
                      setPlugin({ ...plugin, chapterMode: e.target.value as 'xpath' | 'api' })
                    }
                    className="px-2.5 py-1 rounded-full bg-[var(--md-sys-color-surface)]"
                  >
                    <option value="xpath">分集: XPath</option>
                    <option value="api">分集: API</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 text-xs">
                {(
                  [
                    ['searchList', '搜索结果列表 XPath (searchList)'],
                    ['searchName', '番剧名称 XPath (searchName)'],
                    ['searchResult', '详情链接 XPath (searchResult)'],
                    ['chapterRoads', '线路列表 XPath (chapterRoads)'],
                    ['chapterResult', '单集链接 XPath (chapterResult)'],
                  ] as Array<[keyof Plugin, string]>
                ).map(([field, label]) => (
                  <label key={field} className="space-y-1">
                    <span className="text-[var(--md-sys-color-on-surface-variant)]">{label}</span>
                    <input
                      type="text"
                      value={String(plugin[field] ?? '')}
                      onChange={(e) => setPlugin({ ...plugin, [field]: e.target.value })}
                      className="w-full px-3 py-2 rounded-xl bg-[var(--md-sys-color-surface)] font-mono outline-none"
                    />
                  </label>
                ))}
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
