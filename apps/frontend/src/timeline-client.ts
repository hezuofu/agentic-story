const editor = document.querySelector<HTMLFormElement>('#timeline-editor');
const clipData = editor?.querySelector<HTMLInputElement>('input[name="tracks"]');

if (editor && clipData) {
  const errorMessage = editor.querySelector<HTMLElement>('[data-save-error]')!;
  const currentLink = editor.querySelector<HTMLElement>('[data-current-timeline]')!;
  const saveButton = editor.querySelector<HTMLButtonElement>('button[type="submit"], button.primary')!;
  const tracks = editor.querySelectorAll<HTMLElement>('[data-track]');
  const prior = JSON.parse(clipData.value) as Record<string, Array<Record<string, unknown>>>;
  for (const track of tracks) {
    const template = track.querySelector<HTMLTemplateElement>('template')!;
    const list = track.querySelector<HTMLOListElement>('ol')!;
    const append = (model?: Record<string, unknown>) => {
      const item = template.content.cloneNode(true) as DocumentFragment;
      for (const field of item.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-field]')) {
        const name = field.dataset.field!;
        if (name === 'asset' && model) {
          const select = field as HTMLSelectElement;
          const id = `${model.asset}:${model.version}`;
          if (!Array.from(select.options).some((option) => option.value === id)) select.add(new Option(`历史素材 · v${model.version}`, id));
          field.value = id;
        } else if (model && name in model) field.value = String(model[name]);
      }
      list.append(item);
    };
    for (const item of prior[track.dataset.track!] ?? []) append(item);
    track.addEventListener('click', (event) => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[data-control]');
      if (!button) return;
      if (button.dataset.control === 'add') { append(); return; }
      const item = button.closest('li');
      if (!item) return;
      if (button.dataset.control === 'remove') item.remove();
      if (button.dataset.control === 'up' && item.previousElementSibling) item.previousElementSibling.before(item);
      if (button.dataset.control === 'down' && item.nextElementSibling) item.nextElementSibling.after(item);
    });
  }
  editor.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saveButton.disabled) return;
    const snapshots: Record<string, unknown> = {};
    for (const track of tracks) {
      snapshots[track.dataset.track!] = Array.from(track.querySelectorAll('ol > li')).map((entry) => {
        const item: Record<string, unknown> = {};
        for (const field of entry.querySelectorAll<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>('[data-field]')) {
          const name = field.dataset.field!;
          if (name === 'asset') {
            const [asset, version] = field.value.split(':');
            item.asset = asset;
            item.version = Number(version);
          } else item[name] = field instanceof HTMLInputElement && field.type === 'number' ? field.valueAsNumber : field.value;
        }
        return item;
      });
    }
    saveButton.disabled = true;
    errorMessage.hidden = currentLink.hidden = true;
    try {
      const response = await fetch(`/api${new URL(editor.action).pathname}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ tracks: snapshots, expected: new FormData(editor).get('expected') }),
      });
      if (response.status === 201) {
        window.location.assign(editor.action);
        return;
      }
      const result = await response.json().catch(() => null);
      errorMessage.textContent = response.status === 409 ? '其他编辑已保存新的时间线，当前修改仍保留在本页。'
        : result?.error ?? '保存失败，请重试。';
      currentLink.hidden = response.status !== 409;
    } catch {
      errorMessage.textContent = '保存失败，请重试。';
    }
    errorMessage.hidden = false;
    saveButton.disabled = false;
  });
}

export {};
