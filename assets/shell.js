
const P = JSON.parse(document.getElementById('payload').textContent);
const SALT = Uint8Array.from(atob(P.salt), c=>c.charCodeAt(0));
const BOOK = P.book || null, CH = P.ch || null;
const LS_PW = 'lib:key', LS_POS = 'lib:pos';

function b64(s){return Uint8Array.from(atob(s), c=>c.charCodeAt(0));}

async function derive(pw){
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw),
    'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    {name:'PBKDF2', salt:SALT, iterations:P.iter, hash:'SHA-256'},
    base, {name:'AES-GCM', length:256}, false, ['decrypt']);
}

async function tryDecrypt(pw){
  const key = await derive(pw);
  const plain = await crypto.subtle.decrypt(
    {name:'AES-GCM', iv:b64(P.iv)}, key, b64(P.data));
  return new TextDecoder().decode(plain);
}

function show(htmlText, pw){
  const app = document.getElementById('app');
  app.innerHTML = htmlText;
  app.style.display = 'block';
  document.getElementById('lock').style.display = 'none';
  const boot = document.getElementById('boot'); if (boot) boot.style.display = 'none';
  // 标题也从解密内容取（页面 <title> 保持中性，避免泄漏）
  const h1 = app.querySelector('h1');
  const who = app.querySelector('.meta span');
  document.title = h1 ? (h1.textContent + (who ? ' · ' + who.textContent : '')) : '私人图书馆';
  const fab = document.getElementById('findfab');
  if (fab) fab.style.display = 'flex';
  if (pw) localStorage.setItem(LS_PW, pw);
  afterRender();
  // 从检索结果跳来：解密渲染后定位
  //   #p{N}~{词} → 段落内标词并滚到词
  //   #~{词}     → 整章里找第一个该词并滚到词（书库索引没有段号，用这个）
  if (location.hash) {
    try {
      let raw = location.hash.slice(1), kw = '';
      const tilde = raw.lastIndexOf('~');
      if (tilde >= 0) { kw = decodeURIComponent(raw.slice(tilde + 1)); raw = raw.slice(0, tilde); }
      let anchor = null, focusEl = null;
      if (raw) {
        anchor = document.getElementById(decodeURIComponent(raw));
        if (anchor) {
          if (kw) markKw(anchor, kw);
          focusEl = anchor.querySelector('mark.kw') || anchor;
        }
      } else if (kw) {
        const m = markFirstKw(app, kw);
        if (m) { focusEl = m; anchor = m.closest('p') || null; }
      }
      if (anchor) anchor.classList.add('hit-flash');
      if (focusEl) setTimeout(() => scrollToFocus(focusEl), 150);
      if (anchor) setTimeout(() => anchor.classList.remove('hit-flash'), 6000);
      if (kw && !focusEl) console.warn('[anchor] 未在正文中找到关键词:', kw);
    } catch (e) {
      console.warn('[anchor] 定位失败（不影响阅读）:', e);
    }
  }
}
// 把目标滚到「视觉正中心」：先平滑滚一次，再两次硬校正（字体/布局变化会让首滚偏位）
function scrollToFocus(el){
  function center(){
    const b = el.getBoundingClientRect();
    const y = Math.max(0, window.scrollY + b.top - (window.innerHeight - b.height) / 2);
    window.scrollTo(0, y);
  }
  const b = el.getBoundingClientRect();
  const y0 = Math.max(0, window.scrollY + b.top - (window.innerHeight - b.height) / 2);
  try { window.scrollTo({top: y0, behavior: 'smooth'}); } catch(e) { window.scrollTo(0, y0); }
  setTimeout(center, 700);
  setTimeout(center, 1500);
}
// 在段落内把关键词包成 <mark class="kw">（段落内是纯文本，重建安全）
function markKw(el, kw){
  const txt = el.textContent || '';
  if (!kw || !txt) return;
  const i = txt.toLowerCase().indexOf(kw.toLowerCase());
  if (i < 0) return;
  el.textContent = '';
  el.appendChild(document.createTextNode(txt.slice(0, i)));
  const m = document.createElement('mark');
  m.className = 'kw';
  m.textContent = txt.slice(i, i + kw.length);
  el.appendChild(m);
  el.appendChild(document.createTextNode(txt.slice(i + kw.length)));
}
// 在正文段落里找第一个关键词（用 splitText，只切文本节点，不破坏元素结构）
// 只在 <p> 内找：跳过 h1 章节标题、导航、书籍信息，否则会标到标题上
function markFirstKw(root, kw){
  const low = kw.toLowerCase();
  const paras = root.querySelectorAll('p');
  for (const p of paras) {
    if (p.closest('header,nav,.meta,.top')) continue;
    const walker = document.createTreeWalker(p, NodeFilter.SHOW_TEXT, null);
    let n;
    while ((n = walker.nextNode())) {
      const v = n.nodeValue || '';
      if (!v) continue;
      const i = v.toLowerCase().indexOf(low);
      if (i < 0) continue;
      const after = n.splitText(i);
      after.splitText(kw.length);
      const m = document.createElement('mark');
      m.className = 'kw';
      m.textContent = after.nodeValue;
      after.parentNode.replaceChild(m, after);
      return m;
    }
  }
  return null;
}

