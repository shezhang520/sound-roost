DELETE FROM peers WHERE rowid NOT IN (SELECT MAX(rowid) FROM peers GROUP BY user_id);
CREATE UNIQUE INDEX peers_one_user ON peers(user_id);
ALTER TABLE peers ADD COLUMN latency INTEGER;
CREATE TABLE room_blocks (room_id TEXT NOT NULL,user_id TEXT NOT NULL,expires INTEGER NOT NULL,PRIMARY KEY(room_id,user_id));
