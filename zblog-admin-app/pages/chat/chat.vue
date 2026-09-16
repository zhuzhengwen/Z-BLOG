<template>
  <view class="page" :class="{ 'page--shake': shaking }">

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
    <scroll-view class="msgs" scroll-y :scroll-into-view="anchor" :scroll-with-animation="animate"
      :lower-threshold="80" @scroll="onScroll" @scrolltolower="atBottom = true"
      @click="closeAllPanels">
      <view class="msgs__inner">
        <view v-if="loading" class="loading"><text class="loading__text">加载中…</text></view>
        <view v-else-if="!messages.length" class="hint"><text class="hint__text">你们已经是好友，打个招呼吧 👋</text></view>

        <template v-for="(m, idx) in messages">
          <!-- 时间分隔线：与上条消息间隔 5 分钟以上才显示 -->
          <view v-if="showTime(idx)" :key="'t-'+m.id" class="time-sep">
            <text class="time-sep__text">{{ formatTime(m.createdAt) }}</text>
          </view>

          <!-- 「以下为新消息」分隔线：定位到最早一条未读 -->
          <view v-if="m.id === firstUnreadId" :key="'u-'+m.id" :id="'unread-anchor'" class="unread-sep">
            <text class="unread-sep__text">以下为新消息</text>
          </view>

          <!-- 窗口抖动消息 -->
          <view v-if="isShake(m)" :key="m.id" :id="'m-'+m.id" class="sys-msg">
            <text class="sys-msg__text">{{ m.mine ? '你' : peerName }} 发送了一个窗口抖动</text>
          </view>

          <!-- 普通消息 / 图片消息 -->
          <view v-else :key="m.id" :id="'m-'+m.id" class="msg"
            :class="[m.mine ? 'msg--mine' : 'msg--peer', isCont(idx) ? 'msg--cont' : '', isTail(idx) ? 'msg--tail' : '']">
            <!-- 头像永远放第一个：自己的消息整行 row-reverse，头像自然翻到最右。
                 头像可点：点对方的进对方资料页，点自己的进自己的（和朋友圈一致）。
                 .stop 是必须的 —— 消息区整块挂着 @click="closeAllPanels"，
                 不拦住的话点头像会连带把面板收掉。 -->
            <!-- 同一个人连着发时只在第一条显示头像，后面留同宽占位：
                 一串一模一样的头像是「看起来不像成品」的典型来源。 -->
            <view v-if="isCont(idx)" class="msg__avatar msg__avatar--ghost"></view>
            <block v-else-if="!m.mine">
              <image v-if="peerAvatar" class="msg__avatar" :src="fullUrl(peerAvatar)" mode="aspectFill"
                @click.stop="goProfile" />
              <view v-else class="msg__avatar msg__avatar--empty" :style="{ background: avatarBg(peerLogin) }"
                @click.stop="goProfile">
                <text class="msg__avatar-letter">{{ initial(peerName) }}</text>
              </view>
            </block>
            <block v-else>
              <image v-if="myAvatar" class="msg__avatar" :src="fullUrl(myAvatar)" mode="aspectFill"
                @click.stop="goMyProfile" />
              <view v-else class="msg__avatar msg__avatar--empty" :style="{ background: avatarBg(myLogin) }"
                @click.stop="goMyProfile">
                <text class="msg__avatar-letter">{{ initial(myName) }}</text>
              </view>
            </block>

            <view class="msg__body">
              <!-- 图片消息 -->
              <view v-if="isImage(m)" class="bubble bubble--img" :class="m.mine ? 'bubble--mine-img' : ''">
                <image class="bubble__img" :src="imageThumb(m)" mode="widthFix" lazy-load
                  @click.stop="previewImage(m)" @error="onImgError(m)" />
              </view>
              <!-- 文本消息 -->
              <view v-else class="bubble"
                :class="[m.mine ? 'bubble--mine' : 'bubble--peer', m.pending ? 'bubble--pending' : '']">
                <text class="bubble__text" :class="{ 'bubble__text--mine': m.mine }" selectable>{{ m.body }}</text>
              </view>
            </view>
          </view>
        </template>

        <view id="msg-end" class="msg-end"></view>
      </view>
    </scroll-view>

    <!-- 输入栏 -->
    <view class="composer" :style="{ paddingBottom: 'calc(16rpx + env(safe-area-inset-bottom))' }">
      <view class="composer__row">
        <!-- 表情按钮 -->
        <view class="tool-btn" hover-class="tool-btn--press" :hover-stay-time="60"
          @click="toggleEmoji">
          <text class="tool-btn__icon">{{ showEmoji ? '⌨' : '😊' }}</text>
        </view>

        <!-- confirm-hold：回车发完【不收键盘】，连着发下一条不用再点一次输入框。
             focus 由 inputFocus 驱动：点「发送」按钮会让输入框失焦、键盘落下，
             发完再把焦点抢回来，整串消息可以一口气打完。 -->
        <input class="composer__input" v-model="draft" placeholder="说点什么…" placeholder-class="ph"
          confirm-type="send" :confirm-hold="true" :adjust-position="true" :focus="inputFocus"
          @confirm="send" @focus="onInputFocus" @blur="inputFocus = false" />

        <!-- 更多（图片/拍照/抖动） -->
        <view class="tool-btn" hover-class="tool-btn--press" :hover-stay-time="60"
          @click="toggleMore">
          <text class="tool-btn__icon">＋</text>
        </view>

        <view class="composer__send" :class="{ 'composer__send--on': draft.trim() }" hover-class="composer__send--press"
          :hover-stay-time="60" @click="send">
          <text class="composer__send-text">发送</text>
        </view>
      </view>
    </view>

    <!-- 表情面板 -->
    <view v-if="showEmoji" class="panel emoji-panel">
      <scroll-view class="emoji-scroll" scroll-y>
        <view class="emoji-grid">
          <text v-for="e in emojis" :key="e" class="emoji-item" @click="insertEmoji(e)">{{ e }}</text>
        </view>
      </scroll-view>
    </view>

    <!-- 更多功能面板 -->
    <view v-if="showMore" class="panel more-panel">
      <view class="more-grid">
        <view class="more-item" hover-class="more-item--press" :hover-stay-time="60" @click="chooseImage">
          <view class="more-item__icon-wrap"><image class="more-item__ic" :src="icAlbum" mode="widthFix" /></view>
          <text class="more-item__label">相册</text>
        </view>
        <view class="more-item" hover-class="more-item--press" :hover-stay-time="60" @click="takePhoto">
          <view class="more-item__icon-wrap"><image class="more-item__ic" :src="icCamera" mode="widthFix" /></view>
          <text class="more-item__label">拍照</text>
        </view>
        <view class="more-item" hover-class="more-item--press" :hover-stay-time="60" @click="sendShake">
          <view class="more-item__icon-wrap"><image class="more-item__ic" :src="icShake" mode="widthFix" /></view>
          <text class="more-item__label">抖动</text>
        </view>
      </view>
    </view>

  </view>
