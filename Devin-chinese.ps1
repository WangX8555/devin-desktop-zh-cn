#requires -Version 5.1
<#
.SYNOPSIS
  Devin Desktop 简体中文一键汉化入口。

.DESCRIPTION
  使用 Devin 自带的 Electron/Node 运行时，无需单独安装 Node.js。
  支持交互菜单、安装/修复、校验、启动、还原与卸载。
#>
param(
  [ValidateSet('', 'install', 'install-only', 'launch', 'verify', 'restore', 'uninstall', 'menu')]
  [string]$Action = '',
  [switch]$Interactive,
  [switch]$InstallOnly,
  [switch]$Restore,
  [switch]$Help,
  [switch]$NoDom,
  [switch]$NoElevate,
  [switch]$NoLaunch,
  [switch]$Yes,
  [string]$DevinExe = '',
  [string]$OriginalUserHome = '',
  [string]$OriginalLocalAppData = ''
)

$ErrorActionPreference = 'Stop'
$Root = Split-Path -Parent $MyInvocation.MyCommand.Path
try { [Console]::OutputEncoding = [System.Text.UTF8Encoding]::new() } catch {}
$script:InstallerMutex = $null
$script:InstallerMutexAcquired = $false
$script:ElevatedWorkCompleted = $false

function Enter-InstallerMutex {
  $script:InstallerMutex = New-Object System.Threading.Mutex($false, 'Local\DevinZhFusionInstaller')
  try {
    $script:InstallerMutexAcquired = $script:InstallerMutex.WaitOne(0)
  } catch [System.Threading.AbandonedMutexException] {
    $script:InstallerMutexAcquired = $true
  }
  if (-not $script:InstallerMutexAcquired) { throw '已有另一个 Devin 中文安装器正在运行。请先关闭该窗口后重试。' }
}

function Show-Usage {
  Write-Host 'Devin Desktop 简体中文汉化'
  Write-Host ''
  Write-Host '常用方式:'
  Write-Host '  双击 install-windows.bat 或 Devin-chinese.cmd      打开交互菜单'
  Write-Host '  .\Devin-chinese.ps1                              安装/修复汉化并重启 Devin'
  Write-Host '  .\Devin-chinese.ps1 -Action install-only          只安装/修复文件补丁'
  Write-Host '  .\Devin-chinese.ps1 -Action verify                校验安装状态'
  Write-Host '  .\Devin-chinese.ps1 -Action restore               还原 webapp 英文文件'
  Write-Host '  .\Devin-chinese.ps1 -Action uninstall             卸载语言包并还原 webapp'
  Write-Host ''
  Write-Host '兼容参数: -InstallOnly 等价 install-only；-Restore 等价 restore。'
  Write-Host '可选参数: -NoDom 禁用内联 DOM 兜底；-Yes 自动确认关闭并重启 Devin；-DevinExe <路径> 指定 Devin.exe。'
  Write-Host '说明: 安装后普通桌面快捷方式启动也会中文；不需要专用中文版启动器。'
  Write-Host '注意: 嵌入式 Node 在 cmd 中无法可靠读取交互输入；需要重启时请使用 -Yes。'
}

if ($Help) {
  Show-Usage
  exit 0
}

Enter-InstallerMutex

if ($InstallOnly -and -not $Action) { $Action = 'install-only' }
if ($Restore -and -not $Action) { $Action = 'restore' }
if ($Interactive -and -not $Action) { $Action = 'menu' }
if (-not $Action) { $Action = 'install' }

if ($OriginalUserHome) { $env:DEVIN_ZH_USER_HOME = $OriginalUserHome }
elseif (-not $env:DEVIN_ZH_USER_HOME -and $env:USERPROFILE) { $env:DEVIN_ZH_USER_HOME = $env:USERPROFILE }
if ($OriginalLocalAppData) { $env:DEVIN_ZH_STATE = Join-Path $OriginalLocalAppData 'Devin-zh-fusion' }
elseif (-not $env:DEVIN_ZH_STATE -and $env:LOCALAPPDATA) { $env:DEVIN_ZH_STATE = Join-Path $env:LOCALAPPDATA 'Devin-zh-fusion' }
if (-not $env:DEVIN_ZH_STATE) { $env:DEVIN_ZH_STATE = Join-Path $Root '.state' }
if ($NoDom) { $env:DEVIN_ZH_NO_DOM = '1' }

