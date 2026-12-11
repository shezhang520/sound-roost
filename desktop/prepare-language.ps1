$ErrorActionPreference='Stop'
node prepare-language.mjs
if($LASTEXITCODE -ne 0){throw 'Native translation generation failed'}
node node_modules/esbuild/bin/esbuild public/language-admin-entry.mjs --bundle --platform=browser --format=iife --target=chrome120 --outfile=admin-public/language-admin.js
if($LASTEXITCODE -ne 0){throw 'Server language bundle failed'}
