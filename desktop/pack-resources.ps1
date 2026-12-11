param([string]$Root,[string]$ArchivePath)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.IO.Compression
Add-Type -AssemblyName System.IO.Compression.FileSystem
$taskResourceRoot=(Resolve-Path -LiteralPath $Root).Path
$taskArchivePath=[IO.Path]::GetFullPath((Join-Path $pwd $ArchivePath))
$taskStream=[IO.File]::Open($taskArchivePath,[IO.FileMode]::Create)
$taskArchive=New-Object IO.Compression.ZipArchive($taskStream,[IO.Compression.ZipArchiveMode]::Create)
try {
 foreach($taskFile in Get-ChildItem -LiteralPath $taskResourceRoot -Recurse -File){
  $taskRelative=$taskFile.FullName.Substring($taskResourceRoot.Length+1).Replace('\','/')
  if($taskRelative -match '^music-center/' -or $taskRelative -match '^public/(?:music-center\.tprobot$|bundled-plugins\.json$|.*diagnostic)' -or $taskRelative -match '^[^/]*[Dd]iagnostic[^/]*\.exe$'){continue}
  [IO.Compression.ZipFileExtensions]::CreateEntryFromFile($taskArchive,$taskFile.FullName,$taskRelative,[IO.Compression.CompressionLevel]::Optimal) | Out-Null
 }
} finally {$taskArchive.Dispose();$taskStream.Dispose()}
