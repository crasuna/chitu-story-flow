param([string]$ReleaseTag)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$dist = Join-Path $project 'dist'
$folder = '潜伏之赤途·全剧情版'
$archive = Join-Path $dist 'chitu-story-flow-windows-x64.zip'
$publishing = $PSBoundParameters.ContainsKey('ReleaseTag')

if ($publishing) {
    $version = (Get-Content -Raw -LiteralPath (Join-Path $project 'package.json') | ConvertFrom-Json).version
    if ($ReleaseTag -cnotmatch '^v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\z' -or $ReleaseTag -cne "v$version") {
        throw "请输入与 package.json 一致的正式版本号 v$version。"
    }
    $log = Get-Content -Raw -Encoding utf8 -LiteralPath (Join-Path $project 'CHANGELOG.md')
    $section = [regex]::Match($log, "(?ms)^## $([regex]::Escape($ReleaseTag))\r?\n(.*?)(?=^## |\z)")
    $changes = $section.Groups[1].Value.Trim()
    if (!$changes) { throw "CHANGELOG.md 缺少 $ReleaseTag 的更新说明。" }
}

& (Join-Path $PSScriptRoot 'build.ps1')
if ($LASTEXITCODE) { throw 'Windows 构建失败。' }
Add-Type -AssemblyName System.IO.Compression.FileSystem
$staging = Join-Path $env:TEMP ('chitu-package-' + [guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $staging
$candidate = Join-Path $staging 'chitu-story-flow-windows-x64.zip'
[IO.Compression.ZipFile]::CreateFromDirectory((Join-Path $dist $folder), $candidate, 'Optimal', $true)
[IO.Compression.ZipFile]::ExtractToDirectory($candidate, $staging)
$extracted = Join-Path $staging $folder
$probe = Join-Path $PSScriptRoot 'test/probe.ps1'
& $probe -Script (Join-Path $PSScriptRoot 'test/prologue.js') -ReleaseDirectory $extracted
if ($LASTEXITCODE) { throw '解压后的游戏未通过序章验收。' }
if ($publishing) {
    & $probe -Script (Join-Path $PSScriptRoot 'test/chapter-map.js') -Chapters 5 -ReleaseDirectory $extracted
    if ($LASTEXITCODE) { throw '解压后的游戏未通过第五章流程图验收。' }
    $hash = (Get-FileHash -LiteralPath $candidate -Algorithm SHA256).Hash.ToLowerInvariant()
    @"
## 这次更新

$changes

## 下载与续玩

下载 **chitu-story-flow-windows-x64.zip**，完整解压，进入「潜伏之赤途·全剧情版」并双击「潜伏之赤途.exe」。适用于安装了 Microsoft Edge WebView2 运行时的 64 位 Windows。

升级时先退出旧窗口，将新版解压到新文件夹，在标题画面点「继续上次」。同一台电脑、同一 Windows 用户下的原有手动存档也可以继续读取。

## SHA-256

    $hash  chitu-story-flow-windows-x64.zip
"@ | Set-Content -LiteralPath (Join-Path $dist 'release-notes.md') -Encoding utf8
}
Copy-Item -LiteralPath $candidate -Destination $archive -Force
$stagingPath = (Resolve-Path -LiteralPath $staging).Path
if ((Split-Path -Parent $stagingPath) -eq (Resolve-Path -LiteralPath $env:TEMP).Path.TrimEnd('\') -and
    (Split-Path -Leaf $stagingPath) -match '^chitu-package-[0-9a-f]{32}$') {
    Remove-Item -LiteralPath $stagingPath -Recurse -Force
}
Write-Output $archive
