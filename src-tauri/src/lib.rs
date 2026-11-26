use serde::Serialize;
use std::time::{SystemTime, UNIX_EPOCH};
use windows::Media::Control::{
    GlobalSystemMediaTransportControlsSessionManager,
    GlobalSystemMediaTransportControlsSessionPlaybackStatus,
};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MediaState {
    pub id: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: u64,
    pub progress_ms: u64,
    pub is_playing: bool,
}

#[tauri::command]
async fn get_media_state() -> Result<Option<MediaState>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        tauri::async_runtime::block_on(async move {
            let manager = GlobalSystemMediaTransportControlsSessionManager::RequestAsync()
                .map_err(|e| e.to_string())?
                .await
                .map_err(|e| e.to_string())?;

            let sessions = manager.GetSessions().map_err(|e| e.to_string())?;
            let count = sessions.Size().map_err(|e| e.to_string())?;
            if count == 0 {
                return Ok(None);
            }

            let mut spotify_playing = None;
            let mut any_playing = None;
            let mut spotify_paused = None;
            let mut fallback = None;

            for i in 0..count {
                if let Ok(session) = sessions.GetAt(i) {
                    let app_id = session
                        .SourceAppUserModelId()
                        .map(|h| h.to_string().to_lowercase())
                        .unwrap_or_default();

                    let is_spotify = app_id.contains("spotify");
                    let is_playing = session
                        .GetPlaybackInfo()
                        .and_then(|info| info.PlaybackStatus())
                        .map(|s| {
                            s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing
                        })
                        .unwrap_or(false);

                    if is_spotify && is_playing && spotify_playing.is_none() {
                        spotify_playing = Some(session);
                    } else if is_playing && any_playing.is_none() {
                        any_playing = Some(session);
                    } else if is_spotify && spotify_paused.is_none() {
                        spotify_paused = Some(session);
                    } else if fallback.is_none() {
                        fallback = Some(session);
                    }
                }
            }

            let session = match spotify_playing
                .or(any_playing)
                .or(spotify_paused)
                .or(fallback)
            {
                Some(s) => s,
                None => return Ok(None),
            };

            let props = session
                .TryGetMediaPropertiesAsync()
                .map_err(|e| e.to_string())?
                .await
                .map_err(|e| e.to_string())?;

            let title = props.Title().map(|h| h.to_string()).unwrap_or_default();
            if title.trim().is_empty() {
                return Ok(None);
            }

            let artist = props.Artist().map(|h| h.to_string()).unwrap_or_default();
            let album = props.AlbumTitle().map(|h| h.to_string()).unwrap_or_default();

            let is_playing = session
                .GetPlaybackInfo()
                .and_then(|info| info.PlaybackStatus())
                .map(|s| s == GlobalSystemMediaTransportControlsSessionPlaybackStatus::Playing)
                .unwrap_or(false);

            let mut duration_ms: u64 = 0;
            let mut progress_ms: u64 = 0;

            if let Ok(timeline) = session.GetTimelineProperties() {
                if let Ok(end_time) = timeline.EndTime() {
                    if end_time.Duration > 0 {
                        duration_ms = (end_time.Duration / 10_000) as u64;
                    }
                }
                if let Ok(pos) = timeline.Position() {
                    if pos.Duration > 0 {
                        progress_ms = (pos.Duration / 10_000) as u64;
                    }
                }
                if is_playing {
                    if let Ok(last_updated) = timeline.LastUpdatedTime() {
                        if last_updated.UniversalTime > 0 {
                            if let Ok(now_unix) = SystemTime::now().duration_since(UNIX_EPOCH) {
                                let now_100ns = (now_unix.as_nanos() / 100) as i64
                                    + 116_444_736_000_000_000_i64;
                                let delta_100ns = now_100ns - last_updated.UniversalTime;
                                if delta_100ns > 0 {
                                    let extra_ms = (delta_100ns / 10_000) as u64;
                                    progress_ms = progress_ms.saturating_add(extra_ms);
                                    if duration_ms > 0 && progress_ms > duration_ms {
                                        progress_ms = duration_ms;
                                    }
                                }
                            }
                        }
                    }
                }
            }

            let id = format!("{}::{}", artist, title);

            Ok(Some(MediaState {
                id,
                title,
                artist,
                album,
                duration_ms,
                progress_ms,
                is_playing,
            }))
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_opener::init())
        .plugin(tauri_plugin_global_shortcut::Builder::new().build())
        .invoke_handler(tauri::generate_handler![get_media_state])
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}