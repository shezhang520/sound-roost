ALTER TABLE channel_announcements ADD COLUMN formatting TEXT NOT NULL DEFAULT '[]';
ALTER TABLE channel_announcements ADD COLUMN write_id TEXT NOT NULL DEFAULT '';
ALTER TABLE channel_tasks ADD COLUMN announcement_id TEXT REFERENCES channel_announcements(id) ON DELETE CASCADE;
ALTER TABLE channel_tasks ADD COLUMN ordinal INTEGER NOT NULL DEFAULT 0;
CREATE INDEX channel_tasks_announcement ON channel_tasks(announcement_id,ordinal);
