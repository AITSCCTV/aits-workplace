CREATE TABLE IF NOT EXISTS customer_profiles(customer_id TEXT PRIMARY KEY,data TEXT NOT NULL DEFAULT '{}',fingerprint TEXT,last_message_id TEXT,attempted_at TEXT,updated_at TEXT);
CREATE TABLE IF NOT EXISTS customer_profile_state(id INTEGER PRIMARY KEY CHECK(id=1),attempted_at TEXT);
INSERT OR IGNORE INTO customer_profile_state(id) VALUES(1);
CREATE TABLE IF NOT EXISTS customer_profile_history(id TEXT PRIMARY KEY,customer_id TEXT,at TEXT,before_data TEXT,after_data TEXT,source TEXT);
