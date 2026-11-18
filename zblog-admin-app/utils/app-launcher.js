import { getLogin, getServer } from './auth.js'

const BLOG_READING = [
  { title: '文章', icon: 'file-text', reading: 'articles' },
  { title: '动态', icon: 'message-square', reading: 'moments' },
  { title: '标签', icon: 'tag', reading: 'tags' },
  { title: '相册', icon: 'image', web: '/photos.html' },
  { title: '链接', icon: 'link', route: '/pages/links/links' },
  { title: '关于我', icon: 'user', web: '/blog.html', hash: '#/about' },
]

const BLOG_MANAGE = [
  { title: '写文章', icon: 'pen', route: '/pages/editor/editor' },
  { title: '文章管理', icon: 'list', route: '/pages/posts/posts' },
  { title: '相册管理', icon: 'camera', route: '/pages/photos/photos' },
  { title: '编辑关于我', icon: 'user', owner: true, route: '/pages/editor/editor?about=1' },
]

const SITE = [
  { title: '用户', icon: 'users', route: '/pages/users/users' },
  { title: '登录与注册', icon: 'lock', route: '/pages/site-settings/site-settings?view=auth' },
  { title: '备案信息', icon: 'shield', route: '/pages/site-settings/site-settings?view=beian' },
]

const FAMILY = [
  { title: '家庭概览', icon: 'box', route: '/pages/family/family' },
  { title: '物品清单', icon: 'list', route: '/pages/family/family?view=items' },
  { title: '拍照入库', icon: 'camera', route: '/pages/family/family?view=add' },
  { title: '购入审批', icon: 'check', route: '/pages/family/family?view=approval' },
  { title: '分类报表', icon: 'chart', route: '/pages/family/family?view=reports' },
  { title: '家庭设置', icon: 'settings', route: '/pages/family/family?view=settings' },
]

const SOCIAL = [
  { title: '消息', icon: 'message', route: '/pages/tab-messages/tab-messages', unread: true },
  { title: '通讯录', icon: 'contacts', route: '/pages/tab-contacts/tab-contacts' },
  { title: '朋友圈', icon: 'moments', route: '/pages/tab-moments/tab-moments' },
]

export const APPS = [
  { id: 'blog', title: '博客', icon: 'book-open', tone: 'blue',
    sections: [{ title: '浏览', items: BLOG_READING }, { title: '管理', items: BLOG_MANAGE }] },
  { id: 'site', title: '站点', icon: 'globe', tone: 'violet', owner: true, sections: [{ items: SITE }] },
  // 直接进页面，不再先落一层启动器：家庭物品自己带「总览/物品/审批/报表」四个标签，
  // 外面再摆一组一模一样的图标，等于同一批页面有两套导航；而且家还没创建时，
  // 那组图标里的「拍照入库」「购入审批」点进去全部落到同一个「创建我们的家」页。
  // sections 保留下来只为首页搜索能直接命中具体功能（见 home.vue 的 keyword 过滤）。
  { id: 'family', title: '家庭物品', icon: 'box', tone: 'green', route: '/pages/family/family',
    sections: [{ items: FAMILY }] },
  { id: 'social', title: '社交', icon: 'message', tone: 'orange', unread: true, sections: [{ items: SOCIAL }] },
  { id: 'wardrobe', title: '家庭衣橱', icon: 'shirt', tone: 'violet', route: '/pages/wardrobe/wardrobe',
    sections: [{ items: [
      { title: '衣物', icon: 'shirt', route: '/pages/wardrobe/wardrobe' },
      { title: '穿搭', icon: 'layers', route: '/pages/wardrobe/wardrobe?view=outfits' },
    ] }] },
  { id: 'time-log', title: '时间记录', icon: 'clock', tone: 'blue', route: '/pages/time-log/time-log',
    sections: [{ items: [
      { title: '今日计时', icon: 'clock', route: '/pages/time-log/time-log' },
      { title: '周月统计', icon: 'chart', route: '/pages/time-log/time-log?view=report' },
      { title: '自定义项目', icon: 'tag', route: '/pages/time-log/time-log?view=projects' },
    ] }] },
]

export function appGroupUrl(id, reading = '') {
  return '/pages/app-group/app-group?app=' + encodeURIComponent(id) +
    (reading ? '&reading=' + encodeURIComponent(reading) : '')
}

export function openAppFeature(app, item) {
  let url = item.route
  if (item.reading) url = appGroupUrl(app.id, item.reading)
  if (item.web) {
    const login = getLogin()
    const space = login ? '?u=' + encodeURIComponent(login) : ''
    const href = getServer().replace(/\/$/, '') + item.web + space + (item.hash || '')
    url = '/pages/webview/webview?url=' + encodeURIComponent(href) + '&title=' + encodeURIComponent(item.title)
  }
  uni.navigateTo({ url, fail: () => uni.showToast({ title: '暂时无法打开此页面', icon: 'none' }) })
}
