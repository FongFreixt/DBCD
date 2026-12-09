<template>
  <view class="page">
    <text class="title">{{ privacy ? '隐私与数据使用说明' : '课程演示使用说明' }}</text>
    <template v-if="privacy">
      <text class="paragraph">邀请码仅在注册时由云端校验。用户名用于识别账号，密码由云端校验；设备保存可撤销的登录凭据和必要资料，主动退出时清除本机凭据。</text>
      <text class="paragraph">你录入的玩家昵称、牌局动作、结算分数和统计数据存放在本课程项目配置的 uniCloud 支付宝云空间，用于牌局回顾与统计。请使用化名，避免录入他人的真实身份资料。</text>
      <text class="paragraph">注册和登录会向云服务提供必要的设备及网络信息，用于验证请求和防止滥用。启用 AI 建议时，当前手牌、定缺和公开牌会直接发送给所选 AI 服务商；API Key 仅在本次 App 运行期间保留。</text>
      <text class="paragraph">退出登录只清除本机登录状态，不会删除云端牌局。需要删除课程演示数据时，请联系向你提供本程序的项目负责人。</text>
    </template>
    <template v-else>
      <text class="paragraph">四川麻将记牌器用于数据库原理课程的学习与演示，提供手动记牌、牌局计分、历史记录和统计功能。</text>
      <text class="paragraph">使用管理员提供的邀请码注册自己的用户名和密码。请妥善保管密码，不要录入未经同意的个人资料。</text>
      <text class="paragraph">计分采用项目内约定的川麻血战到底规则，推荐结果用于学习参考。本程序不提供充值、投注、资金结算或现金兑换。</text>
      <text class="paragraph">课程演示阶段请使用测试牌局，并自行保留需要长期保存的学习记录。</text>
    </template>
  </view>
</template>
<script setup>
import { ref } from 'vue'
import { onLoad } from '@dcloudio/uni-app'
const privacy = ref(false)
onLoad(options => { privacy.value = options.type === 'privacy' })
</script>
<style scoped>
.page { padding: 40rpx 32rpx; }
.title { display: block; font-size: 36rpx; font-weight: 700; color: #20372c; }
.paragraph { display: block; margin-top: 28rpx; font-size: 28rpx; line-height: 1.9; color: #415c4e; }
</style>
