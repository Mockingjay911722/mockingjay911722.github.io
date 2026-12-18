// Runs before first paint (loaded without defer) to apply the saved theme and language.
(function () {
  var d = document.documentElement, t = null, l = null;
  try { t = localStorage.getItem('theme'); l = localStorage.getItem('lang'); } catch (e) {}
  t = (t === 'dark' || t === 'light')
    ? t
    : (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  l = (l === 'zh' || l === 'en')
    ? l
    : ((navigator.language || '').toLowerCase().indexOf('zh') === 0 ? 'zh' : 'en');
  d.setAttribute('data-theme', t);
  d.setAttribute('data-lang', l);
  // Motion effects (assets/js/site.js) hide some elements until they scroll into view.
  // If site.js never runs, show everything after 2.5 s so nothing stays hidden.
  d.classList.add('js');
  setTimeout(function () { if (!d.classList.contains('fx')) d.classList.remove('js'); }, 2500);
})();
