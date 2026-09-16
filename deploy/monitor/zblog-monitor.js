#!/usr/bin/env node
'use strict';
/**
 * Z-BLOG 独立监控服务。
 *
 * 【为什么独立】监控要是跑在博客进程里，博客一挂它自己也打不开 —— 报不了
 * 被监控对象的死。这是另一个进程：博客挂了它照样活着，而那一刻正是它最有用
 * 的时候，页面上会把「博客服务」那一栏标红。
 *
 * 【它能看见什么】
 *   主机：CPU 占用、负载、内存/Swap、磁盘、开机时长        —— 读 /proc、df
 *   博客：systemd 状态、进程内存/运行时长、HTTP 可达性     —— 读 /proc、探 HTTP
 *   依赖：postgresql / nginx 的 systemd 状态
 * 博客进程内部的堆、线程、表行数它看不到 —— 那要进程自己才知道。这里刻意
 * 不去连博客的后台接口，就是为了两边彻底不耦合：一耦合，博客挂了这页又白了。
 *
 * 【访问控制】共享密钥。带 ?token=xxx 打开一次，之后进 cookie。密钥从环境变量
 * 读，没配直接拒绝启动 —— 主机指标和磁盘路径不能无鉴权地摆出去。
 *
 * 没有任何第三方依赖，只用 Node 自带模块。装法见同目录 README.md。
 */

const http = require('http');
const os = require('os');
const url = require('url');
const collect = require('./lib/collect.js');
const page = require('./lib/page.js');

// ── 配置：全部来自环境变量（systemd 的 EnvironmentFile 给）─────────

/** 环境变量里带尾随空格是常见事故（EnvironmentFile 里多打一个就中），统一去掉 */
function env(name, fallback) {
  const v = process.env[name];
  return (v === undefined || v === null || String(v).trim() === '') ? fallback : String(v).trim();
}

const cfg = {
  token: env('MONITOR_TOKEN', ''),
  port: Number(env('MONITOR_PORT', '8787')),
  bind: env('MONITOR_BIND', '127.0.0.1'),
  siteName: env('MONITOR_SITE_NAME', 'Z-BLOG'),
  // 探博客走内网：走公网会把 nginx 和 TLS 也算进响应时间，那两样各有各的
  // 监控项，混在一起不好定位
  healthUrl: env('BLOG_HEALTH_URL', 'http://127.0.0.1:8080/api/health'),
  siteUrl: env('BLOG_SITE_URL', ''),   // 可选：再探一次公网首页
  units: env('MONITOR_UNITS', 'zblog.service,postgresql.service,nginx.service')
    .split(',').map(function (s) { return s.trim(); }).filter(Boolean),
  disks: env('MONITOR_DISKS', '/,/opt/zblog')
    .split(',').map(function (s) { return s.trim(); }).filter(Boolean),
  procMatch: env('BLOG_PROC_MATCH', 'zblog-server'),
  timeoutMs: Number(env('MONITOR_HTTP_TIMEOUT_MS', '5000')),
  hostname: os.hostname(),
  cpus: os.cpus().length,
};

// ── 鉴权 ───────────────────────────────────────────────────

/** 定长比较，别让响应时间泄露密钥前缀 */
function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function tokenFromCookie(raw) {
  if (!raw) return null;
  const parts = String(raw).split(';');
  for (let i = 0; i < parts.length; i++) {
    const kv = parts[i].split('=');
    if (kv[0].trim() === 'mtoken') return decodeURIComponent((kv[1] || '').trim());
  }
  return null;
}

function authorized(req, query) {
  const given = query.token || req.headers['x-token'] || tokenFromCookie(req.headers.cookie);
  return !!given && safeEqual(String(given), cfg.token);
}

// ── HTTP ───────────────────────────────────────────────────

function send(res, code, body, ctype, extra) {
  const buf = Buffer.from(body, 'utf8');
  const headers = {
    'Content-Type': ctype,
    'Content-Length': buf.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
  };
  Object.keys(extra || {}).forEach(function (k) { headers[k] = extra[k]; });
  res.writeHead(code, headers);
  res.end(buf);
}

function createServer(collector) {
  return http.createServer(function (req, res) {
    const parsed = url.parse(req.url, true);
    const path = (parsed.pathname || '/').replace(/\/+$/, '') || '/';

    // 探针用：不带密钥也能访问，只说「监控服务自己活着」，不含任何主机信息。
    // 这样外面的探针（Uptime Kuma、另一台机器）能确认监控本身没死。
    if (path === '/ping') {
      return send(res, 200, '{"ok":true}', 'application/json; charset=utf-8');
    }

    if (!authorized(req, parsed.query)) {
      return send(res, 401, '需要访问密钥：在网址后面加 ?token=你的密钥\n',
        'text/plain; charset=utf-8');
    }

    if (path === '/api/status') {
      return collector.snapshot(function (s) {
        send(res, 200, JSON.stringify(s), 'application/json; charset=utf-8');
      });
    }

    if (path === '/') {
      // 密钥对上就种 cookie：之后刷新不用挂在网址上，也免得密钥留在
      // 浏览器历史和 referer 里
      const cookie = 'mtoken=' + encodeURIComponent(cfg.token) +
        '; Path=/; HttpOnly; SameSite=Strict; Max-Age=2592000';
      return send(res, 200, page.render(cfg.siteName), 'text/html; charset=utf-8',
        { 'Set-Cookie': cookie });
    }

    send(res, 404, 'not found\n', 'text/plain; charset=utf-8');
  });
}

function main() {
  if (!cfg.token) {
    process.stderr.write(
      '启动失败：没有设置 MONITOR_TOKEN。\n' +
      '这个服务会把主机指标和磁盘路径显示出来，不能无鉴权地跑。\n' +
      '生成一个：openssl rand -hex 24，写进 /etc/zblog-monitor.env\n');
    process.exit(1);
  }
  if (cfg.token.length < 16) {
    process.stderr.write('启动失败：MONITOR_TOKEN 太短（至少 16 位），换一个长的。\n');
    process.exit(1);
  }

  const collector = collect.createCollector(cfg);
  // 先采一次 CPU 样本：那个指标要两次读数做差，不预热的话第一次打开显示「—」
  collector.snapshot(function () { });

  createServer(collector).listen(cfg.port, cfg.bind, function () {
    process.stderr.write('zblog-monitor 监听 ' + cfg.bind + ':' + cfg.port + '\n');
  });
}

if (require.main === module) main();

module.exports = { createServer: createServer, safeEqual: safeEqual, cfg: cfg, authorized: authorized };
