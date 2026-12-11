CREATE TABLE robot_library(owner TEXT NOT NULL,id TEXT NOT NULL,package TEXT NOT NULL,sha256 TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(owner,id));
CREATE TABLE room_robots(room_id TEXT NOT NULL,robot_id TEXT NOT NULL,user_id TEXT NOT NULL,peer_id TEXT NOT NULL,package TEXT NOT NULL,created INTEGER NOT NULL,PRIMARY KEY(room_id,robot_id));
