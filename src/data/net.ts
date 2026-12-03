/** Exhibition-hall networks drop single connections. A request that can safely be sent twice is sent again. */
const WAITS = [400, 1200, 3000];
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Repeating these cannot do anything twice. Sending a note or a whole file could, so those are not here. */
export function repeatable(url: string, method: string): boolean {
  // The database library already repeats its own reads; doing it here too would multiply the waiting.
  if (method === 'GET' || method === 'HEAD') return !url.includes('/rest/v1/');
  if (method !== 'POST') return true;
  return /\/auth\/v1\/token\?grant_type=password/.test(url) || /\/rest\/v1\/task_marks/.test(url);
}

export function steadyFetch(base: typeof fetch = (...a) => fetch(...a), waits = WAITS): typeof fetch {
  return async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const tries = repeatable(url, method) ? waits.length : 0;
    for (let i = 0; ; i++) {
      try {
        return await base(input, init);
      } catch (e) {
        // Only a connection that failed is tried again; an answer from the server, good or bad, is final.
        if (i >= tries || init?.signal?.aborted || (typeof navigator !== 'undefined' && navigator.onLine === false)) throw e;
        await pause(waits[i]);
      }
    }
  };
}
