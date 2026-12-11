CREATE TABLE plugin_update_ignores (
 owner TEXT NOT NULL,
 source TEXT NOT NULL,
 plugin TEXT NOT NULL,
 sha256 TEXT NOT NULL,
 PRIMARY KEY(owner,source,plugin)
);
