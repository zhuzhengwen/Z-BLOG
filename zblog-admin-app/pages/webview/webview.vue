<template>
  <!-- 用系统导航栏（带原生返回），正文交给 web-view 铺满 -->
  <web-view v-if="url" :src="url" @error="onError"></web-view>
</template>

<script>
export default {
  data() {
    return { url: '' }
  },
  onLoad(options) {
    const raw = (options && options.url) || ''
    this.url = decodeURIComponent(raw)

    const title = decodeURIComponent((options && options.title) || '')
    if (title) uni.setNavigationBarTitle({ title })

    if (!this.url) {
      uni.showToast({ title: '没有可打开的地址', icon: 'none' })
      setTimeout(() => uni.navigateBack(), 800)
    }
  },
  methods: {
    onError() {
      uni.showToast({ title: '页面加载失败，请检查网络', icon: 'none', duration: 2500 })
    },
  },
}
</script>
