/**
 * 一丁点全局响应式状态，够底部 tab 角标和消息弹窗用就行。
 *
 * 用 Vue.observable 而不是 Vuex：全部状态就这几个数字，上 Vuex 是杀鸡用牛刀。
 * 组件里 computed 读 store.xxx 即可拿到响应式更新。
 */
import Vue from 'vue'

export const store = Vue.observable({
  /** 总未读私信数 —— 驱动「消息」tab 的红色角标 */
  unread: 0,
  /** 待处理的好友请求数 —— 驱动「通讯录」tab 的小红点 */
  requests: 0,
  /** 当前正在看的聊天对象 login；在聊天页时不再为这个人弹窗 */
  currentChat: '',
})

export function setUnread(n)   { store.unread = n | 0 }
export function setRequests(n) { store.requests = n | 0 }
export function setCurrentChat(login) { store.currentChat = login || '' }

/** 退出登录时清空 */
export function clearStore() {
  store.unread = 0
  store.requests = 0
  store.currentChat = ''
}
