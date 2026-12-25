for (const uploadForm of document.querySelectorAll<HTMLFormElement>('#media-upload, #project-file-upload, form[data-media-upload]')) {
  uploadForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const data = new FormData(uploadForm);
    const file = data.get('file');
    const status = uploadForm.querySelector<HTMLElement>('[role="status"]');
    const button = uploadForm.querySelector('button');
    if (!(file instanceof File) || !status || !button) return;
    const target = new URL(uploadForm.action);
    if (file.size > 40 * 1024 * 1024) {
      status.textContent = '素材文件不得超过 40 MiB';
      return;
    }
    target.searchParams.set('name', String(data.get('name') ?? file.name).slice(0, 255));
    if (data.has('kind')) target.searchParams.set('kind', String(data.get('kind')));
    button.disabled = true;
    status.textContent = '正在上传';
    try {
      const mime = file.type === 'audio/x-m4a' || (!file.type && /\.m4a$/i.test(file.name)) ? 'audio/mp4'
        : file.type === 'audio/x-wav' || file.type === 'audio/vnd.wave' ? 'audio/wav' : file.type;
      const response = await fetch(target, { method: 'POST', body: file, headers: mime ? { 'Content-Type': mime } : {} });
      if (!response.ok) throw new Error((await response.json().catch(() => null))?.error ?? '上传失败');
      window.location.reload();
    } catch (error) {
      status.textContent = error instanceof Error ? error.message : '上传失败';
      button.disabled = false;
    }
  });
}
export {};
