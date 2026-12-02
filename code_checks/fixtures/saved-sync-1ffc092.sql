-- Saved sync schema from 1ffc092.
CREATE TABLE IF NOT EXISTS saved_sync (
    user_id TEXT PRIMARY KEY, version INTEGER NOT NULL, items_json TEXT NOT NULL, removed_json TEXT NOT NULL, updated_at TEXT NOT NULL);
