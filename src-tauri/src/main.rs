#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod media;
mod media_sessions;
use tauri::{Manager, WebviewUrl, WebviewWindowBuilder, WindowEvent, menu::{Menu, MenuItem}, tray::{TrayIconBuilder, TrayIconEvent, MouseButton, MouseButtonState}};
use tauri_plugin_shell::{ShellExt, process::CommandChild};
use std::{sync::{Arc, Mutex}, net::{TcpListener, TcpStream}, time::Duration};
#[derive(Clone)]
struct Server(Arc<Mutex<Option<CommandChild>>>);
impl Server {
 fn stop(&self) { if let Some(child) = self.0.lock().unwrap().take() { let _ = child.kill(); } }
}
impl Drop for Server {
 fn drop(&mut self) { self.stop(); }
}
impl tauri::Resource for Server {
 fn close(self: Arc<Self>) { self.stop(); }
}
struct ServerPort(u16);
fn create_main(app: &tauri::AppHandle) -> tauri::Result<tauri::WebviewWindow> {
 let port = app.state::<ServerPort>().0;
 WebviewWindowBuilder::new(app, "main", WebviewUrl::External(format!("http://127.0.0.1:{port}").parse().expect("Valid loopback URL")))
  .title("Moewatch").inner_size(1360.0, 900.0).min_inner_size(800.0, 600.0)
  .on_navigation(move |url| url.host_str() == Some("127.0.0.1") && url.port() == Some(port))
  .build()
}
fn show_main(app: &tauri::AppHandle) {
 match app.get_webview_window("main").map(Ok).unwrap_or_else(|| create_main(app)) {
  Ok(window) => {
  let _ = window.show(); let _ = window.unminimize(); let _ = window.set_focus();
  }
  Err(error) => eprintln!("Unable to open Moewatch: {error}"),
 }
}
fn stay_in_tray(code: Option<i32>, keep_running: bool) -> bool {
 code.is_none() && keep_running
}
fn keep_running(app: &tauri::AppHandle) -> bool {
 app.path().app_data_dir().ok()
  .and_then(|path| std::fs::read(path.join("shared-access.json")).ok())
  .and_then(|bytes| serde_json::from_slice::<serde_json::Value>(&bytes).ok())
  .and_then(|value| value.get("keepRunning").and_then(|value| value.as_bool()))
  .unwrap_or(false)
}
fn main() {
 let app = tauri::Builder::default()
  .plugin(tauri_plugin_single_instance::init(|app, _, _| {
   let handle = app.clone();
   if let Err(error) = app.run_on_main_thread(move || show_main(&handle)) {
    eprintln!("Unable to restore Moewatch: {error}");
   }
  }))
  .manage(media::MediaControl::new())
  .invoke_handler(tauri::generate_handler![media::set_media_playing])
  .plugin(tauri_plugin_shell::init())
  .plugin(tauri_plugin_updater::Builder::new().build())
  .plugin(tauri_plugin_process::init())
  .plugin(tauri_plugin_opener::init())
  .setup(|app| {
   let listener = TcpListener::bind("127.0.0.1:17846")?;
   let port = listener.local_addr()?.port(); drop(listener);
   let data = app.path().app_data_dir()?; std::fs::create_dir_all(&data)?;
   let resource_root = app.path().resource_dir()?;
   let resources = resource_root.join("dist");
   let (_events, child) = app.shell().sidecar("moewatch-server")?
    .env("MOEWATCH_PORT", port.to_string())
    .env("MOEWATCH_DATA_DIR", data.to_string_lossy().to_string())
    .env("MOEWATCH_SESSION_FILE", data.join("sessions.json").to_string_lossy().to_string())
    .env("MOEWATCH_STATIC_DIR", resources.to_string_lossy().to_string())
    .env("MOEWATCH_DISCORD_BRIDGE", resource_root.join("discord/moewatch-discord.exe").to_string_lossy().to_string())
    .env("MOEWATCH_DISCORD_LAUNCH_COMMAND", format!("\"{}\"", std::env::current_exe()?.to_string_lossy()))
    .env("MOEWATCH_WINDOW_PID", std::process::id().to_string()).spawn()?;
   let server = Server(Arc::new(Mutex::new(Some(child))));
   // Updater exits bypass RunEvent::Exit but clear the resource table first.
   app.resources_table().add(server.clone());
   app.manage(server);
   let address = format!("127.0.0.1:{port}");
   let mut ready = false;
   for _ in 0..200 {
    if TcpStream::connect(&address).is_ok() { ready = true; break; }
    std::thread::sleep(Duration::from_millis(50));
   }
   if !ready { return Err("Moewatch server did not start".into()); }
   app.manage(ServerPort(port));
   create_main(app.handle())?;
   let show = MenuItem::with_id(app, "show", "Open Moewatch", true, None::<&str>)?;
   let quit = MenuItem::with_id(app, "quit", "Quit Moewatch", true, None::<&str>)?;
   let menu = Menu::with_items(app, &[&show, &quit])?;
   TrayIconBuilder::new()
    .icon(app.default_window_icon().ok_or("Missing application icon")?.clone())
    .tooltip("Moewatch")
    .menu(&menu)
    .show_menu_on_left_click(false)
    .on_menu_event(|app, event| match event.id.as_ref() {
     "show" => show_main(app),
     "quit" => app.exit(0),
     _ => {}
    })
    .on_tray_icon_event(|tray, event| {
     if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = event { show_main(tray.app_handle()); }
    })
    .build(app)?;
   Ok(())
  })
  .on_window_event(|window, event| {
   if window.label() == "main" {
    if let WindowEvent::Destroyed = event {
     let _ = window.state::<media::MediaControl>().set_playing(false);
    }
   }
  }).build(tauri::generate_context!()).expect("Unable to start Moewatch");
 app.run(|app, event| { match event {
  tauri::RunEvent::ExitRequested { code, api, .. } => {
   // Close the WebView to release its memory; only the server stays in the tray.
   if stay_in_tray(code, keep_running(app)) { api.prevent_exit(); }
  }
  tauri::RunEvent::Exit => {
  if let Some(media) = app.try_state::<media::MediaControl>() { let _ = media.set_playing(false); }
  if let Some(server) = app.try_state::<Server>() { server.stop(); }
  }
  _ => {}
 }});
}

#[cfg(test)]
mod tests {
 use super::stay_in_tray;

 #[test]
 fn only_window_close_with_server_enabled_stays_in_tray() {
  assert!(stay_in_tray(None, true));
  assert!(!stay_in_tray(None, false));
  assert!(!stay_in_tray(Some(0), true));
  assert!(!stay_in_tray(Some(i32::MAX), true));
 }
}
