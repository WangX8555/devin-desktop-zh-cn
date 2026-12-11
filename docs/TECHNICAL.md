# 技术文档：Devin Desktop 简体中文汉化融合版

本文面向维护者和贡献者，说明补丁的逆向依据、三层架构、文件布局、备份/还原策略、发布结构和测试方法。

## 1. 背景与逆向结论

新版 Devin Desktop（当前实测 Devin 3.17.16 / 内核 1.141.2）不再是单纯的 Electron + React 静态页面。安装目录中存在两个相互关联的界面层：

```text
D:\Devin\
└─ resources\app\
   └─ out\vs\workbench\
      └─ devin-webapp-host\
         ├─ index.js / standalone.js          # 入口转发文件，约 300 字节
         └─ assets\
            ├─ chunk-entry-host-index-*.js     # React 主入口 chunk
            ├─ chunk-entry-host-standalone-*.js# 新版语言注册表 chunk
            ├─ chunk-entry-host-editor-mode-menu-*.js # 旧版注册表 chunk(部分版本)
            ├─ chunk-zh-fusion.js              # 本补丁生成
            ├─ chunk-zh-review-fusion.js       # 本补丁生成
            └─ chunk-zh-dom-injector.js        # 本补丁生成
```

关键结论：

1. webapp 已经内置 i18next 注册表，但原本只注册英文。
2. 语言注册对象形如：
   ```js
   {code:`en`,label:`English`}
   ```
   其他非英文语言会额外带 `translation` / `review` 动态 import。
3. 当前版本的强制英文门不是简单的字符串 `if(!enabled)`，而是压缩后的结构：
   ```js
   if(!i){to(`en`);return}
   ```
   它受 `enable-localization` 配置影响；未启用本地化时无论 `localStorage` 如何都强制 `en`。
4. 默认语言兜底形如：
   ```js
   localStorage.getItem(key)||`en`
   ```
5. 旧版注册表曾在 `chunk-entry-host-editor-mode-menu-*.js`；新版已迁移到 `chunk-entry-host-standalone-*.js`。因此补丁器不能依赖固定文件名或 hash。
6. 内核 UI 本质仍是 VS Code/Electron 家族，支持 `--locale` 与扩展宿主语言包机制；但新版 CLI 会阻止常规 `--install-extension`，所以语言包需要手工释放并注册。

## 2. 三层架构

### 2.1 内核语言包层

代码：`tools/install-pack.mjs`

目标目录：

```text
%USERPROFILE%\.devin\extensions\devin-zh.devin-language-pack-zh-hans-1.0.0
```

注册文件：

```text
%USERPROFILE%\.devin\extensions\extensions.json
```

行为：

- 优先直接复制仓库中的 `pack/` 源码目录；`pack/` 缺失时回退解压根目录 vsix。
- 若扩展目录已完整存在，幂等跳过复制，避免每次启动复制数百个小文件。
- 若 `extensions.json` 已有同一 identifier，刷新记录并保留已有 metadata；否则追加新记录。
- 修改前在 `%LOCALAPPDATA%\Devin-zh-fusion\backups\extensions-json` 保存初始和修改前副本。
- 支持：
  ```powershell
  node tools/install-pack.mjs
  node tools/install-pack.mjs --verify
  node tools/install-pack.mjs --uninstall
  ```

该层由 `tools/configure-runtime.mjs` 配合激活：安装器把 `"locale": "zh-cn"` 持久化写入 `%USERPROFILE%\.devin\argv.json`。因此普通桌面快捷方式、开始菜单和任务栏图标启动也会进入中文内核，不再依赖专用中文版启动器。`--locale zh-cn` 仅保留为一次性启动 fallback。

### 2.2 原生 i18next 层

代码：`tools/patch-webapp.mjs`

这是覆盖 Agent、Sessions、Review、Settings 等界面的主力层。七处补丁：

| 编号 | 目标 | 操作 |
|---|---|---|
| P1 | 语言注册表 chunk | 在 `en` 后追加 `zh / 简体中文` 注册项 |
| P2 | assets | 写入 `chunk-zh-fusion.js` 和 `chunk-zh-review-fusion.js` |
| P3 | index chunk | 中和 `enable-localization` 未启用时的强制英文分支 |
| P4 | 语言注册表 chunk | 把默认 `||'en'` 改为 `||'zh'` |
| P5 | index chunk/assets | 写入 `chunk-zh-dom-injector.js`，并在 index chunk 首部插入静态 import |
| P6 | 语言注册表 chunk | 静态预载 zh 资源，并让 i18next 初始语言直接使用 `zh` |
| P7 | index chunk | 首个 React root render 前等待 i18next 初始化完成（带超时兜底） |

生成的 zh chunk 采用与宿主 i18next 相同的 ES module default export：

```js
export default { ... };
```

补丁器定位逻辑：

