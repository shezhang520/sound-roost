ALTER TABLE peers ADD COLUMN move_supported INTEGER NOT NULL DEFAULT 0;
ALTER TABLE peers ADD COLUMN temporary_group INTEGER NOT NULL DEFAULT 0;

CREATE TABLE channel_peer_moves (
 peer_id TEXT PRIMARY KEY,
 id TEXT NOT NULL,
 group_id TEXT NOT NULL,
 actor TEXT NOT NULL,
 expires INTEGER NOT NULL
);

CREATE TRIGGER clear_move_on_peer_leave AFTER DELETE ON peers
BEGIN
 DELETE FROM channel_peer_moves WHERE peer_id=OLD.id;
END;

CREATE TRIGGER clear_move_on_peer_replacement AFTER UPDATE OF id,room_id,voice_group ON peers
WHEN OLD.id<>NEW.id OR OLD.room_id<>NEW.room_id OR OLD.voice_group<>NEW.voice_group
BEGIN
 DELETE FROM channel_peer_moves WHERE peer_id=OLD.id;
END;
