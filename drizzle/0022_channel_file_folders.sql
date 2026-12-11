CREATE TABLE channel_file_folders (
 id TEXT PRIMARY KEY NOT NULL,
 room_id TEXT NOT NULL,
 group_id TEXT NOT NULL DEFAULT '',
 parent_id TEXT NOT NULL DEFAULT '',
 name TEXT COLLATE NOCASE NOT NULL,
 user_id TEXT NOT NULL,
 created INTEGER NOT NULL,
 UNIQUE(room_id,group_id,parent_id,name)
);

ALTER TABLE attachments ADD COLUMN folder_id TEXT NOT NULL DEFAULT '';
CREATE INDEX attachments_folder_created ON attachments(room_id,group_id,folder_id,created DESC,id DESC) WHERE deleted=0;

CREATE TRIGGER clear_file_folders_on_room_delete AFTER DELETE ON rooms
BEGIN
 DELETE FROM channel_file_folders WHERE room_id=OLD.id;
END;

CREATE TRIGGER clear_file_folders_on_group_delete AFTER DELETE ON channel_groups
BEGIN
 DELETE FROM channel_file_folders WHERE room_id=OLD.room_id AND group_id=OLD.id;
END;
