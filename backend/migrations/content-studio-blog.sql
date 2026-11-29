CREATE TABLE IF NOT EXISTS content_studio_blog_settings (
 id INTEGER PRIMARY KEY CHECK(id=1), enabled INTEGER NOT NULL DEFAULT 0,
 enabled_at TEXT, updated_at TEXT NOT NULL, updated_by TEXT NOT NULL, revision INTEGER NOT NULL DEFAULT 0
);
INSERT OR IGNORE INTO content_studio_blog_settings VALUES(1,0,NULL,strftime('%Y-%m-%dT%H:%M:%fZ','now'),'setup',0);
CREATE TABLE IF NOT EXISTS content_studio_blog_jobs (
 draft_id TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'QUEUED', attempts INTEGER NOT NULL DEFAULT 0,
 created_at TEXT NOT NULL, updated_at TEXT NOT NULL, retry_at TEXT,
 english TEXT, result TEXT, error TEXT
);
