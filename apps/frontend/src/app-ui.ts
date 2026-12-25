(() => {
  const promo = document.querySelector<HTMLElement>('#promo');
  const closePromo = document.querySelector<HTMLButtonElement>('#closePromo');
  closePromo?.addEventListener('click', () => {
    promo?.remove();
  });

  const drawer = document.querySelector<HTMLElement>('#taskDrawer');
  const openButton = document.querySelector<HTMLButtonElement>('#openTasks');
  const closeButton = document.querySelector<HTMLButtonElement>('#closeDrawer');
  const body = document.querySelector<HTMLElement>('#taskDrawerBody');
  const credit = openButton?.querySelector<HTMLElement>('.muted');

  const load = async () => {
    if (!body || body.dataset.loaded === 'true') return;
    const url = body.dataset.url;
    if (!url) return;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error('Task center unavailable');
      const html = await response.text();
      body.innerHTML = html;
      body.dataset.loaded = 'true';
      const count = body.querySelectorAll('.task-item').length;
      if (credit) credit.textContent = count ? `· ${count} 个任务` : '· 任务中心';
    } catch {
      body.textContent = '任务状态暂不可用';
    }
  };

  openButton?.addEventListener('click', () => {
    drawer?.classList.toggle('open');
    if (drawer?.classList.contains('open')) void load();
  });
  closeButton?.addEventListener('click', () => drawer?.classList.remove('open'));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') drawer?.classList.remove('open');
  });
})();
