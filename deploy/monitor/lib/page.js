'use strict';
/**
 * 监控页面。整页内联，没有外部 CSS/JS —— 这个服务存在的意义就是「别的都挂了
 * 我还在」，再去依赖外部资源就自相矛盾了。
 *
 * 跟随系统深浅色；窄屏两列、宽屏四列。
 */

const HTML = `<!doctype html>
<html lang="zh-CN"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow">
<title>运行状态 · __SITE__</title>
<style>
:root{
  --bg:#f3f5f7; --surface:#fff; --border:#e3e8ec; --text:#18222b;
  --dim:#66737f; --ok:#16a34a; --warn:#d97706; --bad:#dc2626;
}
@media (prefers-color-scheme:dark){
  :root{ --bg:#0e1013; --surface:#16191f; --border:#272c35; --text:#e8eaee;
         --dim:#98a1ac; --ok:#4ec78a; --warn:#e0a45b; --bad:#f0817f; }
}
*{box-sizing:border-box}
body{margin:0;padding:20px;background:var(--bg);color:var(--text);
  font:14px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:1000px;margin:0 auto}
h1{margin:0 0 4px;font-size:20px}
.sub{margin:0 0 16px;color:var(--dim);font-size:12px}
.kpis{display:grid;gap:12px;grid-template-columns:repeat(2,minmax(0,1fr));margin-bottom:16px}
@media(min-width:760px){.kpis{grid-template-columns:repeat(4,minmax(0,1fr))}}
.kpi{background:var(--surface);border:1px solid var(--border);border-left:3px solid var(--border);
  border-radius:12px;padding:12px 14px}
.kpi.ok{border-left-color:var(--ok)}
.kpi.warn{border-left-color:var(--warn)}
.kpi.bad{border-left-color:var(--bad)}
.kpi b{display:block;font-size:22px;font-weight:700;line-height:1.25}
.kpi span{display:block;font-size:12px;color:var(--dim);min-height:18px}
.cards{display:grid;gap:12px;grid-template-columns:repeat(auto-fit,minmax(290px,1fr))}
.card{background:var(--surface);border:1px solid var(--border);border-radius:12px;padding:14px 16px}
.card h2{margin:0 0 8px;font-size:14px}
.row{display:flex;justify-content:space-between;gap:14px;padding:6px 0;border-bottom:1px solid var(--border)}
.row:last-child{border-bottom:none}
.row i{font-style:normal;color:var(--dim);flex-shrink:0}
.row b{font-weight:600;text-align:right;word-break:break-all}
.pill{display:inline-block;padding:1px 9px;border-radius:999px;font-size:12px;font-weight:600}
.pill.ok{background:rgba(22,163,74,.15);color:var(--ok)}
.pill.bad{background:rgba(220,38,38,.15);color:var(--bad)}
.pill.warn{background:rgba(217,119,6,.15);color:var(--warn)}
.bar{height:8px;border-radius:999px;background:var(--bg);overflow:hidden;margin:5px 0 2px}
.bar>i{display:block;height:100%;background:var(--ok)}
.bar>i.warn{background:var(--warn)}
.bar>i.bad{background:var(--bad)}
.wide{grid-column:1/-1}
.err{background:rgba(220,38,38,.12);color:var(--bad);padding:9px 12px;border-radius:9px;margin-bottom:14px}
footer{margin-top:18px;color:var(--dim);font-size:12px;line-height:1.8}
</style></head>
<body><div class="wrap">
  <h1>运行状态 · __SITE__</h1>
  <p class="sub" id="sub">加载中…</p>
  <div class="err" id="err" hidden></div>
  <div class="kpis" id="kpis"></div>
  <div class="cards" id="cards"></div>
  <footer>
    这一页由独立进程提供，和博客不是同一个服务 —— 所以博客挂了它照样打得开，
    那时「博客服务」会标红。每 5 秒自动刷新。
  </footer>
</div>
<script>
function fmtBytes(n){ if(n==null) return '—';
  var u=['B','KB','MB','GB','TB'],i=0,v=Number(n);
  while(v>=1024&&i<u.length-1){v/=1024;i++;}
  return (v>=100||i===0?Math.round(v):v.toFixed(1))+' '+u[i]; }
function fmtDur(s){ if(s==null) return '—';
  var d=Math.floor(s/86400),h=Math.floor(s%86400/3600),m=Math.floor(s%3600/60);
  if(d) return d+' 天 '+h+' 小时';
  if(h) return h+' 小时 '+m+' 分';
  return m+' 分'; }
function pct(v){ return v==null?'—':Number(v).toFixed(1)+'%'; }
function lvl(v,warn,bad){ if(v==null) return ''; return v>=bad?'bad':(v>=warn?'warn':'ok'); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"]/g,function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); }
function kpi(label,val,sub,level){
  return '<div class="kpi '+(level||'')+'"><span>'+esc(label)+'</span><b>'+esc(val)+
    '</b><span>'+esc(sub||'')+'</span></div>'; }
function rows(list){ return list.map(function(r){
  return '<div class="row"><i>'+esc(r[0])+'</i><b>'+(r[2]?r[1]:esc(r[1]))+'</b></div>'; }).join(''); }

function render(s){
  var h=s.host||{}, blog=s.blog||{}, hp=blog.health||{}, proc=blog.process;
  var blogUp=!!hp.up, dbUp=blog.dbUp;

  document.getElementById('sub').textContent =
    (h.hostname||'') + ' · 更新于 ' + new Date(s.at).toLocaleTimeString('zh-CN');

  document.getElementById('kpis').innerHTML = [
    kpi('博客服务', blogUp?'正常':'不可用',
        hp.status!=null ? ('HTTP '+hp.status+(hp.latencyMs!=null?' · '+hp.latencyMs+' ms':''))
                        : (hp.error||''),
        blogUp?'ok':'bad'),
    kpi('数据库', dbUp==null?'未知':(dbUp?'正常':'不可用'),
        dbUp==null?'博客没答话，问不到':'博客的 /api/health 报告',
        dbUp==null?'warn':(dbUp?'ok':'bad')),
    kpi('CPU 占用', pct(h.cpuBusyPercent),
        (h.cpus?h.cpus+' 核':'')+(h.load?' · 负载 '+h.load[0]:''),
        lvl(h.cpuBusyPercent,70,90)),
    kpi('内存', pct(h.memUsedPercent),
        h.memTotalBytes?fmtBytes(h.memTotalBytes-(h.memAvailableBytes||0))+' / '+fmtBytes(h.memTotalBytes):'',
        lvl(h.memUsedPercent,80,92))
  ].join('');

  var unitRows=(s.units||[]).map(function(u){
    var cls=u.state==='active'?'ok':(u.state==='unknown'?'warn':'bad');
    return [u.name,'<span class="pill '+cls+'">'+esc(u.state)+'</span>',true];
  });

  var blogRows=[
    ['HTTP 探测','<span class="pill '+(blogUp?'ok':'bad')+'">'+(blogUp?'通':'不通')+'</span>',true],
    ['响应时间', hp.latencyMs!=null?hp.latencyMs+' ms':'—'],
    ['状态码', hp.status!=null?String(hp.status):(hp.error?'连不上':'—')],
    ['进程', proc?('PID '+proc.pid):'没找到进程'],
    ['进程内存', proc?fmtBytes(proc.rssBytes):'—'],
    ['已运行', proc?fmtDur(proc.uptimeSeconds):'—']
  ];
  if(blog.site){
    blogRows.push(['公网首页','<span class="pill '+(blog.site.up?'ok':'bad')+'">'+
      (blog.site.up?('通 · '+blog.site.latencyMs+' ms'):'不通')+'</span>',true]);
  }

  var hostRows=[
    ['主机名', h.hostname||'—'],
    ['CPU 核数', h.cpus||'—'],
    ['负载（1/5/15 分）', h.load?h.load.join(' / '):'—'],
    ['内存', h.memTotalBytes?fmtBytes(h.memTotalBytes-(h.memAvailableBytes||0))+' / '+fmtBytes(h.memTotalBytes):'—'],
    ['Swap', h.swapTotalBytes?fmtBytes(h.swapTotalBytes-(h.swapFreeBytes||0))+' / '+fmtBytes(h.swapTotalBytes):'未启用'],
    ['开机至今', fmtDur(h.uptimeSeconds)]
  ];

  var diskHtml=(h.disks||[]).map(function(d){
    var c=lvl(d.usedPercent,75,90);
    return '<div style="padding:6px 0">'+
      '<div class="row" style="border:none;padding:0"><i>'+esc(d.path)+'</i>'+
      '<b>'+fmtBytes(d.totalBytes-d.freeBytes)+' / '+fmtBytes(d.totalBytes)+'（'+pct(d.usedPercent)+'）</b></div>'+
      '<div class="bar"><i class="'+c+'" style="width:'+Math.max(0,Math.min(100,d.usedPercent||0))+'%"></i></div>'+
      '<div style="font-size:12px;color:var(--dim)">剩余 '+fmtBytes(d.freeBytes)+'</div></div>';
  }).join('') || '<p style="color:var(--dim)">没有可报告的挂载点</p>';

  document.getElementById('cards').innerHTML =
    '<div class="card"><h2>博客服务</h2>'+rows(blogRows)+'</div>'+
    '<div class="card"><h2>系统服务</h2>'+(unitRows.length?rows(unitRows):'<p style="color:var(--dim)">没有配置</p>')+'</div>'+
    '<div class="card"><h2>主机</h2>'+rows(hostRows)+'</div>'+
    '<div class="card wide"><h2>磁盘</h2>'+diskHtml+'</div>';
}

function tick(){
  fetch('api/status'+location.search,{credentials:'same-origin'})
    .then(function(r){ if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); })
    .then(function(s){ document.getElementById('err').hidden=true; render(s); })
    .catch(function(e){
      // 取不到就保留上一屏，只加一行提示：空白屏什么也说明不了
      var el=document.getElementById('err');
      el.hidden=false; el.textContent='取状态失败：'+e.message;
    });
}
tick(); setInterval(tick,5000);
</script></body></html>
`;

function render(siteName) {
  // 站点名来自配置，不是用户输入，但仍然转义一下 —— 免得哪天它来自别处
  const safe = String(siteName || 'Z-BLOG')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return HTML.split('__SITE__').join(safe);
}

module.exports = { render: render };
