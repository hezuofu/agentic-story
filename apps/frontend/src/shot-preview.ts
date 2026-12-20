const dialog = document.querySelector<HTMLDialogElement>('#shot-preview');
if (dialog && typeof dialog.showModal === 'function') {
  const title = dialog.querySelector<HTMLElement>('h2')!;
  const stage = dialog.querySelector<HTMLElement>('[data-media]')!;
  const error = dialog.querySelector<HTMLElement>('[data-error]')!;
  const previous = dialog.querySelector<HTMLButtonElement>('[data-prev]')!;
  const next = dialog.querySelector<HTMLButtonElement>('[data-next]')!;
  const version = dialog.querySelector<HTMLElement>('[data-version]')!;
  const download = dialog.querySelector<HTMLAnchorElement>('[data-download]')!;
  const adopt = dialog.querySelector<HTMLButtonElement>('[data-adopt]')!;
  const close = dialog.querySelector<HTMLButtonElement>('[data-close]')!;
  let trigger: HTMLAnchorElement | undefined;
  let items: HTMLAnchorElement[] = [];
  let index = 0;

  function clearMedia() {
    const old = stage.firstElementChild;
    stage.replaceChildren();
    if (old instanceof HTMLMediaElement) {
      old.pause();
      old.removeAttribute('src');
      old.load();
    }
  }

  function show() {
    const item = items[index];
    const kind = item.dataset.shotPreview;
    clearMedia();
    error.hidden = true;
    title.textContent = item.dataset.title ?? '';
    version.textContent = `${item.dataset.version} · ${index + 1} / ${items.length}`;
    previous.disabled = index === 0;
    next.disabled = index === items.length - 1;
    const media = kind === 'video' ? document.createElement('video') : kind === 'audio' ? document.createElement('audio') : document.createElement('img');
    if (media instanceof HTMLImageElement) media.alt = title.textContent;
    else {
      media.controls = true;
      media.preload = 'metadata';
      if (media instanceof HTMLVideoElement) media.playsInline = true;
    }
    media.addEventListener('error', () => { if (stage.contains(media)) error.hidden = false; }, { once: true });
    stage.append(media);
    media.src = item.href;
    download.href = item.href;
    const form = item.dataset.adoptForm;
    adopt.hidden = !form;
    if (form) adopt.setAttribute('form', form);
    else adopt.removeAttribute('form');
  }

  function move(by: number) {
    const target = index + by;
    if (target < 0 || target >= items.length) return;
    const focused = document.activeElement;
    index = target;
    show();
    if (focused === next && next.disabled) previous.focus();
    if (focused === previous && previous.disabled) next.focus();
  }

  document.addEventListener('click', (event) => {
    if (!(event.target instanceof Element) || event.defaultPrevented || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    const anchor = event.target.closest<HTMLAnchorElement>('a[data-shot-preview]');
    const panel = anchor?.closest('.shot-panel');
    if (!anchor || !panel || dialog.open) return;
    event.preventDefault();
    const byUrl = new Map<string, HTMLAnchorElement>();
    for (const link of panel.querySelectorAll<HTMLAnchorElement>('a[data-shot-preview]')) {
      if (!byUrl.has(link.href)) byUrl.set(link.href, link);
    }
    items = [...byUrl.values()];
    index = items.findIndex((item) => item.href === anchor.href);
    trigger = anchor;
    show();
    dialog.showModal();
  });
  previous.addEventListener('click', () => move(-1));
  next.addEventListener('click', () => move(1));
  close.addEventListener('click', () => dialog.close());
  dialog.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.target instanceof HTMLMediaElement) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    move(event.key === 'ArrowLeft' ? -1 : 1);
  });
  dialog.addEventListener('close', () => {
    clearMedia();
    items = [];
    trigger?.focus({ preventScroll: true });
    trigger = undefined;
  });
}

export {};