function afterRender(){
  // 阅读进度：章节页记录
  if (BOOK && CH) {
    const pos = JSON.parse(localStorage.getItem(LS_POS) || '{}');
    const prev = pos[BOOK];
    pos[BOOK] = {ch: +CH, t: 0, at: Date.now()};
    localStorage.setItem(LS_POS, JSON.stringify(pos));
    syncPushSoon();
    // 恢复滚动
    if (prev && prev.ch === +CH && prev.t > 0) {
      window.scrollTo(0, document.body.scrollHeight * prev.t);
    }
    // 记录滚动
    let timer = null;
    window.addEventListener('scroll', () => {
      if (timer) return;
      timer = setTimeout(() => {
        timer = null;
        const p = JSON.parse(localStorage.getItem(LS_POS) || '{}');
        const max = document.body.scrollHeight - window.innerHeight;
        p[BOOK] = {ch: +CH, t: max > 0 ? window.scrollY / max : 0, at: Date.now()};
        localStorage.setItem(LS_POS, JSON.stringify(p));
        syncPushSoon();
      }, 400);
    });
  }
  // 目录页：标记已读/在读
  if (BOOK && !CH) {
    const pos = JSON.parse(localStorage.getItem(LS_POS) || '{}')[BOOK];
    if (pos) {
      document.querySelectorAll('.toc li').forEach(li => {
        const n = +li.dataset.n;
        if (n < pos.ch) li.classList.add('done-li'), li.querySelector('a').insertAdjacentHTML('beforeend','<span class="done">✓</span>');
        else if (n === pos.ch) { li.classList.add('cur'); li.querySelector('a').insertAdjacentHTML('beforeend','<span class="done">在读</span>'); }
      });
    }
  }
  // 章节页：显示"上次读到这里"提示
  window.__track = true;
  syncBadge();
  if (typeof __initBookSearch === 'function') __initBookSearch();
}

async function unlock(){
  const pw = document.getElementById('pw').value;
  const err = document.getElementById('err');
  err.textContent = '';
  try { show(await tryDecrypt(pw), pw); }
  catch(e) { err.textContent = '密码不对，再试一次'; }
}

