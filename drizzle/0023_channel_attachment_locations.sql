CREATE TABLE channel_attachment_locations (
 id TEXT PRIMARY KEY NOT NULL,
 room_id TEXT NOT NULL,
 base TEXT NOT NULL,
 UNIQUE(room_id,base)
);

ALTER TABLE channel_storage ADD COLUMN upload_location TEXT NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN location_id TEXT NOT NULL DEFAULT '';
