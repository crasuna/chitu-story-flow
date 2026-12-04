param([switch]$AssetsOnly, [string]$OutputDirectory)
$ErrorActionPreference = 'Stop'
$project = Split-Path -Parent $PSScriptRoot
$release = if ($OutputDirectory) { [IO.Path]::GetFullPath($OutputDirectory) } else { Join-Path $project 'dist/潜伏之赤途·全剧情版' }
$assets = Join-Path $release '游戏资源'
$null = New-Item -Force -ItemType Directory -Path $assets

if (!$AssetsOnly) {
    $version = '1.0.4370.26'
    $pkg = Join-Path $env:TEMP "chitu-ms-webview2-$version.nupkg"
    $sdk = Join-Path $env:TEMP "chitu-ms-webview2-$version"
    $sha = '1C0DACAC84B70109B3FD42F90C53A0BA942ABC3A87590D7A4E0CCD86E4A06CF4'
    if (!(Test-Path -LiteralPath $pkg) -or (Get-FileHash -LiteralPath $pkg).Hash -ne $sha) {
        Invoke-WebRequest -UseBasicParsing "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$version/microsoft.web.webview2.$version.nupkg" -OutFile $pkg
    }
    if ((Get-FileHash -LiteralPath $pkg).Hash -ne $sha) { throw 'WebView2 SDK 校验失败。' }
    $null = New-Item -Force -ItemType Directory -Path $sdk
    & tar.exe -xf $pkg -C $sdk lib/net462/Microsoft.Web.WebView2.Core.dll lib/net462/Microsoft.Web.WebView2.WinForms.dll runtimes/win-x64/native/WebView2Loader.dll LICENSE.txt NOTICE.txt
    if ($LASTEXITCODE) { throw "解压 SDK 失败 ($LASTEXITCODE)" }
    $core = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.Core.dll'
    $forms = Join-Path $sdk 'lib/net462/Microsoft.Web.WebView2.WinForms.dll'
    $exe = Join-Path $release '潜伏之赤途.exe'
    $compiler = Join-Path $env:WINDIR 'Microsoft.NET/Framework64/v4.0.30319/csc.exe'
    $gameVersion = (Get-Content -Raw -LiteralPath (Join-Path $project 'package.json') | ConvertFrom-Json).version
    [xml]$appManifest = Get-Content -Raw -LiteralPath (Join-Path $PSScriptRoot 'app.manifest')
    $appManifest.assembly.assemblyIdentity.version = "$gameVersion.0"
    $manifest = Join-Path (Split-Path -Parent $release) 'app.manifest'
    $appManifest.Save($manifest)
    $program = Join-Path $PSScriptRoot 'Program.cs'
    & $compiler /nologo /target:winexe /platform:x64 /optimize+ /codepage:65001 "/win32manifest:$manifest" "/out:$exe" /reference:System.Windows.Forms.dll /reference:System.Drawing.dll "/reference:$core" "/reference:$forms" $program
    if ($LASTEXITCODE) { throw "编译失败 ($LASTEXITCODE)" }
    Copy-Item -LiteralPath $core,$forms,(Join-Path $sdk 'runtimes/win-x64/native/WebView2Loader.dll') -Destination $release -Force
    Copy-Item -LiteralPath (Join-Path $sdk 'LICENSE.txt') -Destination (Join-Path $release 'WebView2-LICENSE.txt')
    Copy-Item -LiteralPath (Join-Path $sdk 'NOTICE.txt') -Destination (Join-Path $release 'WebView2-NOTICE.txt')
}

$public = Join-Path $project 'public'
foreach ($folder in 'audio','css','data','font','graphics','js','res','flow') {
    $source = Join-Path $public $folder
    if (!(Test-Path -LiteralPath $source)) { throw "缺少资源目录 $source" }
    & robocopy.exe $source (Join-Path $assets $folder) /E /R:1 /W:1 /NFL /NDL /NP /NJH /NJS | Out-Null
    if ($LASTEXITCODE -ge 8) { throw "复制 $folder 失败 ($LASTEXITCODE)" }
}
foreach ($name in 'engine.html','main.min.js','manifest.json') {
    Copy-Item -LiteralPath (Join-Path $public $name) -Destination $assets -Force
}
$g6 = Join-Path $project 'node_modules/@antv/g6'
if (!(Test-Path -LiteralPath (Join-Path $g6 'dist/g6.min.js'))) {
    & pnpm --dir $project install --frozen-lockfile
    if ($LASTEXITCODE) { throw "安装项目依赖失败 ($LASTEXITCODE)" }
}
Copy-Item -LiteralPath (Join-Path $g6 'dist/g6.min.js') -Destination (Join-Path $assets 'flow/g6.min.js') -Force
Copy-Item -LiteralPath (Join-Path $g6 'LICENSE') -Destination (Join-Path $release 'G6-LICENSE.txt') -Force
$required = @(Get-ChildItem -LiteralPath $assets -Recurse -File)
$required += @(Get-ChildItem -LiteralPath $release -Filter '*.dll' -File)
$required | ForEach-Object {
    $_.FullName.Substring($release.Length + 1) + '|' + $_.Length
} | Set-Content -LiteralPath (Join-Path $release '资源清单.txt') -Encoding utf8
Write-Output (Join-Path $release '潜伏之赤途.exe')
exit 0
