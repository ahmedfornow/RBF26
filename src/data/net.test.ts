import { expect, test } from 'vitest';
import { steadyFetch } from './net';

const flaky = (fails: number) => { let n = 0; const f = async () => { if (n++ < fails) throw new TypeError('reset'); return new Response('ok'); }; return { f: f as typeof fetch, count: () => n }; };

test('a dropped save is sent again, and gives up in the end', async () => {
  const a = flaky(2); expect((await steadyFetch(a.f, [1, 1, 1])('https://x/rest/v1/books', { method: 'PATCH' })).status).toBe(200); expect(a.count()).toBe(3);
  const b = flaky(9); await expect(steadyFetch(b.f, [1, 1, 1])('https://x/rest/v1/books', { method: 'PATCH' })).rejects.toThrow('reset'); expect(b.count()).toBe(4);
});
test('nothing that could happen twice is repeated', async () => {
  for (const u of ['rpc/apply_import', 'tasks?select=id', 'books?select=*']) { const a = flaky(1); await expect(steadyFetch(a.f, [1])(`https://x/rest/v1/${u}`, { method: 'POST' })).rejects.toThrow(); expect(a.count()).toBe(1); }
  const p = flaky(1); await steadyFetch(p.f, [1])('https://x/auth/v1/token?grant_type=password', { method: 'POST' }); expect(p.count()).toBe(2);
});
test('an error answer from the server is not retried', async () => {
  let n = 0; const r = await steadyFetch((async () => { n++; return new Response('no', { status: 500 }); }) as typeof fetch, [1])('https://x/rest/v1/books'); expect([r.status, n]).toEqual([500, 1]);
});
