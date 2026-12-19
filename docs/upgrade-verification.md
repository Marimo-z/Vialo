# Vialo 分阶段升级与验证记录

本地 Windows x64 构建沿用项目版本 1.2.0。安装包未发布。重新打包会覆盖同版本的本地产物。

## 试用入口

- 在已保存的文件下方打开「版本历史」，选择时间对比正文。恢复会打开独立草稿，原文和未保存的修改保留。历史只保留正文，不复制附件。历史面板可设置全局限制，默认 30 天、每篇 50 版、总量 500 MB。快照存放于应用本地数据目录的 history 子目录，正文以明文保存，删除或移出原文件不会立即清理历史。
- 在文件侧栏展开「收藏、标签与反向引用」。标签取自文首元数据 tags。在已保存的工作区文件输入两个左方括号，选择目标后检查标准 Markdown 相对链接。文档改名后可确认更新引用，跳过冲突项。文件夹批量改名和外部改名不自动重写链接。
- 在 AI 对话或写作面板选择「引用文档」。先添加全部文件，再编辑自动分配的节选。后续添加文件会重新分配文本。确认发送时包含系统指令、用户指令和预览中的引用，省略原有对话历史及其他正文。仅使用模拟请求验收。
- 搜索会优先显示有路径的未保存文稿。磁盘搜索仍跳过超过 2 MiB 的文件。单篇 HTML 导出需保留关联文档的相对位置。

## 本次验证

| 项目 | 观测结果 |
| --- | --- |
| 前端 | 49 个测试文件，276 项通过。初次基线有 1 项超时，隔离重跑与最终全量测试均通过 |
| Rust | 15 项通过。另有 1 项磁盘基准单独执行 |
| 界面 | Edge 模拟桌面接口，6 款主题 × 2 种窗口宽度 × 2 种 CSS 缩放。正文与纸面配色对比度 10.7 至 15.33 |
| PDF | 3 页、40 行表格，重复表头、中文搜索、矢量标志和 KaTeX 字体验证通过 |
| Windows 打包 | NSIS 和 MSI 构建完成，未执行安装或外部发布 |

## 性能样本

在本机用 Edge 无头浏览器打开生产构建。每份文稿在开头输入 100 次，记录按键事件至下一次动画帧的 P95。分栏预览记录单次按键至预览 DOM 更新，不计首次装载。样本为无 Markdown 标记的连续英文正文。

| 样本 | 输入 P95 | 预览单次 |
| --- | --- | --- |
| 100 KB | 6.4 ms | 183.4 ms |
| 1 MB | 10.4 ms | 313.6 ms |

同一 1 MB 样本在本轮长文优化前测得 98.5 ms。遇到 Markdown 结构后将启用完整解析，这组数据不代表复杂图表文档、中文输入法或原生 WebView。千篇文档磁盘基准运行 100 次，Rust 调试构建搜索 P95 为 79.7 ms，不含前端等待和渲染。

## 复测

运行前需安装项目依赖、Rust 工具链及 Windows 桌面构建依赖。浏览器脚本需要 Edge、Python Playwright，PDF 检查另需 PyMuPDF。

```powershell
npm test -- --maxWorkers=3
cargo test --locked --manifest-path src-tauri/Cargo.toml
cargo test --locked --manifest-path src-tauri/Cargo.toml benchmark_thousand_notes -- --ignored --nocapture
npm run tauri build
npx vite preview --host 127.0.0.1 --port 15481 --strictPort
```

在另一个终端运行性能和 PDF 脚本。界面脚本检查预打包前的启动页，使用 npm run dev 启动的地址。

```powershell
python -B scripts/benchmark-editor.py http://127.0.0.1:15481
python -B scripts/verify-pdf.py http://127.0.0.1:15481 output.pdf
python -B scripts/verify-workspace-ui.py http://localhost:1420 screenshots
```

## 原生环境仍需验证

- Windows 与 macOS 分别执行真实输入法组词、跨窗口编辑、磁盘空间不足、异常退出恢复和系统打印。当前模拟桥接无法验证这些组合。
- 在一次性工作区内测试另存为覆盖、带附件文档恢复、文件锁和外部应用同时写盘。快照失败时，普通保存支持重试、另存为和单次跳过，另存为覆盖失败会中止。
- macOS 构建、签名与安装未验证。回退前先保留工作区、应用数据中的草稿和版本历史。
