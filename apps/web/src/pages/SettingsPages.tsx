import React, { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { DanmakuShieldType, RuleMirrorType } from '@kazumi/shared';
import { api } from '../api/client';
import { PageHeader } from '../components/PageHeader';
import { useApp } from '../context/AppContext';
import { PRESET_SEED_COLORS } from '../theme/m3-theme';

export function AppearanceSettingsPage() {
  const { settings, updateSettings } = useApp();

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader title="外观与主题" showBack />
      <div className="px-4 py-4 max-w-2xl w-full mx-auto space-y-5">
        <section className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3">
          <h2 className="text-sm font-bold">明暗模式</h2>
          <div className="flex gap-2">
            {(
              [
                { value: 'system', label: '跟随系统' },
                { value: 'light', label: '浅色模式' },
                { value: 'dark', label: '深色模式' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => void updateSettings({ themeMode: opt.value })}
                className={`px-4 py-2 rounded-full text-xs font-medium cursor-pointer ${
                  settings.themeMode === opt.value
                    ? 'bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]'
                    : 'bg-[var(--md-sys-color-surface-container-high)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </section>

        <section className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3">
          <h2 className="text-sm font-bold">Material 3 动态主题色</h2>
          <div className="flex flex-wrap gap-3">
            {PRESET_SEED_COLORS.map((c) => (
              <button
                key={c.hex}
                type="button"
                onClick={() => void updateSettings({ seedColor: c.hex })}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-full text-xs font-medium border cursor-pointer ${
                  settings.seedColor.toUpperCase() === c.hex.toUpperCase()
                    ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/40'
                    : 'border-transparent bg-[var(--md-sys-color-surface-container-high)]'
                }`}
              >
                <span className="w-4 h-4 rounded-full" style={{ backgroundColor: c.hex }} />
                <span>{c.name}</span>
              </button>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}

export function PlaybackSettingsPage() {
  const { settings, updateSettings } = useApp();

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader title="播放设置" showBack />
      <div className="px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
        <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-4 text-sm">
          <div className="flex items-center justify-between">
            <span>跳过片头默认秒数 ({settings.defaultSkipSeconds}s)</span>
            <input
              type="range"
              min={10}
              max={150}
              step={5}
              value={settings.defaultSkipSeconds}
              onChange={(e) => void updateSettings({ defaultSkipSeconds: Number(e.target.value) })}
            />
          </div>

          <div className="flex items-center justify-between">
            <span>默认倍速</span>
            <select
              value={settings.defaultPlaybackRate}
              onChange={(e) => void updateSettings({ defaultPlaybackRate: Number(e.target.value) })}
              className="px-3 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs"
            >
              {[0.75, 1, 1.25, 1.5, 2].map((r) => (
                <option key={r} value={r}>
                  {r}x
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between">
            <span>嗅探超时时间 ({Math.round(settings.snifferTimeoutMs / 1000)}s)</span>
            <input
              type="range"
              min={5000}
              max={30000}
              step={1000}
              value={settings.snifferTimeoutMs}
              onChange={(e) => void updateSettings({ snifferTimeoutMs: Number(e.target.value) })}
            />
          </div>

          <label className="flex items-center justify-between cursor-pointer">
            <span>自动连播下一集</span>
            <input
              type="checkbox"
              checked={settings.autoPlayNext}
              onChange={(e) => void updateSettings({ autoPlayNext: e.target.checked })}
              className="w-4 h-4 accent-[var(--md-sys-color-primary)]"
            />
          </label>
        </div>
      </div>
    </div>
  );
}

export function DanmakuSettingsPage() {
  const { settings, updateSettings, shields, refreshShields } = useApp();
  const [ruleType, setRuleType] = useState<DanmakuShieldType>('keyword');
  const [pattern, setPattern] = useState('');

  const addShield = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!pattern.trim()) return;
    await api.addDanmakuShield(ruleType, pattern.trim());
    setPattern('');
    await refreshShields();
  };

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader title="弹幕与屏蔽设置" showBack />
      <div className="px-4 py-4 max-w-2xl w-full mx-auto space-y-5">
        <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-4 text-sm">
          <div className="flex items-center justify-between">
            <span>默认字号 ({settings.danmakuFontSize}px)</span>
            <input
              type="range"
              min={14}
              max={36}
              value={settings.danmakuFontSize}
              onChange={(e) => void updateSettings({ danmakuFontSize: Number(e.target.value) })}
            />
          </div>
          <div className="flex items-center justify-between">
            <span>弹幕速度 ({settings.danmakuSpeed}s 横穿)</span>
            <input
              type="range"
              min={4}
              max={14}
              step={0.5}
              value={settings.danmakuSpeed}
              onChange={(e) => void updateSettings({ danmakuSpeed: Number(e.target.value) })}
            />
          </div>
          <div className="flex items-center justify-between">
            <span>繁简转换</span>
            <select
              value={settings.danmakuChConvert}
              onChange={(e) =>
                void updateSettings({ danmakuChConvert: Number(e.target.value) as 0 | 1 | 2 })
              }
              className="px-3 py-1.5 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs"
            >
              <option value={0}>不转换</option>
              <option value={1}>转为简体</option>
              <option value={2}>转为繁体</option>
            </select>
          </div>
        </div>

        {/* Shields */}
        <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3">
          <h2 className="text-sm font-bold">弹幕屏蔽词 ({shields.length})</h2>
          <form onSubmit={addShield} className="flex gap-2">
            <select
              value={ruleType}
              onChange={(e) => setRuleType(e.target.value as DanmakuShieldType)}
              className="px-3 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs"
            >
              <option value="keyword">关键词</option>
              <option value="regex">正则</option>
              <option value="source">来源</option>
            </select>
            <input
              type="text"
              value={pattern}
              onChange={(e) => setPattern(e.target.value)}
              placeholder="输入屏蔽规则..."
              className="flex-1 px-3.5 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] text-xs font-medium cursor-pointer"
            >
              添加
            </button>
          </form>

          <div className="space-y-1.5">
            {shields.map((s) => (
              <div
                key={s.id}
                className="flex items-center justify-between px-3 py-2 rounded-xl bg-[var(--md-sys-color-surface)] text-xs"
              >
                <span>
                  <span className="px-2 py-0.5 rounded bg-[var(--md-sys-color-surface-container-high)] mr-2 text-[10px]">
                    {s.ruleType}
                  </span>
                  {s.pattern}
                </span>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteDanmakuShield(s.id);
                    await refreshShields();
                  }}
                  className="text-[var(--md-sys-color-error)] cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function NetworkSettingsPage() {
  const { settings, updateSettings } = useApp();
  const [customRepo, setCustomRepo] = useState(settings.customRepoUrl || '');

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader title="网络加速设置" showBack />
      <div className="px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
        <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3 text-sm">
          <h2 className="font-bold">官方规则仓库加速镜像</h2>
          <select
            value={settings.mirrorType}
            onChange={(e) => void updateSettings({ mirrorType: e.target.value as RuleMirrorType })}
            className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-high)] text-xs outline-none"
          >
            <option value="ghProxy">gh-proxy.org (推荐)</option>
            <option value="ghfast">ghfast.top</option>
            <option value="gitcode">GitCode 镜像</option>
            <option value="direct">直连 GitHub Raw</option>
          </select>

          <h2 className="font-bold pt-2">自定义规则仓库 URL</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={customRepo}
              onChange={(e) => setCustomRepo(e.target.value)}
              placeholder="例如 https://example.com/rules/"
              className="flex-1 px-3.5 py-2 rounded-full bg-[var(--md-sys-color-surface-container-high)] text-xs outline-none"
            />
            <button
              type="button"
              onClick={async () => {
                try {
                  await updateSettings({ customRepoUrl: customRepo.trim() });
                  alert('已保存');
                } catch (err) {
                  alert((err as Error).message);
                }
              }}
              className="px-4 py-2 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] text-xs font-medium cursor-pointer"
            >
              保存
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SyncSettingsPage() {
  const { settings, updateSettings } = useApp();
  const [bgmToken, setBgmToken] = useState(settings.bangumiToken || '');
  const [webdavUrl, setWebdavUrl] = useState(settings.webdavUrl || '');

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader title="同步与备份" showBack />
      <div className="px-4 py-4 max-w-2xl w-full mx-auto space-y-4">
        <div className="p-4 rounded-3xl bg-[var(--md-sys-color-surface-container-low)] space-y-3 text-xs">
          <h2 className="text-sm font-bold">Bangumi Token（可选）</h2>
          <input
            type="password"
            value={bgmToken}
            onChange={(e) => setBgmToken(e.target.value)}
            placeholder="输入 Bangumi Personal Access Token"
            className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-high)] outline-none"
          />
          <h2 className="text-sm font-bold pt-2">WebDAV 地址（可选）</h2>
          <input
            type="text"
            value={webdavUrl}
            onChange={(e) => setWebdavUrl(e.target.value)}
            placeholder="https://dav.example.com/kazumi/"
            className="w-full px-3.5 py-2.5 rounded-2xl bg-[var(--md-sys-color-surface-container-high)] outline-none"
          />
          <button
            type="button"
            onClick={async () => {
              await updateSettings({ bangumiToken: bgmToken, webdavUrl });
              alert('同步配置已保存');
            }}
            className="px-5 py-2 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] font-medium cursor-pointer"
          >
            保存配置
          </button>
        </div>
      </div>
    </div>
  );
}

export function LogsSettingsPage() {
  const [logs, setLogs] = useState<
    Array<{ id: number; timestamp: number; level: string; scope: string; message: string }>
  >([]);

  const load = () => {
    api.getLogs(200).then((r) => setLogs(r.logs)).catch(() => {});
  };

  useEffect(() => {
    load();
  }, []);

  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader
        title="系统运行日志"
        showBack
        actions={
          <div className="flex gap-2">
            <button
              type="button"
              onClick={load}
              className="px-3 py-1.5 rounded-full text-xs bg-[var(--md-sys-color-surface-container-high)] cursor-pointer"
            >
              刷新
            </button>
            <button
              type="button"
              onClick={() => api.clearLogs().then(() => setLogs([]))}
              className="px-3 py-1.5 rounded-full text-xs text-[var(--md-sys-color-error)] bg-[var(--md-sys-color-error)]/10 cursor-pointer"
            >
              清空
            </button>
          </div>
        }
      />
      <div className="px-4 py-4 space-y-1.5 font-mono text-xs">
        {logs.length === 0 ? (
          <div className="p-6 text-center text-[var(--md-sys-color-on-surface-variant)]">暂无日志</div>
        ) : (
          logs.map((l) => (
            <div
              key={l.id}
              className="p-2.5 rounded-xl bg-[var(--md-sys-color-surface-container-low)] break-all"
            >
              <span className="text-[var(--md-sys-color-primary)] mr-2">
                [{new Date(l.timestamp).toLocaleTimeString()}] [{l.level}] [{l.scope}]
              </span>
              <span>{l.message}</span>
            </div>
          ))
        )}
      </div>
    </div>
  );
}

export function AboutSettingsPage() {
  return (
    <div className="min-h-full flex flex-col pb-10">
      <PageHeader title="关于 Kazumi Web" showBack />
      <div className="px-4 py-8 max-w-xl mx-auto text-center space-y-3">
        <img src="/icons/icon.svg" alt="Kazumi" className="w-20 h-20 mx-auto rounded-3xl shadow" />
        <h2 className="text-xl font-bold">Kazumi Web</h2>
        <p className="text-xs text-[var(--md-sys-color-on-surface-variant)]">
          Mac mini 托管 + iPad Safari PWA 完整复刻版 · 兼容 KazumiRules API Level 10
        </p>
        <p className="text-xs text-[var(--md-sys-color-on-surface-variant)] leading-relaxed pt-2">
          采用 Fastify + Playwright 嗅探池 + HLS/MP4 流代理 + SQLite 本地存储 + React 19 Material 3 响应式界面构建。
        </p>
      </div>
    </div>
  );
}