(async function(){
  const saved = localStorage.getItem(LS_PW);
  // 加载慢时给反馈，避免用户以为卡死（大章节 400KB+，国内网络可能要十几秒）
  const _bt = setTimeout(function(){
    const tip = document.getElementById('boottip');
    const boot = document.getElementById('boot');
    if (tip && boot && boot.style.display !== 'none') {
      tip.textContent = '仍在加载…网络慢时可稍候，或刷新重试';
    }
  }, 5000);
  if (saved) {
    let txt = null;
    try { txt = await tryDecrypt(saved); }
    catch(e) {
      // 只有确实解不开（密码错/内容已换）才清除；网络等其他错误不牵连
      localStorage.removeItem(LS_PW);
    }
    if (txt !== null) {
      clearTimeout(_bt);
      try { await syncPull(); } catch(e) {}   // 同步失败不影响阅读
      show(txt, null);
      return;
    }
  }
  document.getElementById('lock').style.display = 'block';
  clearTimeout(_bt);
  const boot = document.getElementById('boot'); if (boot) boot.style.display = 'none';
  const inp = document.getElementById('pw');
  inp.focus();
  inp.addEventListener('keydown', e => { if (e.key === 'Enter') unlock(); });
})();

function lockAgain(){ localStorage.removeItem(LS_PW); location.href = '../../index.html'; }

/* ---------- 页内查找（手机友好） ---------- */
let findHits = [], findIdx = -1;
function toggleFind(){
  const bar = document.getElementById('findbar');
  if (!bar) return;
  const on = getComputedStyle(bar).display === 'none';
  bar.style.display = on ? 'flex' : 'none';
  if (on) { const q = document.getElementById('findq'); q.focus(); }
  else { clearFind(); }
}
function clearFind(){
  const app = document.getElementById('app');
  if (!app) return;
  app.querySelectorAll('mark.fx').forEach(m => {
    const t = document.createTextNode(m.textContent);
    m.parentNode.replaceChild(t, m);
  });
  app.normalize();
  findHits = []; findIdx = -1;
  const c = document.getElementById('findcount'); if (c) c.textContent = '';
}
function doFind(q){
  clearFind();
  if (!q) return;
  const app = document.getElementById('app');
  const walker = document.createTreeWalker(app, NodeFilter.SHOW_TEXT);
  const nodes = [];
  while (walker.nextNode()) {
    const n = walker.currentNode;
    if (n.nodeValue && n.nodeValue.trim() && !n.parentNode.closest('#findbar')) nodes.push(n);
  }
  const lower = q.toLowerCase();
  for (const node of nodes) {
    const text = node.nodeValue, tl = text.toLowerCase();
    let idx = 0; const local = [];
    while ((idx = tl.indexOf(lower, idx)) !== -1) { local.push(idx); idx += lower.length; }
    if (!local.length) continue;
    const frag = document.createDocumentFragment();
    let last = 0;
    for (const i of local) {
      if (i > last) frag.appendChild(document.createTextNode(text.slice(last, i)));
      const m = document.createElement('mark');
      m.className = 'fx';
      m.textContent = text.slice(i, i + q.length);
      frag.appendChild(m);
      last = i + q.length;
    }
    if (last < text.length) frag.appendChild(document.createTextNode(text.slice(last)));
    node.parentNode.replaceChild(frag, node);
  }
  findHits = Array.from(app.querySelectorAll('mark.fx'));
  const c = document.getElementById('findcount');
  if (c) c.textContent = findHits.length ? `1/${findHits.length}` : '无匹配';
  if (findHits.length) { findIdx = 0; jumpFind(0); }
}
function jumpFind(d){
  if (!findHits.length) return;
  if (d !== 0) findIdx = (findIdx + d + findHits.length) % findHits.length;
  const el = findHits[findIdx];
  findHits.forEach(h => h.style.background = '');
  el.style.background = '#ffd166';
  el.scrollIntoView({block:'center', behavior:'smooth'});
  const c = document.getElementById('findcount');
  if (c) c.textContent = `${findIdx+1}/${findHits.length}`;
}

/* ---------- Gist 同步（章级进度，纯 GitHub，无服务器） ---------- */
const LS_TOKEN='lib:token', LS_GIST='lib:gist';
function gistReady(){ return !!(localStorage.getItem(LS_TOKEN) && localStorage.getItem(LS_GIST)); }

