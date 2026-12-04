param([string]$Directory, [ValidateSet('chitu-host-probe','chitu-package')][string]$Prefix)
$ErrorActionPreference = 'Stop'
$path = (Resolve-Path -LiteralPath $Directory).Path
$temp = (Resolve-Path -LiteralPath $env:TEMP).Path.TrimEnd('\')
if ((Split-Path -Parent $path) -ne $temp -or (Split-Path -Leaf $path) -notmatch "^$Prefix-[0-9a-f]{32}$" -or
    ((Get-Item -LiteralPath $path -Force).Attributes -band [IO.FileAttributes]::ReparsePoint)) {
    throw "无法确认测试临时目录：$path"
}
for ($attempt = 1; $attempt -le 25; $attempt++) {
    try { Remove-Item -LiteralPath $path -Recurse -Force; break }
    catch { if ($attempt -eq 25) { throw }; Start-Sleep -Milliseconds 200 }
}