</template>

<script>
import api from '../../utils/request.js'
import { getServer, getLogin } from '../../utils/auth.js'
import { setCurrentChat } from '../../utils/store.js'
import { chatTime, tapFeedback } from '../../utils/format.js'
import { avatarBg, initialOf } from '../../utils/avatar.js'
import { iconUri } from '../../utils/icons.js'

const EMOJI_LIST = [
  '😀','😃','😄','😁','😆','😅','🤣','😂','🙂','😊',
  '😇','🥰','😍','🤩','😘','😗','😚','😙','🥲','😋',
  '😛','😜','🤪','😝','🤑','🤗','🤭','🫢','🤫','🤔',
  '🫡','🤐','🤨','😐','😑','😶','🫥','😏','😒','🙄',
  '😬','🤥','😌','😔','😪','🤤','😴','😷','🤒','🤕',
  '🤢','🤮','🥵','🥶','🥴','😵','🤯','🤠','🥳','🥸',
  '😎','🤓','🧐','😕','🫤','😟','🙁','😮','😯','😲',
  '😳','🥺','🥹','😦','😧','😨','😰','😥','😢','😭',
  '😱','😖','😣','😞','😓','😩','😫','🥱','😤','😡',
  '😠','🤬','👿','💀','💩','🤡','👹','👻','👽','🤖',
  '😺','😸','😹','😻','😼','😽','🙀','😿','😾','🙈',
  '👋','🤚','🖐','✋','🖖','🫱','🫲','🫳','🫴','👌',
  '🤌','🤏','✌','🤞','🫰','🤟','🤘','🤙','👈','👉',
  '👆','🖕','👇','☝','🫵','👍','👎','✊','👊','🤛',
  '🤜','👏','🙌','🫶','👐','🤲','🤝','🙏','💪','🦾',
  '❤️','🧡','💛','💚','💙','💜','🤎','🖤','🤍','💔',
  '💕','💞','💓','💗','💖','💘','💝','💟','🔥','✨',
  '🎉','🎊','🎈','💯','👑','🏆','🌹','🌸','🍀','🌈',
]

