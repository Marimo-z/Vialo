use std::path::PathBuf;
use std::sync::atomic::AtomicU64;
use std::sync::Mutex;

use notify::RecommendedWatcher;

pub struct AppState {
    pub roots: Mutex<Vec<PathBuf>>,
    pub watcher: Mutex<Option<RecommendedWatcher>>,
    /// Bumped at the start of each `search_notes` invoke so older scans can bail out.
    pub search_generation: AtomicU64,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            roots: Mutex::new(Vec::new()),
            watcher: Mutex::new(None),
            search_generation: AtomicU64::new(0),
        }
    }
}
