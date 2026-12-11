CREATE TABLE IF NOT EXISTS local_channel_ports (
 room_id TEXT PRIMARY KEY REFERENCES rooms(id) ON DELETE CASCADE,
 port INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
 external_port INTEGER NOT NULL CHECK (external_port BETWEEN 1 AND 65535)
);

CREATE INDEX IF NOT EXISTS local_channel_ports_port ON local_channel_ports(port);
CREATE INDEX IF NOT EXISTS members_room_role ON members(room_id,role);
