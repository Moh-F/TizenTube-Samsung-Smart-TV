<#
.SYNOPSIS
  Signs a TizenTube .wgt with your Samsung certificate profile and installs it on the TV.

.EXAMPLE
  .\install-on-tv.ps1 -Wgt .\TizenTubeOld-unsigned.wgt -TvIp <TV IP> -Profile FA -IconDir .\icons

  -IconDir (optional) holds icon.png and icon_16b9.png that replace the ones in the package.
  The TV must be in Developer Mode with this PC's IP as Host PC IP.
#>
param(
    [Parameter(Mandatory = $true)][string]$Wgt,
    [Parameter(Mandatory = $true)][string]$TvIp,
    [string]$Profile = 'FA',
    [string]$IconDir,
    [string]$TizenStudio = 'C:\tizen-studio'
)

$ErrorActionPreference = 'Stop'
$tizen = Join-Path $TizenStudio 'tools\ide\bin\tizen.bat'
$sdb = Join-Path $TizenStudio 'tools\sdb.exe'
foreach ($tool in @($tizen, $sdb)) {
    if (-not (Test-Path $tool)) { throw "Not found: $tool. Pass -TizenStudio with your Tizen Studio folder." }
}

$work = Join-Path $env:TEMP ("tizentube-" + [guid]::NewGuid().ToString('N'))
$content = Join-Path $work 'content'
New-Item -ItemType Directory -Path $content | Out-Null
Add-Type -AssemblyName System.IO.Compression.FileSystem
[System.IO.Compression.ZipFile]::ExtractToDirectory((Resolve-Path $Wgt), $content)

# Old signatures are invalid once the content changes.
Get-ChildItem $content -Filter '*signature*.xml' | Remove-Item

if ($IconDir) {
    foreach ($icon in @('icon.png', 'icon_16b9.png')) {
        $source = Join-Path $IconDir $icon
        if (Test-Path $source) {
            Copy-Item $source (Join-Path $content $icon) -Force
            Write-Host "Icon replaced: $icon"
        }
    }
}

$unsigned = Join-Path $work 'TizenTube.wgt'
[System.IO.Compression.ZipFile]::CreateFromDirectory($content, $unsigned)

Write-Host "Signing with profile $Profile..."
& $tizen package -t wgt -s $Profile -- $unsigned
if ($LASTEXITCODE -ne 0) { throw 'Signing failed.' }

Write-Host "Connecting to $TvIp..."
& $sdb connect $TvIp
$serial = "${TvIp}:26101"

Write-Host 'Installing...'
& $tizen install -n $unsigned -s $serial
if ($LASTEXITCODE -ne 0) { throw 'Install failed.' }

Write-Host "Done. Status page: http://${TvIp}:8102/"
Remove-Item $work -Recurse -Force
