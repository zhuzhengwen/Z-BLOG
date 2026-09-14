import Vue from 'vue'
import App from './App'

Vue.config.productionTip = false

// 品牌墨色常量：供 <script>/模板里 SCSS 变量够不到的地方用
// （switch color、iconUri 图标色、cursor-color 等）。模板里写 :color="$ink"，
// 脚本里写 this.$ink。样式侧的单一来源是 uni.scss 的 $primary，换色时两处一起改。
Vue.prototype.$ink = '#1a1a1a'

App.mpType = 'app'

const app = new Vue({ ...App })
app.$mount()
