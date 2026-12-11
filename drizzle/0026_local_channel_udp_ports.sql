ALTER TABLE local_channel_ports ADD COLUMN udp_port INTEGER CHECK (udp_port BETWEEN 1 AND 65535);
ALTER TABLE local_channel_ports ADD COLUMN external_udp_port INTEGER CHECK (external_udp_port BETWEEN 1 AND 65535);
