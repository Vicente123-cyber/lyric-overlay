import { invoke } from '@tauri-apps/api/core';

export interface TrackState {
  id: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  progressMs: number;
  isPlaying: boolean;
}

export async function getCurrentlyPlaying(): Promise<TrackState | null> {
  try {
    return await invoke<TrackState | null>('get_media_state');
  } catch (err) {
    console.error('Error leyendo sesión multimedia de Windows:', err);
    return null;
  }
}