$logDir = Join-Path $env:DEVIN_ZH_STATE 'logs'
$logFile = $null
try {
  New-Item -ItemType Directory -Force -Path $logDir | Out-Null
  $logFile = Join-Path $logDir ('devin-zh-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.log')
  Start-Transcript -Path $logFile -Force | Out-Null
} catch {
  $logFile = $null
}

function Resolve-DevinExe {
  $candidate = ''
  if ($DevinExe) { $candidate = $DevinExe }
  elseif ($env:DEVIN_EXE) { $candidate = $env:DEVIN_EXE }
  if ($candidate -and (Test-Path -LiteralPath $candidate)) {
    return (Get-Item -LiteralPath $candidate).FullName
  }
  $finder = Join-Path $Root 'src\find-devin.ps1'
  if (Test-Path -LiteralPath $finder) {
    $out = & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $finder 2>$null
    if ($out -and (Test-Path -LiteralPath $out.Trim())) { return (Get-Item -LiteralPath $out.Trim()).FullName }
  }
  throw '未找到 Devin.exe。请先安装 Devin Desktop，或使用 -DevinExe / DEVIN_EXE 指定路径。'
}

$script:ResolvedDevinExe = $null
function Get-Devin {
  if (-not $script:ResolvedDevinExe) {
    $script:ResolvedDevinExe = Resolve-DevinExe
    $env:DEVIN_EXE = $script:ResolvedDevinExe
    $env:DEVIN_ROOT = Split-Path -Parent $script:ResolvedDevinExe
  }
  return $script:ResolvedDevinExe
}

function Invoke-DevinNode {
  param(
    [Parameter(Mandatory = $true)][string]$Script,
    [string[]]$Arguments = @()
  )
  $exe = Get-Devin
  $scriptPath = Join-Path $Root $Script
  if (-not (Test-Path -LiteralPath $scriptPath)) { throw "缺少脚本: $scriptPath" }
  $oldRunAsNode = $env:ELECTRON_RUN_AS_NODE
  $env:ELECTRON_RUN_AS_NODE = '1'
  try {
    & $exe $scriptPath @Arguments
    if ($LASTEXITCODE -ne 0) { throw "执行失败: $Script (exit $LASTEXITCODE)" }
  } finally {
    if ($null -eq $oldRunAsNode) { Remove-Item Env:ELECTRON_RUN_AS_NODE -ErrorAction SilentlyContinue }
    else { $env:ELECTRON_RUN_AS_NODE = $oldRunAsNode }
  }
}

function Test-DevinWriteAccess {
  $exe = Get-Devin
  $assets = Join-Path (Split-Path -Parent $exe) 'resources\app\out\vs\workbench\devin-webapp-host\assets'
  if (-not (Test-Path -LiteralPath $assets)) { return $false }
  $probe = Join-Path $assets ('.devin-zh-write-test-' + [guid]::NewGuid().ToString('N'))
  try {
    New-Item -ItemType File -Path $probe -Force | Out-Null
    Remove-Item -LiteralPath $probe -Force
    return $true
  } catch {
    return $false
  }
}

function Quote-PowerShellLiteral([string]$Value) {
  return "'" + $Value.Replace("'", "''") + "'"
}

