ALTER TABLE channel_groups ADD COLUMN allow_requests INTEGER NOT NULL DEFAULT 0 CHECK(allow_requests IN (0,1));
