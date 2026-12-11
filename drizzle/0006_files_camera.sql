ALTER TABLE peers ADD COLUMN camera INTEGER NOT NULL DEFAULT 0;
CREATE TABLE channel_storage (ordinal INTEGER PRIMARY KEY AUTOINCREMENT,room_id TEXT UNIQUE NOT NULL,folder TEXT NOT NULL DEFAULT '');
CREATE TABLE attachments (id TEXT PRIMARY KEY NOT NULL,room_id TEXT NOT NULL,user_id TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,sha256 TEXT NOT NULL,relative_path TEXT NOT NULL,created INTEGER NOT NULL,expires INTEGER,permanent INTEGER NOT NULL DEFAULT 0,deleted INTEGER NOT NULL DEFAULT 0,event_id INTEGER);
CREATE INDEX attachments_room_created ON attachments(room_id,created);
CREATE INDEX attachments_expiry ON attachments(permanent,deleted,expires);
