param()
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$taskSdkVersion='1.0.4314.35'
$taskSdkArchive=Join-Path $pwd 'webview-sdk/sdk.zip'
$taskSdkFolder=Join-Path $pwd ('webview-sdk/'+$taskSdkVersion)
New-Item -ItemType Directory -Force webview-sdk,redist | Out-Null
if(-not (Test-Path -LiteralPath $taskSdkArchive)){Invoke-WebRequest -Uri ('https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/'+$taskSdkVersion+'/microsoft.web.webview2.'+$taskSdkVersion+'.nupkg') -OutFile $taskSdkArchive -UseBasicParsing}
if((Get-FileHash -LiteralPath $taskSdkArchive -Algorithm SHA256).Hash -ne '90778DEB1B77E36292828B4B5833C9255C27533F40E0DDD55891AE718944EDC4'){throw 'Microsoft WebView2 SDK hash mismatch'}
if(-not (Test-Path -LiteralPath $taskSdkFolder)){Expand-Archive -LiteralPath $taskSdkArchive -DestinationPath $taskSdkFolder}
Copy-Item ($taskSdkFolder+'/lib/net462/Microsoft.Web.WebView2.Core.dll') redist/ -Force
Copy-Item ($taskSdkFolder+'/lib/net462/Microsoft.Web.WebView2.WinForms.dll') redist/ -Force
Copy-Item ($taskSdkFolder+'/runtimes/win-x64/native/WebView2Loader.dll') redist/ -Force
New-Item -ItemType Directory -Force redist/licenses | Out-Null
Copy-Item ($taskSdkFolder+'/LICENSE.txt') redist/licenses/Microsoft-WebView2-LICENSE.txt -Force
Copy-Item ($taskSdkFolder+'/NOTICE.txt') redist/licenses/Microsoft-WebView2-NOTICE.txt -Force
Copy-Item ChatWindow.exe.config redist/ChatWindow.exe.config -Force
$taskCompiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$desktopWinMetadata=Join-Path $env:WINDIR 'System32/WinMetadata'
$desktopWinReferences=@('/r:System.Runtime.dll','/r:System.Runtime.WindowsRuntime.dll')
$desktopWinReferences+=@('Foundation','Graphics','Storage') | ForEach-Object { '/r:'+(Join-Path $desktopWinMetadata ('Windows.'+$_+'.winmd')) }
& $taskCompiler /nologo /target:winexe /platform:x64 /optimize+ /unsafe /win32icon:icon.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:redist/Microsoft.Web.WebView2.Core.dll /r:redist/Microsoft.Web.WebView2.WinForms.dll @desktopWinReferences /win32manifest:ChatWindow.manifest /out:redist/ChatWindow.exe ChatWindow.cs DesktopChrome.cs DesktopScreenCapture.cs DesktopScreenFrames.cs ChatAttachmentWindow.cs AttachmentViewerWindow.cs AttachmentTaskbar.cs CompanionWindow.cs DesktopActivity.cs SteamActivity.cs NativeLanguage.generated.cs
if($LASTEXITCODE -ne 0){throw 'Client window build failed'}
& $taskCompiler /nologo /define:TONGPIN_SERVER /target:winexe /platform:x64 /optimize+ /win32icon:icon.ico /r:System.Windows.Forms.dll /r:System.Drawing.dll /r:System.Web.Extensions.dll /r:redist/Microsoft.Web.WebView2.Core.dll /r:redist/Microsoft.Web.WebView2.WinForms.dll /win32manifest:ChatWindow.manifest /out:redist/ServerWindow.exe ChatWindow.cs NativeLanguage.generated.cs
if($LASTEXITCODE -ne 0){throw 'Server window build failed'}
Copy-Item ChatWindow.exe.config redist/ServerWindow.exe.config -Force

Copy-Item ../LICENSE redist/licenses/Tongpin-GPL-3.0.txt -Force

