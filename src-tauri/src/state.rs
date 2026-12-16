use std::path::PathBuf;
use std::sync::atomic::AtomicU64;
use std::sync::Mutex;

use futures_util::future::AbortHandle;

use notify::RecommendedWatcher;

pub struct AppState {
    pub roots: Mutex<Vec<PathBuf>>,
    pub watcher: Mutex<Option<RecommendedWatcher>>,
    /// Bumped at the start of each `search_notes` invoke so older scans can bail out.
    pub search_generation: AtomicU64,
    pub ai_request_id: AtomicU64,
    pub ai_stream: Mutex<Option<(u64, AbortHandle)>>,
}

impl Default for AppState {
    fn default() -> Self {
        Self {
            roots: Mutex::new(Vec::new()),
            watcher: Mutex::new(None),
            search_generation: AtomicU64::new(0),
            ai_request_id: AtomicU64::new(0),
            ai_stream: Mutex::new(None),
        }
    }
}
