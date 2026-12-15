CREATE TABLE IF NOT EXISTS content_studio_schedules (
 id TEXT PRIMARY KEY, draft_id TEXT NOT NULL, channel TEXT NOT NULL CHECK(channel IN ('facebook','instagram','blog')),
 draft_revision INTEGER NOT NULL, scheduled_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'SCHEDULED',
 created_by TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 1,
 attempts INTEGER NOT NULL DEFAULT 0, result TEXT, error TEXT,
 UNIQUE(draft_id,channel)
);
CREATE INDEX IF NOT EXISTS content_studio_schedules_due ON content_studio_schedules(state,scheduled_at);
