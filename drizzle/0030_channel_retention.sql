ALTER TABLE channel_storage ADD COLUMN retention TEXT NOT NULL DEFAULT 'server';
ALTER TABLE channel_storage ADD COLUMN file_quota INTEGER NOT NULL DEFAULT 0;
ALTER TABLE channel_storage ADD COLUMN file_origin TEXT NOT NULL DEFAULT '';
ALTER TABLE attachments ADD COLUMN source_on_sender INTEGER NOT NULL DEFAULT 0;
ALTER TABLE attachments ADD COLUMN source_thumb BLOB;
ALTER TABLE attachments ADD COLUMN relay_until INTEGER NOT NULL DEFAULT 0;
ALTER TABLE events ADD COLUMN relay_until INTEGER NOT NULL DEFAULT 0;
CREATE INDEX attachments_same_bytes ON attachments(room_id,location_id,sha256,size);
CREATE INDEX events_relay_expiry ON events(relay_until) WHERE relay_until>0;

CREATE TRIGGER events_channel_relay AFTER INSERT ON events
WHEN (NEW.type='message' AND (SELECT retention FROM channel_storage WHERE room_id=NEW.room_id)='local'
 AND NOT (
  COALESCE(json_extract(NEW.data,'$.attachments[0].name'),'') GLOB 'tongpin-room-profile-v1-*.json'
  AND EXISTS(SELECT 1 FROM attachments a WHERE a.id=json_extract(NEW.data,'$.attachments[0].id') AND a.relay_until=0)
  AND COALESCE(json_array_length(NEW.data,'$.attachments'),0)=1
  AND COALESCE(json_extract(NEW.data,'$.text'),'')=''
 ))
 OR (NEW.type='message-update' AND EXISTS(SELECT 1 FROM events original
     WHERE original.id=json_extract(NEW.data,'$.id') AND original.room_id=NEW.room_id AND original.relay_until>0))
 OR (NEW.type='file-update' AND EXISTS(SELECT 1 FROM attachments original
     WHERE original.id=json_extract(NEW.data,'$.id') AND original.room_id=NEW.room_id AND original.relay_until>0))
BEGIN
 UPDATE events SET relay_until=NEW.created+3600000 WHERE id=NEW.id;
END;
