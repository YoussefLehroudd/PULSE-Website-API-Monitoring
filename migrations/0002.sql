CREATE TABLE IF NOT EXISTS incidents (
 id INTEGER PRIMARY KEY,
 monitor TEXT NOT NULL REFERENCES monitors(id) ON DELETE CASCADE,
 started INTEGER NOT NULL,
 detected INTEGER NOT NULL,
 resolved INTEGER,
 reason TEXT NOT NULL,
 recovery_count INTEGER NOT NULL DEFAULT 0,
 CHECK(resolved IS NULL OR resolved >= detected)
);
CREATE UNIQUE INDEX IF NOT EXISTS incidents_one_open ON incidents(monitor) WHERE resolved IS NULL;
CREATE INDEX IF NOT EXISTS incidents_history ON incidents(monitor,detected DESC);
CREATE TABLE IF NOT EXISTS incident_events (
 id INTEGER PRIMARY KEY,
 incident INTEGER NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
 at INTEGER NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('opened','recovering','recovery_reset','resolved','configuration_changed')),
 detail TEXT
);
CREATE INDEX IF NOT EXISTS incident_events_history ON incident_events(incident,at,id);
ALTER TABLE monitors ADD COLUMN confirmed_failure_at INTEGER;
ALTER TABLE monitors ADD COLUMN confirmed_failures INTEGER NOT NULL DEFAULT 0;
ALTER TABLE checks ADD COLUMN classification TEXT NOT NULL DEFAULT 'legacy';