/** 5 分钟阈值：两条消息间隔超过 5 分钟才显示时间 */
const TIME_GAP = 5 * 60 * 1000

export default {
  data() {
    return {
      peerLogin: '', peerName: '', peerAvatar: '',
      myName: '', myAvatar: '', myLogin: '',
      messages: [], draft: '', loading: false, sending: false,
      inputFocus: false,  // 绑到 <input :focus>，发送后用它把键盘留住
      firstUnreadId: 0,
      anchor: '', animate: false, statusBarHeight: 20,
      showEmoji: false, showMore: false,
      shaking: false,
      emojis: EMOJI_LIST,
      imgFull: {},   // 消息 id -> true：缩略图 404 了，改用原图兜底
      poller: null,       // 聊天页打开时的增量轮询定时器
      polling: false,     // 一次拉取还没回来，别叠第二次
      atBottom: true,     // 视图是否停在底部：决定新消息来了要不要自动滚下去
      lastScrollTop: 0,   // 上次滚动位置，用来判断用户是不是在往上翻历史
    }
  },
  computed: {
    // 「＋」面板的简约线性图标（素净灰）
    icAlbum()  { return iconUri('image', this.$tone('dim')) },
    icCamera() { return iconUri('camera', this.$tone('dim')) },
    icShake()  { return iconUri('zap', this.$tone('dim')) },
  },
  onLoad(query) {
    this.statusBarHeight = uni.getSystemInfoSync().statusBarHeight || 20
    this.peerLogin = decodeURIComponent(query.login || '')
    this.peerName = decodeURIComponent(query.name || query.login || '')
    this.fetchPeer()
    this.fetchSelf()
    this.load()
  },
  onShow() {
    this.myLogin = getLogin()
    setCurrentChat(this.peerLogin)
    this.startPoll()
    // 从后台/资料页回到聊天页时立刻补一次，别等下一个轮询周期
    if (!this.loading && this.messages.length) this.refresh()
  },
  onHide() { setCurrentChat(''); this.stopPoll() },
  onUnload() { setCurrentChat(''); this.stopPoll() },
  methods: {
    back() { uni.navigateBack() },
    initial(name) { return initialOf(name) },
    /**
     * 追加一条消息，先按 id 去重。
     * 发送刚返回的这条和 4 秒轮询用旧游标拉回来的同一条可能撞车（refresh 不挡 sending），
     * 直接 push 会出现重复气泡 + 相同 :key。统一走这里，谁先到都只留一条。
     */
    pushUnique(m) {
      if (!m || m.id == null) return
      if (this.messages.some((x) => x.id === m.id)) return
      // 乐观发送留下的那条占位气泡：内容对得上就地替换，避免一瞬间两条一样的
      const i = this.messages.findIndex((x) => x.pending && x.mine && x.body === m.body)
      if (i >= 0) { this.messages.splice(i, 1, m); return }
      this.messages.push(m)
    },
    fullUrl(u) {
      if (!u) return ''
      if (/^https?:\/\//i.test(u)) return u
      return getServer().replace(/\/$/, '') + u
    },
    goProfile() {
      if (!this.peerLogin) return
      uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(this.peerLogin) })
    },
    /** 点自己的头像进自己的资料页（那边 relation === 'self'，按「我」来渲染） */
    goMyProfile() {
      const me = getLogin()
      if (!me) return
      uni.navigateTo({ url: '/pages/user-profile/user-profile?login=' + encodeURIComponent(me) })
    },

    // ── 消息类型判断 ──────────────────────────────────────
    isImage(m) { return m.body && m.body.startsWith('[img]') },
    isShake(m) { return m.body === '[shake]' },
    imageUrl(m) { return m.body.replace(/^\[img\]/, '') },

    /**
     * 气泡里用缩略图（_thumb.jpg，~400px）加载快很多；点开预览才拉原图。
     * 只有本站 /uploads 里的图才有缩略图；缩略图 404 时 @error 会切回原图。
     */
    imageThumb(m) {
      const u = this.imageUrl(m)
      if (this.imgFull[m.id]) return this.fullUrl(u)
      if (/\/uploads\/.+\.[a-z0-9]+$/i.test(u)) {
        return this.fullUrl(u.replace(/\.[a-z0-9]+$/i, '_thumb.jpg'))
      }
      return this.fullUrl(u)
    },
    onImgError(m) { this.$set(this.imgFull, m.id, true) },

    // ── 时间显示 ──────────────────────────────────────────
    formatTime(iso) { return chatTime(iso) },
    /* ── 连发分组 ──────────────────────────────────────────
       同一个人连着发的几条算「一组」：组内只在第一条挂头像、间距收紧，
       组尾那条的气泡才带小尾巴。被时间分隔线、未读线、抖动这类
       「非气泡」内容打断的，一律重新起一组。 */
    breaks(idx) {
      if (idx <= 0 || idx >= this.messages.length) return true
      const cur = this.messages[idx], prev = this.messages[idx - 1]
      if (!cur || !prev) return true
      if (cur.mine !== prev.mine) return true
      if (this.showTime(idx)) return true
      if (cur.id === this.firstUnreadId) return true
      return this.isShake(cur) || this.isShake(prev)
    },
    /** 接着上一条：不画头像，只留占位 */
    isCont(idx) { return !this.breaks(idx) },
    /** 本组最后一条：气泡带尾巴，后面留出组间距 */
    isTail(idx) { return this.breaks(idx + 1) },
    avatarBg,
    showTime(idx) {
      if (idx === 0) return true
      const cur = new Date(this.messages[idx].createdAt).getTime()
      const prev = new Date(this.messages[idx - 1].createdAt).getTime()
      return (cur - prev) >= TIME_GAP
    },

    // ── 面板切换 ──────────────────────────────────────────
    toggleEmoji() {
      this.showMore = false
      this.showEmoji = !this.showEmoji
    },
    toggleMore() {
      this.showEmoji = false
      this.showMore = !this.showMore
    },
    closeAllPanels() {
      this.showEmoji = false
      this.showMore = false
    },
    insertEmoji(e) {
      this.draft += e
    },

    // ── 获取资料 ──────────────────────────────────────────
    async fetchPeer() {
      try {
        const p = await api.social.userProfile(this.peerLogin)
        this.peerName = p.name || this.peerName
        this.peerAvatar = p.avatarUrl || ''
      } catch (e) { /* 拿不到资料不影响聊天 */ }
    },
    async fetchSelf() {
      try {
        const p = await api.getMyProfile()
        this.myName = p.name || getLogin()
        this.myAvatar = p.avatarUrl || ''
      } catch (e) {
        this.myName = getLogin()
      }
    },

    // ── 消息加载与发送 ────────────────────────────────────
    async load() {
      this.loading = true
      try {
        const list = await api.social.messages(this.peerLogin) || []
        this.messages = list
        // 打开会话时定位到「最早一条未读」，没有未读则落到底部
        const firstUnread = list.find(m => m.unread)
        if (firstUnread) {
          this.firstUnreadId = firstUnread.id
          // 停在「最早未读」而不是底部：此时新消息来了先别把人拽到最下面
          this.atBottom = false
          this.scrollToUnread()
        } else {
          this.firstUnreadId = 0
          this.atBottom = true
          this.scrollToEnd(false)   // 首次定位：直接跳到最新，不要从头滑下来
        }
        // 如果最后一条是对方发的抖动，自动播放抖动动画
        if (list.length) {
          const last = list[list.length - 1]
          if (this.isShake(last) && !last.mine) this.playShake()
        }
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.loading = false
      }
    },

    // ── 实时刷新：聊天页开着时增量拉新消息 ────────────────
    startPoll() {
      if (this.poller) return
      // 4 秒比全局 notify 的 9 秒勤一些：正开着的会话要更跟手
      this.poller = setInterval(() => this.refresh(), 4000)
    },
    stopPoll() {
      if (this.poller) { clearInterval(this.poller); this.poller = null }
    },
    /** 用最后一条 id 做游标增量拉取，去重后把新消息追加到末尾 */
    async refresh() {
      if (this.polling || this.loading) return
      this.polling = true
      try {
        // 最大 id 即已有最新一条：消息按时间升序，id 自增，取末尾即可
        const after = this.messages.length ? this.messages[this.messages.length - 1].id : null
        const list = await api.social.messages(this.peerLogin, after) || []
        const known = {}
        this.messages.forEach(m => { known[m.id] = true })
        const fresh = list.filter(m => !known[m.id])
        if (fresh.length) {
          this.messages = this.messages.concat(fresh)
          const last = fresh[fresh.length - 1]
          if (this.isShake(last) && !last.mine) this.playShake()
          // 只有停在底部时才自动滚下去，别打断正在上翻历史的人
          if (this.atBottom) this.scrollToEnd()
        }
      } catch (e) {
        // 静默：令牌失效 request 已自处理，网络抖动等下一轮
      } finally {
        this.polling = false
      }
    },
    /** 记录滚动位置：明显往上翻就认为离开了底部，回到底部由 @scrolltolower 复位 */
    onScroll(e) {
      const top = (e && e.detail && e.detail.scrollTop) || 0
      if (top < this.lastScrollTop - 10) this.atBottom = false
      this.lastScrollTop = top
    },

    /**
     * 发文字。【先上屏、再发请求】。
     *
     * 以前是等接口回来才清输入框、才插气泡：网络慢一点，点完发送输入框里的字
     * 还在、气泡也没出现，跟没点上一样，让人忍不住再点一次。现在按聊天软件的
     * 常规做法来 —— 立刻清空输入框、立刻插一条半透明的「发送中」气泡，接口回来
     * 用真消息就地替换（见 pushUnique）；失败就把这条占位撤掉、文字退回输入框。
     *
     * 另外两点也是为了「连着打字」不被打断：
     * · 发文字不再关表情面板（连发表情时不用每条都重开），「＋」面板照旧收起；
     *   表情面板开着时也不抢焦点，否则键盘一顶上来面板就没了；
     * · 发完把焦点抢回输入框，并且滚到底不带动画 —— 自己发的消息应该「唰」地
     *   就在底下，而不是慢慢滑过去。
     */
    async send() {
      const body = this.draft.trim()
      /* 这里【不】占用 sending 那把锁，也不等它 —— 锁是给图片上传用的（上传慢，
         期间不该再挤第二个上传进去）。文字发送现在是先上屏，输入框同步就清空了，
         所以连点两下第二下拿到的是空串，自然会返回；打字快的人也能一条接一条
         地发，不会因为上一条还在飞就被静悄悄吞掉。 */
      if (!body) return
      tapFeedback()   // 发出去了给一下轻震，确认动作已生效

      const temp = {
        id: 'tmp-' + Date.now(),
        body,
        mine: true,
        createdAt: new Date().toISOString(),
        pending: true,
      }
      this.showMore = false   // 「＋」面板发完就收；表情面板留着，方便连发
      this.messages.push(temp)
      this.draft = ''
      this.scrollToEnd(false)
      // 表情面板开着时不要抢焦点 —— 一抢键盘就顶上来，把面板挤掉了
      if (!this.showEmoji) this.refocus()

      try {
        const m = await api.social.send(this.peerLogin, body)
        this.pushUnique(m)
        // 真消息可能已经被轮询先拉回来了，这时占位还在，收掉
        this.dropTemp(temp.id)
        this.scrollToEnd(false)
      } catch (e) {
        this.dropTemp(temp.id)
        // 文字退回输入框，让人可以直接重发；除非这会儿已经又打了新的
        if (!this.draft) this.draft = body
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      }
    },

    dropTemp(id) {
      const i = this.messages.findIndex((x) => x.id === id)
      if (i >= 0) this.messages.splice(i, 1)
    },

    /** 把焦点还给输入框：先置 false 再置 true，才能重新触发 <input :focus> */
    refocus() {
      this.inputFocus = false
      this.$nextTick(() => { this.inputFocus = true })
    },

    onInputFocus() {
      this.showEmoji = false
      this.inputFocus = true
    },

    // ── 发送图片 ──────────────────────────────────────────
    chooseImage() {
      this.closeAllPanels()
      uni.chooseImage({
        count: 1,
        sourceType: ['album'],
        success: (res) => { this.uploadAndSend(res.tempFilePaths[0]) },
      })
    },
    takePhoto() {
      this.closeAllPanels()
      uni.chooseImage({
        count: 1,
        sourceType: ['camera'],
        success: (res) => { this.uploadAndSend(res.tempFilePaths[0]) },
      })
    },
    async uploadAndSend(filePath) {
      if (this.sending) return
      this.sending = true            // 占用发送锁：上传期间别让文字/抖动插进来
      uni.showLoading({ title: '发送中…', mask: true })
      try {
        // 聊天图片只是私信内容，不该进相册（否则会冒到博客/门户的相册墙上）
        const result = await api.uploadImageMe(filePath, { addToAlbum: false })
        const url = result.url || result.path || ''
        if (!url) throw new Error('上传失败')
        const m = await api.social.send(this.peerLogin, '[img]' + url)
        this.pushUnique(m)
        this.scrollToEnd()
      } catch (e) {
        uni.showToast({ title: e.message || '发送失败', icon: 'none', duration: 2500 })
      } finally {
        uni.hideLoading()
        this.sending = false
      }
    },
    previewImage(m) {
      const url = this.fullUrl(this.imageUrl(m))
      // 收集所有图片消息的 URL 作为预览列表
      const urls = this.messages
        .filter(x => this.isImage(x))
        .map(x => this.fullUrl(this.imageUrl(x)))
      uni.previewImage({ current: url, urls })
    },

    // ── 窗口抖动 ──────────────────────────────────────────
    async sendShake() {
      this.closeAllPanels()
      if (this.sending) return
      this.sending = true
      try {
        const m = await api.social.send(this.peerLogin, '[shake]')
        this.pushUnique(m)
        this.scrollToEnd()
        this.playShake()
      } catch (e) {
        if (e.message !== '登录已失效') uni.showToast({ title: e.message, icon: 'none', duration: 2500 })
      } finally {
        this.sending = false
      }
    },
    playShake() {
      if (this.shaking) return
      this.shaking = true
      // 同时震动设备
      try { uni.vibrateShort() } catch (e) { /* 不支持则跳过 */ }
      setTimeout(() => { this.shaking = false }, 500)
    },

    /**
     * 滚到底。animated=false 时直接跳（不带滑动动画）——进聊天页首次定位用它，
     * 否则会从最上一条一路滑到最新，看着很怪；轮询/发送来的新消息才用动画平滑跟住。
     */
    scrollToEnd(animated = true) {
      // 滚到底就意味着「跟住最新」，之后轮询来的新消息继续自动滚
      this.atBottom = true
      this.animate = animated
      this.$nextTick(() => {
        this.anchor = ''
        setTimeout(() => { this.anchor = 'msg-end' }, 30)
      })
    },
    /** 定位到最早未读：也是进页面时的首次定位，直接跳、不滑动 */
    scrollToUnread() {
      this.animate = false
      this.$nextTick(() => {
        this.anchor = ''
        setTimeout(() => { this.anchor = 'unread-anchor' }, 30)
      })
    },
  },
}
</script>