function Invoke-ElevatedCopy {
  $exe = Get-Devin
  $originalLocalAppData = $env:LOCALAPPDATA
  if (-not $originalLocalAppData) { $originalLocalAppData = Split-Path -Parent $env:DEVIN_ZH_STATE }
  $psCommand = '& ' + (Quote-PowerShellLiteral $PSCommandPath) +
    ' -Action ' + (Quote-PowerShellLiteral $Action) +
    ' -DevinExe ' + (Quote-PowerShellLiteral $exe) +
    ' -NoElevate -OriginalUserHome ' + (Quote-PowerShellLiteral $env:DEVIN_ZH_USER_HOME) +
    ' -OriginalLocalAppData ' + (Quote-PowerShellLiteral $originalLocalAppData)
  if ($NoDom) { $psCommand += ' -NoDom' }
  if ($Action -eq 'install') { $psCommand += ' -NoLaunch' }
  $bytes = [System.Text.Encoding]::Unicode.GetBytes($psCommand)
  $encoded = [Convert]::ToBase64String($bytes)
  $proc = Start-Process -FilePath 'powershell.exe' -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-EncodedCommand', $encoded) -WorkingDirectory $Root -Verb RunAs -Wait -PassThru
  return $proc.ExitCode
}

function Ensure-WriteAccess {
  if ($NoElevate) {
    if (-not (Test-DevinWriteAccess)) { throw '没有 Devin 安装目录写入权限。请以管理员身份运行，或把 Devin 安装在当前用户可写位置。' }
    return
  }
  if (Test-DevinWriteAccess) { return }
  Write-Host '[devin-zh] 当前用户没有 Devin 安装目录写入权限。' -ForegroundColor Yellow
  if (-not $Interactive) {
    throw '需要管理员权限。请用 install-windows.bat 交互运行，或自行以管理员身份运行本脚本。'
  }
  $answer = Read-Host '是否通过 UAC 提权继续? [y/N]'
  if ($answer.Trim() -notmatch '^(y|yes|是)$') { throw '用户取消提权，未修改 Devin。' }
  $code = Invoke-ElevatedCopy
  if ($code -ne 0) { throw "提权安装进程失败 (exit $code)" }
  $script:ElevatedWorkCompleted = $true
  Write-Host '[devin-zh] 提权安装进程已完成。' -ForegroundColor Green
}

function Install-Core {
  Write-Host '[devin-zh] 检查安装目录写入权限…'
  Ensure-WriteAccess
  if ($script:ElevatedWorkCompleted) { return }
  Write-Host '[devin-zh] 安装/修复内核中文语言包…'
  Invoke-DevinNode 'tools\install-pack.mjs' @()
  Write-Host '[devin-zh] 写入持久化中文 locale 配置…'
  Invoke-DevinNode 'tools\configure-runtime.mjs' @()
  Write-Host '[devin-zh] 安装/修复 webapp 原生中文补丁…'
  $patchArguments = @()
  if ($NoDom) { $patchArguments += '--no-inline-dom' }
  Invoke-DevinNode 'tools\patch-webapp.mjs' $patchArguments
}

function Test-DevinRunning {
  $exe = Get-Devin
  $count = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'Devin.exe' -and $_.ExecutablePath -eq $exe }).Count
  return $count -gt 0
}

function Launch-ChineseDevin([bool]$SkipSetup) {
  $arguments = @()
  if ($SkipSetup) { $arguments += '--skip-setup' }
  if ($NoDom) { $arguments += '--no-dom' }
  if (Test-DevinRunning) {
    if (-not $Yes) {
      if (-not [Environment]::UserInteractive) {
        Write-Host '[devin-zh] Devin 正在运行；当前模式无法交互确认。请添加 -Yes，或先手动关闭 Devin。' -ForegroundColor Yellow
        return
      }
      $answer = Read-Host 'Devin 正在运行。需要关闭并以中文模式重启才能完整生效，继续? [y/N]'
      if ($answer.Trim() -notmatch '^(y|yes|是)$') {
        Write-Host '[devin-zh] 已取消重启；文件级补丁将在下次手动重启后生效。'
        return
      }
    }
    $arguments += '--yes'
  }
  Invoke-DevinNode 'src\launch.mjs' $arguments
}

