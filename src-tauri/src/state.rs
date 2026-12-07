use std::path::PathBuf;
use std::sync::Mutex;

use notify::RecommendedWatcher;

pub struct AppState {
    pub roots: Mutex<Vec<PathBuf>>,
    pub watcher: Mutex<Option<RecommendedWatcher>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            roots: Mutex::new(Vec::new()),
            watcher: Mutex::new(None),
        }
    }
}
