import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  DEFAULT_APP_SETTINGS,
  type AppSettings,
  type CollectionItem,
  type DanmakuShieldRule,
  type Plugin,
} from '@kazumi/shared';
import { api } from '../api/client';
import { applyM3Theme } from '../theme/m3-theme';

interface AppContextValue {
  ready: boolean;
  settings: AppSettings;
  plugins: Plugin[];
  collections: CollectionItem[];
  shields: DanmakuShieldRule[];
  updateSettings: (patch: Partial<AppSettings>) => Promise<AppSettings>;
  refreshPlugins: () => Promise<void>;
  refreshCollections: () => Promise<void>;
  refreshShields: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [ready, setReady] = useState(false);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS);
  const [plugins, setPlugins] = useState<Plugin[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [shields, setShields] = useState<DanmakuShieldRule[]>([]);

  const refreshPlugins = useCallback(async () => {
    const res = await api.listPlugins();
    setPlugins(res.plugins);
  }, []);

  const refreshCollections = useCallback(async () => {
    const res = await api.listCollections();
    setCollections(res.collections);
  }, []);

  const refreshShields = useCallback(async () => {
    const res = await api.listDanmakuShields();
    setShields(res.shields);
  }, []);

  const updateSettings = useCallback(async (patch: Partial<AppSettings>) => {
    const res = await api.patchSettings(patch);
    setSettings(res.settings);
    return res.settings;
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const [sRes, pRes, cRes, shRes] = await Promise.all([
          api.getSettings(),
          api.listPlugins(),
          api.listCollections(),
          api.listDanmakuShields(),
        ]);
        if (cancelled) return;
        setSettings(sRes.settings);
        setPlugins(pRes.plugins);
        setCollections(cRes.collections);
        setShields(shRes.shields);
      } catch (err) {
        console.error('Failed to bootstrap app state:', err);
      } finally {
        if (!cancelled) setReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    applyM3Theme(settings.seedColor, settings.themeMode);
    const mq = window.matchMedia?.('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (settings.themeMode === 'system') {
        applyM3Theme(settings.seedColor, 'system');
      }
    };
    mq?.addEventListener?.('change', onChange);
    return () => mq?.removeEventListener?.('change', onChange);
  }, [settings.seedColor, settings.themeMode]);

  return (
    <AppContext.Provider
      value={{
        ready,
        settings,
        plugins,
        collections,
        shields,
        updateSettings,
        refreshPlugins,
        refreshCollections,
        refreshShields,
      }}
    >
      {children}
    </AppContext.Provider>
  );
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
