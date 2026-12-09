# 官方登录依赖来源

引入 DCloud 官方仓库 https://github.com/dcloudio/uni-starter 的提交 `f32b26cda8b1e55822d1bd42264a9abdaf93fc2f`。该版本包含 `uni-id-pages` / `uni-id-co` 1.1.27、`uni-id-common` 1.0.19。全部 17 个递归依赖版本记录在 `uni-auth-source.json`，原仓库许可证保存在 `dcloud-uni-starter.LICENSE`，各模块的元数据与说明已保留。

源码以模块形式直接引入，无需手工伪造官方接口。前端位于 `src/uni_modules`；模块内部云端目录被归并到 `uniCloud-alipay`，公共模块的 `file:` 依赖路径按该布局调整。未引入上游示例账号、初始数据或私有配置。

本地适配：

- `uni-id-pages/config.js` 末尾加载 `src/features/auth/login-config.js`，只启用短信验证码登录。
- 注册手机号、短信验证码页面及本地课程演示使用/隐私说明。官方协议组件支持这些本地页面链接。
- 登录页采用牌桌绿色；保留从手机号页到验证码页的返回地址。
- 官方用户 store 移除本项目不用的实名信息请求；资料查询失败保留当前登录身份，账号切换时丢弃旧请求结果。
- 移除服务端与客户端缺短信模板时使用固定测试验证码的分支，并关闭本版不使用的云端账号入口。
- 云端依旧使用官方短信、图形验证码、限流、用户注册及 token 校验逻辑。

升级时应先对比这些适配，再替换模块。`scripts/import-official-auth.mjs` 是本次导入的可追溯脚本，会检查上游提交并拒绝覆盖现有文件；不要把重新运行导入脚本当作日常启动步骤。
