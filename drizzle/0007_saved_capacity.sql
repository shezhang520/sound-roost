ALTER TABLE rooms ADD COLUMN max_members INTEGER NOT NULL DEFAULT 6;
ALTER TABLE attachments ADD COLUMN removed_reason TEXT;
CREATE TABLE saved_channels (id TEXT PRIMARY KEY,user_id TEXT NOT NULL,server_fp TEXT NOT NULL,room_code TEXT NOT NULL,invite TEXT NOT NULL,room_name TEXT NOT NULL,note TEXT NOT NULL DEFAULT '',created INTEGER NOT NULL,updated INTEGER NOT NULL,last_state TEXT NOT NULL DEFAULT 'unknown',UNIQUE(user_id,server_fp,room_code));
CREATE INDEX saved_channels_user ON saved_channels(user_id,created);
