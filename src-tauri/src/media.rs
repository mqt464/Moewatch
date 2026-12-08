use std::sync::mpsc::{self, Sender};
use std::time::{Duration, Instant};

type Request = (bool, Sender<Result<(), String>>);

pub struct MediaControl(Sender<Request>);

impl MediaControl {
    pub fn new() -> Self {
        let (tx, rx) = mpsc::channel::<Request>();
        std::thread::spawn(move || {
            let mut controller = platform::Controller::default();
            let mut active = false;
            let mut heartbeat = Instant::now();
            loop {
                match rx.recv_timeout(Duration::from_millis(250)) {
                    Ok((playing, reply)) => {
                        heartbeat = Instant::now();
                        let result = if playing && !active { controller.pause() }
                            else if !playing { controller.resume(); Ok(()) }
                            else { Ok(()) };
                        active = playing && result.is_ok();
                        let _ = reply.send(result);
                    }
                    Err(mpsc::RecvTimeoutError::Timeout) => {
                        controller.prune();
                        // Restore after a renderer crash/reload that cannot send cleanup.
                        if active && heartbeat.elapsed() > Duration::from_secs(15) {
                            controller.resume();
                            active = false;
                        }
                    }
                    Err(mpsc::RecvTimeoutError::Disconnected) => { controller.resume(); break; }
                }
            }
        });
        Self(tx)
    }

    pub fn set_playing(&self, playing: bool) -> Result<(), String> {
        let (tx, rx) = mpsc::channel();
        self.0.send((playing, tx)).map_err(|_| "Media controller stopped".to_string())?;
        rx.recv().map_err(|_| "Media controller stopped".to_string())?
    }
}

#[tauri::command]
pub async fn set_media_playing(state: tauri::State<'_, MediaControl>, playing: bool) -> Result<(), String> {
    let sender = state.0.clone();
    tauri::async_runtime::spawn_blocking(move || MediaControl(sender).set_playing(playing))
        .await.map_err(|error| error.to_string())?
}

#[cfg(windows)]
mod platform {
    use crate::media_sessions::{self, MediaSession};
    use windows::Media::Control::{GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status};
    use windows::Win32::System::WinRT::{RoInitialize, RO_INIT_MULTITHREADED};

    #[derive(Default)]
    pub struct Controller { manager: Option<Manager>, held: Vec<Session> }

    fn status(session: &Session) -> Option<Status> {
        session.GetPlaybackInfo().and_then(|info| info.PlaybackStatus()).ok()
    }

    impl MediaSession for Session {
        fn playing(&self) -> bool { status(self) == Some(Status::Playing) }
        fn paused(&self) -> bool { status(self) == Some(Status::Paused) }
        fn pause(&self) -> bool {
            let Ok(app) = self.SourceAppUserModelId() else { return false };
            if app.to_string().to_lowercase().contains("moewatch") { return false; }
            if !self.GetPlaybackInfo().and_then(|i| i.Controls()).and_then(|c| c.IsPauseEnabled()).unwrap_or(false) { return false; }
            self.TryPauseAsync().and_then(|op| op.get()).unwrap_or(false)
        }
        fn play(&self) { let _ = self.TryPlayAsync().and_then(|op| op.get()); }
    }

    impl Controller {
        pub fn pause(&mut self) -> Result<(), String> {
            if self.manager.is_none() {
                unsafe { RoInitialize(RO_INIT_MULTITHREADED) }.map_err(|e| e.to_string())?;
                self.manager = Some(Manager::RequestAsync().and_then(|op| op.get()).map_err(|e| e.to_string())?);
            }
            let sessions = self.manager.as_ref().unwrap().GetSessions().map_err(|e| e.to_string())?;
            media_sessions::capture(sessions, &mut self.held);
            Ok(())
        }

        pub fn prune(&mut self) {
            // A manually restarted or stopped session is no longer ours to restore.
            media_sessions::prune(&mut self.held);
        }

        pub fn resume(&mut self) {
            let sessions = self.manager.as_ref().and_then(|m| m.GetSessions().ok());
            let available: Vec<_> = sessions.map(|all| all.into_iter().collect()).unwrap_or_default();
            media_sessions::restore(&mut self.held, &available);
        }
    }
}

#[cfg(not(windows))]
mod platform {
    #[derive(Default)]
    pub struct Controller;
    impl Controller {
        pub fn pause(&mut self) -> Result<(), String> { Err("Media integration requires Windows".into()) }
        pub fn resume(&mut self) {}
        pub fn prune(&mut self) {}
    }
}
