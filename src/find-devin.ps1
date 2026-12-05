# Locate Devin.exe on this machine (融合版).
# 检测顺序: 常见目录 -> 卸载注册表(覆盖自定义盘符) -> 运行中进程 -> 开始菜单快捷方式 -> PATH。
# 多安装共存时选最新版本。输出: Devin.exe 绝对路径; 找不到则无输出。
$ErrorActionPreference = 'SilentlyContinue'

$candidates = @(
    'D:\Devin\Devin.exe'
    'C:\Devin\Devin.exe'
    'E:\Devin\Devin.exe'
    "$env:LOCALAPPDATA\Programs\Devin\Devin.exe"
    "$env:ProgramFiles\Devin\Devin.exe"
    "${env:ProgramFiles(x86)}\Devin\Devin.exe"
)

# 卸载注册表: NSIS 记录真实安装目录
$uninstallRoots = @(
    'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    'HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*'
    'HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*'
)
Get-ItemProperty $uninstallRoots | Where-Object { $_.DisplayName -match '\bDevin\b' } | ForEach-Object {
    if ($_.DisplayIcon -match '\\Devin\.exe') { $candidates += $_.DisplayIcon }
    if ($_.InstallLocation) { $candidates += (Join-Path $_.InstallLocation.TrimEnd('\') 'Devin.exe') }
}

# 运行中的进程暴露真实路径
$candidates += (Get-CimInstance Win32_Process -Filter "Name='Devin.exe'" |
    ForEach-Object { $_.ExecutablePath } |
    Where-Object { $_ -match '\\Devin\.exe$' })

# 开始菜单快捷方式(用户 + 全局)
$wsh = New-Object -ComObject WScript.Shell
$menuRoots = @(
    "$env:APPDATA\Microsoft\Windows\Start Menu\Programs"
    "$env:ProgramData\Microsoft\Windows\Start Menu\Programs"
)
Get-ChildItem $menuRoots -Recurse -Filter '*evin*.lnk' | ForEach-Object {
    $t = $wsh.CreateShortcut($_.FullName).TargetPath
    if ($t -match '\\Devin\.exe$') { $candidates += $t }
}

# PATH
$cmd = Get-Command Devin.exe
if ($cmd) { $candidates += $cmd.Source }

# 多安装共存选最新版本
$found = $candidates | Where-Object { $_ -and (Test-Path -LiteralPath $_) } | Select-Object -Unique
if (-not $found) { return }
$best = $found | Sort-Object -Descending {
    try { [version]((Get-Item -LiteralPath $_).VersionInfo.ProductVersion) } catch { [version]'0.0' }
} | Select-Object -First 1
$best
