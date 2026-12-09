# 支付宝云账号密码登录部署

本版使用一个**可重复使用的共用邀请码**作为注册门槛。每位用户注册独立的用户名和密码，之后不再输入邀请码。Uni-ID 负责密码强度、哈希、密码错误限制及短期 token；`mahjong-auth` 的设备会话负责关闭、重开 App 后自动恢复，直到主动退出。邀请码明文只保留在管理员本机，不写入 App 或云数据库。当前版本不使用短信验证码。

## 1. 打开源码并关联支付宝云

HBuilderX 导入 `D:\Codex\database\.worktrees\sichuan-mahjong-tracker-impl`，不要导入 `dist\build\app` 作为云开发源码项目。右键 `uniCloud-alipay`，关联你的 **uniCloud 支付宝云服务空间**。在 `src/manifest.json` 获取正式 DCloud AppID。`__UNI__SICHUAN_MAHJONG_TRACKER` 是占位值。

在根目录执行 `npm install`。在 `src/manifest.json` 填入正式 AppID 后，执行：

```powershell
node scripts/setup-unicloud-auth.mjs
node scripts/check-unicloud-config.mjs
```

`setup-unicloud-auth.mjs` 只在 `config.json` 不存在时创建它；已有配置直接编辑。`uniCloud-alipay/cloudfunctions/common/uni-config-center/uni-id/config.json` 已被 Git 忽略，须确认 `dcloudAppid` 与 manifest 一致、`tokenSecret` 为稳定的随机密钥、`passwordSecret` 为有效的 Uni-ID 配置。留空短信字段不会妨碍本版注册登录。配置检查只验证本地字段与公共模块依赖，不连接云端。

## 2. 生成唯一的邀请码

在项目根目录运行一次：

```powershell
node scripts/generate-shared-invite.mjs
```

脚本在被 Git 忽略的 `.local-invites/shared-时间/` 中创建两个文件：

| 文件 | 用途 |
| --- | --- |
| `shared-invite.txt` | 唯一的明文邀请码；管理员向注册者发放，**不上传** |
| `mahjong_registration_invites.init_data.json` | 只有邀请码 SHA-256 摘要，导入云数据库 |

脚本每运行一次都会生成一个**新码**。若已有用户使用旧码注册，想换码时必须在同一云空间更新 `mahjong_registration_invites` 的 `_id=main` 记录，新码生效后旧码不能再用于注册；已注册账号仍可用用户名和密码登录。不要将任何邀请码发到聊天或提交到 Git。

## 3. 上传顺序

先备份当前服务空间的 schema 和数据，不要清空旧集合。

1. 上传 `uniCloud-alipay/database/mahjong_registration_invites.schema.json`、`mahjong_username_claims.schema.json`（两者客户端读写全部关闭）、`mahjong_invite_attempts.schema.json`、`mahjong_device_sessions.schema.json` 与 `.index.json`，以及更新后的 `uni-id-users.schema.json`。原有 `mahjong_*` 牌局集合及权限继续保留。
2. 用 HBuilderX 或控制台将 **`mahjong_registration_invites.init_data.json`** 导入 `mahjong_registration_invites`。确认集合里只有 `_id=main`、`code_hash`、`enabled=true` 和时间戳；不要导入 `shared-invite.txt`，也不要再运行旧的多邀请码导入脚本。
3. 上传 `cloudfunctions/common` 中 Uni-ID 依赖和私有 `uni-config-center` 配置，再上传 `uni-id-co`、`mahjong-auth`、`mahjong-game`、`mahjong-room`。更新公共模块后重新部署依赖它的云对象。
4. 确认 App 和以上云对象都绑定**同一个**支付宝云空间；使用 HBuilderX 从源码项目重新运行到手机。

联机房间还依赖四份 schema：`mahjong_rooms`、`mahjong_room_members`、`mahjong_room_events`、`mahjong_room_limits`。部署或更新联机功能前，分别在 HBuilderX 的 `uniCloud-alipay/database` 下把对应 `.schema.json` 上传到同一支付宝云空间。房间从大厅开始对局时会把 `state` 从 `null` 改成完整牌局对象；旧版 `mahjong-room` 云对象对该字段使用普通 `update`，可能出现 `Cannot create field 'baseScore'` 写入错误。必须重新上传整个 `mahjong-room` 云对象，使其使用字段替换操作；只上传 schema 无法修复该错误。无需清空现有房间数据；上传后在手机房间页点“立即重连”，再试一次开局。

