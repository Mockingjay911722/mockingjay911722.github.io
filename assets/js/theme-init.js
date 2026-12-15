// Runs before first paint (loaded without defer) to apply the saved theme and language.
(function () {
  var d = document.documentElement, t, l;
  try { t = localStorage.getItem('theme'); l = localStorage.getItem('lang'); } catch (e) {}
  t = t || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  l = l || ((navigator.language || '').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en');
  d.setAttribute('data-theme', t);
  d.setAttribute('data-lang', l);
})();
