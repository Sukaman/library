<script>
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('/library/sw.js', {scope: '/library/'}).then(reg => {
    // 每次联网打开后台检查更新
    if (navigator.onLine && reg.active) reg.active.postMessage('CHECK_UPDATE');
    window.addEventListener('online', () => {
      if (reg.active) reg.active.postMessage('CHECK_UPDATE');
    });
  }).catch(() => {});
}
</script>