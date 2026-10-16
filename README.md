# 四川麻将记牌与胜率统计

基于 uni-app、Vue 3、uniCloud 的课程设计项目。首版规则采用本项目约定的川麻血战到底不封顶计分；并非声称所有牌桌使用同一套规则。番数和得分由任意精度整数计算，存储为十进制字符串；血流成河只保留扩展说明，在线 AI 暂未配置。

## 本地测试

```sh
npm install
npm test -- --run
```

## HBuilderX 启动

1. 使用 HBuilderX 的“文件 → 导入 → 从本地目录导入”导入源码项目根目录。项目采用 CLI 布局，`manifest.json`、`pages.json` 和页面代码位于 `src/`；根目录包含 `package.json`、`src/` 和 `uniCloud-alipay/`。不要只导入 `src/` 或 `dist/build/app` 来联调云功能。
2. 在仓库根目录打开终端执行 `npm install`，等待与当前 HBuilderX 编译器匹配的 uni-app 依赖安装完成，再重新运行项目。
3. 在 HBuilderX 打开 `src/manifest.json`，通过“基础配置 → uni-app 应用标识”重新获取正式 DCloud AppID；当前仓库中的 AppID 是占位值。
4. 在 `uniCloud-alipay/` 上下文菜单中关联 uniCloud 支付宝云服务空间。阿里云目录是旧版文件，不是本版的部署目标。
5. 项目已包含官方 `uni-id-pages` 短信登录页、`uni-id-co` 和公共模块。运行 `npm run setup:auth` 生成本地私有配置，填写真实 AppID、DCloud 短信凭据及已审核模板，再运行 `npm run check:cloud`。完整步骤见 [支付宝云登录部署](docs/deployment/alipay-login.md)。
6. 按部署文档上传 database schema/indexes（含 `mahjong_device_sessions`）、common 公共模块、`uni-id-co`、`uni-captcha-co`、`mahjong-auth`、`mahjong-game`。需要 AI 预留接口时上传 `mahjong-ai`，它固定返回“AI 推荐接口尚未配置”。
7. 运行 H5 时选择“运行到浏览器”；发布微信小程序时填写真实微信 AppID，并运行到微信开发者工具。真机联调前检查 uniCloud 服务空间、登录短信和平台域名配置。

## 当前边界

规则、牌型、结算、schema、会话过期与账号隔离、云端鉴权和配置工具由 Vitest 覆盖。真实短信收发、uniCloud 云端事务、微信开发者工具及四人牌局仍须按 `docs/testing/manual-acceptance.md` 在已配置的平台环境验收；本地测试或 App 构建通过不代表这些外部服务已部署。

手机号首次验证通过会注册账号。本版只启用短信登录；缺失短信模板会报配置错误，不提供固定验证码或假登录。在线 AI 算法及血流成河仍按原约定保留为扩展。

邀请码用户在同一安装实例关闭、重开 App 后可凭可撤销设备会话自动恢复；手机号用户仍按原有短期 Uni-ID 登录流程。管理员禁用邀请码时须先设 `enabled=false`，再撤销该 uid 的所有设备会话。新版 DB Schema 的跨表权限规则必须先在支付宝云测试空间验证邀请码与手机号两类账号，详见[部署与验收步骤](docs/deployment/alipay-login.md)。

官方模块来源与本地适配记录见 [第三方来源](docs/third-party/uni-auth.md)。不要把 `uni-config-center/uni-id/config.json` 内的密钥放到前端或提交到 Git。

## 四人在线房间发布门禁

在线房间使用支付宝云 `mahjong-room` 鉴权云对象，新增四张房间集合禁止客户端直接读写。严格按[四机发布清单](docs/testing/online-four-phone-checklist.md)执行：备份 schema → 上传新集合/索引 → 上传云对象及 common 依赖 → 绑定同一支付宝云空间 → 重建安装 App；保留旧历史集合及数据。本地 Vitest、App 构建与配置检查均需通过，真实云权限/事务及四台手机验收仍待执行，生产就绪状态未验证。

方言语音与字幕作为后续扩展，本版没有打包音频片段，音频及静音测试不属于当前发布门禁。
