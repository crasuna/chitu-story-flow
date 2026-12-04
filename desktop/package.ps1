[CmdletBinding(DefaultParameterSetName='Build')]
param(
    [Parameter(ParameterSetName='Release', Mandatory)][string]$ReleaseTag,
    [Parameter(ParameterSetName='Candidate', Mandatory)][ValidatePattern('^rc[1-9][0-9]*$')][string]$Candidate
)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $project 'dist'
$folder = '潜伏之赤途·全剧情版'
$publishing = $PSBoundParameters.ContainsKey('ReleaseTag')

$version = (Get-Content -Raw -LiteralPath (Join-Path $project 'package.json') | ConvertFrom-Json).version
$name = if ($Candidate) { "chitu-story-flow-v$version-$Candidate-windows-x64.zip" } else { 'chitu-story-flow-windows-x64.zip' }
$archive = Join-Path $dist $name

if ($publishing) {
    if ($ReleaseTag -cnotmatch '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\z' -or $ReleaseTag -cne "v$version") {
        throw "请输入与 package.json 一致的正式版本号 v$version。"
    }
    $log = Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $project 'CHANGELOG.md')
    $section = [regex]::Match($log, "(?ms)^## $([regex]::Escape($ReleaseTag))\r?\n(.*?)(?=^## |\z)")
    $changes = $section.Groups[1].Value.Trim()
    if (!$changes) { throw "CHANGELOG.md 缺少 $ReleaseTag 的更新说明。" }
}

Add-Type -AssemblyName System.IO.Compression.FileSystem
$staging = Join-Path $env:TEMP ('chitu-package-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $staging
try {
    $build = Join-Path $staging $folder
    & (Join-Path $PSScriptRoot 'build.ps1') -OutputDirectory $build
    if ($LASTEXITCODE) { throw 'Windows 构建失败。' }
    $zip = Join-Path $staging $name
    [IO.Compression.ZipFile]::CreateFromDirectory($build, $zip, 'Optimal', $true)
    $verify = Join-Path $staging 'verify'
    [IO.Compression.ZipFile]::ExtractToDirectory($zip, $verify)
    $extracted = Join-Path $verify $folder
    $probe = Join-Path $PSScriptRoot 'test/probe.ps1'
    function Test-Launches($scriptName, $runs, $options = @{}) {
        $profile = Join-Path $staging "profile-$scriptName"
        for ($run = 1; $run -le $runs; $run++) {
            & $probe -Script (Join-Path $PSScriptRoot "test/$scriptName.js") -Profile $profile -ReleaseDirectory $extracted @options
            if ($LASTEXITCODE) { throw "$scriptName 第 $run 次启动验收失败。" }
        }
    }
    Test-Launches 'prologue' 2
    Test-Launches 'continue' 2
    Test-Launches 'close-checkpoint' 2
    Test-Launches 'storage-failure' 4 @{ BeforeLoad = Join-Path $PSScriptRoot 'test/interrupt-read.js' }
    if ($publishing -or $Candidate) { Test-Launches 'chapter-map' 1 @{ Chapters = 5 } }
    $null = New-Item -Force -ItemType Directory -Path $dist
    $hash = (Get-FileHash -LiteralPath $zip -Algorithm SHA256).Hash.ToLowerInvariant()
    if ($publishing) {
    @"
## 这次更新

$changes

## 下载与续玩

下载 **chitu-story-flow-windows-x64.zip**，完整解压，进入「潜伏之赤途·全剧情版」并双击「潜伏之赤途.exe」。适用于安装了 Microsoft Edge WebView2 运行时的 64 位 Windows。

v2.0 从全新存档开始。v1.x 和试玩版的进度保留在原目录，可继续用 v1.2.0 打开。缺少运行时时可从[微软官方下载页](https://developer.microsoft.com/microsoft-edge/webview2/consumer/)安装。

## SHA-256

    $hash  chitu-story-flow-windows-x64.zip
"@ | Set-Content -LiteralPath (Join-Path $dist 'release-notes.md') -Encoding utf8
    }
    Copy-Item -LiteralPath $zip -Destination $archive -Force
    if ($Candidate) { "$hash  $name" | Set-Content -LiteralPath "$archive.sha256" -Encoding ascii }
    & (Join-Path $PSScriptRoot 'remove-test-temp.ps1') $staging 'chitu-package'
} catch {
    Write-Host "保留打包和验收现场：$staging"
    throw
}
Write-Output $archive
