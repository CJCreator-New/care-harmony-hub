// Sets the theme before first paint. A file, not an inline script, so the CSP can drop 'unsafe-inline'.
(function () {
  var theme = null;
  try {
    theme = localStorage.getItem('caresync-theme');
  } catch (error) {
    /* storage blocked: follow the device */
  }
  var dark =
    theme === 'dark' || (theme !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.add(dark ? 'dark' : 'light');
})();
