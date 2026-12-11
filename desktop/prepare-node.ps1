param([Parameter(Mandatory = $true)][string]$Destination)
$ErrorActionPreference = 'Stop'
$nodeVersion = '24.22.1'
$nodeSha256 = 'd702daa815eabbff763c7d3808e235cf031cf2ca70211b56847bc72f51e240e5'
$cache = Join-Path $PSScriptRoot 'bin-cache'
$binary = Join-Path $cache "node-v$nodeVersion-win-x64.exe"
New-Item -ItemType Directory -Force $cache | Out-Null
if (-not (Test-Path -LiteralPath $binary)) {
    $download = $binary + '.' + [Guid]::NewGuid() + '.download'
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "https://nodejs.org/dist/v$nodeVersion/win-x64/node.exe" -OutFile $download
        if ((Get-FileHash -LiteralPath $download -Algorithm SHA256).Hash -ne $nodeSha256) {
            throw 'Official Node.js download failed SHA-256 verification'
        }
        Move-Item -LiteralPath $download -Destination $binary
    } finally {
        if (Test-Path -LiteralPath $download) { Remove-Item -LiteralPath $download }
    }
}
if ((Get-FileHash -LiteralPath $binary -Algorithm SHA256).Hash -ne $nodeSha256) {
    throw 'Cached official Node.js binary failed SHA-256 verification'
}
Copy-Item -LiteralPath $binary -Destination $Destination -Force
