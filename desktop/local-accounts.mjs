export const offlineAccountId=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;
const offlineProfile="length(u.id)=36 AND length(u.hash)=64 AND u.email NOT LIKE '%@robot.invalid' AND u.email NOT LIKE '%@identity.invalid' AND u.email NOT LIKE '%@identity.tongpin.invalid'";
export const verifiedOfflineProfile=offlineProfile+' AND EXISTS (SELECT 1 FROM desktop_local_accounts a WHERE a.user_id=u.id)';

export function prepareLocalAccounts(service){
 if(service.desktopAccountInsert)return service.desktopAccountInsert;
 const db=service.db;
 db.exec('CREATE TABLE IF NOT EXISTS desktop_local_accounts(user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE)');
 const collect=where=>db.prepare('INSERT OR IGNORE INTO desktop_local_accounts(user_id) SELECT u.id FROM users u WHERE '+offlineProfile+' AND '+where);
 // Recover profiles only from data written by an authenticated local desktop.
 collect('EXISTS (SELECT 1 FROM saved_channels s WHERE s.user_id=u.id)').run();
 if(db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='local_channel_audio'").get()){
  collect('EXISTS (SELECT 1 FROM local_channel_audio a WHERE a.user_id=u.id)').run();
 }
 const insert=collect('u.id=?');
 for(const key of Object.keys(service.identities.keys))if(offlineAccountId.test(key))insert.run(key);
 service.desktopAccountInsert=insert;
 return insert;
}

export function rememberLocalAccount(service,id){
 if(!service.dedicated&&offlineAccountId.test(id||''))prepareLocalAccounts(service).run(id);
}
