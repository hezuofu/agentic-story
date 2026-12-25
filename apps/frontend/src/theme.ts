(() => {
  const key = 'story-theme';
  const root = document.documentElement;
  try {
    if (localStorage.getItem(key) === 'light') root.dataset.theme = 'light';
  } catch { /* The toggle still works when storage is unavailable. */ }

  document.addEventListener('DOMContentLoaded', () => {
    const button = document.querySelector<HTMLButtonElement>('.theme-toggle');
    if (!button) return;
    const sync = () => button.setAttribute('aria-pressed', String(root.dataset.theme === 'light'));
    sync();
    button.addEventListener('click', () => {
      root.dataset.theme = root.dataset.theme === 'light' ? 'dark' : 'light';
      sync();
      try { localStorage.setItem(key, root.dataset.theme); } catch { /* Preference is only applied for this page. */ }
    });
  });
})();
