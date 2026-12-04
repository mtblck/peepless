// Runs before first paint so a chosen theme doesn't flash. A file, not inline: the CSP is script-src 'self'.
try {
  var t = localStorage.getItem('pl-theme')
  if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t
} catch (e) {}
