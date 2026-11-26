export interface LyricLine {
  timeMs: number;
  text: string;
}

function parseLrc(lrcContent: string): LyricLine[] {
  const lines: LyricLine[] = [];
  const regex = /\[(\d{2}):(\d{2})\.(\d{2,3})\](.*)/g;

  for (const rawLine of lrcContent.split('\n')) {
    let match: RegExpExecArray | null;
    const timestamps: number[] = [];
    let text = rawLine;

    regex.lastIndex = 0;
    while ((match = regex.exec(rawLine)) !== null) {
      const minutes = parseInt(match[1], 10);
      const seconds = parseInt(match[2], 10);
      const fractionStr = match[3];
      const milliseconds =
        fractionStr.length === 2
          ? parseInt(fractionStr, 10) * 10
          : parseInt(fractionStr, 10);

      timestamps.push(minutes * 60_000 + seconds * 1000 + milliseconds);
      text = match[4];
    }

    const cleanText = text.trim();
    for (const timeMs of timestamps) {
      lines.push({ timeMs, text: cleanText || '♪' });
    }
  }

  return lines.sort((a, b) => a.timeMs - b.timeMs);
}

export async function fetchSyncedLyrics(
  title: string,
  artist: string,
  album: string,
  durationMs: number
): Promise<LyricLine[]> {
  const headers = { 'Lrclib-Client': 'LyricsOverlay/0.1.0' };

  // Limpia "- Topic" de YouTube Music y etiquetas como "(Official Video)" o "[Lyrics]"
  const cleanArtist = artist.split(',')[0].replace(/\s*-\s*Topic$/i, '').trim();
  const cleanTitle = title
    .replace(/\s*[\(\[](official|lyric|lyrics|audio|video|hd|4k).*?[\)\]]/gi, '')
    .trim();

  // 1. Intento por coincidencia exacta
  const getUrl = new URL('https://lrclib.net/api/get');
  getUrl.searchParams.set('track_name', cleanTitle);
  getUrl.searchParams.set('artist_name', cleanArtist);
  if (album) getUrl.searchParams.set('album_name', album);
  if (durationMs > 0) {
    getUrl.searchParams.set('duration', Math.round(durationMs / 1000).toString());
  }

  try {
    const res = await fetch(getUrl.toString(), { headers });
    if (res.ok) {
      const data = await res.json();
      if (data.syncedLyrics) {
        return parseLrc(data.syncedLyrics);
      }
    }
  } catch {
    // Continúa al fallback de búsqueda
  }

  // 2. Respaldo por búsqueda general
  const searchUrl = new URL('https://lrclib.net/api/search');
  searchUrl.searchParams.set('track_name', cleanTitle);
  searchUrl.searchParams.set('artist_name', cleanArtist);

  try {
    const searchRes = await fetch(searchUrl.toString(), { headers });
    if (searchRes.ok) {
      const results = await searchRes.json();
      if (Array.isArray(results)) {
        const matchWithSync = results.find((item) => Boolean(item.syncedLyrics));
        if (matchWithSync) {
          return parseLrc(matchWithSync.syncedLyrics);
        }
      }
    }
  } catch {
    // Sin conexión o sin resultados
  }

  return [];
}