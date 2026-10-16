# 支付宝云双入口登录部署

项目有两个独立登录方式：预先发放的长期邀请码，以及 DCloud 官方的手机号短信验证码登录。邀请码不依赖短信服务；手机号登录仍需要 DCloud AppID、短信服务配置，以及支付宝云空间中的部署。下面的初始化和检查只操作本地文件，不会上传云端，也不会发送短信。

邀请码登录后，App 在本机保存随机设备凭据；重新启动时由 `mahjong-auth.restoreInviteSession` 换取短期 Uni-ID token。设备凭据没有固定有效期，但主动退出或管理员禁用会使它失效。卸载 App、清除应用数据后需要重新输入邀请码。手机号登录不使用此设备会话。

## 1. 打开源码项目并关联空间

HBuilderX 打开的根目录应为 `D:\Codex\database\.worktrees\sichuan-mahjong-tracker-impl`。该目录同时包含 `package.json`、`src` 和 `uniCloud-alipay`。不要将 `dist\build\app` 当成云开发源码项目。

右键 `uniCloud-alipay`，关联你的 **uniCloud 支付宝云服务空间**。阿里云与支付宝云是两个独立服务空间，现有阿里云的数据不会自动迁入。

在 HBuilderX 中打开 `src/manifest.json`，获取并填写正式 **DCloud AppID**。当前的 `__UNI__SICHUAN_MAHJONG_TRACKER` 是占位值，不能用于正式账号配置。DCloud AppID 不是支付宝小程序 AppID，也不是服务空间 ID。

## 2. 生成仅存本地的配置

在项目根目录终端执行：

```powershell
node scripts/setup-unicloud-auth.mjs
```

脚本从无密钥的模板生成 `uniCloud-alipay/cloudfunctions/common/uni-config-center/uni-id/config.json`，并使用系统密码学随机数生成 32 字节的 `tokenSecret`。这个文件已被 Git 忽略。脚本不显示密钥，也拒绝覆盖已有文件；已有配置请直接在本地编辑。

需要填写或核对的字段：

| 字段 | 内容 |
| --- | --- |
| `dcloudAppid` | 与 `src/manifest.json` 完全一致的正式 DCloud AppID |
| `tokenSecret` | 初始化脚本生成的随机值，保留并妥善备份 |
| `passwordSecret` | 模板已使用官方支持的 `hmac-sha256`、版本 `1`，无需自行发明密码算法 |
| `service.sms.name` | 与短信模板中应用名称变量对应的名称 |
| `service.sms.smsKey` / `smsSecret` | DCloud 短信服务控制台取得的凭据 |
| `service.sms.codeExpiresIn` | 验证码有效期，单位秒，默认 `180` |
| `service.sms.scene["login-by-sms"].templateId` | 已审核通过的登录短信模板 ID；注意场景名中有连字符 |

脚本也可以读取预先注入的私有环境变量 `DCLOUD_APPID`、`UNICLOUD_SMS_KEY`、`UNICLOUD_SMS_SECRET`、`UNICLOUD_SMS_TEMPLATE_ID`。它不读取命令行明文密钥，也不会修改 `manifest.json`。没有环境变量时，短信字段保持空白供你在本地填写。

