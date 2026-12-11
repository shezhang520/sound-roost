CREATE TABLE channel_groups (
 id TEXT PRIMARY KEY,
 room_id TEXT NOT NULL,
 kind TEXT NOT NULL CHECK(kind IN ('voice','text','announcement')),
 name TEXT NOT NULL,
 created INTEGER NOT NULL,
 UNIQUE(room_id,kind,name COLLATE NOCASE)
);
CREATE INDEX channel_groups_room ON channel_groups(room_id,kind,created,id);
ALTER TABLE peers ADD COLUMN voice_group TEXT NOT NULL DEFAULT '';
CREATE INDEX peers_voice_group ON peers(room_id,voice_group,seen);
ALTER TABLE events ADD COLUMN group_id TEXT NOT NULL DEFAULT '';
CREATE INDEX events_group_messages ON events(room_id,group_id,id) WHERE type='message';
ALTER TABLE attachments ADD COLUMN group_id TEXT NOT NULL DEFAULT '';
CREATE INDEX attachments_group ON attachments(room_id,group_id,created);
ALTER TABLE channel_announcements ADD COLUMN group_id TEXT NOT NULL DEFAULT '';
CREATE INDEX announcements_group ON channel_announcements(room_id,group_id,created DESC,id DESC);
ALTER TABLE saved_channels ADD COLUMN membership INTEGER NOT NULL DEFAULT 0;
CREATE TABLE channel_group_reads (
 room_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 group_id TEXT NOT NULL,
 through_id INTEGER NOT NULL,
 PRIMARY KEY(room_id,user_id,group_id)
);
INSERT INTO channel_group_reads
 SELECT m.room_id,m.user_id,'',COALESCE((SELECT MAX(e.id) FROM events e WHERE e.room_id=m.room_id AND e.type='message'),0)
 FROM members m;
