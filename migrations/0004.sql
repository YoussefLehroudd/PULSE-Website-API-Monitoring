CREATE TABLE notification_events (
 id INTEGER PRIMARY KEY AUTOINCREMENT,
 incident INTEGER NOT NULL,
 monitor TEXT NOT NULL,
 monitor_name TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('opened','resolved')),
 at INTEGER NOT NULL,
 read_at INTEGER,
 UNIQUE(incident,kind,monitor,at)
);
CREATE INDEX notifications_recent ON notification_events(at DESC,id DESC);
CREATE INDEX notifications_unread ON notification_events(read_at,at DESC);
CREATE TABLE notification_settings (
 id INTEGER PRIMARY KEY CHECK(id=1),
 enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1)),
 recovery INTEGER NOT NULL DEFAULT 1 CHECK(recovery IN (0,1))
);
INSERT INTO notification_settings(id) VALUES(1);
INSERT INTO pulse_migrations VALUES(4,unixepoch());