function Stop-Injectors {
  $rootLower = $Root.ToLower()
  Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
    Where-Object { ($_.Name -eq 'node.exe' -or $_.Name -eq 'Devin.exe') -and $_.CommandLine -and $_.CommandLine.ToLower().Contains('injector.mjs') -and $_.CommandLine.ToLower().Contains($rootLower) } |
    ForEach-Object {
      Write-Host "[devin-zh] 停止旧注入器 PID $($_.ProcessId)"
      Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue
    }
}

function Restore-Webapp {
  Write-Host '[devin-zh] 检查安装目录写入权限…'
  Ensure-WriteAccess
  if ($script:ElevatedWorkCompleted) { return }
  Invoke-DevinNode 'tools\patch-webapp.mjs' @('--restore')
}

function Uninstall-All {
  Stop-Injectors
  Restore-Webapp
  if (-not $script:ElevatedWorkCompleted) {
    Write-Host '[devin-zh] 还原持久化中文 locale 配置…'
    Invoke-DevinNode 'tools\configure-runtime.mjs' @('--uninstall')
    Write-Host '[devin-zh] 卸载内核中文语言包…'
    Invoke-DevinNode 'tools\install-pack.mjs' @('--uninstall')
  }
  Write-Host '[devin-zh] 卸载完成。重启 Devin 后恢复英文界面。'
}

function Read-MenuAction {
  Write-Host '=== Devin Desktop 简体中文汉化 ===' -ForegroundColor Cyan
  Write-Host ''
  Write-Host '[1] 安装/修复中文补丁并启动中文 Devin'
  Write-Host '[2] 仅安装/修复文件补丁（不启动 Devin）'
  Write-Host '[3] 校验安装状态'
  Write-Host '[4] 卸载补丁并还原英文界面'
  Write-Host '[5] 仅启动中文 Devin'
  Write-Host '[Q] 退出'
  Write-Host ''
  while ($true) {
    $choice = (Read-Host '请选择操作 [1/2/3/4/5/Q]').Trim()
    switch -Regex ($choice) {
      '^1$' { return 'install' }
      '^2$' { return 'install-only' }
      '^3$' { return 'verify' }
      '^4$' { return 'uninstall' }
      '^5$' { return 'launch' }
      '^[Qq]$' { exit 0 }
      default { Write-Host '请输入 1、2、3、4、5 或 Q。' -ForegroundColor Yellow }
    }
  }
}

$exitCode = 0
try {
  Write-Host '[devin-zh] 项目目录:' $Root
  Write-Host '[devin-zh] 状态目录:' $env:DEVIN_ZH_STATE
  if ($logFile) { Write-Host '[devin-zh] 日志文件:' $logFile }

  if ($Action -eq 'menu') { $Action = Read-MenuAction }

  switch ($Action) {
    'install' {
      Install-Core
      if (-not $NoLaunch) { Launch-ChineseDevin $true }
    }
    'install-only' {
      Install-Core
      Write-Host '[devin-zh] 文件级汉化安装完成。重启 Devin 后生效。'
    }
    'launch' {
      Launch-ChineseDevin $false
    }
    'verify' {
      Invoke-DevinNode 'tools\verify-install.mjs' @()
    }
    'restore' {
      Restore-Webapp
      Write-Host '[devin-zh] webapp 已还原。内核语言包仍保留，但正常启动 Devin 时会恢复英文。'
    }
    'uninstall' {
      Uninstall-All
    }
    default {
      throw "未知操作: $Action"
    }
  }
} catch {
  Write-Host ''
  Write-Host '[错误] ' $_.Exception.Message -ForegroundColor Red
  if ($logFile) { Write-Host '[错误] 详细日志:' $logFile -ForegroundColor Red }
  $exitCode = 1
} finally {
  try { Stop-Transcript | Out-Null } catch {}
  if ($script:InstallerMutexAcquired -and $script:InstallerMutex) {
    try { $script:InstallerMutex.ReleaseMutex() } catch {}
    try { $script:InstallerMutex.Dispose() } catch {}
    $script:InstallerMutexAcquired = $false
  }
  if ($Interactive) {
    Write-Host ''
    [void](Read-Host '按 Enter 关闭此窗口')
  }
}
exit $exitCode
