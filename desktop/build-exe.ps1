param([string]$Version = '2.0.8',[string]$OutputPath = '')
$ErrorActionPreference='Stop'
Push-Location $PSScriptRoot
try {
New-Item -ItemType Directory -Force redist/licenses | Out-Null
Copy-Item licenses/*.txt redist/licenses/ -Force
Copy-Item licenses/calendar redist/licenses/ -Recurse -Force
Copy-Item ../THIRD_PARTY_NOTICES.md redist/licenses/ -Force
$legacyOnlineConfig=Join-Path $PSScriptRoot 'redist/tongpin-online.json'
if(Test-Path -LiteralPath $legacyOnlineConfig){Remove-Item -LiteralPath $legacyOnlineConfig -Force}
& ./prepare-language.ps1
if($Version -notmatch '^\d+\.\d+\.\d+$'){throw 'Version must be major.minor.patch'}
if($Version -ne (Get-Content ../package.json -Raw | ConvertFrom-Json).version){throw 'Version must match package.json'}
if(-not $OutputPath){$OutputPath='..\..\outputs\GitHub\'+$Version+'\声栖-'+$Version+'-客户端.exe'}
& ./prepare-window.ps1
& ./prepare-robots.ps1
& ./prepare-attachment-codecs.ps1 -Destination redist -IncludeOcr
Copy-Item extension-publishers.json redist/ -Force
Copy-Item weather-cities.tsv redist/ -Force
node node_modules/esbuild/bin/esbuild public/capture-tab-entry.mjs --bundle --platform=browser --format=iife --target=chrome120 --outfile=public/capture-tab.js
if($LASTEXITCODE -ne 0){throw 'Tab capture page build failed'}
New-Item -ItemType Directory -Force redist/public | Out-Null
Copy-Item public/capture-tab.html,public/capture-tab.js,public/attachment-window.html redist/public/ -Force
node node_modules/esbuild/bin/esbuild ../app/attachment-window-entry.tsx --bundle --platform=browser --format=iife --jsx=automatic --target=chrome120 --minify --outfile=redist/public/attachment-window.js
if($LASTEXITCODE -ne 0){throw 'Attachment viewer build failed'}
New-Item -ItemType Directory -Force redist/public,redist/drizzle,redist/licenses | Out-Null
if(-not (Test-Path node_modules/esbuild)){npm install; if($LASTEXITCODE -ne 0){throw 'Dependency installation failed'}}
$taskCompiler=Join-Path $env:WINDIR 'Microsoft.NET\Framework64\v4.0.30319\csc.exe'
& $taskCompiler /nologo /target:exe /platform:x64 /optimize+ /r:System.Web.Extensions.dll /r:System.Drawing.dll /out:redist\ProcessAudio.exe ProcessAudio.cs DesktopAudio.cs
if($LASTEXITCODE -ne 0){throw 'Application audio helper build failed'}
& $taskCompiler /nologo /target:exe /platform:x64 /optimize+ /r:System.Security.dll /out:redist/AccountVault.exe AccountVault.cs
if($LASTEXITCODE -ne 0){throw 'Session protection component build failed'}
& $taskCompiler /nologo /target:exe /platform:x64 /optimize+ /r:System.Windows.Forms.dll /r:System.Web.Extensions.dll /r:System.Device.dll /r:Microsoft.CSharp.dll /out:redist/NativeShell.exe NativeShell.cs NativeLanguage.generated.cs
if($LASTEXITCODE -ne 0){throw 'Native helper build failed'}
& $taskCompiler /nologo /target:winexe /platform:x64 /optimize+ /win32manifest:ChatWindow.manifest /win32icon:icon.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /out:redist/Uninstall.exe UninstallClient.cs
if($LASTEXITCODE -ne 0){throw 'Client uninstaller build failed'}
Copy-Item redist/ProcessAudio.exe ProcessAudio.exe -Force
Copy-Item redist/AccountVault.exe AccountVault.exe -Force
Copy-Item redist/NativeShell.exe NativeShell.exe -Force
Copy-Item ROBOT-STANDARD.md,ROBOT-STANDARD.en.md,ROBOT-STANDARD.ja.md,robot-example.tprobot,robot-code-example.tprobot redist/ -Force
Copy-Item ../drizzle/*.sql redist/drizzle/ -Force
node node_modules/esbuild/bin/esbuild local-holidays.mjs --bundle --platform=node --format=cjs --target=node24 --minify --outfile=redist/calendar.cjs
if($LASTEXITCODE -ne 0){throw 'Local holiday calendar build failed'}
node node_modules/esbuild/bin/esbuild host-launcher.mjs --bundle --platform=node --format=cjs --target=node24 --external:bufferutil --external:utf-8-validate --external:playwright-core --outfile=redist/host.cjs
if($LASTEXITCODE -ne 0){throw 'Service build failed'}
node -e "require('node:fs').cpSync('node_modules/playwright-core','redist/node_modules/playwright-core',{recursive:true,filter:path=>!path.includes('.local-browsers')})"
if($LASTEXITCODE -ne 0){throw 'Browser discovery runtime copy failed'}
& ./prepare-node.ps1 -Destination redist/node.exe
[IO.File]::WriteAllText((Join-Path $pwd 'redist/app-version.json'),('{"version":"'+$Version+'"}'),[Text.UTF8Encoding]::new($false))
node write-runtime-integrity.mjs redist runtime-integrity.json
if($LASTEXITCODE -ne 0){throw 'Runtime integrity manifest failed'}
& ./pack-resources.ps1 -Root redist -ArchivePath payload.zip
$payloadHash=(Get-FileHash payload.zip -Algorithm SHA256).Hash
$source=(Get-Content Launcher.cs -Raw -Encoding UTF8).Replace('PAYLOAD_HASH',$payloadHash).Replace('0.7.0',$Version)
Set-Content Launcher.generated.cs $source -Encoding utf8
$finalPath=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot $OutputPath)); [IO.Directory]::CreateDirectory([IO.Path]::GetDirectoryName($finalPath)) | Out-Null
& $taskCompiler /nologo /target:winexe /platform:x64 /optimize+ /win32manifest:ChatWindow.manifest /win32icon:icon.ico /resource:runtime-integrity.json,Tongpin.Integrity /resource:payload.zip,Tongpin.Payload /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.IO.Compression.dll /r:System.IO.Compression.FileSystem.dll /r:System.Web.Extensions.dll "/out:$finalPath" Launcher.generated.cs AttachmentTaskbar.cs NativeLanguage.generated.cs StartupAnimation.cs WindowsEnvironment.cs StartupRepair.cs
if($LASTEXITCODE -ne 0){throw 'EXE compilation failed'}
Copy-Item -LiteralPath redist/Uninstall.exe -Destination (Join-Path ([IO.Path]::GetDirectoryName($finalPath)) 'Uninstall.exe') -Force
Write-Host "Built: $finalPath"
} finally { Pop-Location }


