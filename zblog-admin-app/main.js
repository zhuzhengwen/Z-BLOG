// #ifdef H5
// uni-h5 的 JS 运行时与组件基础样式分别发布。
import '@dcloudio/uni-h5/dist/index.css'
import './h5.css'
// #endif
import Vue from 'vue'
import App from './App'
import { applyThemeVars } from './utils/theme.js'
import { tone, icon } from './utils/icons.js'

Vue.config.productionTip = false

// ── 主题注入：每个页面自己来一遍 ────────────────────────────
// app-plus 下每个页面是独立 webview，各有各的 document，启动时注入一次
// 到不了后开的页面。挂成全局 mixin，页面 onLoad/onShow 各注入一次：
// onLoad 覆盖新开的页，onShow 覆盖「切后台时用户改了系统深色」再回来的情况。
Vue.mixin({
  onLoad() { applyThemeVars() },
  onShow() { applyThemeVars() },
})

// ── 脚本侧取色 ──────────────────────────────────────────
// 模板/脚本里 SCSS 变量够不到的地方（switch color、iconUri 描边、cursor-color）
// 统一走这两个：$tone('faint') 取色阶，$icon('search', 'faint') 直接出图标。
// 都是深色感知的——不再有暗底上一排看不见的浅灰图标。
Vue.prototype.$tone = tone
Vue.prototype.$icon = icon
// $ink 沿用旧名（模板里大量在用），但从常量改成取值函数：
// 浅色下是墨色，深色下自动翻成浅字色。
Object.defineProperty(Vue.prototype, '$ink', {
  get() { return tone('ink') },
})

App.mpType = 'app'

const app = new Vue({ ...App })
app.$mount()