`uni-id-co` 仅开放 `registerWithSharedInvite` 和 `loginUsername` 两个注册/登录方法；普通 `registerUser`、短信登录及其它账号入口不开放。旧的 `mahjong-auth.loginWithInvite` 仅供既有独立邀请码账号迁移期兼容，新 App 没有对应页面。旧用户数据不会删除或自动合并到新账号。

旧账号的 `restoreInviteSession` 仍可恢复现有设备。若管理员决定停用某个**旧独立邀请码账号**，先将该 uid 在 `mahjong_invites` 的 `enabled=false`，再把该 uid 的 `mahjong_device_sessions.revoked_at` 更新为当前毫秒时间戳。新共用邀请码的 `enabled=false` 只会停止**新注册**，不会注销已经注册的用户名账号；停用某个用户名账号应将其 `uni-id-users.status` 设为禁用，并撤销该 uid 的设备会话。操作前先备份，避免误停其他用户。

## 4. 真机验收

1. 在手机上用共用邀请码注册 `alice`，设玩家名称；退出后只输入用户名和密码登录。关闭、强制结束并重开 App，确认自动恢复同一 UID。
2. 在第二台手机用**同一个**邀请码注册 `bob`，确认 UID 与 `alice` 不同，互相看不到个人牌局与战绩。
3. 用错误邀请码注册、重复用户名注册、错密码登录，确认分别被拒绝。确认 `uni-id-users.password` 是哈希而非明文，`mahjong_registration_invites` 只有摘要。
4. 主动退出后重开 App，确认需重新输入用户名与密码。若断网重开，保留设备凭据但不访问云端数据；联网后在登录页重试恢复。
5. 在测试空间验证新 `uni-id-users` Schema 的权限、四人房间鉴权与牌局读写。测试空间通过后再更新正式空间；本地 Vitest 和 App 构建无法证明云端事务与权限表达式正确。

若注册页提示邀请码无效，先核对输入的完整 32 位码、`mahjong_registration_invites` 的 `_id=main` 记录、`enabled=true`，以及 App 所连的空间。若登录失败，检查正式 AppID 与 Uni-ID 配置、云对象是否已重新上传。不要把密码、邀请码、设备凭据或完整 token 复制到截图和工单。

## 联机房间自动刷新与清理

重新上传 `mahjong-room` 云对象时，连同其 `package.json` 一起上传，并在支付宝云控制台确认 `roomCleanup` 定时触发器已创建。触发器每分钟检查一次房间。大厅连续 5 分钟没有客户端成功连接会删除房间、成员和公共事件记录；进行中的对局保留 30 分钟重连窗口。旧版房间没有活动时间，首次清理会先补一个时间戳，满一个宽限期后才删除。

房间页断线后会自动重试，最多间隔 5 秒；“立即重连”用于手动提前重试。验证时用两台设备进入同一房间，让第二位玩家入座，第一位应自动看到新座位。退出两端后等待 5 到 6 分钟，再检查 `mahjong_rooms`、`mahjong_room_members` 和 `mahjong_room_events`。如果一直保留，先检查云对象的定时触发器和执行日志。

房主可在联机大厅点击“加入人机”补齐空位，人机自动准备；开局前可以移除，也可以由真人凭房间码替换。开局后人机的定缺、出牌及碰杠胡选择在 `mahjong-room` 云对象内执行，每步约停顿 2 秒，客户端不能冒用人机身份提交行动。上传更新后的 `mahjong-room` 并重新运行或打包 App 后，再用一台手机和三位人机完成一次真机对局验收。

联机人机弃牌会先遵守定缺，再比较弃牌后的成牌距离与有效进张，并用自己的手牌和公开的弃牌、明牌估算剩余牌数；不会读取其他玩家暗牌。胡牌仍优先，碰杠继续受云端合法动作约束。这是确定性启发式策略，不是训练好的深度强化学习模型。更新后需重新上传整个 `mahjong-room` 云对象，包括 `bot-evaluator.js`。

联机开局现在由云端掷两颗骰子：点数和从东家起按 `(点数和 - 1) % 4` 选择庄家及首位拿牌者，随后按座位顺序发牌，庄家多拿一张。点数和除以 3 的余数分别对应顺时针（余 0）、对家（余 1）、逆时针（余 2）换三张。四家各选同一花色的三张，全部提交后云端同时交换，再进入定缺；30 秒未提交由云端代选。云端只公布已提交人数，不公开他人换出的牌。
