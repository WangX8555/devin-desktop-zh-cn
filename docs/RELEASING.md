# 发布流程

本项目使用与 `package.json` 一致的语义化版本号，Git tag 和 Release 名称不带 `v` 前缀，例如 `1.0.0`、`1.0.1`、`1.1.0`。

## 版本号约定

- **patch**：翻译修正、词典补充、文档修复、安装器小修复；
- **minor**：适配新 Devin 版本、新增平台/界面覆盖、Release 流程改进；
- **major**：安装、卸载或文件布局出现不兼容变化。

## 发布步骤

1. 更新 `package.json` 的 `version`；如果实测 Devin 版本变化，同步更新 `resources/release.json`。
2. 运行完整回归：
   ```powershell
   node tests\run-tests.mjs
   ```
3. 提交并推送 `main`。
4. 创建并推送 tag（不要加 `v`）：
   ```powershell
   git tag -a 1.0.1 -m "1.0.1"
   git push origin 1.0.1
   ```
5. `.github/workflows/release.yml` 会自动创建同名 GitHub Release。
6. 在 GitHub 上编辑 Release 说明，建议包含：
   - 适配的 Devin Desktop / 内核版本；
   - 主要翻译或安装器变化；
   - 升级方式；
   - 已知限制。

普通用户不需要下载额外构建资产；GitHub Release 自动附带的 `Source code (zip)` 就是完整安装包。
