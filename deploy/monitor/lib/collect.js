'use strict';
/**
 * 指标采集：主机、systemd、博客进程、HTTP 探测。
 *
 * 和 HTTP 服务分开放，是为了能单独测：所有读文件的地方都走 opts.procRoot，
 * 跑测试时指向一份 /proc 的样本目录，Linux 上的解析逻辑在 Windows 也验得了。
 * 执行外部命令的地方（df / systemctl）同样可以从 opts 换掉。
 */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');
const { execFile } = require('child_process');

/** 读文件，读不到回 null —— 非 Linux 上 /proc 不存在，这不是错误 */
function readText(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (e) {
    return null;
  }
}

/** 默认实现集中在这里，测试时整体替换 */
function defaults(opts) {
  opts = opts || {};
  return {
    procRoot: opts.procRoot || '/proc',
    read: opts.read || readText,
    // df -kP：POSIX 格式输出，各发行版一致；比按平台分支判断可靠
    df: opts.df || function (paths, cb) {
      execFile('df', ['-kP'].concat(paths), { timeout: 5000 }, function (err, stdout) {
        cb(err ? null : String(stdout));
      });
    },
    systemctl: opts.systemctl || function (unit, cb) {
      execFile('systemctl', ['is-active', unit], { timeout: 5000 }, function (err, stdout) {
        // is-active 对非 active 的单元返回非 0 退出码，但 stdout 里仍是状态词，
        // 所以不能因为 err 就当 unknown
        const out = String(stdout || '').trim();
        cb(out || 'unknown');
      });
    },
    now: opts.now || Date.now,
  };
}

// ── CPU ────────────────────────────────────────────────────

/**
 * /proc/stat 第一行是开机以来的累计时钟数，单次读没有意义。
 * 存住上次读数，用两次之间的差算这一段的忙闲比。
 * 所以第一次调用一定返回 null，第二次才有数。
 */
function makeCpuSampler(io) {
  let prev = null;
  return function sample() {
    const txt = io.read(path.join(io.procRoot, 'stat'));
    if (!txt) return null;
    const first = txt.split('\n')[0].trim().split(/\s+/);
    if (first[0] !== 'cpu') return null;
    const nums = first.slice(1).map(Number);
    if (nums.some(isNaN) || nums.length < 5) return null;
    const total = nums.reduce(function (a, b) { return a + b; }, 0);
    const idle = nums[3] + nums[4];          // idle + iowait
    const last = prev;
    prev = { total: total, idle: idle };
    if (!last) return null;
    const dTotal = total - last.total;
    const dIdle = idle - last.idle;
    if (dTotal <= 0) return null;
    return round1(Math.max(0, Math.min(100, 100 * (dTotal - dIdle) / dTotal)));
  };
}

// ── 内存 ───────────────────────────────────────────────────

/** /proc/meminfo 的单位是 kB，统一换算成字节 */
function parseMeminfo(txt) {
  const out = {};
  if (!txt) return out;
  txt.split('\n').forEach(function (line) {
    const i = line.indexOf(':');
    if (i < 0) return;
    const key = line.slice(0, i).trim();
    const val = parseInt(line.slice(i + 1).trim(), 10);
    if (!isNaN(val)) out[key] = val * 1024;
  });
  return out;
}

// ── 磁盘 ───────────────────────────────────────────────────

/** 解析 df -kP 的输出。首行是表头，容量单位是 1K 块 */
function parseDf(stdout) {
  if (!stdout) return [];
  const lines = String(stdout).trim().split('\n').slice(1);
  const out = [];
  lines.forEach(function (line) {
    const f = line.trim().split(/\s+/);
    if (f.length < 6) return;
    // 挂载点里可能有空格，取最后一个字段前的都算设备名 —— 这里只要后四列
    const total = parseInt(f[f.length - 5], 10) * 1024;
    const avail = parseInt(f[f.length - 3], 10) * 1024;
    const mount = f.slice(f.length - 1).join(' ');
    if (isNaN(total) || isNaN(avail) || !total) return;
    out.push({
      path: mount,
      totalBytes: total,
      freeBytes: avail,
      usedPercent: round1(100 * (total - avail) / total),
    });
  });
  // 同一个分区被点名两次（比如 / 和 /opt 在一块盘上）只留一条
  const seen = {};
  return out.filter(function (d) {
    const k = d.totalBytes + ':' + d.freeBytes;
    if (seen[k]) return false;
    seen[k] = true;
    return true;
  });
}

// ── 博客进程 ───────────────────────────────────────────────

const CLK_TCK = 100;   // Linux 上 USER_HZ 固定 100

/**
 * 在 /proc 里按 cmdline 特征找博客进程。
 * 内存和运行时长不用问博客自己就拿得到 —— 即使它 HTTP 已经不响应了，
 * 也还能看出「进程在不在、吃了多少内存」，这正是排查时最想知道的。
 */
