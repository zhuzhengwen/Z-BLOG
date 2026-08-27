<template>
  <view class="page">

    <!-- 顶栏 -->
    <view class="topbar" :style="{ paddingTop: statusBarHeight + 'px' }">
      <view class="topbar__row">
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="back">
          <text class="nav-btn__icon">‹</text>
        </view>
        <text class="topbar__title">{{ peerName }}</text>
        <view class="nav-btn" hover-class="nav-btn--press" :hover-stay-time="60" @click="goProfile">
          <text class="nav-btn__more">⋯</text>
        </view>
      </view>
    </view>

    <!-- 消息区 -->
    <scroll-view class="msgs" scroll-y :scroll-into-view="anchor" :scroll-with-animation="true">
      <view class="msgs__inner">
        <view v-if="loading" class="loading"><text class="loading__text">加载中…</text></view>
        <view v-else-if="!messages.length" class="hint"><text class="hint__text">你们已经是好友，打个招呼吧 👋</text></view>

        <view v-for="m in messages" :key="m.id" class="msg" :class="m.mine ? 'msg--mine' : 'msg--peer'">
          <block v-if="!m.mine">
            <image v-if="peerAvatar" class="msg__avatar" :src="fullUrl(peerAvatar)" mode="aspectFill" />
            <view v-else class="msg__avatar msg__avatar--empty"><text class="msg__avatar-letter">{{ initial(peerName) }}</text></view>
          </block>
          <view class="bubble" :class="m.mine ? 'bubble--mine' : 'bubble--peer'">
            <text class="bubble__text" :class="{ 'bubble__text--mine': m.mine }" selectable>{{ m.body }}</text>
          </view>
        </view>

        <view id="msg-end" class="msg-end"></view>
      </view>
    </scroll-view>

    <!-- 输入栏 -->
    <view class="composer" :style="{ paddingBottom: 'calc(16rpx + env(safe-area-inset-bottom))' }">
      <input class="composer__input" v-model="draft" placeholder="说点什么…" placeholder-class="ph"
        confirm-type="send" :adjust-position="true" @confirm="send" />
      <view class="composer__send" :class="{ 'composer__send--on': draft.trim() }" hover-class="composer__send--press"
        :hover-stay-time="60" @click="send">
        <text class="composer__send-text">发送</text>
      </view>
    </view>

  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer } from '../../utils/auth.js'
import { setCurrentChat } from '../../utils/store.js'

export default {
  data() {
    return {
      peerLogin: '', peerName: '', peerAvatar: '',
      messages: [], draft: '', loading: false, sending: false,
      anchor: '', statusBarHeight: 20,
    }
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.peerLogin = decodeURIComponent(query.login || '')
    this.peerName = decodeURIComponent(query.name || query.login || '')
    this.fetchPeer()
    this.load()
  },
  onShow() { setCurrentChat(this.peerLogin) },
  onHide() { setCurrentChat('') },
  onUnload() { setCurrentChat('') },
  methods: {
    back() { uni.navigateBack() },
    initial(name) { return (name || '?').charAt(0).toUpperCase() },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    goProfile() {
      uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(this.peerLogin) })
    },
    async fetchPeer() {
      try {
        const p = await api.social.userProfile(this.peerLogin)
        this.peerName = p.name || this.peerName
        this.peerAvatar = p.avatarUrl || ''
      } catch (e) { /* 拿不到资料不影响聊天 */ }
    },
    async load() {
      this.loading = true
      try {
        this.messages = await api.social.messages(this.peerLogin) || []
        this.scrollToEnd()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.loading = false
      }
    },
    async send() {
      const body = this.draft.trim()
      if (!body || this.sending) return
      this.sending = true
      try {
        const m = await api.social.send(this.peerLogin, body)
        this.messages.push(m)
        this.draft = ''
        this.scrollToEnd()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.sending = false
      }
    },
    scrollToEnd() {
      this.$nextTick(() => {
        // 先清空再赋值，保证连续两条消息也能触发 scroll-into-view
        this.anchor = ''
        setTimeout(() => { this.anchor = 'msg-end' }, 30)
      })
    },
  },
}
</script>

<style lang="scss" scoped>
.page { height: 100vh; display: flex; flex-direction: column; background: #ededed; }

.topbar { background: #f7f7f7; border-bottom: 1rpx solid #dcdcdc; padding: 0 12rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: #e8e8e8; }
.nav-btn__icon { font-size: 52rpx; color: #18212f; line-height: 1; margin-top: -6rpx; }
.nav-btn__more { font-size: 40rpx; color: #18212f; line-height: 1; margin-top: -12rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: #18212f;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.msgs { flex: 1; height: 0; }
.msgs__inner { padding: 28rpx 24rpx; display: flex; flex-direction: column; gap: 26rpx; }

.loading, .hint { padding: 40rpx 0; text-align: center; }
.loading__text, .hint__text { font-size: 24rpx; color: #9a9a9a; }

.msg { display: flex; flex-direction: row; align-items: flex-start; gap: 16rpx; }
.msg--mine { flex-direction: row-reverse; }
.msg__avatar { width: 76rpx; height: 76rpx; border-radius: 12rpx; background: #ccc; flex-shrink: 0; }
.msg__avatar--empty { display: flex; align-items: center; justify-content: center;
  background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); }
.msg__avatar-letter { font-size: 34rpx; font-weight: 700; color: #fff; }

.bubble { max-width: 68%; padding: 18rpx 24rpx; border-radius: 16rpx; }
.bubble--peer { background: #ffffff; border: 1rpx solid #ececec; }
.bubble--mine { background: #95ec69; }
.bubble__text { font-size: 29rpx; color: #18212f; line-height: 1.5; word-break: break-word; }
.bubble__text--mine { color: #0b2e13; }

.msg-end { height: 2rpx; }

.composer { flex-shrink: 0; display: flex; flex-direction: row; align-items: center; gap: 16rpx;
  padding: 16rpx 24rpx; background: #f7f7f7; border-top: 1rpx solid #dcdcdc; }
.composer__input { flex: 1; height: 76rpx; padding: 0 24rpx; border-radius: 12rpx;
  background: #fff; font-size: 29rpx; color: #18212f; }
.ph { color: #b0b0b0; }
.composer__send { padding: 0 32rpx; height: 76rpx; border-radius: 12rpx; background: #d6d6d6;
  display: flex; align-items: center; justify-content: center; }
.composer__send--on { background: #07c160; }
.composer__send--press { opacity: .85; }
.composer__send-text { font-size: 28rpx; color: #fff; font-weight: 600; }
</style>
