ALTER TABLE attachments ADD COLUMN draft_id TEXT NOT NULL DEFAULT '';
ALTER TABLE events ADD COLUMN image_draft TEXT NOT NULL DEFAULT '';
CREATE UNIQUE INDEX events_image_draft ON events(room_id,user_id,group_id,image_draft) WHERE image_draft<>'';
