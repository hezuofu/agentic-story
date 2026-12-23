export function maintainJobLease(renew: () => Promise<unknown>) {
  let active: Promise<unknown> | undefined;
  const timer = setInterval(() => {
    if (active) return;
    active = renew().catch(() => console.error('Story job lease renewal failed')).finally(() => { active = undefined; });
  }, 20_000);
  timer.unref();
  return async () => { clearInterval(timer); await active; };
}
