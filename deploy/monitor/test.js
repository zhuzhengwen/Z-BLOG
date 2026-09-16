#!/usr/bin/env node
'use strict';
/**
 * zblog-monitor 的自测。
 *
 *   node test.js
 *
 * 关键点：所有读 /proc 的地方都走可替换的 io.read，所以这里喂一份「假的
 * /proc」进去，Linux 专属的解析逻辑在 Windows 上照样验得了 —— 否则这些代码
 * 只能等上了服务器才知道对不对。
 *
 * 不测的：真机上 df/systemctl 的实际输出格式（这里用样本字符串代替）。
 */

const assert = require('assert');
const http = require('http');
const collect = require('./lib/collect.js');
const page = require('./lib/page.js');
const server = require('./zblog-monitor.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok  ' + name);
  } catch (e) {
    console.error('  FAIL ' + name + '\n       ' + e.message);
    process.exitCode = 1;
  }
}

// ── 假的 /proc ──────────────────────────────────────────────

const FAKE = {
  '/proc/meminfo':
    'MemTotal:        3906248 kB\n' +
    'MemFree:          210484 kB\n' +
    'MemAvailable:    1150236 kB\n' +
    'SwapTotal:       2097148 kB\n' +
    'SwapFree:        1600000 kB\n' +
    'HugePages_Total:       0\n',           // 非数字条目要能跳过而不炸
  '/proc/loadavg': '0.42 0.31 0.25 1/213 9876\n',
  '/proc/uptime': '1987654.12 3901234.56\n',
  // 两次读数：忙 200、闲 800 → 第二次差值算出 20% 占用
  '/proc/stat': 'cpu  1000 0 500 8000 500 0 0 0 0 0\ncpu0 1 2 3 4\n',
  '/proc/stat2': 'cpu  1150 0 550 8700 600 0 0 0 0 0\ncpu0 1 2 3 4\n',
  '/proc/1234/cmdline': '/usr/bin/java\u0000-jar\u0000/opt/zblog/zblog-server-2.0.0.jar\u0000',
  '/proc/1234/status': 'Name:\tjava\nVmRSS:\t  524288 kB\nThreads:\t48\n',
  /* /proc/<pid>/stat：starttime 是第 22 个字段。前两个字段是 pid 和进程名，
     进程名里可能有空格和括号，所以解析必须从最后一个右括号之后开始数字段 ——
     这里故意把进程名写成带括号的样子来考验那个写法。 */
  '/proc/1234/stat': [
    '1234', '(java (x))',                            // 1 pid, 2 comm
    'S', '1', '1234', '1234', '0', '-1', '4194560',  // 3..9  state ppid pgrp session tty tpgid flags
    '0', '0', '0', '0',                              // 10..13 minflt cminflt majflt cmajflt
    '0', '0', '0', '0',                              // 14..17 utime stime cutime cstime
    '20', '0', '48', '0',                            // 18..21 priority nice num_threads itrealvalue
    String(1000 * 100),                              // 22 starttime：开机后 1000 秒启动（HZ=100）
    '123456', '789012',                              // 23.. 后面还有一堆，给两个占位
  ].join(' ') + '\n',
};

function fakeIo(extra) {
  const files = Object.assign({}, FAKE, extra || {});
  return {
    procRoot: '/proc',
    read: function (p) {
      const key = String(p).split('\\').join('/');
      return Object.prototype.hasOwnProperty.call(files, key) ? files[key] : null;
    },
  };
}

console.log('采集解析');

test('meminfo：kB 换算成字节，非数字条目跳过', function () {
  const m = collect.parseMeminfo(FAKE['/proc/meminfo']);
  assert.strictEqual(m.MemTotal, 3906248 * 1024);
  assert.strictEqual(m.MemAvailable, 1150236 * 1024);
  assert.strictEqual(m.HugePages_Total, 0);
});

test('meminfo：读不到文件时回空对象，不抛', function () {
  assert.deepStrictEqual(collect.parseMeminfo(null), {});
});

test('CPU：第一次没有数（要两次采样做差），第二次算出 20%', function () {
  let which = 0;
  const io = {
    procRoot: '/proc',
    read: function () { return which++ === 0 ? FAKE['/proc/stat'] : FAKE['/proc/stat2']; },
  };
  const sample = collect.makeCpuSampler(io);
  assert.strictEqual(sample(), null, '第一次应为 null');
  // 两次之间：total 增 1000，idle+iowait 增 800 → 忙 200/1000 = 20%
  assert.strictEqual(sample(), 20);
});

test('CPU：/proc/stat 读不到时回 null 而不是 0', function () {
  const sample = collect.makeCpuSampler({ procRoot: '/proc', read: function () { return null; } });
  assert.strictEqual(sample(), null);
});

test('df：解析 -kP 输出，1K 块换算成字节', function () {
  const out = collect.parseDf(
    'Filesystem     1024-blocks     Used Available Capacity Mounted on\n' +
    '/dev/vda1         41251136 33200000   7751136      82% /\n');
  assert.strictEqual(out.length, 1);
  assert.strictEqual(out[0].path, '/');
  assert.strictEqual(out[0].totalBytes, 41251136 * 1024);
  assert.strictEqual(out[0].freeBytes, 7751136 * 1024);
  assert.strictEqual(out[0].usedPercent, 81.2);
});

test('df：同一个分区被点名两次只报一条', function () {
  const out = collect.parseDf(
    'Filesystem 1024-blocks Used Available Capacity Mounted on\n' +
    '/dev/vda1  41251136 33200000 7751136 82% /\n' +
    '/dev/vda1  41251136 33200000 7751136 82% /opt/zblog\n');
  assert.strictEqual(out.length, 1);
});

