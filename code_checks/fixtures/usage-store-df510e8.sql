-- Schema from df510e8 (2026, before saved sync and recipe cache).
PRAGMA busy_timeout=5000; PRAGMA secure_delete=ON;
    CREATE TABLE IF NOT EXISTS ai_usage (
      request_id TEXT PRIMARY KEY, user_id TEXT NOT NULL, feature TEXT NOT NULL, model TEXT NOT NULL,
      started_at TEXT NOT NULL, completed_at TEXT, status TEXT NOT NULL, provider_request_id TEXT,
      input_tokens INTEGER, output_tokens INTEGER, total_tokens INTEGER,
      reserved_tokens INTEGER NOT NULL, reserved_cost REAL NOT NULL, estimated_cost_usd REAL NOT NULL,
      usage_known INTEGER NOT NULL DEFAULT 0, pricing_json TEXT NOT NULL,
      free_photo INTEGER NOT NULL DEFAULT 0, photo_counted INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS ai_usage_user_time ON ai_usage(user_id, started_at);
    CREATE INDEX IF NOT EXISTS ai_usage_time ON ai_usage(started_at);
    CREATE TABLE IF NOT EXISTS dish_images (
      key TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL
    );
