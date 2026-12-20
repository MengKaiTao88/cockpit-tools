# Cockpit 网页工作台

本目录保存 4399 工作台的 React 前端、共用模块、巡检接口适配和模拟测试。网页代码基于 [toSub2 v1.7.1](https://github.com/poxiao33/toSub2) 修改，保留了 [MIT 许可](LICENSE) 和 [shadcn/ui 许可](web/src/components/ui/LICENSE.md)。

## 本地构建和测试

使用 Node.js 22.12 或更新版本，在仓库根目录执行以下命令。

```sh
cd web-workbench
npm ci --ignore-scripts
npm test
```

`npm test` 先构建网页，再运行单元测试和基于 jsdom 的模拟交互测试。测试不需要真实账号、模型或短信服务。只构建网页可运行 `npm run build:web`，输出在 `web/dist/`。

## 目录和使用范围

- `web/src/` 包含工作台页面、组件和样式。测智界面在 `PelicanQuality.jsx`，状态与视觉判定在 `pelican-model.mjs` 和 `pelican-verdict.mjs`。
- `src/` 包含工作台统计、订单备注、巡检接口校验、账号池数据过滤和动画渲染等模块。
- `test/` 使用模拟响应检查页面交互、配置保存、进度、停止、判分和断连等行为。

实际使用需要本机工作台提供同源 `/api/` 接口，包括 `/api/bootstrap`、`/api/workspace`、`/api/cockpit/pool` 和 `/api/cockpit/pool/inspection`。单独托管静态文件无法执行真实业务。本目录不含私有助手、登录和接码自动化服务，也不含个人配置、账号、密钥、日志或历史图片。请勿把本机数据目录复制到仓库。
