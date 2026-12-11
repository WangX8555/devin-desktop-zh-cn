# Devin Desktop 简体中文补丁

[![Release](https://img.shields.io/github/v/release/WangX8555/devin-desktop-zh-cn)](https://github.com/WangX8555/devin-desktop-zh-cn/releases/latest)
[![Tests](https://github.com/WangX8555/devin-desktop-zh-cn/actions/workflows/test.yml/badge.svg)](https://github.com/WangX8555/devin-desktop-zh-cn/actions/workflows/test.yml)
![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue)
![License](https://img.shields.io/badge/license-MIT-green)
![Locale](https://img.shields.io/badge/locale-zh--CN-red)

**English:** A community-maintained Simplified Chinese localization patch for Devin Desktop, covering the VS Code-based shell, Agent/Sessions/Review/Settings webapp UI, and selected hard-coded dynamic text.

一个面向 **Devin Desktop** 的本地简体中文补丁，覆盖 VS Code 内核界面、Agent / Sessions / Review / Settings 等 webapp 界面，以及部分硬编码动态文案。

Windows 双击 `install-windows.bat` 或 `Devin-chinese.cmd` 一键安装；macOS 和 Linux 可使用本文末尾的手动安装教程。安装一次后，普通桌面快捷方式、开始菜单或应用图标启动也会默认进入中文界面，不依赖专用“中文版启动器”。

> 本项目是社区补丁，不是 Cognition 官方语言包。Devin 自动更新可能覆盖补丁；更新后重新运行安装器即可。macOS / Linux 教程基于同一套补丁工具链，目前属于手动支持，尚未完成与 Windows 相同程度的端到端验收。

## 界面预览

![Devin Desktop 简体中文界面：Agents 设置](docs/assets/screenshot-agents.png)

## 目录

- [界面预览](#界面预览)
- [功能特点](#功能特点)
- [支持状态](#支持状态)
- [Windows 一键安装](#windows-一键安装)
- [macOS 手动安装](#macos-手动安装)
- [Linux 手动安装](#linux-手动安装)
- [还原与卸载](#还原与卸载)
- [Devin 自动更新后](#devin-自动更新后)
- [翻译边界](#翻译边界)
- [安全与隐私](#安全与隐私)
- [故障排查](#故障排查)
- [开发与测试](#开发与测试)

## 功能特点

- **三层持久化汉化**
  1. VS Code 内核菜单、命令面板、设置：中文语言包 + 持久化 `locale`；
  2. Agent、Sessions、Review、Settings 等界面：原生 i18next 中文资源；
  3. 硬编码/动态文案：内联 MutationObserver 翻译模块。
- **普通启动也生效**：写入用户级配置后，不需要专用启动器或常驻 CDP 注入进程。
- **启动防英文闪变**：中文资源静态预载，首个渲染等待 i18next 初始化，并在 DOM 兜底修正前隐藏未翻译的 webapp 根节点。
- **覆盖率高**：主 i18next 资源 35,580/35,580 叶，Review 资源 1,541/1,541 叶；ACP Registry 当前 46 个 Agent 描述均已覆盖。
- **术语边界清晰**：`Low / Medium / High / Max / Thinking`、产品名、模型名和技术缩写按规则保留英文。
- **不翻译用户数据**：排除会话正文、Markdown、代码编辑器、终端、文件路径和用户输入区域。
- **可还原**：原始 chunk 自动备份到用户状态目录，支持字节级恢复。
- **版本自适应**：不依赖固定 chunk hash，会按入口文件和内容锚点定位新版/旧版语言注册表。
- **Windows 零外部运行时依赖**：Windows 安装器直接使用 `Devin.exe` 内置的 Electron/Node 运行时。

键盘快捷键等深层设置界面也已中文化：

![Devin Desktop 简体中文界面：键盘快捷键](docs/assets/screenshot-shortcuts.png)

## 支持状态

| 平台 | 状态 | 安装方式 |
|---|---|---|
| Windows 10/11 | 已实测 | `install-windows.bat` 一键安装 |
| macOS | 手动支持 | Node.js + 命令行 |
| Linux | 手动支持 | Node.js + 命令行 |

当前实测版本：**Devin Desktop 3.17.16 / 内核 1.141.2**。其他版本可能可用；如果补丁器提示锚点不存在，说明 Devin 打包结构已变化，需要更新适配。

## Windows 一键安装

### 环境要求

- Windows 10/11；
- 已安装 Windows 版 Devin Desktop；
- 系统自带 Windows PowerShell 5.1+；
- 不需要单独安装 Node.js；
- 如果 Devin 安装在当前用户不可写的位置，安装器会请求 UAC 提权。

### 安装步骤

1. 打开 [最新 Release](https://github.com/WangX8555/devin-desktop-zh-cn/releases/latest)，下载 `Source code (zip)` 并解压；也可以克隆本仓库。请保持目录结构完整。
2. 完全退出正在运行的 Devin。
3. 双击 `install-windows.bat` 或 `Devin-chinese.cmd`。
4. 在菜单中选择 `1`：安装/修复中文补丁并重启 Devin。
5. 以后直接通过桌面快捷方式、开始菜单或任务栏图标打开 Devin 即可。

也可以在 PowerShell 中运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Devin-chinese.ps1
```

### Windows 菜单与命令

| 选项 | 作用 |
|---|---|
| `1` | 安装/修复中文补丁并重启 Devin |
| `2` | 仅安装/修复文件补丁，不启动 Devin |
| `3` | 校验安装状态 |
| `4` | 卸载补丁并还原英文界面 |
| `5` | 仅重启/启动 Devin 使配置生效 |

```powershell
# 安装/修复并启动
.\Devin-chinese.ps1 -Action install

# 只安装文件补丁
.\Devin-chinese.ps1 -Action install-only

# 综合校验
.\Devin-chinese.ps1 -Action verify

# 只还原 webapp 文件（保留内核语言包）
.\Devin-chinese.ps1 -Action restore

# 完整卸载
.\Devin-chinese.ps1 -Action uninstall

# 禁用内联 DOM 兜底翻译
.\Devin-chinese.ps1 -Action install -NoDom

# Devin 正在运行时自动确认重启
.\Devin-chinese.ps1 -Action install -Yes

# 指定非标准安装路径
.\Devin-chinese.ps1 -DevinExe "E:\Apps\Devin\Devin.exe"
```

> Windows 嵌入式 Electron/Node 运行时在控制台子进程中不能可靠读取交互输入。需要自动确认重启时请使用 `-Yes`，或使用 `install-windows.bat` 菜单。

## macOS 手动安装

> 以下步骤尚未像 Windows 一样完成端到端验收。原理相同，但不同 macOS 版本、安装路径和完整性/签名策略可能影响结果。操作前请确认已退出 Devin，并理解这是对应用安装目录的非官方修改。

### 环境要求

- 已安装 macOS 版 Devin Desktop；
- Node.js 22+；
- 标准安装路径通常为 `/Applications/Devin.app`；非标准路径需自行调整。

### 安装

```bash
cd /path/to/devin-zh-fusion

# 用户级状态与用户数据路径
export DEVIN_ZH_STATE="$HOME/Library/Application Support/Devin-zh-fusion"
export DEVIN_ZH_USER_DATA="$HOME/Library/Application Support/Devin"

# 1. 安装内核中文语言包并写入 languagepacks.json
node tools/install-pack.mjs

# 2. 写入持久化 locale: zh-cn
node tools/configure-runtime.mjs

# 3. 补丁 webapp。--devin-root 指向包含 Resources/app 的 Contents 目录
node tools/patch-webapp.mjs --devin-root "/Applications/Devin.app/Contents"
```

如果 Devin 安装在其他位置，最后一个参数仍应指向 `.app` 包内的 `Contents` 目录，例如：

```bash
node tools/patch-webapp.mjs --devin-root "$HOME/Applications/Devin.app/Contents"
```

安装完成后重新打开 Devin。注意：修改 `.app` 包内资源会使官方签名失效。若 macOS 因签名/完整性检查拒绝启动，可在理解风险后进行本机 ad-hoc 重签名：

```bash
codesign --force --deep --sign - "/Applications/Devin.app"
```

这会替换官方签名，并可能影响自动更新、钥匙串授权和系统安全评估；如果无法接受这一点，请不要在 macOS 上使用本补丁。也不要直接用 `sudo` 修改应用，除非你明确了解权限和自动更新影响。

### 校验与卸载

```bash
export DEVIN_ZH_STATE="$HOME/Library/Application Support/Devin-zh-fusion"
export DEVIN_ZH_USER_DATA="$HOME/Library/Application Support/Devin"

node tools/patch-webapp.mjs --devin-root "/Applications/Devin.app/Contents" --verify

# 卸载
node tools/patch-webapp.mjs --devin-root "/Applications/Devin.app/Contents" --restore
node tools/install-pack.mjs --uninstall
node tools/configure-runtime.mjs --uninstall
```

## Linux 手动安装

> Linux 发行版和 Devin 打包方式差异较大。下面给出通用教程：`--devin-root` 必须指向**直接包含 `resources/app` 的安装根目录**。请先在你的系统上确认实际路径。

### 环境要求

- 已安装 Linux 版 Devin Desktop；
- Node.js 22+；
- 对 Devin 安装目录有写权限。

### 安装

```bash
cd /path/to/devin-zh-fusion

export DEVIN_ZH_STATE="$HOME/.local/state/devin-zh-fusion"
export DEVIN_ZH_USER_DATA="$HOME/.config/Devin"

# 1. 用户级语言包与 locale
node tools/install-pack.mjs
node tools/configure-runtime.mjs

# 2. webapp 文件补丁。把 /opt/Devin 替换为实际安装根目录
node tools/patch-webapp.mjs --devin-root /opt/Devin
```

如果安装目录属于 root，只需对 webapp 补丁命令提权，并显式把备份状态目录保留在当前用户下：

```bash
sudo env DEVIN_ZH_STATE="$HOME/.local/state/devin-zh-fusion" \
  node tools/patch-webapp.mjs --devin-root /opt/Devin
```

不要直接用 root 身份运行 `install-pack.mjs` 或 `configure-runtime.mjs`，否则用户配置可能写入 root 的 home 目录。

### 校验与卸载

```bash
export DEVIN_ZH_STATE="$HOME/.local/state/devin-zh-fusion"
export DEVIN_ZH_USER_DATA="$HOME/.config/Devin"

node tools/patch-webapp.mjs --devin-root /opt/Devin --verify

# 卸载；如安装目录属于 root，restore 命令同样需要 sudo env
node tools/patch-webapp.mjs --devin-root /opt/Devin --restore
node tools/install-pack.mjs --uninstall
node tools/configure-runtime.mjs --uninstall
```

## 还原与卸载

### Windows

```powershell
# 快速还原 webapp
.\Devin-chinese.ps1 -Action restore

# 完整卸载：还原 webapp + 移除内核语言包 + 还原持久化 locale
.\Devin-chinese.ps1 -Action uninstall
```

完整卸载会把 `~/.devin/argv.json` 中的 `locale` 改回 `en`；仅执行 `restore` 时该配置仍保留为 `zh-cn`。

### 备份与日志

Windows 默认位置：

```text
%LOCALAPPDATA%\Devin-zh-fusion\backups\webapp
%LOCALAPPDATA%\Devin-zh-fusion\logs
```

macOS / Linux 手动教程中通过 `DEVIN_ZH_STATE` 指定状态目录：

```text
macOS:  ~/Library/Application Support/Devin-zh-fusion
Linux:  ~/.local/state/devin-zh-fusion
```

## Devin 自动更新后

Devin 更新通常会覆盖安装目录中的 webapp chunk。中文失效时重新运行安装器即可。补丁器会：

1. 从 `index.js` / `standalone.js` / 入口 chunk 定位当前语言注册表；
2. 识别旧版 `chunk-entry-host-editor-mode-menu-*` 和新版 `chunk-entry-host-standalone-*` 布局；
3. 为新版本文件建立独立备份，不用旧版本备份覆盖新文件；
4. 重新写入 `chunk-zh-fusion.js`、`chunk-zh-review-fusion.js` 和 `chunk-zh-dom-injector.js`。

如果出现“未找到语言注册表 chunk”，说明 Devin 打包结构已变化，需要更新补丁器锚点。

## 翻译边界

### 保留英文

- 推理/模型档位：`Thinking`、`Low`、`Medium`、`High`、`Max`；
- 产品和模型名：`Devin`、`Claude`、`Codex`、`Agents`、`Ultra`、`Pro` 等；
- 技术缩写：`ACP`、`API`、`CLI`、`IDE`、`LLM`、`MCP`、`PR` 等。

### 不翻译

- 用户消息和会话正文；
- Markdown 渲染内容；
- 源码、编辑器内容、终端输出；
- 文件路径和用户输入；
- 示例代码片段。

### 会翻译

- 设置项、按钮、菜单、状态提示；
- 原生 i18next 资源覆盖的 webapp 文案；
- ACP Registry 中当前 46 个 Agent 的功能描述；
- 少量硬编码动态说明文本。

## 安全与隐私

- 默认不需要常驻本地调试端口；DOM 兜底模块作为本地 webapp chunk 运行。
- 补丁只修改 `resources/app/out/vs/workbench/devin-webapp-host/assets/` 下的若干 JS chunk，并新增 zh/dom chunk。
- Windows 补丁不会改写 `Devin.exe`。
- 修改安装目录不是官方支持行为。自动更新、企业安全软件、平台签名机制或未来完整性校验可能影响补丁。
- 原始文件备份保存在当前用户状态目录，卸载时可按字节恢复。

## 故障排查

### 菜单或命令面板仍是英文

检查用户配置是否包含：

```json
{
  "locale": "zh-cn"
}
```

Windows 路径：`%USERPROFILE%\.devin\argv.json`。然后运行综合校验：

```powershell
.\Devin-chinese.ps1 -Action verify
```

macOS / Linux 可分别执行 `install-pack.mjs --verify` 与 `patch-webapp.mjs --devin-root <安装根目录> --verify`；若要运行综合校验，需要先设置 `DEVIN_ROOT` 指向同一个安装根目录。

### Agent / Sessions / Review 仍是英文

1. 完全退出 Devin 后重新运行安装器；
2. 查看状态目录 `logs` 中的最新日志；
3. 如果校验显示 chunk 与资源不匹配，重新执行文件补丁；
4. 如果只有少量文案仍英文，它们可能是新版本新增的硬编码动态文案，欢迎提交截图反馈。

### 启动时仍有完整英文闪变

请先确认已经重启到最新补丁。当前版本包含三项防闪变机制：

- i18next 启动时静态预载中文资源；
- 首个 React root render 等待 i18next 初始化；
- 硬编码动态 DOM 在翻译扫描完成前保持隐藏。

如果仍能看到完整英文界面，请记录出现的位置（主界面、设置页、Agents 页或顶部内核菜单）并反馈；不同位置对应不同修复层。

### 想禁用 DOM 兜底翻译

Windows：

```powershell
.\Devin-chinese.ps1 -Action install -NoDom
```

这会牺牲少量硬编码文案覆盖率，但原生 i18next 层仍会工作。

## 开发与测试

发布仓库不依赖 `node_modules`。开发机上安装 Node.js 22+ 后运行：

```bash
node tests/run-tests.mjs
```

测试覆盖：

- i18next 资源键集、占位符和术语一致性；
- DOM 正则编译、标点兼容和排除区行为；
- 内核语言包安装/校验/卸载沙箱测试；
- 持久化 locale 写入/还原测试；
- webapp 补丁应用、幂等重打和字节级还原测试。

## 目录结构

```text
install-windows.bat          Windows 双击入口
Devin-chinese.cmd               Windows 兼容入口
Devin-chinese.ps1               Windows 主安装/还原/校验入口
src/
  launch.mjs                 一次性重启/启动编排
  injector.mjs               可选 CDP 注入器（诊断/兼容用途）
  dom-script.mjs             MutationObserver 翻译引擎
tools/
  install-pack.mjs           内核语言包安装/校验/卸载
  configure-runtime.mjs      持久化 locale 写入/校验/还原
  patch-webapp.mjs           webapp 补丁/内联 DOM/备份/还原/校验
  verify-install.mjs         综合校验
  prepare/check/llm 等其余脚本  维护者翻译流水线（普通用户无需运行）
translations/
  zh-translation.json        主 i18next 中文资源
  zh-review.json             Review i18next 中文资源
  dom-dict.json              DOM 精确词典
  dom-regex.json             DOM 正则规则
  manual-overrides.json      人工审校覆盖层
  manual-key-overrides.json  模型档位等 key 级覆盖
pack/                        内核中文语言包源码
tests/                       自动化回归测试
docs/TECHNICAL.md            技术文档
docs/RELEASING.md            维护者发布流程
```

更多实现细节见 [docs/TECHNICAL.md](docs/TECHNICAL.md)。

## 致谢

本项目融合并参考了：

- [murasakikaoru/devin-desktop-zh-cn](https://github.com/murasakikaoru/devin-desktop-zh-cn)
- [blcj114514/devin-zh](https://github.com/blcj114514/devin-zh)
- microsoft/vscode-loc 相关语言包资源

第三方资源和详细致谢见 [NOTICE](NOTICE)。

## 许可证

MIT。见 [LICENSE](LICENSE)。
