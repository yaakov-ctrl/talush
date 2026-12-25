// The chosen theme, applied before the page is drawn. Without a choice the page follows the device.
(() => {
  try {
    const theme = JSON.parse(localStorage.getItem('atelier.theme'));
    if (theme === 'light' || theme === 'dark') document.documentElement.dataset.theme = theme;
  } catch { /* private mode: follow the device */ }
})();
