import React from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ScaffoldMenu } from './layouts/ScaffoldMenu';
import { CollectPage } from './pages/CollectPage';
import { InfoPage } from './pages/InfoPage';
import { MyPage } from './pages/MyPage';
import { OnboardingPage } from './pages/OnboardingPage';
import { PluginEditorPage } from './pages/PluginEditorPage';
import { PluginManagePage } from './pages/PluginManagePage';
import { PluginShopPage } from './pages/PluginShopPage';
import { PluginTestPage } from './pages/PluginTestPage';
import { PopularPage } from './pages/PopularPage';
import { SearchPage } from './pages/SearchPage';
import {
  AboutSettingsPage,
  AppearanceSettingsPage,
  DanmakuSettingsPage,
  LogsSettingsPage,
  NetworkSettingsPage,
  PlaybackSettingsPage,
  SyncSettingsPage,
} from './pages/SettingsPages';
import { TimelinePage } from './pages/TimelinePage';
import { VideoPage } from './pages/VideoPage';

function AppRoutes() {
  const { ready, settings, plugins } = useApp();

  if (!ready) {
    return (
      <div className="h-full flex items-center justify-center bg-[var(--md-sys-color-surface)]">
        <Loader2 className="w-8 h-8 animate-spin text-[var(--md-sys-color-primary)]" />
      </div>
    );
  }

  const needsOnboarding = !settings.onboardingCompleted && plugins.length === 0;

  return (
    <Routes>
      <Route path="/onboarding" element={<OnboardingPage />} />
      <Route path="/video" element={<VideoPage />} />
      <Route
        path="/"
        element={<Navigate to={needsOnboarding ? '/onboarding' : '/popular'} replace />}
      />
      <Route
        path="/*"
        element={
          <ScaffoldMenu>
            <Routes>
              <Route path="/popular" element={<PopularPage />} />
              <Route path="/timeline" element={<TimelinePage />} />
              <Route path="/collect" element={<CollectPage />} />
              <Route path="/my" element={<MyPage />} />
              <Route path="/search" element={<SearchPage />} />
              <Route path="/info/:bgmId" element={<InfoPage />} />
              <Route path="/settings/plugin" element={<PluginManagePage />} />
              <Route path="/settings/plugin/shop" element={<PluginShopPage />} />
              <Route path="/settings/plugin/editor" element={<PluginEditorPage />} />
              <Route path="/settings/plugin/test" element={<PluginTestPage />} />
              <Route path="/settings/appearance" element={<AppearanceSettingsPage />} />
              <Route path="/settings/playback" element={<PlaybackSettingsPage />} />
              <Route path="/settings/danmaku" element={<DanmakuSettingsPage />} />
              <Route path="/settings/network" element={<NetworkSettingsPage />} />
              <Route path="/settings/sync" element={<SyncSettingsPage />} />
              <Route path="/settings/logs" element={<LogsSettingsPage />} />
              <Route path="/settings/about" element={<AboutSettingsPage />} />
              <Route path="*" element={<Navigate to="/popular" replace />} />
            </Routes>
          </ScaffoldMenu>
        }
      />
    </Routes>
  );
}

export function App() {
  return (
    <AppProvider>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AppProvider>
  );
}
export default App;
