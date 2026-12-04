param(
    [string]$Script = (Join-Path $PSScriptRoot 'smoke.js'),
    [string]$Profile = (Join-Path $env:TEMP ('Chitu-QA-' + [guid]::NewGuid().ToString('N'))),
    [string]$Screenshot,
    [string]$ReleaseDirectory,
    [ValidateRange(0,7)][int[]]$Chapters
)
$ErrorActionPreference = 'Stop'
$desktop = Split-Path -Parent $PSScriptRoot
$project = Split-Path -Parent $desktop
$release = if ($ReleaseDirectory) { (Resolve-Path -LiteralPath $ReleaseDirectory).Path } else {
    Join-Path $project 'dist/潜伏之赤途·全剧情版'
}
$scratch = Join-Path $env:TEMP ('chitu-host-probe-' + $PID)
$null = New-Item -Force -ItemType Directory -Path $scratch
$dlls = 'Microsoft.Web.WebView2.Core.dll', 'Microsoft.Web.WebView2.WinForms.dll', 'WebView2Loader.dll'
foreach ($file in $dlls) { Copy-Item -LiteralPath (Join-Path $release $file) -Destination $scratch -Force }
$compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
$program = Join-Path $scratch 'probe.exe'
$core = Join-Path $scratch $dlls[0]
$forms = Join-Path $scratch $dlls[1]
& $compiler /nologo /target:exe /platform:x64 /codepage:65001 "/out:$program" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/reference:$core" "/reference:$forms" (Join-Path $PSScriptRoot 'Probe.cs')
if ($LASTEXITCODE) { throw '测试程序编译失败' }
$env:CHITU_TEST_PROFILE = [IO.Path]::GetFullPath($Profile)
$env:CHITU_QA_CHAPTERS = $Chapters -join ','
$probeArgs = (Join-Path $release '潜伏之赤途.exe'), (Resolve-Path -LiteralPath $Script).Path, (Join-Path $PSScriptRoot 'map-controls.js')
if ($Screenshot) { $probeArgs += [IO.Path]::GetFullPath($Screenshot) }
& $program @probeArgs
exit $LASTEXITCODE
