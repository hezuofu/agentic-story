const drop = document.querySelector<HTMLElement>('[data-script-drop]');
const input = drop?.querySelector<HTMLInputElement>('input');
const form = input?.form;
const body = form?.querySelector<HTMLTextAreaElement>('textarea[name="body"]');
const title = form?.querySelector<HTMLInputElement>('input[name="name"]');
const status = form?.querySelector<HTMLElement>('[data-script-status]');

if (drop && input && body && title && status) {
  const load = async (file?: File) => {
    if (!file) return;
    status.hidden = false;
    try {
      if (!/\.(txt|md|markdown)$/i.test(file.name) || file.size > 400_000) throw new Error('请选择 10 万字以内的 TXT 或 Markdown 剧本');
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer());
      if (!text.trim() || text.length > body.maxLength || text.includes('\0')) throw new Error('剧本为空或内容过长');
      body.value = text;
      if (!title.value.trim()) title.value = file.name.replace(/\.[^.]+$/, '').slice(0, title.maxLength);
      status.textContent = file.name;
    } catch (error) {
      status.textContent = error instanceof TypeError ? '请使用 UTF-8 编码的剧本' : error instanceof Error ? error.message : '无法读取剧本';
    } finally {
      input.value = '';
    }
  };
  input.addEventListener('change', () => void load(input.files?.[0]));
  drop.addEventListener('dragover', (event) => { event.preventDefault(); drop.classList.add('dragging'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('dragging'));
  drop.addEventListener('drop', (event) => {
    event.preventDefault();
    drop.classList.remove('dragging');
    void load(event.dataTransfer?.files[0]);
  });
}

export {};
