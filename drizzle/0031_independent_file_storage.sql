ALTER TABLE channel_storage ADD COLUMN upload_kbps INTEGER NOT NULL DEFAULT 512;
ALTER TABLE channel_storage ADD COLUMN archive_id TEXT NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN archive_id TEXT NOT NULL DEFAULT '';
CREATE TABLE channel_archive_keys (room_id TEXT PRIMARY KEY,secret TEXT NOT NULL);
CREATE TABLE channel_archive_targets (id TEXT PRIMARY KEY,room_id TEXT NOT NULL,config TEXT NOT NULL);
CREATE TABLE channel_archive_objects (room_id TEXT NOT NULL,id TEXT NOT NULL,name TEXT NOT NULL,mime TEXT NOT NULL,size INTEGER NOT NULL,
 sha256 TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(room_id,id));
CREATE INDEX channel_archive_expiry ON channel_archive_objects(expires);
