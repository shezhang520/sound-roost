CREATE TABLE robot_connector_routes (
 owner TEXT NOT NULL,
 channel_id TEXT NOT NULL,
 room_id TEXT NOT NULL,
 robot_id TEXT NOT NULL,
 wire_room TEXT NOT NULL,
 PRIMARY KEY (room_id,robot_id),
 UNIQUE (owner,robot_id,wire_room)
);

CREATE TRIGGER clear_robot_routes_on_room_delete AFTER DELETE ON rooms
BEGIN
 DELETE FROM robot_connector_routes WHERE channel_id=OLD.id;
END;

CREATE TRIGGER clear_robot_routes_on_group_delete AFTER DELETE ON channel_groups
BEGIN
 DELETE FROM robot_connector_routes WHERE channel_id=OLD.room_id AND room_id=OLD.id;
END;
