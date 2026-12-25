import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Check, Download, Globe, ShieldCheck } from 'lucide-react';
import type { RuleMirrorType } from '@kazumi/shared';
import { api } from '../api/client';
import { useApp } from '../context/AppContext';

const MIRROR_OPTIONS: Array<{ value: RuleMirrorType; label: string; desc: string }> = [
  { value: 'ghProxy', label: 'gh-proxy.org（推荐）', desc: '国内网络高可用 GitHub Raw 代理' },
  { value: 'ghfast', label: 'ghfast.top', desc: '备用高速加速镜像' },
  { value: 'gitcode', label: 'GitCode 镜像', desc: '国内 GitCode 同步仓库' },
  { value: 'direct', label: '直连 GitHub', desc: '无代理直接访问 raw.githubusercontent.com' },
];

export function OnboardingPage() {
  const navigate = useNavigate();
  const { settings, updateSettings, refreshPlugins } = useApp();
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [mirror, setMirror] = useState<RuleMirrorType>(settings.mirrorType || 'ghProxy');
  const [installing, setInstalling] = useState(false);
  const [installedNames, setInstalledNames] = useState<string[]>([]);
  const [error, setError] = useState('');

  const handleSelectMirror = async () => {
    await updateSettings({ mirrorType: mirror });
    setStep(3);
  };

  const handleQuickInstall = async () => {
    setInstalling(true);
    setError('');
    try {
      const cat = await api.getRulesCatalog(true);
      const candidates = cat.items.slice(0, 3);
      const installed: string[] = [];
      for (const item of candidates) {
        try {
          await api.installPlugin(item.name);
          installed.push(item.name);
        } catch {
          // continue others
        }
      }
      await refreshPlugins();
      setInstalledNames(installed);
      if (installed.length === 0) {
        setError('未能自动安装规则，请尝试切换镜像或稍后在规则商店手动安装。');
      }
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setInstalling(false);
    }
  };

  const finishOnboarding = async () => {
    await updateSettings({ onboardingCompleted: true });
    navigate('/popular', { replace: true });
  };

  return (
    <div className="min-h-full flex items-center justify-center p-6 bg-[var(--md-sys-color-surface)]">
      <div className="w-full max-w-lg rounded-3xl bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/40 p-6 md:p-8 shadow-lg space-y-6">
        {/* Progress indicator */}
        <div className="flex items-center gap-2">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              className={`h-1.5 flex-1 rounded-full transition-colors ${
                s <= step
                  ? 'bg-[var(--md-sys-color-primary)]'
                  : 'bg-[var(--md-sys-color-surface-container-high)]'
              }`}
            />
          ))}
        </div>

        {step === 1 && (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-2xl font-bold">欢迎使用 Kazumi Web</h1>
            <div className="text-sm text-[var(--md-sys-color-on-surface-variant)] space-y-2 leading-relaxed">
              <p>
                Kazumi Web 是基于规则驱动的番剧采集与弹幕播放器，运行在您的 Mac mini 上，并针对 iPad Safari / PWA 做了深度适配。
              </p>
              <p className="p-3 rounded-2xl bg-[var(--md-sys-color-surface-container)] text-xs">
                免责声明：本应用本身不存储或提供任何视频资源，所有搜索与播放能力均来自用户自行导入或选择的公开规则。请遵守所在地区法律法规。
              </p>
            </div>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="w-full py-3 rounded-full font-semibold text-sm bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
            >
              同意并继续
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center">
              <Globe className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold">选择规则仓库加速镜像</h2>
            <div className="space-y-2">
              {MIRROR_OPTIONS.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setMirror(opt.value)}
                  className={`w-full text-left p-3.5 rounded-2xl border transition-all cursor-pointer ${
                    mirror === opt.value
                      ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/35'
                      : 'border-[var(--md-sys-color-outline-variant)]/40 bg-[var(--md-sys-color-surface)]'
                  }`}
                >
                  <div className="font-semibold text-sm">{opt.label}</div>
                  <div className="text-xs text-[var(--md-sys-color-on-surface-variant)] mt-0.5">
                    {opt.desc}
                  </div>
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleSelectMirror}
              className="w-full py-3 rounded-full font-semibold text-sm bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer"
            >
              下一步
            </button>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center">
              <Download className="w-6 h-6" />
            </div>
            <h2 className="text-xl font-bold">安装初始播放规则</h2>
            <p className="text-sm text-[var(--md-sys-color-on-surface-variant)]">
              建议至少安装一条规则以便开始搜番看番，也可随时在「我的 → 规则管理」中导入或从仓库安装更多规则。
            </p>

            {installedNames.length > 0 && (
              <div className="p-3.5 rounded-2xl bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-sm flex items-center gap-2">
                <Check className="w-4 h-4 shrink-0" />
                <span>已安装：{installedNames.join('、')}</span>
              </div>
            )}

            {error && (
              <div className="p-3 rounded-2xl bg-[var(--md-sys-color-error)]/10 text-[var(--md-sys-color-error)] text-xs">
                {error}
              </div>
            )}

            <div className="flex flex-col gap-2.5 pt-2">
              <button
                type="button"
                disabled={installing}
                onClick={handleQuickInstall}
                className="w-full py-3 rounded-full font-semibold text-sm bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] cursor-pointer disabled:opacity-60"
              >
                {installing ? '正在从仓库拉取规则...' : '一键安装推荐规则'}
              </button>
              <button
                type="button"
                onClick={finishOnboarding}
                className="w-full py-2.5 rounded-full font-medium text-sm bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] cursor-pointer"
              >
                {installedNames.length > 0 ? '开始使用 Kazumi Web' : '跳过，稍后安装'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
