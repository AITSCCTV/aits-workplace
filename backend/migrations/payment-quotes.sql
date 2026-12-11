CREATE TABLE IF NOT EXISTS payment_quote_catalog (
 id INTEGER PRIMARY KEY CHECK(id=1), data TEXT NOT NULL DEFAULT '[]',
 synced_at TEXT, attempted_at TEXT, last_error TEXT
);
INSERT OR IGNORE INTO payment_quote_catalog(id) VALUES(1);
