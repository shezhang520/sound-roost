param([string]$Version = '2.0.8',[string]$OutputPath = '',[switch]$IncludeTerminal)
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
New-Item -ItemType Directory -Force redist/licenses | Out-Null
Copy-Item licenses/*.txt redist/licenses/ -Force
Copy-Item ../THIRD_PARTY_NOTICES.md redist/licenses/ -Force
& ./prepare-language.ps1
node prepare-server-ui.mjs
if($LASTEXITCODE -ne 0){throw 'Server interface build failed'}
if($Version -notmatch '^\d+\.\d+\.\d+$'){throw 'Version must be major.minor.patch'}
if($Version -ne (Get-Content ../package.json -Raw | ConvertFrom-Json).version){throw 'Version must match package.json'}
if(-not $OutputPath){$OutputPath='..\..\outputs\GitHub\'+$Version+'\声栖-'+$Version+'-Windows服务器.exe'}
if(-not (Test-Path node_modules/esbuild)){npm install; if($LASTEXITCODE -ne 0){throw 'Dependency installation failed'}}
New-Item -ItemType Directory -Force server-redist/public,server-redist/drizzle,server-redist/licenses | Out-Null
$taskCompiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $taskCompiler /nologo /target:exe /platform:x64 /optimize+ /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Device.dll /r:Microsoft.CSharp.dll /out:server-redist/NativeShell.exe NativeShell.cs NativeLanguage.generated.cs
if($LASTEXITCODE -ne 0){throw 'Native helper build failed'}
& ./prepare-window.ps1
& ./prepare-attachment-codecs.ps1 -Destination server-redist
& ./prepare-robots.ps1
Copy-Item extension-publishers.json server-redist/ -Force
Copy-Item redist/ServerWindow.exe,redist/ServerWindow.exe.config,redist/RobotWindow.exe,redist/RobotWindow.exe.config,redist/Microsoft.Web.WebView2.Core.dll,redist/Microsoft.Web.WebView2.WinForms.dll,redist/WebView2Loader.dll server-redist/ -Force
Copy-Item redist/public/robot-plugin-frame.html,redist/public/plugin-window.js,redist/public/plugin-window.css,redist/public/license.txt server-redist/public/ -Force
Copy-Item redist/public/robot-page.js,redist/public/music-encoder-worker.js,redist/public/robot-audio-player.js,redist/public/music-receiver-worker.js,redist/public/music-receiver-player.js server-redist/public/ -Force
Copy-Item ../public/audio-capture.js server-redist/public/ -Force
& $taskCompiler /nologo /target:exe /platform:x64 /optimize+ /r:System.Security.dll /out:server-redist/AccountVault.exe AccountVault.cs
if($LASTEXITCODE -ne 0){throw 'Account vault build failed'}
Copy-Item admin-public/* server-redist/public/ -Force
Copy-Item ROBOT-STANDARD.md,ROBOT-STANDARD.en.md,ROBOT-STANDARD.ja.md,robot-example.tprobot,robot-code-example.tprobot server-redist/ -Force
Copy-Item ../drizzle/*.sql server-redist/drizzle/ -Force
Copy-Item redist/licenses/* server-redist/licenses/ -Recurse -Force
& ./prepare-node.ps1 -Destination server-redist/node.exe
node node_modules/esbuild/bin/esbuild dedicated-entry.mjs --bundle --platform=node --format=cjs --target=node24 --external:bufferutil --external:utf-8-validate --external:playwright-core --outfile=server-redist/server.cjs
if($LASTEXITCODE -ne 0){throw 'Server build failed'}
[IO.File]::WriteAllText((Join-Path $pwd 'server-redist/app-version.json'),('{"version":"'+$Version+'"}'),[Text.UTF8Encoding]::new($false))
node write-runtime-integrity.mjs server-redist runtime-integrity.json
if($LASTEXITCODE -ne 0){throw 'Runtime integrity manifest failed'}
& ./pack-resources.ps1 -Root server-redist -ArchivePath server-payload.zip
$payloadHash=(Get-FileHash server-payload.zip -Algorithm SHA256).Hash
$source=(Get-Content ServerLauncher.cs -Raw -Encoding UTF8).Replace('PAYLOAD_HASH',$payloadHash).Replace('0.7.0',$Version)
Set-Content ServerLauncher.generated.cs $source -Encoding utf8
$finalPath=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot $OutputPath))
[IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($finalPath)) | Out-Null
$taskCompiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $taskCompiler /nologo /target:winexe /platform:x64 /optimize+ /win32manifest:ChatWindow.manifest /win32icon:icon.ico /resource:runtime-integrity.json,Tongpin.Integrity /resource:server-payload.zip,Tongpin.Payload /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Web.Extensions.dll "/out:$finalPath" ServerLauncher.generated.cs NativeLanguage.generated.cs StartupAnimation.cs WindowsEnvironment.cs StartupRepair.cs
if($LASTEXITCODE -ne 0){throw 'EXE compilation failed'}
Write-Host "Built: $finalPath"
if($IncludeTerminal){
 python package-terminal-server.py $Version '声栖' ([IO.Path]::GetDirectoryName($finalPath))
 if($LASTEXITCODE -ne 0){throw 'Windows command-line package build failed'}
}
} finally { Pop-Location }
