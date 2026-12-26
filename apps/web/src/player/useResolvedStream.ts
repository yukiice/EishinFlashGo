import { useEffect, useState } from 'react';

function generateTaskId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6]! & 0x0f) | 0x40;
    bytes[8] = (bytes[8]! & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  return `task-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

export function useResolvedStream(pluginName: string, currentEpisodeUrl: string) {
  const [attempt, setAttempt] = useState(0);
  const [resolving, setResolving] = useState(false);
  const [resolveError, setResolveError] = useState('');
  const [streamUrl, setStreamUrl] = useState('');
  const [streamFormat, setStreamFormat] = useState<'hls' | 'mp4'>('hls');
  const [snifferLogs, setSnifferLogs] = useState<string[]>([]);

  // Resolve video stream via SSE
  useEffect(() => {
    if (!currentEpisodeUrl) {
      setStreamUrl('');
      setResolving(false);
      setResolveError('未找到当前剧集的播放地址');
      return;
    }
    const taskId = generateTaskId();
    setResolving(true);
    setResolveError('');
    setStreamUrl('');
    setSnifferLogs([`准备解析: ${currentEpisodeUrl}`]);

    const sseUrl = `/api/video/resolve/stream?plugin=${encodeURIComponent(
      pluginName,
    )}&episodeUrl=${encodeURIComponent(currentEpisodeUrl)}&taskId=${encodeURIComponent(taskId)}`;
    const es = new EventSource(sseUrl);

    es.addEventListener('log', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as { message: string };
        setSnifferLogs((prev) => [...prev.slice(-80), d.message]);
      } catch {
        // ignore
      }
    });

    es.addEventListener('resolved', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as {
          streamUrl: string;
          format: 'hls' | 'mp4';
          originalUrl: string;
        };
        setStreamFormat(d.format);
        setStreamUrl(d.streamUrl);
        setResolving(false);
        setSnifferLogs((prev) => [...prev, `解析成功 (${d.format}): ${d.originalUrl}`]);
      } finally {
        es.close();
      }
    });

    es.addEventListener('failed', (ev) => {
      try {
        const d = JSON.parse((ev as MessageEvent).data) as { error: string };
        setResolveError(d.error || '视频源嗅探失败');
        setResolving(false);
      } finally {
        es.close();
      }
    });

    es.onerror = () => {
      setResolveError('视频解析连接中断，请重试');
      setResolving(false);
      es.close();
    };

    return () => {
      es.close();
      fetch(`/api/video/resolve/${encodeURIComponent(taskId)}`, { method: 'DELETE' }).catch(() => {});
    };
  }, [pluginName, currentEpisodeUrl, attempt]);

  return {
    resolving, resolveError, setResolveError, streamUrl, streamFormat, snifferLogs,
    retry: () => setAttempt((n) => n + 1),
  };
}