1. 优先解析 `index.js` / `standalone.js` 中当前入口 chunk 引用；
2. 读取 index chunk 的间接 chunk 引用；
3. 用内容特征 `{code:...en...,label:...English...}` + `translation:` 判断哪个文件是语言注册表；
4. 兼容旧版 editor-mode-menu 与新版 standalone 布局；
5. 找不到锚点时明确报错，不做不可靠的大范围替换。

### 2.3 内联 DOM 兜底层

代码：

- `src/dom-script.mjs`
- `translations/dom-dict.json`
- `translations/dom-regex.json`
- 可选兼容工具：`src/injector.mjs`

`tools/patch-webapp.mjs` 会把 `dom-script.mjs` 生成的 MutationObserver 翻译 payload 写入 `chunk-zh-dom-injector.js`，并在 index chunk 首部插入：

```js
import"./chunk-zh-dom-injector.js";
```

静态 import 会随 webapp 自身模块图一起加载，因此普通启动也能执行，不再需要专用中文启动器或常驻 CDP 调试端口。该层不是主要翻译来源，只负责原生 i18next 无法触达的少量硬编码动态文案。

安全边界：

- 排除 `SCRIPT/STYLE/NOSCRIPT/TEXTAREA/INPUT/SELECT/CODE/PRE/KBD/SAMP`；
- 排除 Markdown、代码编辑器、终端等用户内容容器；
- shadow root 深度有限（默认 6 层）；
- DOM 正则按最长模式优先执行；
- 不处理 `*User content*` 相关面板标题；
- 可用 `-NoDom` / `--no-inline-dom` 完全禁用该层。

`src/injector.mjs` 仍保留为诊断和兼容工具；只有显式传 `--cdp-dom` 的启动流程才会使用本地 `127.0.0.1:9333` CDP 注入。

## 3. 备份与还原

### 3.1 状态目录

所有安装器状态默认放在：

```text
%LOCALAPPDATA%\Devin-zh-fusion\
├─ backups\
│  ├─ webapp\backup-manifest.json
│  ├─ webapp\files\assets__<chunk>__<sha256-prefix>
│  └─ extensions-json\
└─ logs\
```

这样用户移动或删除仓库后，恢复所需的原始文件仍保留在用户状态目录中。

### 3.2 备份规则

`tools/patch-webapp.mjs` 对每个被修改 chunk 维护 manifest 记录：

```json
{
  "backup": "assets__chunk-entry-host-....js__<sha256-prefix>",
  "sha256": "...",
  "size": 123456,
  "kind": "registry|index",
  "backedUpAt": "...",
  "source": "current|legacy project backup",
  "product": {
    "executableVersion": "3.17.16",
    "kernelVersion": "1.141.2"
  }
}
```

策略：

- 首次补丁：备份当前未补丁原始文件。
- 已补丁机器升级本仓库：可从旧版 `backups/` 导入已有原始备份，并迁移进状态目录。
- Devin 更新后文件名不变但内容变化：如果当前文件未补丁且 hash 与备份不同，会把它视为新版本原始文件并刷新备份。
- 已补丁且无原始备份：发出警告，不凭空伪造原始文件。

### 3.3 还原规则

`--restore` 时：

1. 定位当前注册表/index chunk；
2. 优先使用 manifest 中的原始备份；
3. 其次兼容旧仓库 `backups/`；
4. 若注册表没有备份，则按精确补丁形状反向移除 zh 注册项并把默认 zh 改回 en；
5. 删除两个 zh chunk 和 `chunk-zh-dom-injector.js`。

index chunk 没有备份时无法安全重建 minified 文件，会明确报告。

## 4. 一键安装器设计

入口链：

```text
install-windows.bat / Devin-chinese.cmd
        │
        ▼
Devin-chinese.ps1
        ├─ tools/install-pack.mjs
        ├─ tools/configure-runtime.mjs
        ├─ tools/patch-webapp.mjs
        ├─ tools/verify-install.mjs
        └─ src/launch.mjs
             └─ src/injector.mjs（可选）
```

重要实现点：

1. **零外部运行时依赖**<br>
   PowerShell 通过 `ELECTRON_RUN_AS_NODE=1` 直接执行：
   ```powershell
   & D:\Devin\Devin.exe tools\patch-webapp.mjs
   ```
   Electron 此时作为 Node 运行时运行，不启动 GUI。
2. **入口路径兼容**<br>
   bat/cmd 不显式写死入口脚本的完整文件名，而是用 `Devin-*.ps1` 通配解析，降低入口命名和编码差异导致的启动失败风险。
3. **状态目录用户隔离**<br>
   如果管理员提权执行，脚本透传原始用户的 `USERPROFILE` / `LOCALAPPDATA`，避免把语言包写进管理员或 SYSTEM 用户目录。
4. **写权限预检**<br>
   在 assets 目录创建并删除临时文件。不可写时交互请求 UAC；非交互模式则明确失败，不静默跳过。
5. **单实例保护**<br>
   `Devin-chinese.ps1` 使用 `Local\DevinZhFusionInstaller` Windows Mutex，阻止两个安装器并发写入同一批文件。写文件采用临时文件 + 拷贝的近似原子策略。
