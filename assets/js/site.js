(function () {
  var d = document.documentElement;
  function set(attr, key, val) { d.setAttribute(attr, val); try { localStorage.setItem(key, val); } catch (e) {} }
  var lb = document.getElementById('lang-toggle');
  var tb = document.getElementById('theme-toggle');
  function label() {
    if (lb) lb.textContent = d.getAttribute('data-lang') === 'zh' ? 'EN' : '中';
    if (tb) tb.textContent = d.getAttribute('data-theme') === 'dark' ? '☀' : '☾';
  }
  label();
  lb && lb.addEventListener('click', function () { set('data-lang', 'lang', d.getAttribute('data-lang') === 'zh' ? 'en' : 'zh'); label(); });
  tb && tb.addEventListener('click', function () { set('data-theme', 'theme', d.getAttribute('data-theme') === 'dark' ? 'light' : 'dark'); label(); });
  var nt = document.querySelector('.nav-toggle'), nav = document.querySelector('.site-nav');
  nt && nt.addEventListener('click', function () {
    var open = nav.classList.toggle('open'); nt.setAttribute('aria-expanded', open);
  });

  // Spam protection: the email is written as "name [at] domain" in the HTML and turned
  // into a real mailto: link here, so simple address-harvesting bots don't see it.
  Array.prototype.forEach.call(document.querySelectorAll('.js-email'), function (a) {
    var addr = a.getAttribute('data-u') + '@' + a.getAttribute('data-d');
    a.href = 'mailto:' + addr; a.textContent = addr;
  });
})();
