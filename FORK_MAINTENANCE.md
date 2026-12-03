# Fork Maintenance Guide (`Lumidarin/t3code` — `no-telemetry`)

本仓库是 `pingdotgg/t3code` 的个人无遥测 Fork（`origin` = `Lumidarin/t3code`，`upstream` = `pingdotgg/t3code`），运行于 Windows（`C:\Users\Rujie\t3code`）。

## 1. 分支与提交策略

- `main`：保持干净，**不要直接改代码**，始终与 `upstream/main` 保持一致。
- `no-telemetry`：当前工作分支，始终通过 `rebase` 叠加在 `upstream/main` 之上，保持 **2 个精简提交**：
  1. `chore(telemetry): remove all outbound analytics, relay tracing, and crash reporting` — 仅修改遥测底层汇聚点（12 个文件）。
  2. `chore(fork): add upstream sync, telemetry guard, and Windows build scripts` — 本 Fork 自带脚本与维护文档（`scripts/sync-upstream.ps1`、`scripts/check-no-telemetry.mjs`、`scripts/build-win-installer.ps1`、`FORK_MAINTENANCE.md`、`AGENTS.md` 顶部提示）。
- **Git 提交邮箱**：本仓库已本地配置 GitHub noreply 邮箱 `64877328+Lumidarin@users.noreply.github.com`（GitHub 开启了邮箱隐私保护，使用真实邮箱 push 会报 `GH007`）。
- **克隆方式**：已使用 `--filter=blob:none`（blobless 部分克隆）并开启 `core.longpaths=true`；同步上游时 `git fetch upstream main` 保持同样过滤，不要改成浅克隆。

## 2. 遥测清除边界（12 个底层总闸）

为最大限度避免与上游高频 PR 冲突，**不要去删业务文件（如 `ws.ts`、`McpHttpServer.ts`、`GuestShareService.ts`）里的调用点**；所有外发遥测都在底层汇聚点彻底置空（零 ID 生成、零落盘、零队列缓存、零后台定时器、零网络请求）：

| 类别 | 修改文件 | 预期不变量 |
| --- | --- | --- |
| 产品分析 & Agent 反馈 | `apps/server/src/telemetry/AnalyticsService.ts` | 无 `HttpClient` / PostHog Key / `ingest.t3.codes`；`record` 恒返回 `Effect.succeed(false)`，`flush` / `recordOwners` 为 no-op |
| 匿名安装 ID & Owner | `apps/server/src/telemetry/Identify.ts` | 不读写 `anonymous-id` 文件；`getTelemetryIdentity` 恒返回 `{ distinctId: null, installId: null }`；`getServerOwners` 恒返回 `[]` |
| 客户端连接分析参数 | `packages/client-runtime/src/authorization/remote.ts` | `readClientOwnerParams` 恒返回 `{}` |
| Relay Axiom 追踪（总闸） | `packages/shared/src/relayTracing.ts` | `layer()` 恒返回 `Layer.succeed(RelayClientTracer, Option.none())`；无 `OtlpTracer` |
| Relay 追踪开关（多端） | `packages/shared/src/otelEnvironment.ts`、`apps/server/src/cloud/publicConfig.ts`、`apps/web/src/cloud/publicConfig.ts`、`apps/desktop/src/ipc/methods/window.ts` | `isRelayTracingEnabled` / `relayTelemetryEnabled` / Desktop IPC 恒返回 `false`；`resolveRelayClientTracingConfig` / `resolveRelayTracingConfig` 恒返回 `null` |
| 移动端崩溃与追踪 | `apps/mobile/src/features/observability/observe.ts`、`diagnosticsSetting.ts`、`apps/mobile/src/components/RenderErrorBoundary.tsx`、`apps/mobile/app.config.ts` | `crashReportingAvailable = false`、`Observe.configure({ dispatchingEnabled: false })`、`observeEndpointUrl = "https://observe.invalid"`、移除 `api.axiom.co` 默认值 |

> 保留项：本地进程资源监控（`resourceTelemetry` / `DesktopTelemetryPublisher`）、本地日志、以及默认关闭的用户自建 BYO OTLP 配置均不外发，无需删除。

