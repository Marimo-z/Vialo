Vialo Portable · Windows x64 · 1.8.0

简体中文

1. 完整解压至可写的 U 盘目录，例如 E:\Vialo。保留 Vialo.exe 旁的 portable.flag，双击程序启动。没有这个文件时程序会使用电脑上的普通用户配置。
2. 建议将笔记和图片放在同一 U 盘的 Notes 目录，用相对链接引用图片。首次使用请手动打开 Notes。换电脑后，盘符变化不影响盘内工作区。正文中的绝对链接不会被改写。原电脑上的文件不会自动复制。
3. 设置、工作区、草稿和版本保存在 data 中。不要在这里存放自己的笔记。请保护并备份 U 盘，草稿和历史可能含有文章全文。首次启动不导入安装版或旧版用户目录。AI 密钥仅在本次会话有效。
4. 正常退出后再安全弹出。写入失败时不要拔盘，检查可用空间、写保护或连接状态。必要时另存为其他可写位置。紧急另存保留正文及链接文字，无法复制断开的图片。突然拔盘仍可能丢失尚未写完的数据。
5. 同目录升级时先退出并备份，再替换程序和随附说明。保留 portable.flag、data、自己的文档和可选 runtime。
6. 优先使用系统 WebView2。如需在没有 WebView2 的电脑上离线运行，提前从微软下载 x64 Fixed Version，将解压后的整套文件放入 runtime，确保 runtime\msedgewebview2.exe 存在。请自行保持固定版更新。
7. WebView2 缓存及必要的离线组件会使用电脑临时空间。正常退出时清理，异常退出或文件占用后可能有残留。请确认电脑允许从 U 盘和临时目录运行程序。

English

1. Extract the entire ZIP to a writable folder such as E:\Vialo. Keep portable.flag beside Vialo.exe. Without the flag, Vialo uses the ordinary profile on the computer.
2. Open a Notes folder on the same drive and use relative image links. Drive-letter changes are handled for workspace records. Absolute links inside articles are unchanged. Files on another computer are not copied.
3. Settings, workspaces, drafts and history live in data. Keep your own notes outside data. Protect and back up the drive. Drafts and history may contain full articles. No automatic import from the installed app or older user profiles. AI keys last for this session only.
4. Exit before safely ejecting. On write errors, check space, write protection and connectivity. Save a rescue copy elsewhere if necessary. Rescue copies preserve text and links but cannot bring unavailable images along. Disconnecting mid-write can still cause data loss.
5. Before upgrading, exit and back up. Replace the executable and instructions. Keep portable.flag, data, your documents and optional runtime.
6. System WebView2 is preferred. For offline PCs without WebView2, extract Microsoft's entire x64 Fixed Version distribution into runtime so runtime\msedgewebview2.exe exists. Keep this runtime up to date.
7. WebView caches and optional runtime staging use temporary space on the host. Vialo cleans up on normal exit. Locked files or a crash can leave residual files. The PC must permit running applications from USB and temporary storage.

Microsoft WebView2
https://developer.microsoft.com/microsoft-edge/webview2/
