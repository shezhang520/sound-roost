ALTER TABLE channel_announcements RENAME TO channel_announcements_legacy;
ALTER TABLE announcement_reads RENAME TO announcement_reads_legacy;
CREATE TABLE channel_announcements (
 id TEXT PRIMARY KEY,
 room_id TEXT NOT NULL,
 revision INTEGER NOT NULL DEFAULT 1,
 title TEXT NOT NULL DEFAULT '',
 content TEXT NOT NULL DEFAULT '',
 author TEXT NOT NULL,
 published INTEGER NOT NULL,
 created INTEGER NOT NULL,
 editor TEXT NOT NULL
);
CREATE INDEX announcements_room_created ON channel_announcements(room_id,created DESC,id DESC);
CREATE TABLE announcement_reads (
 announcement_id TEXT NOT NULL,
 room_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 revision INTEGER NOT NULL,
 read_at INTEGER NOT NULL DEFAULT 0,
 PRIMARY KEY(announcement_id,user_id)
);
CREATE INDEX announcement_reads_room ON announcement_reads(room_id);
INSERT INTO channel_announcements(id,room_id,revision,title,content,author,published,created,editor)
 SELECT 'legacy:'||room_id,room_id,revision,title,content,author,published,published,author
 FROM channel_announcements_legacy WHERE content<>'';
INSERT INTO announcement_reads(announcement_id,room_id,user_id,revision)
 SELECT a.id,r.room_id,r.user_id,r.revision FROM announcement_reads_legacy r
 JOIN channel_announcements a ON a.room_id=r.room_id;
DROP TABLE announcement_reads_legacy;
DROP TABLE channel_announcements_legacy;
