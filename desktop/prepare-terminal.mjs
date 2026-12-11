import {build} from 'esbuild';
import {copyFile,readFile,writeFile} from 'node:fs/promises';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const [stage,brand] = process.argv.slice(2);
if(!stage||!['同频','声栖'].includes(brand))throw Error('Missing Windows terminal build arguments');

await Promise.all([
 build({entryPoints:[path.join(here,'windows-server.mjs')],bundle:true,platform:'node',format:'cjs',target:'node24',
  external:['bufferutil','utf-8-validate','playwright-core'],outfile:path.join(stage,'windows-server.cjs')}),
 build({entryPoints:[path.join(here,'terminal-entry.tsx')],bundle:true,platform:'browser',format:'iife',target:'chrome120',
  jsx:'automatic',minify:true,define:{'process.env.NODE_ENV':'"production"'},outfile:path.join(stage,'terminal.js')}),
 copyFile(path.join(here,'terminal.css'),path.join(stage,'terminal.css')),
 copyFile(path.join(here,'../linux/public/linux.css'),path.join(stage,'linux.css'))
]);
const html=(await readFile(path.join(here,'admin-public/index.html'),'utf8'))
 .replace('<html ','<html data-terminal-panel ')
 .replace(/<title>[^<]*<\/title>/,`<title>${brand} · Windows 命令行服务器</title>`)
 .replace('</head>','<link rel="stylesheet" href="/linux.css"><link rel="stylesheet" href="/terminal.css"></head>')
 .replace('src="/admin.js"','src="/terminal.js"');
await writeFile(path.join(stage,'terminal.html'),html);
