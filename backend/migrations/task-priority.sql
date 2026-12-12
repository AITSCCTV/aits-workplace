CREATE TABLE IF NOT EXISTS task_priority (
 task_id TEXT PRIMARY KEY, created_at TEXT NOT NULL, fingerprint TEXT,
 priority TEXT CHECK(priority IN ('urgent','high','normal','low')),
 reason_th TEXT, reason_en TEXT, classified_at TEXT, attempted_at TEXT
);
CREATE TABLE IF NOT EXISTS task_priority_state(id INTEGER PRIMARY KEY CHECK(id=1),attempted_at TEXT,status TEXT);
INSERT OR IGNORE INTO task_priority_state(id,status) VALUES(1,'pending');
INSERT OR IGNORE INTO task_priority(task_id,created_at)
 SELECT t.id,coalesce((SELECT min(e.at) FROM events e WHERE e.task_id=t.id),t.updated) FROM tasks t;
CREATE TRIGGER IF NOT EXISTS task_priority_created AFTER INSERT ON tasks
 BEGIN INSERT OR IGNORE INTO task_priority(task_id,created_at) VALUES(NEW.id,NEW.updated); END;