6. **显式确认重启**<br>
   `launch.mjs` 检测到 Devin 正在运行时要求用户输入 `y` 才会关闭并重启。输入空值或其他内容默认取消，不会因意外回车终止用户会话。
7. **按安装路径过滤进程**<br>
   查询 `Win32_Process` 的 `ExecutablePath`，只关闭与当前 Devin.exe 同路径的实例，避免影响其他安装副本。

## 5. 翻译资产管线

当前发布版使用预翻译资源，普通用户不需要本地模型或翻译 fleet。

关键文件：

- `translations/en-translation.json`：主英文源资源
- `translations/zh-translation.json`：主中文资源
- `translations/en-review.json` / `zh-review.json`：Review 资源
- `translations/manual-overrides.json`：按英文值生效的人工审校覆盖层
- `translations/manual-key-overrides.json`：按 i18next key 生效的人工覆盖层（用于模型档位等上下文敏感术语）
- `translations/dom-dict.json` / `dom-regex.json`：DOM 兜底精确词典和正则规则
- `translations/glossary.md`：术语规范

术语约定重点：

- `Agent`、`Outpost`、`Autoapprover`、模型名、平台名保留英文；
- `pull request` 统一为 `PR`（Bitbucket UI 原词例外）；
- `reviewer` 统一为 `评审者`；
- `{{var}}`、`$t()`、`<0>`、命名组件标签必须原样保留。

质量校验包括：

- en/zh 键集完全一致；
- 主资源 35,580 叶、Review 资源 1,541 叶；
- 空译文 0；
- 占位符、嵌套引用、数字/命名组件标签签名一致；
- 长英文漏译检查（当前通过 `verify-install.mjs` 的术语与结构校验覆盖主要回归）。

## 6. 自动测试

`tests/run-tests.mjs` 执行：

1. 所有 `src/*.mjs`、`tools/*.mjs` 语法检查；
2. `test-quality.mjs`
   - 资源键集；
   - 占位符签名；
   - 关键术语；
   - DOM 正则与生成脚本语法；
3. `test-install-pack.mjs`
   - 临时 home 安装；
   - 幂等验证；
   - 保留其他扩展注册；
   - 卸载恢复；
4. `test-runtime-config.mjs`
   - 持久化 `locale` 写入；
   - 保留既有 JSONC 配置；
   - 校验与卸载还原；
5. `test-patcher.mjs`
   - 构造假 Devin 目录；
   - 应用 P1–P7；
   - 二次应用幂等；
   - `--verify`；
   - `--restore` 后与原始文件逐字节比较；
6. `test-dom-injector.mjs`
   - DOM 精确翻译和动态节点翻译；
   - 标点变体兼容；
   - 用户内容和编辑器内容排除；
   - 首屏 root 可见性门禁。

CI 参考 `.github/workflows/test.yml`，在 `windows-latest` 上运行 Node 测试和 PowerShell 解析测试。

## 7. 版本适配边界

补丁器适配的是已经观察到的两类结构：

- 旧版：`chunk-entry-host-editor-mode-menu-*.js` 注册表；
- 新版：`chunk-entry-host-standalone-*.js` 注册表。

未来 Devin 若改变以下任一内容，补丁器会明确失败而不是乱改：

- 语言注册对象形状；
- index chunk 中强制英文门的压缩形式；
- 默认语言读取方式；
- host chunk 引用组织方式。

维护新版本时建议优先在测试虚拟机/沙箱中检查：

```powershell
node tools\patch-webapp.mjs --devin-root <root>
node tools\patch-webapp.mjs --devin-root <root> --verify
```

`resources/release.json` 记录已实测版本，便于发布时标注兼容性。

## 8. 已知限制

1. Windows 一键安装已完成端到端验证；macOS/Linux 目前只有手动命令行教程，尚未完成同等程度的平台验收。
2. 修改的是安装目录下打包产物，Devin 自动更新会覆盖。
3. 企业安全软件可能阻止修改 Program Files 下的应用资源。
4. 未来若官方加入完整性校验，文件补丁可能失效；macOS 修改 `.app` 内资源还会影响签名状态。
5. DOM 层为视觉兜底，不能也不可能覆盖所有动态硬编码文案；原生资源层仍是主力。
6. 默认 DOM 兜底作为本地 webapp chunk 内联运行，不依赖常驻调试端口；`src/injector.mjs` 仅在显式诊断/兼容模式下使用本地 CDP。

## 9. 发布注意事项

- 不要提交 `work/`：其中包含本地机器翻译模型与数 GB 临时产物。
- 不要提交 `backups/`：这是本机 Devin 原始 chunk 备份。
- `pack/` 是内核语言包发布源；vsix 是生成物，当前默认不纳入 git。
- 保留 `LICENSE` 与 `NOTICE`，尤其不要删除 microsoft/vscode-loc 与上游汉化项目 attribution。
- 发布 Release 时更新 `resources/release.json` 中的已实测版本。
