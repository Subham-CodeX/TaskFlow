// Coalesce foreground/network/socket triggers without dropping a trigger that
// arrives during a running recovery. Never run two recoveries concurrently.
export function createRecoveryQueue(recover, onError = console.error) {
  let running = false;
  let pending = false;
  let stopped = false;
  const request = async () => {
    if (stopped) return;
    pending = true;
    if (running) return;
    running = true;
    try {
      while (pending && !stopped) {
        pending = false;
        try { await recover(); } catch (error) { onError(error); }
      }
    } finally { running = false; }
  };
  return { request, stop() { stopped = true; pending = false; } };
}
