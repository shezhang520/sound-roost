CREATE TABLE channel_tasks (
 id TEXT PRIMARY KEY,
 room_id TEXT NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
 group_id TEXT NOT NULL DEFAULT '',
 title TEXT NOT NULL,
 details TEXT NOT NULL DEFAULT '',
 revision INTEGER NOT NULL DEFAULT 1,
 created INTEGER NOT NULL
);
CREATE INDEX channel_tasks_board ON channel_tasks(room_id,group_id,created DESC);
CREATE TABLE channel_task_checks (
 task_id TEXT NOT NULL REFERENCES channel_tasks(id) ON DELETE CASCADE,
 room_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 completed_at INTEGER NOT NULL,
 PRIMARY KEY(task_id,user_id)
);
CREATE INDEX channel_task_checks_member ON channel_task_checks(room_id,user_id);
