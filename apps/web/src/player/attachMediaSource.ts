import type Hls from 'hls.js';

// Native HLS and MP4 playback do not need the hls.js download.
export function attachMediaSource(
  video: HTMLVideoElement,
  url: string,
  format: 'hls' | 'mp4',
  onReady: () => void,
  onError: (message: string) => void,
) {
  let disposed = false;
  let player: Hls | undefined;

  async function attachHls() {
    const { default: Hls } = await import('hls.js');
    if (disposed) return;
    if (!Hls.isSupported()) {
      onError('当前浏览器不支持 HLS 播放');
      return;
    }
    const hls = new Hls({ enableWorker: true, lowLatencyMode: false });
    player = hls;
    hls.on(Hls.Events.ERROR, (_event, data) => {
      if (disposed || !data.fatal) return;
      if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
        hls.startLoad();
      } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
        hls.recoverMediaError();
      } else {
        onError(`HLS 播放错误: ${data.details}`);
      }
    });
    hls.loadSource(url);
    hls.attachMedia(video);
  }

  video.addEventListener('loadedmetadata', onReady, { once: true });
  if (format === 'hls' && !video.canPlayType('application/vnd.apple.mpegurl')) {
    void attachHls().catch(() => {
      if (!disposed) onError('无法加载 HLS 播放器，请重试');
    });
  } else {
    video.src = url;
  }

  return () => {
    disposed = true;
    video.removeEventListener('loadedmetadata', onReady);
    player?.destroy();
    video.removeAttribute('src');
    video.load();
  };
}
