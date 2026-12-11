import {readFileSync} from 'node:fs';import {robotPackage} from './robot-format.mjs';
try{const p=robotPackage(readFileSync(process.argv[2],'utf8'));console.log(JSON.stringify({valid:true,id:p.value.id,version:p.value.version,sha256:p.sha256},null,2))}catch(e){console.error(e.message);process.exitCode=1}