本项目导入版本的官方 `uni-id-co/lib/utils/sms.js` 直接调用 `uniCloud.sendSms`，使用上述 `smsKey`、`smsSecret`、模板 ID 及 `name/code/action/expMinute` 模板变量。不要填写支付宝开放平台密钥、阿里云 AccessKey，或将云空间 ID 当成短信凭据；本版本没有读取 `service.sms.appid`。短信服务是另行开通和配置的服务，选择支付宝云不会自动完成短信配置。[DCloud Uni-ID 配置说明](https://doc.dcloud.net.cn/uniCloud/uni-id/summary)、[DCloud 短信服务](https://doc.dcloud.net.cn/uniCloud/sms/intro)

## 3. 生成邀请码并进行服务端校验部署

管理员在项目根目录本地执行（请替换成真实称呼，不要把发放文件发到群聊或提交 Git）：

```powershell
node scripts/generate-invites.mjs --names "甲,乙,丙,丁"
```

工具会在 `.local-invites/` 生成 `issued-codes.txt`（仅此文件含明文）和两个摘要/用户导入文件。通过安全的一对一渠道把每个人自己的码单独发给本人。登录邀请码是每个用户独立账号凭据，不是一个所有人共用的公开注册码；不要放进 App、源码、二维码公共页、日志或云端明文数据库。

如需给已存在用户换码以保持原账号 UID：

```powershell
node scripts/generate-invites.mjs --names "甲" --uids "该用户的原UID"
```

此时 `uni-id-users.init_data.json` 为空，不要导入覆盖用户；从生成的 `mahjong_invites.init_data.json` 取该 `_id` 的摘要，在云数据库安全地更新该用户对应的 `mahjong_invites` 记录（替换 `code_hash`、更新时间并设为启用）。旧码立刻失效，新码单独交付给本人。停用用户的完整步骤见下文；不要向我、聊天或 Git 提供真实邀请码。

在 HBuilderX 同一支付宝云空间上传：

1. `mahjong_invites`、`mahjong_invite_attempts`、`mahjong_device_sessions` 的 schema/索引；客户端权限均关闭。`mahjong_device_sessions` 中只能看到设备秘密的 SHA-256 摘要，不能导入明文凭据。
2. `mahjong-auth` 云对象及其 `uni-id-common` 本地依赖。
3. 用 HBuilderX/控制台导入 `uni-id-users.init_data.json` 和 `mahjong_invites.init_data.json`。这两个文件都只有用户资料及邀请码 SHA-256 摘要；绝不能导入 `issued-codes.txt`。

确认正式 DCloud AppID 和 Uni-ID token 配置有效后，可以先只验邀请码。两种方式会各自使用自己的 Uni-ID UID，牌局/统计数据隔离，不支持自动绑定或合并。邀请码登录云端只保存摘要、按 IP 摘要计数限速；错误或禁用码提示相同。

## 4. 运行本地检查

```powershell
# 仅检查邀请码登录依赖（仍检查正式 AppID、Uni-ID token 配置及云模块依赖）
node scripts/check-unicloud-config.mjs --invite-only

# 如果要验收手机号短信登录，再执行默认完整检查
node scripts/check-unicloud-config.mjs
```

邀请码模式会明确报告短信配置被跳过，仍确认 AppID 匹配、token/password 配置、有效期及云对象声明的所有 `file:` 公共模块依赖。默认模式还要求登录短信模板及短信服务字段齐全。只报告字段名，不输出密钥内容。检查通过只表示本地配置完整，不代表云端部署已验证。

## 5. 上传到同一个支付宝云空间

在 HBuilderX 项目树执行以下操作：

1. 上传 `uniCloud-alipay/database` 内的 schema 和索引。包括新增 `mahjong_device_sessions.schema.json`/`.index.json`，更新后的 `mahjong_*` 与 `uni-id-users` 权限规则，以及 `uni-id-roles`、`uni-id-permissions`、`uni-id-log`、验证码及设备所用的 `opendb-*` 等已导入定义。不要选择“清空数据”，也不要导入其他项目的测试账号。
2. 上传 `cloudfunctions/common` 的公共模块，特别是含本地 `uni-id/config.json` 的 `uni-config-center`，以及 `uni-id-common`、`uni-captcha`、`uni-open-bridge-common`、`uni-cloud-s2s`。
3. 上传部署云对象 `mahjong-auth`、`mahjong-game`、`uni-id-co`、`uni-captcha-co`，让 HBuilderX 同时处理各自声明的公共模块依赖。如果更新了公共模块配置，再重新部署依赖它的云对象。
4. 在控制台确认上述云对象和数据表都在关联的同一支付宝云空间。`mahjong-ai` 仍是预留接口，手机号登录不依赖在线 AI 服务。

上传顺序建议：先备份旧 schema，上传新集合及索引，再上传 `mahjong-auth` 和 `mahjong-game`，最后上传更新过的 `mahjong_*`/`uni-id-users` Schema 并运行下方验收。不要只更新 App：旧云函数不认识设备会话。权限表达式使用 DCloud 文档支持的 `get(...)` 跨表读取，但本地 Vitest 只能检查表达式存在，**不能证明支付宝云对无邀请码记录的手机号 UID 的求值结果**；未通过真云空间权限探针前不得正式启用新版。

### 禁用邀请码和撤销设备

只在受信任的 uniCloud 控制台操作，不在 App 内提供管理员接口：

1. 根据 uid 找到 `mahjong_invites` 记录，先把 `enabled=false`。这一步立即阻止下一次恢复和新版云对象请求。
2. 在 `mahjong_device_sessions` 按同一 uid 筛选，把所有尚未撤销的记录的 `revoked_at` 更新为当前毫秒时间戳；确认筛选结果与更新数量。该集合禁止客户端读写。
3. 用已登录设备的旧 token 验证牌局云对象及 ClientDB 均被拒绝，再重新启用邀请码测试：已撤销的设备凭据不得复活，用户须重新输入邀请码。

在线主动退出先请求撤销本机设备，再注销 Uni-ID 并清除本机资料。离线退出会立即清除本机凭据，但无法同时撤销云端记录；若凭据此前被复制，需管理员按上述步骤禁用邀请码。不要把 `deviceCredential`、邀请码、完整 token 复制到日志、截图、工单或仓库。

`uni-id-co/package.json` 已声明 `uni-cloud-sms` 等官方扩展依赖。若控制台提示短信服务未开通或扩展不可用，按提示在对应空间完成开通；不要删除扩展声明来绕开错误。[uniCloud 公共模块说明](https://doc.dcloud.net.cn/uniCloud/cf-common)、[Uni-ID 云对象](https://doc.dcloud.net.cn/uniCloud/uni-id/cloud-object)

## 6. 手机验收

使用 HBuilderX 顶部“运行”菜单从源码项目运行到安卓手机。“我的”→“选择登录方式”可进入邀请码或手机号验证码登录。

- 邀请码：用管理员单独发放的码登录。无需开通短信服务。验证至少两个邀请码登录后各自创建牌局，确认不同 UID 看不到对方的数据。
- 手机号：输入自己的手机号，完成图形验证码并获取真实短信验证码。首次验证码登录会按 Uni-ID 规则创建账号，且与邀请码账号分开。

登录后检查昵称/手机号展示、关闭重开 App 后的登录状态、创建玩家与牌局、退出登录后重新进入受保护页面，以及第二个账号看不到第一个账号的数据。验证码错误、过期、登录状态失效时应有明确提示。不要使用固定验证码或手工写入 token 来代替验收。

新版还必须在**测试空间**分别验证：邀请码登录后立即重开与短期 token 超过两小时后重开，均自动恢复原 UID；断网重开保留设备凭据但不可读写云数据，联网后手动重试可恢复；一台设备退出不影响另一台；管理员禁用后，另一台设备已有的未过期 token 不能再读取 `mahjong_players`、牌局、结算、战绩或 `uni-id-users` 资料，也不能新增/修改玩家；重新启用不复活被撤销的会话。使用一个没有 `mahjong_invites` 记录的手机号测试账号，验证原有登录、资料、牌局读写仍正常。这些检查必须在实际支付宝云上完成，失败时恢复备份 schema 并停止新版发布。

常见错误：

| 现象 | 核对事项 |
| --- | --- |
| `Invalid config file` / `tokenSecret` 缺失 | 本地配置是否生成、`uni-config-center` 是否和云对象一同上传 |
| 当前应用找不到配置 | `dcloudAppid` 与本次编译的 `manifest.json` AppID 是否一致 |
| 短信模板未配置 | 精确核对 `service.sms.scene["login-by-sms"].templateId` |
| 图形验证码无法加载 | `uni-captcha` 公共模块、`uni-captcha-co` 和数据库定义是否已上传 |
| 短信发送失败 | 查看该空间云日志及短信控制台中的凭据、审核状态和余额，不反复点击发送 |
| `uniCloud` 未关联空间 | 从源码根目录关联 `uniCloud-alipay` 并由 HBuilderX 菜单运行 |
| 邀请码无效 | 确认发放的完整码无空格错误、用户对应摘要记录已导入且 `enabled` 为 `true` |
| 邀请码尝试过多 | 等待限流窗口结束；不要反复尝试或公开分享邀请码 |

正式发布前需将登录模块的服务协议、隐私政策替换为真实运营主体发布的内容。课程演示配置不代表完成应用商店发布审核。

## 四人在线房间新增发布门禁

在线房间按[四机发布清单](../testing/online-four-phone-checklist.md)的顺序执行：先备份当前支付宝云 schema 和索引，再上传 `mahjong_rooms`、`mahjong_room_members`、`mahjong_room_events`、`mahjong_room_limits` 新集合/索引，再上传 `mahjong-room` 与声明的 common 依赖，绑定同一支付宝云空间，最后重建并安装 Android App。此顺序适用于新增在线房间；前文登录迁移检查仍需保留。禁止清空或覆盖旧历史集合数据。

四张在线表必须禁止客户端全部读写，房间请求在 `_before` 验证 Uni-ID；响应只公开调用者自己的手牌，不公开牌墙及其他人的手牌或私有事件载荷。本地合同测试仅验证代码约束，不能替代真实云端权限与事务探针。当前未执行真实支付宝云或四机验证，生产就绪状态未验证。方言语音与字幕延期，本版无音频资源，音频、静音及字幕不是当前发布门禁。
