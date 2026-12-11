// Short-lived, memory-only replay of completed video byte ranges. Keys include
// the private session ticket. Cookies, full movies and disk files are not cached.
export class WatchRangeCache {
 constructor({limit=8*1024*1024,entryLimit=2*1024*1024,ttl=60000}={}){this.limit=limit;this.entryLimit=entryLimit;this.ttl=ttl;this.bytes=0;this.entries=new Map()}
 get(key){const row=this.entries.get(key);if(!row)return null;if(Date.now()-row.at>this.ttl){this.remove(key);return null}this.entries.delete(key);this.entries.set(key,row);return row}
 remove(key){const row=this.entries.get(key);if(row){this.bytes-=row.body.length;this.entries.delete(key)}}
 put(key,body,headers){if(!body.length||body.length>this.entryLimit)return;this.remove(key);while(this.entries.size&&(this.bytes+body.length>this.limit||this.entries.size>=64))this.remove(this.entries.keys().next().value);if(body.length>this.limit)return;this.entries.set(key,{body,headers,at:Date.now()});this.bytes+=body.length}
 drop(ticket){for(const key of this.entries.keys())if(key.startsWith(ticket+':'))this.remove(key)}
 clear(){this.entries.clear();this.bytes=0}
}
