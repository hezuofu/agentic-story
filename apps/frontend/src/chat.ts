const form = document.querySelector<HTMLFormElement>('#story-chat');
const output = document.querySelector<HTMLElement>('#chat-status');
const cancel = document.querySelector<HTMLButtonElement>('#cancel-chat');
const input = form?.querySelector<HTMLTextAreaElement>('textarea');
const send = form?.querySelector<HTMLButtonElement>('button[type="submit"], button:not([type])');
let pending: AbortController | undefined;

type Frame = { type: 'delta'; delta: string } | { type: 'done' } | { type: 'error'; error: string };

if (form && output && cancel && input && send) {
  cancel.addEventListener('click', () => pending?.abort());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (pending || !input.value.trim()) return;
    pending = new AbortController();
    cancel.disabled = false;
    send.disabled = true;
    output.textContent = '生成中';
    try {
      const response = await fetch(form.action, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: input.value, stream: true, episode: form.dataset.episode }), signal: pending.signal });
      if (!response.ok) throw new Error((await response.json()).error);
      if (!response.body) throw new Error('未收到对话响应');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let text = '';
      try {
        while (true) {
          const part = await reader.read();
          if (part.done) throw new Error('对话连接已中断');
          buffer += decoder.decode(part.value, { stream: true });
          const lines = buffer.split('\n');
          buffer = lines.pop() ?? '';
          for (const line of lines) {
            const frame = JSON.parse(line) as Frame;
            if (frame.type === 'error') throw new Error(frame.error);
            if (frame.type === 'done') {
              input.value = '';
              window.location.reload();
              return;
            }
            text += frame.delta;
            output.textContent = text;
          }
        }
      } finally { await reader.cancel().catch(() => {}); }
    } catch (error) {
      output.textContent = pending.signal.aborted ? '已取消' : error instanceof Error ? error.message : '请求失败';
    } finally {
      pending = undefined;
      cancel.disabled = true;
      send.disabled = false;
    }
  });
}

export {};