function findProcess(io, match) {
  let pids;
  try {
    pids = fs.readdirSync(io.procRoot).filter(function (d) { return /^\d+$/.test(d); });
  } catch (e) {
    return null;
  }
  for (let i = 0; i < pids.length; i++) {
    const pid = pids[i];
    const cmd = io.read(path.join(io.procRoot, pid, 'cmdline'));
    if (!cmd || cmd.indexOf(match) < 0) continue;

    const status = io.read(path.join(io.procRoot, pid, 'status')) || '';
    const m = status.match(/VmRSS:\s+(\d+)\s+kB/);
    const rss = m ? parseInt(m[1], 10) * 1024 : null;

    // 进程启动时刻 = 开机时刻 + starttime/HZ，倒推出已运行多久
    let uptimeSeconds = null;
    const stat = io.read(path.join(io.procRoot, pid, 'stat'));
    const up = io.read(path.join(io.procRoot, 'uptime'));
    if (stat && up) {
      // 进程名里可能有空格和括号，从最后一个 ')' 之后开始切字段才安全
      const tail = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
      const starttime = parseFloat(tail[19]);          // 第 22 个字段，从 ')' 后算是第 20 个
      const bootUp = parseFloat(String(up).split(/\s+/)[0]);
      if (!isNaN(starttime) && !isNaN(bootUp)) {
        uptimeSeconds = Math.max(0, Math.round(bootUp - starttime / CLK_TCK));
      }
    }
    return { pid: Number(pid), rssBytes: rss, uptimeSeconds: uptimeSeconds };
  }
  return null;
}

// ── HTTP 探测 ──────────────────────────────────────────────

/**
 * 探一个地址。连不上不抛错 —— 那正是要显示的状态。
 * 4xx/5xx 也要把状态码带回来：/api/health 在数据库不通时回的正是 503，
 * 「答上话了但说自己不健康」和「根本连不上」得能区分开。
 */
function probe(url, timeoutMs, cb) {
  if (!url) return cb(null);
  const started = Date.now();
  let mod;
  try {
    mod = url.indexOf('https:') === 0 ? https : http;
  } catch (e) {
    return cb({ up: false, status: null, latencyMs: null, error: 'bad url' });
  }
  const req = mod.get(url, { timeout: timeoutMs, headers: { 'User-Agent': 'zblog-monitor' } }, function (res) {
    let raw = '';
    res.setEncoding('utf8');
    res.on('data', function (c) { if (raw.length < 4096) raw += c; });
    res.on('end', function () {
      let body = null;
      try { body = JSON.parse(raw); } catch (e) { body = null; }
      cb({
        up: res.statusCode >= 200 && res.statusCode < 400,
        status: res.statusCode,
        latencyMs: Date.now() - started,
        body: body,
      });
    });
  });
  req.on('timeout', function () { req.destroy(new Error('timeout')); });
  req.on('error', function (e) {
    cb({ up: false, status: null, latencyMs: null, error: String(e.message || e) });
  });
}

// ── 汇总 ───────────────────────────────────────────────────

function round1(v) { return Math.round(v * 10) / 10; }

function createCollector(cfg, opts) {
  const io = defaults(opts);
  const sampleCpu = makeCpuSampler(io);

  function hostMetrics(cb) {
    const mem = parseMeminfo(io.read(path.join(io.procRoot, 'meminfo')));
    const avail = mem.MemAvailable !== undefined ? mem.MemAvailable : mem.MemFree;
    const total = mem.MemTotal;

    const loadTxt = io.read(path.join(io.procRoot, 'loadavg'));
    let load = null;
    if (loadTxt) {
      const p = loadTxt.trim().split(/\s+/).slice(0, 3).map(Number);
      if (!p.some(isNaN)) load = p;
    }

    const upTxt = io.read(path.join(io.procRoot, 'uptime'));
    const uptimeSeconds = upTxt ? Math.round(parseFloat(upTxt.split(/\s+/)[0])) : null;

    io.df(cfg.disks, function (stdout) {
      cb({
        hostname: cfg.hostname,
        cpuBusyPercent: sampleCpu(),
        cpus: cfg.cpus,
        load: load,
        memTotalBytes: total === undefined ? null : total,
        memAvailableBytes: avail === undefined ? null : avail,
        memUsedPercent: (total && avail !== undefined) ? round1(100 * (total - avail) / total) : null,
        swapTotalBytes: mem.SwapTotal === undefined ? null : mem.SwapTotal,
        swapFreeBytes: mem.SwapFree === undefined ? null : mem.SwapFree,
        uptimeSeconds: isNaN(uptimeSeconds) ? null : uptimeSeconds,
        disks: parseDf(stdout),
      });
    });
  }

  function units(cb) {
    const out = [];
    let left = cfg.units.length;
    if (!left) return cb([]);
    cfg.units.forEach(function (name, idx) {
      io.systemctl(name, function (state) {
        out[idx] = { name: name, state: state };
        if (--left === 0) cb(out);
      });
    });
  }

  /** 一次快照。各块互不影响：某一块采集失败只是那一块为空 */
  function snapshot(cb) {
    const result = { at: io.now(), siteName: cfg.siteName };
    let left = 4;
    const done = function () { if (--left === 0) cb(result); };

    hostMetrics(function (h) { result.host = h; done(); });
    units(function (u) { result.units = u; done(); });

    result.blog = { process: findProcess(io, cfg.procMatch) };
    probe(cfg.healthUrl, cfg.timeoutMs, function (h) {
      result.blog.health = h;
      // 数据库状态只有博客自己知道，从它的 /api/health 里读
      result.blog.dbUp = (h && h.body && typeof h.body.db === 'boolean') ? h.body.db : null;
      done();
    });
    probe(cfg.siteUrl, cfg.timeoutMs, function (s) { result.blog.site = s; done(); });
  }

  return { snapshot: snapshot, _parseDf: parseDf, _parseMeminfo: parseMeminfo };
}

module.exports = {
  createCollector: createCollector,
  parseDf: parseDf,
  parseMeminfo: parseMeminfo,
  findProcess: findProcess,
  makeCpuSampler: makeCpuSampler,
  probe: probe,
  readText: readText,
};
