$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
node node_modules/esbuild/bin/esbuild public/robot-page-entry.mjs --bundle --platform=browser --format=iife --target=chrome120 --outfile=redist/public/robot-page.js
if($LASTEXITCODE -ne 0){throw 'Robot page build failed'}
$taskCompiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
& $taskCompiler /nologo /target:winexe /platform:x64 /optimize+ /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:redist/Microsoft.Web.WebView2.Core.dll /r:redist/Microsoft.Web.WebView2.WinForms.dll /win32manifest:ChatWindow.manifest /out:redist/RobotWindow.exe RobotWindow.cs
if($LASTEXITCODE -ne 0){throw 'Robot native window build failed'}
Copy-Item ChatWindow.exe.config redist/RobotWindow.exe.config -Force

Copy-Item public/robot-plugin-frame.html redist/public/ -Force

node node_modules/esbuild/bin/esbuild public/music-encoder-entry.mjs --bundle --platform=browser --format=iife --target=chrome120 --outfile=public/music-encoder-worker.js
if($LASTEXITCODE -ne 0){throw 'Music encoder build failed'}
Copy-Item public/music-encoder-worker.js,public/robot-audio-player.js redist/public/ -Force
Copy-Item ../public/music-receiver-worker.js,../public/music-receiver-player.js redist/public/ -Force

Copy-Item public/plugin-window.js,public/plugin-window.css redist/public/ -Force

Copy-Item ../LICENSE redist/public/license.txt -Force
