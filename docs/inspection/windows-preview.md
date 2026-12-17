# Windows x64 云端测试构建

此阶段只验证增强分支能否构建并安装。安装包沿用当前分支的桌面端功能，未包含原型中的新增入口。请只在临时 Windows 环境中测试，不要把它装到日常使用的电脑上。安装名称、应用标识和协议名已区分，但运行时仍可能访问与原版相同的数据，也不能同时验证两个版本的进程互不影响。

## 在 GitHub 上查看

1. 打开 [增强分支的 Actions 记录](https://github.com/MengKaiTao88/cockpit-tools/actions?query=branch%3Afeature%2Fcodex-auto-inspection)。选择与目标提交对应的 Windows x64 preview 运行。
2. 确认安装验证和上传都已成功。在运行摘要的 Artifacts 区域下载以 `cockpit-inspection-preview-windows-x64-` 开头的压缩包。需要登录 GitHub，附件保留 7 天。
3. 解压后查看 `BUILD.txt` 的来源提交和目标架构。用 PowerShell 在解压目录运行以下命令，核对输出与 `SHA256SUMS.txt` 和构建摘要中的值。

   ```powershell
   Get-FileHash -Algorithm SHA256 -Path .\*-setup.exe
   ```

   摘要用于校验文件完整性，不能替代代码签名。来源不符或校验失败时不要运行安装包。

## 构建触发方式

- 向本 Fork 的 `feature/codex-auto-inspection` 分支推送代码时触发。只修改文档目录或 Markdown 不会重新构建。下一次构建会取消同分支尚在执行的旧构建。
- 重测相同提交可在对应记录中选择 **Re-run all jobs**。按 [GitHub 的手动运行规则](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/manually-run-a-workflow)，工作流进入默认分支后才能使用 **Run workflow**。本阶段保留原有默认分支。
- 使用 GitHub 托管的 Windows 运行器。复用仓库的前端构建、Rust CLI 打包和 Tauri NSIS 打包流程。缓存依赖，本机不需要安装编译工具链。

## 通过条件

- 依赖按锁文件安装，使用模拟响应的更新清单及重试测试通过，TypeScript 检查和前端生产构建成功。
- 仅生成一个 NSIS 安装包，在临时目录静默安装成功。安装后的桌面主程序和命令行程序均为 AMD64。桌面主程序按 [Tauri 打包规则](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.6/crates/tauri-bundler/src/bundle.rs) 在内存中重现 NSIS 标记后对比 SHA-256，命令行程序直接对比编译产物的 SHA-256。
- 仅上传未签名的安装包、校验文件和构建说明。没有发布权限，不生成更新签名，不改动正式版发布清单。

安装验证不会启动桌面程序，不会登录账号，不验证真实数据迁移、巡检功能或升级回滚。签名、跟踪官方新版本和正式分发属于后续工作。