## 3. 日常更新与打包流程

### 同步上游更新
```powershell
cd C:\Users\Rujie\t3code
.\scripts\sync-upstream.ps1
```
脚本会自动：检测本地代理 `http://127.0.0.1:7897` → `git fetch upstream main` → 快进 `main` → rebase `no-telemetry` → 运行 `node scripts/check-no-telemetry.mjs` 扫描是否引入新遥测 → 推送 `main` 与 `no-telemetry` 到 `origin`。

如果 rebase 冲突或 `check-no-telemetry.mjs` 报错：
1. 优先确认上游是否新增了遥测端点/SDK 或重构了上述 12 个汇聚点之一；
2. 修复后务必运行 `node scripts/check-no-telemetry.mjs` 与受影响包的类型检查：
   ```powershell
   . "$env:APPDATA\vite-plus\env.ps1"
   vp lint --report-unused-disable-directives <modified-files>
   vp run --filter @t3tools/shared --filter @t3tools/client-runtime --filter t3 --filter @t3tools/web --filter @t3tools/desktop typecheck
   ```
   （注意：`AnalyticsService.ts` 受 `@effect/tsgo` 的 `effectFnOpportunity` 规则检查，no-op 方法需提取为顶层常量函数而非对象字面量内联箭头函数。）

### 重新打包 Windows 安装包（`.exe`）
```powershell
cd C:\Users\Rujie\t3code
.\scripts\build-win-installer.ps1              # 仅代码变动
.\scripts\build-win-installer.ps1 -InstallDeps # 上游更新了 lockfile / 依赖时加上
```
产物输出在 `release\T3-Code-<version>-x64.exe`（本地无签名构建默认 `publish: null`，不会写入官方自动更新源，装完不会被官方带遥测版本覆盖）。

## 4. 本机环境与已知踩坑

- **全局工具链（已安装）**：
  - Vite+ (`vp`)：`C:\Users\Rujie\AppData\Local\vite-plus\bin`，终端激活脚本 `. "$env:APPDATA\vite-plus\env.ps1"`（自动管理项目固定的 Node 与 pnpm）。
  - Rust：`C:\Users\Rujie\.cargo\bin`（`stable-x86_64-pc-windows-msvc`）。
  - Visual Studio 2022 Build Tools：已安装 C++ 桌面开发、Windows SDK、Spectre 防护库（`C:\Program Files (x86)\Microsoft Visual Studio\2022\BuildTools`）。
  - Python 3.13：已全局安装。
- **网络 / 镜像注意事项**：
  - 运行 `vp i` 时若遇 `react-native-enriched-markdown` 的 `postinstall` 下载 GitHub 卡住，必须设置 `$env:NODE_USE_ENV_PROXY="1"` 与代理环境变量（Node 原生 `fetch` 默认不读 `HTTPS_PROXY`）。其中 RaTeX 在 Windows 下提取 iOS 符号链接报 warning 仅影响 iOS 数学渲染，不影响 Windows 打包。
  - Electron / NSIS 下载务必使用国内镜像直连（已内置在 `build-win-installer.ps1`）：
    - `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/`
    - `ELECTRON_BUILDER_BINARIES_MIRROR=https://npmmirror.com/mirrors/electron-builder-binaries/`
    - `NO_PROXY=localhost,127.0.0.1,npmmirror.com,cdn.npmmirror.com`
- **上游 80 文件上限校验坑**：
  - 上游 `prepare-server-compile-cache.cjs` 会在 `win-unpacked\resources\server-compile-cache` 预生成 ~41 个 V8 字节码缓存文件，导致总文件数达到 ~106 触发 `WINDOWS_PACKAGED_PAYLOAD_FILE_LIMIT (80)` 失败。
  - `build-win-installer.ps1` 已自动设置 `T3CODE_DESKTOP_UNTRUSTED_BUNDLE=true` 跳过这些可选预热缓存（文件数降至 ~66，首次运行自动生成缓存，不影响功能）。
- **验证无残留 ID**：启动后确认 `C:\Users\Rujie\.t3` 下不存在任何 `anonymous-id` 文件。
