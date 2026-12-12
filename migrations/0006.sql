CREATE TABLE members(
 id TEXT PRIMARY KEY CHECK(length(id)=36),
 email TEXT NOT NULL UNIQUE COLLATE NOCASE,
 created INTEGER NOT NULL,
 invite_hash TEXT UNIQUE,
 expires INTEGER,
 verifier TEXT,
 disabled INTEGER NOT NULL DEFAULT 0 CHECK(disabled IN(0,1)),
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN(0,1)),
 recovery INTEGER NOT NULL DEFAULT 1 CHECK(recovery IN(0,1)),
 CHECK((verifier IS NULL AND invite_hash IS NOT NULL AND expires IS NOT NULL) OR (verifier IS NOT NULL AND invite_hash IS NULL AND expires IS NULL))
);
ALTER TABLE sessions ADD COLUMN account TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE monitors ADD COLUMN account TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE monitor_groups ADD COLUMN account TEXT NOT NULL DEFAULT 'owner';
ALTER TABLE maintenance_windows ADD COLUMN account TEXT NOT NULL DEFAULT 'owner';
CREATE INDEX member_sessions ON sessions(account);
CREATE INDEX member_monitors ON monitors(account);
CREATE INDEX member_groups ON monitor_groups(account);
CREATE INDEX member_windows ON maintenance_windows(account,starts);
CREATE TABLE member_events(
 id INTEGER PRIMARY KEY,
 account TEXT NOT NULL REFERENCES members(id),
 incident INTEGER NOT NULL,
 monitor TEXT NOT NULL,
 monitor_name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('opened','resolved')),
 at INTEGER NOT NULL,
 read_at INTEGER,
 UNIQUE(incident,kind,monitor,at)
);
CREATE INDEX member_inbox ON member_events(account,at DESC,id DESC);
CREATE INDEX member_retention ON member_events(at);
INSERT INTO pulse_migrations VALUES(6,unixepoch());
