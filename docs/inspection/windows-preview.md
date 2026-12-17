# Windows x64 云端测试构建

首轮打包基线和包含巡检入口的测试包通过来源提交区分。请只在临时 Windows 环境测试，避免接触真实账号。安装名称、应用标识和协议名已区分，运行时仍可能访问与原版相同的数据。不要同时运行原版和测试版。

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
- 默认分支只有一份新增的 [定时巡检工作流](https://github.com/MengKaiTao88/cockpit-tools/actions/workflows/inspection-stable.yml)。每天按 UTC 02:23 和 14:23 计划检查官方稳定版，也可手动触发。相同、旧版、草稿或预发布不构建。对新正式版校验标签与提交，在临时检出中合并并调用增强分支的工作流。合并冲突或校验失败时停止，不回写任何源码分支。成功记录按增强提交与官方提交缓存，缓存过期后可能重新验证。
- 重测相同提交可在运行记录中选择 **Re-run all jobs**。仅安装阶段失败且临时构建缓存仍在时，可选 **Re-run failed jobs**。
- 使用 GitHub 托管的 Windows 运行器。复用仓库的前端构建、Rust CLI 打包和 Tauri NSIS 打包流程。缓存依赖，本机不需要安装编译工具链。

## 通过条件

- 依赖按锁文件安装，执行 TypeScript、发布脚本和模拟更新测试。在隔离浏览器中验证入口、巡检、任务、断连和窄窗。原生适配器使用临时端口上的模拟服务。
- 仅生成一个 NSIS 安装包，在临时目录静默安装成功。安装后的桌面主程序和命令行程序均为 AMD64。桌面主程序按 [Tauri 打包规则](https://github.com/tauri-apps/tauri/blob/tauri-cli-v2.12.6/crates/tauri-bundler/src/bundle.rs) 在内存中重现 NSIS 标记后对比 SHA-256，命令行程序直接对比编译产物的 SHA-256。
- 仅上传未签名的安装包、校验文件和构建说明。没有发布权限，不生成更新签名，不改动正式版发布清单。

安装使用另一台临时 Windows 运行器，无需在安装步骤配置编译工具链。通过独立作业输出的哈希验证暂存文件，检查产物中是否出现测试标记。使用应用内置的隔离 WebView2 测试模式启动已安装程序，确认主界面加载。该模式禁用生产业务命令，不登录账号。若仍有上一个成功构建的测试包，先装旧包，再装新包，最后回装旧包，检查主程序哈希和合成文件。是否实际执行回退以 BUILD.txt 为准。

测试不涵盖真实数据格式迁移、带签名的应用内更新或跨版本的实际助手数据读取。签名密钥、独立公钥与清单、发布审批、可恢复的数据备份和兼容性演练就绪之前，保持更新关闭。请勿把测试包作为正式升级包分发。
