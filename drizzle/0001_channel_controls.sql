ALTER TABLE rooms ADD COLUMN status TEXT NOT NULL DEFAULT 'active';
--> statement-breakpoint
ALTER TABLE rooms ADD COLUMN network_mode TEXT NOT NULL DEFAULT 'portmap';
--> statement-breakpoint
ALTER TABLE peers ADD COLUMN music INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE peers ADD COLUMN music_source TEXT NOT NULL DEFAULT '';
