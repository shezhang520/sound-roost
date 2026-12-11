ALTER TABLE channel_groups ADD COLUMN watch TEXT;
UPDATE channel_groups AS voice
 SET name=substr(name,1,27)||' · '||substr(id,1,8)
 WHERE kind='voice' AND EXISTS(SELECT 1 FROM channel_groups AS text
  WHERE text.room_id=voice.room_id AND text.kind='text' AND text.name=voice.name COLLATE NOCASE);
UPDATE channel_groups SET kind='text' WHERE kind='voice';
CREATE TABLE IF NOT EXISTS robot_policies(room_id TEXT NOT NULL,robot_id TEXT NOT NULL,settings TEXT NOT NULL,PRIMARY KEY(room_id,robot_id));
ALTER TABLE robot_policies RENAME TO old_robot_policies;
CREATE TABLE robot_policies(room_id TEXT NOT NULL,robot_id TEXT NOT NULL,settings TEXT NOT NULL,PRIMARY KEY(room_id,robot_id));
INSERT INTO robot_policies SELECT room_id,robot_id,settings FROM old_robot_policies;
DROP TABLE old_robot_policies;
CREATE TABLE IF NOT EXISTS server_robot_bindings(room_id TEXT NOT NULL,robot_id TEXT NOT NULL,enabled INTEGER NOT NULL DEFAULT 1,created INTEGER NOT NULL,PRIMARY KEY(room_id,robot_id));
