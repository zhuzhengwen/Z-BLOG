<template>
  <view class="photo">
    <image v-if="source" class="photo__image" :src="source" mode="aspectFit" />
    <image v-else class="photo__placeholder" :src="$icon('shirt', 'dim')" mode="aspectFit" />
  </view>
</template>

<script>
import { familyPhotoPath } from '../../utils/family.js'

export default {
  props: {
    photoId: { type: Number, default: null },
    preview: { type: String, default: '' },
  },
  data() { return { imagePath: '' } },
  computed: { source() { return this.preview || this.imagePath } },
  watch: {
    photoId: {
      immediate: true,
      async handler(id) {
        this.imagePath = ''
        if (!id) return
        try {
          const path = await familyPhotoPath(id)
          if (id === this.photoId) this.imagePath = path
        } catch (_) { /* 保留占位图 */ }
      },
    },
  },
}
</script>

<style lang="scss" scoped>
.photo { position: relative; overflow: hidden; display: flex; align-items: center; justify-content: center;
  aspect-ratio: 1; width: 100%; background: $surface-press; border-radius: 10px; }
.photo__image { position: absolute; inset: 0; width: 100%; height: 100%; }
.photo__placeholder { width: 32%; height: 32%; opacity: .65; }
</style>

