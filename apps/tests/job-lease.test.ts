import { expect, it, vi } from 'vitest';
import { maintainJobLease } from '../backend/src/job-lease.js';

it('renews a running lease without overlapping requests and stops cleanly', async () => {
  vi.useFakeTimers();
  let finish!: () => void;
  const renew = vi.fn(() => new Promise<void>((resolve) => { finish = resolve; }));
  const stop = maintainJobLease(renew);
  try {
    await vi.advanceTimersByTimeAsync(60_000);
    expect(renew).toHaveBeenCalledTimes(1);
    finish();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(renew).toHaveBeenCalledTimes(2);
    const stopped = stop();
    finish();
    await stopped;
    await vi.advanceTimersByTimeAsync(100_000);
    expect(renew).toHaveBeenCalledTimes(2);
  } finally {
    finish?.();
    await stop();
    vi.useRealTimers();
  }
});