test('df：空输出不炸', function () {
  assert.deepStrictEqual(collect.parseDf(null), []);
  assert.deepStrictEqual(collect.parseDf(''), []);
});

test('博客进程：按 cmdline 找到，RSS 和运行时长都算得出', function () {
  const fs = require('fs');
  const realReaddir = fs.readdirSync;
  fs.readdirSync = function () { return ['1', '1234', 'self', 'cpuinfo']; };
  try {
    const p = collect.findProcess(fakeIo(), 'zblog-server');
    assert.ok(p, '应该找得到进程');
    assert.strictEqual(p.pid, 1234);
    assert.strictEqual(p.rssBytes, 524288 * 1024);
    // 开机 1987654 秒，进程在开机后 1000 秒启动 → 已运行 1986654 秒
    assert.strictEqual(p.uptimeSeconds, 1986654);
  } finally {
    fs.readdirSync = realReaddir;
  }
});

test('博客进程：特征串对不上时回 null（而不是随便拿一个）', function () {
  const fs = require('fs');
  const realReaddir = fs.readdirSync;
  fs.readdirSync = function () { return ['1234']; };
  try {
    assert.strictEqual(collect.findProcess(fakeIo(), '不存在的进程名'), null);
  } finally {
    fs.readdirSync = realReaddir;
  }
});

console.log('鉴权');

test('密钥比较：等长不等值、不等长、非字符串都判否', function () {
  assert.strictEqual(server.safeEqual('abcdef', 'abcdef'), true);
  assert.strictEqual(server.safeEqual('abcdef', 'abcdeg'), false);
  assert.strictEqual(server.safeEqual('abc', 'abcdef'), false);
  assert.strictEqual(server.safeEqual(null, 'abcdef'), false);
  assert.strictEqual(server.safeEqual(undefined, undefined), false);
});

console.log('页面');

test('页面：站点名被转义，不会注入标签', function () {
  const html = page.render('<img src=x onerror=alert(1)>');
  assert.ok(html.indexOf('<img src=x') < 0, '尖括号应该被转义');
  assert.ok(html.indexOf('&lt;img') >= 0);
});

test('页面：整页自包含，不引外部资源', function () {
  const html = page.render('Z-BLOG');
  assert.ok(html.indexOf('<link') < 0, '不应有外链样式');
  assert.ok(html.indexOf('src="http') < 0, '不应有外链脚本');
});

// ── 端到端：真的起一个服务打一遍 ─────────────────────────────

console.log('HTTP 服务（起真服务打请求）');

const TOKEN = 'test-token-0123456789abcdef';
server.cfg.token = TOKEN;

const fakeCollector = {
  snapshot: function (cb) {
    cb({ at: 1700000000000, siteName: 'T', host: { hostname: 'h' }, units: [], blog: {} });
  },
};

const srv = server.createServer(fakeCollector);
srv.listen(0, '127.0.0.1', function () {
  const port = srv.address().port;

  function get(path, headers, cb) {
    http.get({ host: '127.0.0.1', port: port, path: path, headers: headers || {} }, function (res) {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', function (c) { body += c; });
      res.on('end', function () { cb(res, body); });
    });
  }

  const checks = [];
  function check(name, fn) { checks.push({ name: name, fn: fn }); }

  check('没带密钥：401，且不吐任何指标', function (done) {
    get('/api/status', null, function (res, body) {
      assert.strictEqual(res.statusCode, 401);
      assert.ok(body.indexOf('hostname') < 0);
      done();
    });
  });

  check('密钥不对：401', function (done) {
    get('/api/status?token=wrong-token-xxxxxxxxxxx', null, function (res) {
      assert.strictEqual(res.statusCode, 401);
      done();
    });
  });

  check('密钥对：拿得到 JSON', function (done) {
    get('/api/status?token=' + TOKEN, null, function (res, body) {
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(JSON.parse(body).host.hostname, 'h');
      done();
    });
  });

  check('密钥也可以放请求头', function (done) {
    get('/api/status', { 'X-Token': TOKEN }, function (res) {
      assert.strictEqual(res.statusCode, 200);
      done();
    });
  });

  check('密钥也可以放 cookie（页面种的那个）', function (done) {
    get('/api/status', { Cookie: 'other=1; mtoken=' + encodeURIComponent(TOKEN) },
      function (res) {
        assert.strictEqual(res.statusCode, 200);
        done();
      });
  });

  check('打开首页会种 cookie，之后刷新不用再挂密钥', function (done) {
    get('/?token=' + TOKEN, null, function (res, body) {
      assert.strictEqual(res.statusCode, 200);
      assert.ok(String(res.headers['set-cookie']).indexOf('mtoken=') >= 0);
      assert.ok(String(res.headers['set-cookie']).indexOf('HttpOnly') >= 0);
      assert.ok(body.indexOf('运行状态') >= 0);
      done();
    });
  });

  check('/ping 不需要密钥，但也不含主机信息', function (done) {
    get('/ping', null, function (res, body) {
      assert.strictEqual(res.statusCode, 200);
      assert.strictEqual(body.trim(), '{"ok":true}');
      done();
    });
  });

  check('未知路径：404', function (done) {
    get('/../etc/passwd?token=' + TOKEN, null, function (res) {
      assert.ok(res.statusCode === 404 || res.statusCode === 400);
      done();
    });
  });

  let i = 0;
  (function next() {
    if (i >= checks.length) {
      srv.close();
      console.log('\n' + passed + ' 项通过' + (process.exitCode ? '，有失败' : '，全部通过'));
      return;
    }
    const c = checks[i++];
    try {
      c.fn(function () {
        passed++;
        console.log('  ok  ' + c.name);
        next();
      });
    } catch (e) {
      console.error('  FAIL ' + c.name + '\n       ' + e.message);
      process.exitCode = 1;
      next();
    }
  })();
});
