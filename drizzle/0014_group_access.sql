ALTER TABLE channel_groups ADD COLUMN access_roles INTEGER NOT NULL DEFAULT 3 CHECK(access_roles BETWEEN 0 AND 3);
CREATE TABLE channel_group_access (
 group_id TEXT NOT NULL,
 user_id TEXT NOT NULL,
 state TEXT NOT NULL CHECK(state IN ('pending','approved','denied')),
 updated INTEGER NOT NULL,
 PRIMARY KEY(group_id,user_id)
);
CREATE INDEX group_access_user ON channel_group_access(user_id,group_id);
CREATE INDEX group_access_pending ON channel_group_access(group_id,state,updated);
