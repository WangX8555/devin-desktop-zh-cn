# Agent Notes

## 常用校验

```powershell
node tests\run-tests.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File .\Devin-chinese.ps1 -Action verify
```

安装/修复文件级补丁：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\Devin-chinese.ps1 -Action install-only
```

## Devin 版本更新后的翻译流水线

1. 先运行 `install-only`，让补丁器定位新版 chunk 并备份原始文件。
2. 用新版**原始备份**提取英文资源，不要用已打补丁的 live 文件：
   ```powershell
   node tools\extract-en-resources.mjs --input <standalone-原始备份路径> --write
   ```
3. 先运行一次 `node tools\rebuild-zh.mjs` 生成 `work/missing-values.json`。缺失值必须按英文 value 精确复用/补译，不能按 key 盲复用；同 key 的英文语义可能已经变化。
4. 将缺失值做成 `work/batches/batch-NN.json`（格式参照既有批次），用 `node tools\llm-translate.mjs --batches NN` 补译，再运行 `node tools\validate-batches.mjs`。
5. 高风险机器翻译（`[object Object]`、组件标签丢失、PR/Autoapprover/Outpost 术语、占位符重复或遗漏）应写入 `translations/manual-overrides.json`。
6. 最后运行 `node tools\rebuild-zh.mjs`、重新 `install-only`，并跑上面的两项校验。

## 注意

- `work/` 是本地翻译流水线 scratch space，已 gitignore。
- `translations/zh-translation.json` 保持 2 空格 pretty-print；`zh-review.json` 目前保持 compact。
- 修改文件级补丁后需要用户完全退出并重启 Devin 才能做界面级验收；不要在用户会话中强杀 Devin。
