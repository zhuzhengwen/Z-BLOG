// Serve the CLI H5 build and proxy its API from the same origin.
// Usage: npm run build:h5 && npm run preview:h5.
const http = require('node:http')
const https = require('node:https')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '../dist/build/h5')
const upstream = new URL(process.env.ZBLOG_PREVIEW_API || 'http://101.37.18.126')
const port = Number(process.env.ZBLOG_PREVIEW_PORT || 8767)
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
}

if (!fs.existsSync(path.join(root, 'index.html'))) {
  console.error('H5 构建文件不存在，请先运行 npm run build:h5。')
  process.exit(1)
}

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost')
  const pathname = url.pathname
  if (/^\/(?:api|uploads|css|js)\//.test(pathname) || ['/photos.html', '/blog.html', '/config.js'].includes(pathname)) {
    const headers = { ...req.headers, host: upstream.host }
    delete headers.origin
    delete headers.referer
    delete headers.cookie
    const client = upstream.protocol === 'https:' ? https : http
    const proxy = client.request(upstream.origin + pathname + url.search, {
      method: req.method,
      headers,
    }, (response) => {
      res.writeHead(response.statusCode, response.headers)
      response.pipe(res)
    })
    proxy.setTimeout(20000, () => proxy.destroy(new Error('请求超时')))
    proxy.on('error', (error) => {
      if (!res.headersSent) {
        res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' })
      }
      res.end(JSON.stringify({ message: '预览代理连接服务端失败：' + error.message }))
    })
    req.pipe(proxy)
    return
  }

  if (pathname === '/' || pathname === '/app') {
    res.writeHead(302, { Location: '/app/' + url.search }).end()
    return
  }
  if (!pathname.startsWith('/app/')) {
    res.writeHead(404).end()
    return
  }

  let file
  try {
    file = path.resolve(root, '.' + decodeURIComponent(pathname.slice('/app'.length)))
  } catch (_) {
    res.writeHead(400).end()
    return
  }
  if (file !== root && !file.startsWith(root + path.sep)) {
    res.writeHead(403).end()
    return
  }
  fs.stat(file, (error, stat) => {
    if (pathname === '/app/') file = path.join(root, 'index.html')
    else if (error || !stat.isFile()) {
      res.writeHead(404).end()
      return
    }
    res.setHeader('Content-Type', mime[path.extname(file).toLowerCase()] || 'application/octet-stream')
    fs.createReadStream(file).on('error', () => res.destroy()).pipe(res)
  })
}).listen(port, '127.0.0.1', () => {
  console.log(`H5 预览：http://127.0.0.1:${port}/app/`)
  console.log(`API 代理：${upstream.origin}`)
})
