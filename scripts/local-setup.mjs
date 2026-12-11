import {spawnSync} from 'node:child_process';
import {mkdirSync,readFileSync,writeFileSync,readdirSync,existsSync} from 'node:fs';
mkdirSync('.sites-runtime',{recursive:true});
if(!existsSync('.sites-runtime/execution-profile.json'))writeFileSync('.sites-runtime/execution-profile.json',JSON.stringify({executionProfile:'portable'}));
function run(args){const r=spawnSync(process.execPath,args,{stdio:'inherit'});if(r.status!==0)process.exit(r.status||1)}
run(['node_modules/vinext/dist/cli.js','build']);
const journal=JSON.parse(readFileSync('drizzle/meta/_journal.json','utf8'));
const localJournal='.sites-runtime/applied-migrations.json';
let applied=[];try{applied=JSON.parse(readFileSync(localJournal,'utf8'))}catch{}
for(const entry of journal.entries){const f=entry.tag+'.sql';if(applied.includes(f))continue;run(['./node_modules/wrangler/bin/wrangler.js','d1','execute','DB','--local','--config','dist/server/wrangler.json','--persist-to','.wrangler/state','--file','drizzle/'+f]);applied.push(f);writeFileSync(localJournal,JSON.stringify(applied))}
console.log('本地初始化完成。运行 npm run dev 后，在浏览器打开 http://localhost:5173');

