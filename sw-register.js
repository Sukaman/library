<script>
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/library/sw.js', {scope: '/library/'}).then(reg => {
    // 全库缓存由前台分批慢补：页面有完整网络栈，不受 SW install 超时限制。
    // 读 sw-manifest 拿清单，逐批 fetch + caches.put，已缓存的跳过。
    const ensureAll = async (onProgress) => {
      if (!navigator.onLine || !self.caches) return {offline:true, ok:0, total:0, fetched:0, missing:0};
      try {
        const m = await (await fetch('/library/sw-manifest.json?t=' + Date.now(), {cache:'no-store'})).json();
        // 缓存名跟随当前清单版本，避免 SW 更新后前台还往旧缓存写
        const c = await caches.open('library-' + m.version);
        const have = new Set((await c.keys()).map(r => { const u=new URL(r.url);u.search='';u.hash='';return u.href; }));
        const base = new URL('/library/', location.href).href;
        const miss = m.pages.filter(p => !have.has(new URL(p, base).href));
        let ok = m.pages.length - miss.length;
        let fetched = 0;
        if (onProgress) onProgress(ok, m.pages.length);
        for (let i=0; i<miss.length; i+=4) {
          const batch = miss.slice(i, i+4);
          await Promise.all(batch.map(async p => {
            const key = new URL(p, base).href;
            try { const r = await fetch(key, {cache:'no-store'}); if (r.ok) { await c.put(key, r.clone()); fetched++; ok++; } } catch(e) {}
          }));
          if (onProgress) onProgress(ok, m.pages.length);
        }
        return {offline:false, ok:ok, total:m.pages.length, fetched:fetched, missing:miss.length};
      } catch(e) { return {offline:false, error:String(e), ok:0, total:0, fetched:0, missing:0}; }
    };
    window.pwaEnsureAll = ensureAll;
    const refreshSite = function(){
      if (!navigator.onLine) return;
      try { if (reg && typeof reg.update === 'function') { var u = reg.update(); if (u && u.catch) u.catch(function(){}); } } catch(e) {}
      ensureAll();
    };
    window.pwaRefresh = refreshSite;
    if (navigator.onLine) ensureAll();
    window.addEventListener('online', refreshSite);
    window.addEventListener('focus', refreshSite);
    document.addEventListener('visibilitychange', function(){ if (document.visibilityState === 'visible') refreshSite(); });
    setInterval(function(){ if (document.visibilityState === 'visible' && navigator.onLine) ensureAll(); }, 1800000);
    if (reg.active) reg.active.postMessage('CHECK_UPDATE');
  }).catch(() => {});
}
</script>