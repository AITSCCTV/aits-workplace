CREATE TABLE IF NOT EXISTS status_automation_state (
 id INTEGER PRIMARY KEY CHECK(id=1), cursor INTEGER NOT NULL DEFAULT 0,
 started_at TEXT NOT NULL, slot INTEGER NOT NULL DEFAULT -1,
 last_at TEXT, status TEXT NOT NULL DEFAULT 'ready', flow_cursor TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS status_automation_preferences (
 task_id TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 1,
 customer_id TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 1,
 updated_at TEXT NOT NULL, updated_by TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS status_automation_events (
 id TEXT PRIMARY KEY, task_id TEXT NOT NULL, source TEXT NOT NULL,
 source_at TEXT NOT NULL, at TEXT NOT NULL, before_data TEXT NOT NULL,
 after_data TEXT NOT NULL, reason TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS status_automation_events_task ON status_automation_events(task_id,at DESC);
