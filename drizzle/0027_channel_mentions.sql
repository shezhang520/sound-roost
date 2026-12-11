CREATE INDEX IF NOT EXISTS events_channel_mentions
 ON events(room_id,created,id)
 WHERE type='message' AND json_extract(data,'$.mentionAll')=1;
