import { getServer, getToken } from './auth.js'
import { request } from './request.js'

const root = '/api/family/wardrobe'

function saveGarment(data, filePath) {
  if (!filePath) return request(root + '/garments', { method: 'POST', data })
  return new Promise((resolve, reject) => {
    uni.uploadFile({
      url: getServer() + root + '/garments',
      filePath,
      name: 'file',
      formData: { details: JSON.stringify(data) },
      header: { Authorization: 'Bearer ' + getToken() },
      timeout: 60000,
      success(res) {
        let body
        try { body = typeof res.data === 'string' ? JSON.parse(res.data) : res.data } catch (_) { /* 非 JSON 错误响应 */ }
        if (res.statusCode >= 200 && res.statusCode < 300 && body && body.id) resolve(body)
        else reject(new Error((body && body.message) || (res.statusCode === 413 ? '照片超过 10MB' : '上传失败，请重试')))
      },
      fail: () => reject(new Error('上传失败，请检查网络后重试')),
    })
  })
}

export default {
  overview: () => request(root),
  saveGarment,
  deleteGarment: id => request(root + '/garments/' + id, { method: 'DELETE' }),
  saveOutfit: data => request(root + '/outfits', { method: 'POST', data }),
  deleteOutfit: id => request(root + '/outfits/' + id, { method: 'DELETE' }),
  // 「今天穿了这套」单独一个接口：只改日期，不必把整份衣物清单回传一遍
  markWorn: (id, date) => request(root + '/outfits/' + id + '/worn', { method: 'POST', data: { date: date || '' } }),
}
