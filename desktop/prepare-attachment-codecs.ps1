param([Parameter(Mandatory)][string]$Destination,[switch]$IncludeOcr)
$ErrorActionPreference='Stop'
$taskDestination=[IO.Path]::GetFullPath((Join-Path $PSScriptRoot $Destination))
New-Item -ItemType Directory -Force $taskDestination | Out-Null
$taskCompiler=Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$taskSource=Join-Path $PSScriptRoot 'PreviewImage.cs'
$taskImageHelper=Join-Path $taskDestination 'PreviewImage.exe'
& $taskCompiler /nologo /target:exe /platform:x64 /optimize+ /r:System.Drawing.dll "/out:$taskImageHelper" $taskSource
if($LASTEXITCODE -ne 0){throw 'Image preview helper build failed'}
if($IncludeOcr){
 $taskOCR=Join-Path $taskDestination 'public/attachment-ocr'
 $taskVendor=Join-Path (Split-Path $PSScriptRoot) 'public/attachment-ocr'
 $taskFiles=@('tesseract.min.js','worker.min.js','tesseract-core-lstm.wasm.js','eng.traineddata','chi_sim.traineddata','jpn.traineddata','LICENSE','tesseract-LICENSE.md','tesseract-core-LICENSE.txt','tesseract.min.js.LICENSE.txt','worker.min.js.LICENSE.txt')
 New-Item -ItemType Directory -Force $taskOCR | Out-Null
 foreach($taskFile in $taskFiles){Copy-Item -LiteralPath (Join-Path $taskVendor $taskFile) -Destination $taskOCR -Force}
}
