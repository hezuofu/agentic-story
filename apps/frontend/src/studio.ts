const tasks = document.querySelector<HTMLElement>('#studio-tasks');
const taskError = document.querySelector<HTMLElement>('#studio-task-error');
const navigation = document.querySelector<HTMLDetailsElement>('.studio-drawer');
const compact = matchMedia('(max-width: 760px)');

function updateNavigation() {
  if (navigation) navigation.open = !compact.matches;
}

updateNavigation();
compact.addEventListener('change', updateNavigation);

const batch = document.querySelector<HTMLFormElement>('#batch-generation');
const selectAll = document.querySelector<HTMLInputElement>('#batch-select-all input');
const selection = document.querySelector<HTMLOutputElement>('#batch-selection');
if (batch && selectAll && selection) {
  const shots = Array.from(document.querySelectorAll<HTMLInputElement>('input[form="batch-generation"][name="shots"]'));
  const buttons = batch.querySelectorAll<HTMLButtonElement>('button[name="kind"]');
  const sync = () => {
    const count = shots.filter((shot) => shot.checked).length;
    selectAll.checked = shots.length > 0 && count === shots.length;
    selectAll.indeterminate = count > 0 && count < shots.length;
    selection.value = `已选 ${count} / ${shots.length} 个镜头`;
    buttons.forEach((button) => { button.disabled = count === 0; });
  };
  selectAll.closest('label')!.hidden = false;
  selectAll.addEventListener('change', () => {
    shots.forEach((shot) => { shot.checked = selectAll.checked; });
    sync();
  });
  shots.forEach((shot) => shot.addEventListener('change', sync));
  window.addEventListener('pageshow', sync);
  sync();
}

if (tasks?.dataset.url && taskError) {
  const url = tasks.dataset.url;
  let refreshing = false;
  window.setInterval(async () => {
    if (document.hidden || refreshing || !tasks.closest('details')?.open || tasks.contains(document.activeElement)) return;
    refreshing = true;
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(6000) });
      if (!response.ok) throw new Error('Task status unavailable');
      const html = await response.text();
      if (!tasks.contains(document.activeElement) && tasks.innerHTML !== html) tasks.innerHTML = html;
      taskError.hidden = true;
    } catch {
      taskError.hidden = false;
    } finally {
      refreshing = false;
    }
  }, 8000);
}

export {};
