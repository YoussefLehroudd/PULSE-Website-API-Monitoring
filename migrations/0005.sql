CREATE TABLE notification_channels (
 channel TEXT PRIMARY KEY CHECK(channel IN ('email','telegram')),
 enabled INTEGER NOT NULL DEFAULT 0 CHECK(enabled IN (0,1)),
 cipher TEXT,
 revision INTEGER NOT NULL DEFAULT 0
);
INSERT INTO notification_channels(channel) VALUES('email'),('telegram');
CREATE TABLE notification_deliveries (
 id TEXT PRIMARY KEY,
 event_id INTEGER,
 channel TEXT NOT NULL REFERENCES notification_channels(channel),
 revision INTEGER NOT NULL,
 message TEXT NOT NULL,
 created INTEGER NOT NULL,
 due INTEGER NOT NULL,
 attempts INTEGER NOT NULL DEFAULT 0,
 status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','sent','failed','cancelled')),
 lease TEXT,
 error TEXT,
 finished INTEGER,
 UNIQUE(event_id,channel)
);
CREATE INDEX notification_delivery_due ON notification_deliveries(status,due);
CREATE INDEX notification_delivery_recent ON notification_deliveries(created DESC);
INSERT INTO pulse_migrations VALUES(5,unixepoch());
