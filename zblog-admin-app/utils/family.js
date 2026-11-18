import { request } from './request.js'
import { getServer, getToken } from './auth.js'

const cache = {}
let cacheToken = ''

function photoCache() {
  const token = getToken()
  if (token !== cacheToken) {
    Object.keys(cache).forEach((key) => delete cache[key])
    cacheToken = token
  }
  return cache
}

function query(params) {
  const parts = []
  Object.keys(params || {}).forEach((key) => {
    const value = params[key]
    if (value !== null && value !== undefined && value !== '')
      parts.push(encodeURIComponent(key) + '=' + encodeURIComponent(value))
  })
  return parts.length ? '?' + parts.join('&') : ''
}

export function uploadFamilyPhoto(filePath) {
  const photos = photoCache()
  const token = getToken()
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: getServer() + '/api/family/photos',
      filePath,
      name: 'file',
      header: { Authorization: 'Bearer ' + token },
      timeout: 30000,
      success: (res) => {
        let data = res.data
        try { if (typeof data === 'string') data = JSON.parse(data) } catch (_) { /* 后面统一报错 */ }
        if (res.statusCode >= 200 && res.statusCode < 300 && data && data.id) {
          if (getToken() === token) photos[data.id] = filePath
          resolve(data)
        } else reject(new Error((data && data.message) || '照片上传失败'))
      },
      fail: () => reject(new Error('照片上传失败，请检查网络')),
    })
  })
}

/** 私有照片必须带令牌下载；image 组件不能直接使用受保护的 HTTP URL。 */
export function familyPhotoPath(id) {
  const photos = photoCache()
  const token = getToken()
  if (!id) return Promise.resolve('')
  if (photos[id]) return Promise.resolve(photos[id])
  return new Promise((resolve, reject) => {
    uni.downloadFile({
      url: getServer() + '/api/family/photos/' + id,
      header: { Authorization: 'Bearer ' + token },
      timeout: 20000,
      success: (res) => {
        if (res.statusCode === 200 && res.tempFilePath) {
          if (getToken() === token) photos[id] = res.tempFilePath
          resolve(res.tempFilePath)
        } else reject(new Error('照片加载失败'))
      },
      fail: () => reject(new Error('照片加载失败')),
    })
  })
}

export function clearFamilyPhotoCache() {
  Object.keys(cache).forEach((key) => delete cache[key])
  cacheToken = ''
}

function familyRoot(options) {
  return request('/api/family', options).catch((error) => {
    if (error.statusCode === 404) {
      const unavailable = new Error('服务器尚未部署家庭物品功能，请先更新服务端')
      unavailable.code = 'FAMILY_UNAVAILABLE'
      throw unavailable
    }
    throw error
  })
}

export default {
  overview: () => familyRoot(),
  createHousehold: (name) => familyRoot({ method: 'POST', data: { name } }),
  invite: (login) => request('/api/family/members/invite', { method: 'POST', data: { login } }),
  accept: () => request('/api/family/members/accept', { method: 'POST' }),
  addChild: (name) => request('/api/family/members/children', { method: 'POST', data: { name } }),
  items: (params) => request('/api/family/items' + query(params)),
  item: (id) => request('/api/family/items/' + id),
  createItem: (data) => request('/api/family/items', { method: 'POST', data }),
  updateItem: (id, data) => request('/api/family/items/' + id, { method: 'PUT', data }),
  deleteItem: (id, reason) => request('/api/family/items/' + id + '/delete', { method: 'POST', data: { reason } }),
  purchases: () => request('/api/family/purchases'),
  createPurchase: (data) => request('/api/family/purchases', { method: 'POST', data }),
  decide: (id, approve, note = '') => request('/api/family/purchases/' + id + '/decision', { method: 'POST', data: { approve, note } }),
  reports: () => request('/api/family/reports'),
}
