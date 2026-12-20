export function createProgressSync(client, userId, initial, persist, onStatus) {
  let {revision, progress, pending} = initial;
  let inFlight = null;
  let conflict = false;

  const snapshot = () => ({revision, progress, pending});
  function flush() {
    if (inFlight) return inFlight;
    if (!pending || conflict) return Promise.resolve(!pending);
    onStatus('saving');
    inFlight = (async () => {
      try {
        while (pending) {
          const sent = progress;
          revision = await client.write(userId,sent,revision);
          pending = progress !== sent;
          persist(snapshot());
        }
        onStatus('saved');
        return true;
      } catch (error) {
        conflict = error?.code === 'PROGRESS_CONFLICT';
        onStatus(conflict ? 'conflict' : 'offline');
        return false;
      } finally { inFlight = null; }
    })();
    return inFlight;
  }

  return {
    flush,
    enqueue(next) {
      progress = structuredClone(next);
      pending = true;
      persist(snapshot());
      return flush();
    }
  };
}
