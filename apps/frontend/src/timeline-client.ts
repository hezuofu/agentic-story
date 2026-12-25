const editor = document.querySelector<HTMLFormElement>('#timeline-editor');
const clipData = editor?.querySelector<HTMLInputElement>('input[name="tracks"]');

if (editor && clipData) {
  const errorMessage = editor.querySelector<HTMLElement>('[data-save-error]')!;
  const currentLink = editor.querySelector<HTMLElement>('[data-current-timeline]')!;
  const saveButton = editor.querySelector<HTMLButtonElement>('button[type="submit"], button.primary')!;
  const tracks = editor.querySelectorAll<HTMLElement>('[data-track]');
  const overview = editor.querySelector<HTMLElement>('#timeline-map')!;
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
  const readSeconds = (item: Element, field: string) => {
    const value = item.querySelector<HTMLInputElement>(`[data-field="${field}"]`)?.valueAsNumber;
    return value !== undefined && Number.isFinite(value) ? Math.max(0, value) : 0;
  };
  const updateOverview = () => {
    const lanes = Array.from(tracks, (track) => {
      let cursor = 0;
      const kind = track.dataset.track;
      const clips = Array.from(track.querySelectorAll('ol > li'), (item) => {
        const start = kind === 'video' ? cursor : readSeconds(item, 'at');
        const duration = readSeconds(item, 'duration');
        cursor = start + duration;
        return { item, start, duration };
      });
      return { kind, clips, name: track.querySelector('h3')!.textContent! };
    });
    const duration = Math.max(1, ...lanes.flatMap(({ clips }) => clips.map((clip) => clip.start + clip.duration)));
    const label = (value: number) => `${Number(value.toFixed(1))} 秒`;
    const ruler = document.createElement('div');
    ruler.className = 'timeline-ruler';
    for (const portion of [0, 0.25, 0.5, 0.75, 1]) {
      const tick = document.createElement('span');
      tick.textContent = label(duration * portion);
      ruler.append(tick);
    }
    const rows = lanes.map(({ kind, clips, name }) => {
      const row = document.createElement('div');
      row.className = 'timeline-lane';
      const heading = document.createElement('span');
      heading.textContent = name;
      const rail = document.createElement('div');
      rail.className = 'timeline-rail';
      rail.dataset.kind = kind;
      const ends: number[] = [];
      for (const { item, start, duration: length } of clips) {
        const trackIndex = ends.findIndex((end) => end <= start + 0.0001);
        const line = trackIndex < 0 ? ends.length : trackIndex;
        ends[line] = start + length;
        const button = document.createElement('button');
        const text = item.querySelector<HTMLTextAreaElement>('textarea')?.value || item.querySelector<HTMLSelectElement>('select')?.selectedOptions[0]?.text || name;
        button.type = 'button';
        button.textContent = text;
        button.title = `${text} · ${label(start)} → ${label(start + length)}`;
        button.style.setProperty('--clip-start', `${100 * start / duration}%`);
        button.style.setProperty('--clip-width', `${100 * length / duration}%`);
        button.style.setProperty('--clip-line', String(line));
        button.addEventListener('click', () => item.querySelector<HTMLElement>('[data-field]')?.focus());
        rail.append(button);
      }
      rail.style.setProperty('--lane-lines', String(Math.max(1, ends.length)));
      row.append(heading, rail);
      return row;
    });
    overview.hidden = lanes.every(({ clips }) => !clips.length);
    overview.replaceChildren(ruler, ...rows);
  };
  editor.addEventListener('input', updateOverview);
  editor.addEventListener('click', (event) => {
    if ((event.target as HTMLElement).closest('[data-control]')) updateOverview();
  });
  updateOverview();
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
