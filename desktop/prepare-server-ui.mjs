import {build} from 'esbuild';
import {copyFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
const root=path.dirname(fileURLToPath(import.meta.url));
await build({entryPoints:[path.join(root,'admin-entry.tsx')],bundle:true,platform:'browser',format:'iife',target:'chrome120',jsx:'automatic',minify:true,define:{'process.env.NODE_ENV':JSON.stringify('production')},outfile:path.join(root,'admin-public/admin.js')});
await copyFile(path.join(root,'../app/workspace.css'),path.join(root,'admin-public/workspace.css'));
await copyFile(path.join(root,'../app/loading-ring.css'),path.join(root,'admin-public/loading-ring.css'));
