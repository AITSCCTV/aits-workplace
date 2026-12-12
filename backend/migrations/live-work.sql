CREATE TABLE IF NOT EXISTS live_quote_cache (
 id TEXT PRIMARY KEY, reference TEXT NOT NULL, data TEXT NOT NULL,
 checked_at TEXT, attempted_at TEXT, error TEXT
);
CREATE TABLE IF NOT EXISTS verified_quotation_links(url TEXT PRIMARY KEY,quotation_id TEXT NOT NULL,reference TEXT NOT NULL,verified_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS live_source_events (
 id TEXT PRIMARY KEY, received_at TEXT NOT NULL, handled_at TEXT, attempts INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS quotation_lookup_state(id INTEGER PRIMARY KEY CHECK(id=1),attempted_at TEXT);
INSERT OR IGNORE INTO quotation_lookup_state(id) VALUES(1);
CREATE TABLE IF NOT EXISTS live_accounting_budget(id INTEGER PRIMARY KEY CHECK(id=1),period TEXT NOT NULL,requests INTEGER NOT NULL DEFAULT 0,blocked_until TEXT);
INSERT OR IGNORE INTO live_accounting_budget(id,period) VALUES(1,'');
CREATE TRIGGER IF NOT EXISTS prevent_duplicate_task_insert BEFORE INSERT ON tasks
WHEN coalesce(trim(json_extract(NEW.data,'$.customer')),'') <> ''
 AND EXISTS(SELECT 1 FROM tasks t WHERE t.id<>NEW.id AND
 lower(trim(json_extract(t.data,'$.customer')))=lower(trim(json_extract(NEW.data,'$.customer')))
 AND lower(trim(json_extract(t.data,'$.title')))=lower(trim(json_extract(NEW.data,'$.title')))
 AND coalesce(json_extract(t.data,'$.projectRef'),'')=coalesce(json_extract(NEW.data,'$.projectRef'),'')
 AND coalesce(json_extract(t.data,'$.quoteRef'),'')=coalesce(json_extract(NEW.data,'$.quoteRef'),''))
BEGIN SELECT RAISE(ABORT,'This task already exists. Update the existing task instead.'); END;
