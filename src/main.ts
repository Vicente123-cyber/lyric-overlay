import { initOverlay } from './overlay';
import { POLL_INTERVAL_MS } from './config';
import { getCurrentlyPlaying } from './spotify';
import { fetchSyncedLyrics, LyricLine } from './lyrics';

let currentTrackId: string | null = null;
let currentLyrics: LyricLine[] = [];
let lineElements: HTMLElement[] = [];
let lastProgressMs = 0;
let lastSyncTime = 0;
let isPlaying = false;
let currentActiveIndex = -1;

function centerLineElement(targetEl: HTMLElement, instant = false): void {
  const viewport = document.getElementById('lyrics-viewport');
  const track = document.getElementById('lyrics-track');
  if (!viewport || !track) return;

  const viewportCenter = viewport.clientHeight / 2;
  const lineCenter = targetEl.offsetTop + targetEl.offsetHeight / 2;
  const offsetY = viewportCenter - lineCenter;

  if (instant) {
    track.style.transition = 'none';
    track.style.transform = `translate3d(0, ${offsetY}px, 0)`;
    void track.offsetHeight;
    track.style.transition = '';
  } else {
    track.style.transform = `translate3d(0, ${offsetY}px, 0)`;
  }
}

function renderStatusMessage(mainText: string, subText?: string): void {
  const track = document.getElementById('lyrics-track');
  if (!track) return;

  track.innerHTML = '';
  lineElements = [];
  currentActiveIndex = -1;

  if (subText) {
    const subEl = document.createElement('p');
    subEl.className = 'lyric-line near';
    subEl.setAttribute('data-tauri-drag-region', '');
    subEl.textContent = subText;
    track.appendChild(subEl);
  }

  const mainEl = document.createElement('p');
  mainEl.className = 'lyric-line active';
  mainEl.setAttribute('data-tauri-drag-region', '');
  mainEl.textContent = mainText;
  track.appendChild(mainEl);

  lineElements = [mainEl];
  currentActiveIndex = 0;
  centerLineElement(mainEl, true);
}

function buildLyricsTrack(lyrics: LyricLine[]): void {
  const track = document.getElementById('lyrics-track');
  if (!track) return;

  track.innerHTML = '';
  lineElements = [];

  for (const line of lyrics) {
    const p = document.createElement('p');
    p.className = 'lyric-line';
    p.setAttribute('data-tauri-drag-region', '');
    p.textContent = line.text;
    track.appendChild(p);
    lineElements.push(p);
  }

  currentActiveIndex = -1;
  if (lineElements.length > 0) {
    setActiveLine(0, true);
  }
}

function setActiveLine(index: number, instant = false): void {
  if (index < 0 || index >= lineElements.length) return;
  if (index === currentActiveIndex && !instant) return;

  currentActiveIndex = index;

  lineElements.forEach((el, i) => {
    el.classList.toggle('active', i === index);
    el.classList.toggle('near', i === index - 1 || i === index + 1);
  });

  centerLineElement(lineElements[index], instant);
}

async function syncPlayback(): Promise<void> {
  const track = await getCurrentlyPlaying();
  if (!track) {
    isPlaying = false;
    if (currentTrackId !== null) {
      currentTrackId = null;
      currentLyrics = [];
      renderStatusMessage('Reproduce una canción para comenzar');
    }
    return;
  }

  lastProgressMs = track.progressMs;
  lastSyncTime = performance.now();
  isPlaying = track.isPlaying;

  if (track.id !== currentTrackId) {
    currentTrackId = track.id;
    currentLyrics = [];
    renderStatusMessage(`${track.title} — buscando letra...`, track.artist);

    const fetched = await fetchSyncedLyrics(
      track.title,
      track.artist,
      track.album,
      track.durationMs
    );

    if (currentTrackId !== track.id) return;

    if (fetched.length === 0) {
      renderStatusMessage(track.title, '(Sin letra sincronizada disponible)');
      return;
    }

    if (fetched[0].timeMs > 1500) {
      currentLyrics = [{ timeMs: 0, text: '♪ ♪ ♪' }, ...fetched];
    } else {
      currentLyrics = fetched;
    }

    buildLyricsTrack(currentLyrics);
  }
}

function renderLyricTick(): void {
  if (!isPlaying || currentLyrics.length === 0) return;

  const elapsed = performance.now() - lastSyncTime;
  const estimatedMs = lastProgressMs + elapsed;

  let activeIdx = 0;
  for (let i = 0; i < currentLyrics.length; i++) {
    if (currentLyrics[i].timeMs <= estimatedMs) {
      activeIdx = i;
    } else {
      break;
    }
  }

  setActiveLine(activeIdx, false);
}

window.addEventListener('DOMContentLoaded', async () => {
  await initOverlay();

  const viewport = document.getElementById('lyrics-viewport');
  if (viewport) {
    const observer = new ResizeObserver(() => {
      if (currentActiveIndex >= 0 && lineElements[currentActiveIndex]) {
        centerLineElement(lineElements[currentActiveIndex], true);
      }
    });
    observer.observe(viewport);
  }

  renderStatusMessage('Reproduce una canción para comenzar');
  await syncPlayback();

  setInterval(syncPlayback, POLL_INTERVAL_MS);
  setInterval(renderLyricTick, 100);
});