<style lang="scss" scoped>
/* 层级：页面底最暗 → 顶栏/输入栏是「面」 → 对方气泡再抬一档。
   浅色下看着差别细微，暗色下正是靠这三档明度把界面分出前后关系。 */
.page { height: 100vh; display: flex; flex-direction: column; background: $bg; }

/* ── 窗口抖动动画 ─────────────────────────────────────── */
@keyframes shake {
  0%, 100% { transform: translateX(0); }
  10% { transform: translateX(-12rpx) translateY(-6rpx); }
  20% { transform: translateX(10rpx) translateY(4rpx); }
  30% { transform: translateX(-14rpx) translateY(-4rpx); }
  40% { transform: translateX(12rpx) translateY(6rpx); }
  50% { transform: translateX(-10rpx) translateY(-8rpx); }
  60% { transform: translateX(14rpx) translateY(4rpx); }
  70% { transform: translateX(-8rpx) translateY(-6rpx); }
  80% { transform: translateX(10rpx) translateY(8rpx); }
  90% { transform: translateX(-6rpx) translateY(-4rpx); }
}
.page--shake { animation: shake 0.5s ease-in-out; }

/* ── 顶栏 ─────────────────────────────────────────────── */
.topbar { background: $surface; border-bottom: 1rpx solid $hairline; padding: 0 16rpx; flex-shrink: 0; }
.topbar__row { display: flex; flex-direction: row; align-items: center; padding: 12rpx 0; }
.nav-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center; justify-content: center; }
.nav-btn--press { background: $surface-2; }
.nav-btn__icon { font-size: 52rpx; color: $ink; line-height: 1; margin-top: -6rpx; }
.nav-btn__more { font-size: 40rpx; color: $ink; line-height: 1; margin-top: -12rpx; }
.topbar__title { flex: 1; text-align: center; font-size: 31rpx; font-weight: 600; color: $ink;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

/* ── 消息区 ────────────────────────────────────────────── */
.msgs { flex: 1; height: 0; }
.msgs__inner { padding: 28rpx 24rpx 16rpx; display: flex; flex-direction: column; gap: 8rpx; }

.loading, .hint { padding: 40rpx 0; text-align: center; }
.loading__text, .hint__text { font-size: 24rpx; color: $text-faint; }

/* 时间分隔 */
.time-sep { text-align: center; padding: 12rpx 0; }
.time-sep__text { font-size: 22rpx; color: $text-faint; background: $surface-2; padding: 4rpx 16rpx;
  border-radius: $radius-xs; }

/* 「以下为新消息」分隔 */
.unread-sep { display: flex; flex-direction: row; align-items: center; gap: 16rpx; padding: 8rpx 0; }
.unread-sep::before, .unread-sep::after { content: ''; flex: 1; height: 1rpx; background: $border; }
.unread-sep__text { font-size: 21rpx; color: $text-faint; }

/* 系统消息（抖动提示） */
.sys-msg { text-align: center; padding: 8rpx 0; }
.sys-msg__text { font-size: 22rpx; color: $text-mute; }

/* ── 消息行 ──────────────────────────────────────────────
   组内 8rpx、组间 28rpx：光靠间距就能看出「这几条是一口气说的」，
   不用再给每条都贴个昵称。gap 在 .msgs__inner 上统一给组内的值，
   组尾那条额外补下边距撑出组间距。 */
.msg { display: flex; flex-direction: row; align-items: flex-end; gap: 16rpx; }
.msg--mine { flex-direction: row-reverse; }
.msg--tail { margin-bottom: 20rpx; }

.msg__avatar { width: 72rpx; height: 72rpx; border-radius: $radius-lg; background: $avatar-empty; flex-shrink: 0; }
/* 连发时头像位只留白：气泡仍与本组首条对齐，不会一条条往边上跳。
   必须写在 .msg__avatar 之后——同级选择器，后来者才盖得住那层底色。 */
.msg__avatar--ghost { background: transparent; }
.msg__avatar--empty { display: flex; align-items: center; justify-content: center; }
/* 底色是 avatarBg() 给的宝石色（明暗两套都够深），字母固定白 */
.msg__avatar-letter { font-size: 32rpx; font-weight: 700; color: #fff; }

.msg__body { max-width: 68%; display: flex; flex-direction: column; }
.msg--mine .msg__body { align-items: flex-end; }

/* ── 气泡 ────────────────────────────────────────────────
   圆角 32rpx 的「软」气泡，只有组尾那条把靠说话人一侧的下角收到 10rpx
   —— 就是那只小尾巴。组内其余条保持四角全圆，一串下来是连贯的一列。 */
.bubble { padding: 18rpx 26rpx; border-radius: 32rpx; }
.bubble--peer { background: $surface-elev; border: 1rpx solid $border; }
.bubble--mine { background: $grad-brand; }
.msg--peer.msg--tail .bubble { border-bottom-left-radius: 10rpx; }
.msg--mine.msg--tail .bubble { border-bottom-right-radius: 10rpx; }
/* 乐观发送：请求还没回来的那条先淡着，落地后自动变实 */
.bubble--pending { opacity: .55; }
.bubble__text { font-size: 29rpx; color: $ink; line-height: 1.5; word-break: break-word; }
.bubble__text--mine { color: $on-primary; }

.bubble--img { padding: 6rpx; border-radius: $radius-md; background: $surface-elev; border: 1rpx solid $border; overflow: hidden; }
.bubble--mine-img { background: transparent; border: none; }
.bubble__img { max-width: 400rpx; min-width: 120rpx; border-radius: $radius-sm; display: block; }

.msg-end { height: 2rpx; }

/* ── 输入栏 ────────────────────────────────────────────── */
.composer { flex-shrink: 0; background: $surface; border-top: 1rpx solid $hairline; padding: 16rpx 16rpx; }
.composer__row { display: flex; flex-direction: row; align-items: center; gap: 12rpx; }

.tool-btn { width: 68rpx; height: 68rpx; border-radius: 50%; display: flex; align-items: center;
  justify-content: center; flex-shrink: 0; }
.tool-btn--press { background: $border; }
.tool-btn__icon { font-size: 44rpx; line-height: 1; }

.composer__input { flex: 1; height: 72rpx; padding: 0 20rpx; border-radius: $radius-sm;
  background: $surface-2; font-size: 29rpx; color: $ink; }
.ph { color: $text-mute; }
.composer__send { padding: 0 28rpx; height: 72rpx; border-radius: $radius-sm; background: $surface-2;
  transition: background $dur-base, transform $dur-fast $ease-out;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0; }
.composer__send--on { background: linear-gradient(135deg, $primary 0%, $primary-deep 100%);
  box-shadow: $shadow-key; }
.composer__send--press { transform: scale(.94); }
/* 未激活（输入为空）时按钮是浅灰底，白字会糊掉——弱化成静默字色 */
.composer__send-text { font-size: 28rpx; color: $text-mute; font-weight: 600; }
.composer__send--on .composer__send-text { color: $on-primary; }

/* ── 表情面板 ──────────────────────────────────────────── */
.panel { flex-shrink: 0; background: $surface; border-top: 1rpx solid $hairline; }
.emoji-panel { height: 480rpx; }
.emoji-scroll { height: 100%; }
.emoji-grid { display: flex; flex-direction: row; flex-wrap: wrap; padding: 16rpx 8rpx; }
.emoji-item { width: calc(100% / 8); height: 80rpx; display: flex; align-items: center;
  justify-content: center; font-size: 48rpx; line-height: 1; }

/* ── 更多功能面板 ──────────────────────────────────────── */
.more-panel { padding: 32rpx 24rpx; }
.more-grid { display: flex; flex-direction: row; gap: 40rpx; }
.more-item { display: flex; flex-direction: column; align-items: center; gap: 12rpx; }
.more-item--press { opacity: .7; }
.more-item__icon-wrap { width: 110rpx; height: 110rpx; border-radius: $radius-lg;
  background: $surface-press; display: flex; align-items: center; justify-content: center; }
.more-item__ic { width: 46rpx; height: 46rpx; }
.more-item__label { font-size: 22rpx; color: $text-dim; }
</style>
