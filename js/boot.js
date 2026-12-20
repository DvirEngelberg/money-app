/* נטען ראשון: מניעת הטמעה באתר אחר (clickjacking) + מצב כהה/בהיר לפני הציור, בלי הבהוב */
(function () {
  if (window.top !== window.self) { // האפליקציה לא אמורה לרוץ בתוך מסגרת של אתר אחר
    document.documentElement.style.display = 'none';
    try { window.top.location = window.self.location.href; } catch (e) { }
    throw new Error('framed');
  }
  try {
    var t = localStorage.getItem((/\/beta(\/|$)/.test(location.pathname) ? 'money.beta.' : 'money.') + 'theme');
    if (t === 'dark' || t === 'light') document.documentElement.dataset.theme = t;
  } catch (e) { }
})();
