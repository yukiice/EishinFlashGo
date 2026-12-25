export interface TraceMoeMatch {
  anilist?: number | { id?: number; title?: { native?: string; romaji?: string; english?: string } };
  filename: string;
  episode: number | string | null;
  from: number;
  to: number;
  similarity: number;
  video?: string;
  image?: string;
}

export async function searchByImageTraceMoe(imageBuffer: Buffer, mimeType = 'image/jpeg'): Promise<{
  result: TraceMoeMatch[];
}> {
  const form = new FormData();
  const blob = new Blob([new Uint8Array(imageBuffer)], { type: mimeType });
  form.append('image', blob, 'query.jpg');

  const res = await fetch('https://api.trace.moe/search?anilistInfo', {
    method: 'POST',
    body: form,
    signal: AbortSignal.timeout(20000),
  });

  if (!res.ok) {
    const txt = await res.text().catch(() => '');
    throw new Error(`trace.moe 搜索失败 (${res.status}): ${txt.slice(0, 200)}`);
  }

  return (await res.json()) as { result: TraceMoeMatch[] };
}
