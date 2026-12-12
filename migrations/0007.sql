CREATE TABLE traffic (
 id INTEGER PRIMARY KEY,
 at INTEGER NOT NULL,
 session_key TEXT NOT NULL,
 account TEXT,
 page TEXT NOT NULL,
 source TEXT NOT NULL,
 country TEXT NOT NULL,
 device TEXT NOT NULL
);
CREATE INDEX traffic_time ON traffic(at);
CREATE INDEX traffic_session ON traffic(session_key,at);
INSERT INTO pulse_migrations VALUES(7,unixepoch());
