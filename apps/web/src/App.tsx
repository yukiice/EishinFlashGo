import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { AppProvider, useApp } from './context/AppContext';
import { ScaffoldMenu } from './layouts/ScaffoldMenu';
import { OnboardingPage } from './pages/OnboardingPage';
import { PopularPage } from './pages/PopularPage';

const CollectPage = lazy(() => import('./pages/CollectPage').then((m) => ({ default: m.CollectPage })));
const InfoPage = lazy(() => import('./pages/InfoPage').then((m) => ({ default: m.InfoPage })));
const MyPage = lazy(() => import('./pages/MyPage').then((m) => ({ default: m.MyPage })));
const PluginEditorPage = lazy(() => import('./pages/PluginEditorPage').then((m) => ({ default: m.PluginEditorPage })));
const PluginManagePage = lazy(() => import('./pages/PluginManagePage').then((m) => ({ default: m.PluginManagePage })));
const PluginShopPage = lazy(() => import('./pages/PluginShopPage').then((m) => ({ default: m.PluginShopPage })));
const PluginTestPage = lazy(() => import('./pages/PluginTestPage').then((m) => ({ default: m.PluginTestPage })));
const SearchPage = lazy(() => import('./pages/SearchPage').then((m) => ({ default: m.SearchPage })));
const TimelinePage = lazy(() => import('./pages/TimelinePage').then((m) => ({ default: m.TimelinePage })));
const VideoPage = lazy(() => import('./pages/VideoPage').then((m) => ({ default: m.VideoPage })));

function lazySettings(name: keyof typeof import('./pages/SettingsPages')) {
  return lazy(() => import('./pages/SettingsPages').then((m) => ({ default: m[name] })));
}

const AboutSettingsPage = lazySettings('AboutSettingsPage');
const AppearanceSettingsPage = lazySettings('AppearanceSettingsPage');
const DanmakuSettingsPage = lazySettings('DanmakuSettingsPage');
const LogsSettingsPage = lazySettings('LogsSettingsPage');
const NetworkSettingsPage = lazySettings('NetworkSettingsPage');
const PlaybackSettingsPage = lazySettings('PlaybackSettingsPage');
const SyncSettingsPage = lazySettings('SyncSettingsPage');

function Loading() {
  return (
    <div role="status" aria-label="正在加载" className="h-full flex items-center justify-center bg-[var(--md-sys-color-surface)]">
      <Loader2 className="w-8 h-8 animate-spin text-[var(--md-sys-color-primary)]" />
    </div>
  );
}

// A cached document may refer to an older bundle after the server is updated.
class PageErrorBoundary extends React.Component<React.PropsWithChildren, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <main className="h-full flex flex-col items-center justify-center gap-4 p-6 text-center">
        <p role="alert">页面加载失败，请重新加载。</p>
        <button
          type="button"
          className="rounded-full px-5 py-2 bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)]"
          onClick={() => window.location.reload()}
        >
          重新加载
        </button>
      </main>
    );
  }
}

function AppRoutes() {
  const { ready, settings, plugins } = useApp();

  if (!ready) return <Loading />;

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
        <PageErrorBoundary>
          <Suspense fallback={<Loading />}>
            <AppRoutes />
          </Suspense>
        </PageErrorBoundary>
      </BrowserRouter>
    </AppProvider>
  );
}
export default App;