async function syncPull(){
  const tk=localStorage.getItem(LS_TOKEN), gid=localStorage.getItem(LS_GIST);
  if(!tk||!gid) return;
  try{
    const r=await fetch('https://api.github.com/gists/'+gid,{headers:{Authorization:'Bearer '+tk}});
    if(!r.ok) return;
    const d=await r.json();
    const f=d.files && d.files['progress.json'];
    if(!f) return;
    const remote=JSON.parse(f.content||'{}');
    const local=JSON.parse(localStorage.getItem(LS_POS)||'{}');
    for(const k in remote){
      if(!local[k] || (remote[k].at||0) > (local[k].at||0)) local[k]=remote[k];
    }
    localStorage.setItem(LS_POS, JSON.stringify(local));
  }catch(e){}
}

let pushTimer=null;
function syncPushSoon(){
  if(!gistReady()) return;
  clearTimeout(pushTimer);
  pushTimer=setTimeout(syncPush, 2500);
}

async function syncPush(){
  const tk=localStorage.getItem(LS_TOKEN);
  let gid=localStorage.getItem(LS_GIST);
  if(!tk||!gid) return;
  const content=localStorage.getItem(LS_POS)||'{}';
  try{
    await fetch('https://api.github.com/gists/'+gid,{
      method:'PATCH',
      headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json'},
      body:JSON.stringify({files:{'progress.json':{content}}})
    });
  }catch(e){}
}

async function linkGist(){
  const tk=prompt('粘贴 GitHub Token（只需 gist 权限，用于同步阅读进度）：');
  if(!tk) return;
  const exist=prompt('如果其他设备已经建过“进度 Gist”，粘贴它的 ID（可留空 = 新建一个）\n\nGist ID 在 Gist 页面网址末尾，例如 gist.github.com/你/【abc123...】');
  try{
    if(exist && exist.trim()){
      const gid=exist.trim();
      const r=await fetch('https://api.github.com/gists/'+gid,{headers:{Authorization:'Bearer '+tk}});
      if(!r.ok){ alert('连不上该 Gist，请检查 ID 与 token 的 gist 权限'); return; }
      const d=await r.json();
      const f=d.files && d.files['progress.json'];
      if(f){
        const remote=JSON.parse(f.content||'{}');
        const local=JSON.parse(localStorage.getItem(LS_POS)||'{}');
        for(const k in remote){
          if(!local[k] || (remote[k].at||0) > (local[k].at||0)) local[k]=remote[k];
        }
        localStorage.setItem(LS_POS, JSON.stringify(local));
      }
      localStorage.setItem(LS_TOKEN,tk);
      localStorage.setItem(LS_GIST,gid);
      alert('已连接已有进度 Gist，已合并其他设备的进度。');
      location.reload();
      return;
    }
    const content=localStorage.getItem(LS_POS)||'{}';
    const r=await fetch('https://api.github.com/gists',{
      method:'POST',
      headers:{Authorization:'Bearer '+tk,'Content-Type':'application/json'},
      body:JSON.stringify({description:'私人图书馆阅读进度',public:false,
        files:{'progress.json':{content}}})
    });
    if(!r.ok){ alert('token 无效或权限不足（需 gist 权限）'); return; }
    const d=await r.json();
    localStorage.setItem(LS_TOKEN,tk);
    localStorage.setItem(LS_GIST,d.id);
    alert('同步已开启。\n\n其他设备同步请粘贴这个 Gist ID：\n'+d.id);
    location.reload();
  }catch(e){ alert('网络错误：'+e.message); }
}

function syncBadge(){
  const el=document.getElementById('syncb');
  if(!el) return;
  el.textContent = gistReady() ? '☁ 已同步' : '☁ 开启同步';
  el.title = gistReady() ? '阅读进度已同步到你的 GitHub Gist' : '点击设置跨设备同步';
}
