CREATE TABLE channel_announcements (
 room_id TEXT PRIMARY KEY,
 revision INTEGER NOT NULL DEFAULT 0,
 title TEXT NOT NULL DEFAULT '',
 content TEXT NOT NULL DEFAULT '',
 author TEXT NOT NULL,
 published INTEGER NOT NULL
);
CREATE TABLE announcement_reads (
 room_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 revision INTEGER NOT NULL,
 PRIMARY KEY(room_id,user_id)
);
