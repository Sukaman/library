<script>
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/library/sw.js', {scope: '/library/'}).then(reg => {
    const ensure = () => { if (navigator.serviceWorker.controller)
      navigator.serviceWorker.controller.postMessage('ENSURE_CACHE'); };
    // install 完成时 controller 才就位：首次安装监听 controllerchange 补缓存
    if (navigator.serviceWorker.controller) ensure();
    else navigator.serviceWorker.addEventListener('controllerchange', ensure, {once:true});
    // 每次联网打开后台检查更新 + 补全缓存（弱网下 install 可能没缓存全）
    if (navigator.onLine && reg.active) { reg.active.postMessage('CHECK_UPDATE'); ensure(); }
    window.addEventListener('online', () => {
      if (reg.active) reg.active.postMessage('CHECK_UPDATE');
      ensure();
    });
  }).catch(() => {});
}
</script>