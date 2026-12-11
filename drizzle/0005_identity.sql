CREATE TABLE login_identities (public_key TEXT PRIMARY KEY NOT NULL,user_id TEXT NOT NULL,created INTEGER NOT NULL);
CREATE TABLE login_challenges (nonce TEXT PRIMARY KEY NOT NULL,public_key TEXT NOT NULL,code TEXT NOT NULL,audience TEXT NOT NULL,expires INTEGER NOT NULL);
DELETE FROM limits WHERE key LIKE 'auth:%';
