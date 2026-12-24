// phone:search (convex/phone.ts): what the phones and the website find past
// what they have loaded, by name and by a word said in a message.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { call, load, memoryBackend, THREAD_BASICS } from '../helpers/convex-memory.ts';

const TOKEN = 'phone-token';
const { sha256 } = load('lib') as { sha256: (s: string) => Promise<string> };
const phone = load('phone');

type View = 'inbox' | 'hibernating' | 'den';
type Said = { text: string; role?: 'user' | 'assistant' | 'tool' | 'note' };

async function setup() {
  const b = memoryBackend();
  await b.ctx.db.insert('tokens', { hash: await sha256(TOKEN), name: 'browser', kind: 'phone', expiresAt: Date.now() + 1e9, createdAt: Date.now() });
  const thread = async (threadId: string, over: { title?: string; keywords?: string; preview?: string; view?: View } = {}, said: Said[] = []) => {
    await b.ctx.db.insert('threads', { ...THREAD_BASICS, threadId, runnerId: 'mac', title: threadId, view: 'den', status: 'idle', needsYou: false, unread: false, ...over });
    for (const [i, m] of said.entries()) await b.ctx.db.insert('messages', { threadId, seq: i + 1, role: 'assistant', at: '2026-12-01T00:00:00.000Z', ...m });
  };
  const search = async (text: string, everywhere = true) =>
    ((await call(b.ctx, phone.search, { token: TOKEN, text, ...(everywhere ? { everywhere } : {}) })) as { threadId: string; view: string }[]).map((t) => t.threadId);
  return { b, thread, search };
}
const filler = 'and then some more was said about something else entirely';

test('a word said only in an old message is found, however many threads match by name and say it too', async () => {
  const { thread, search } = await setup();
  for (let i = 0; i < 40; i++) await thread(`named${i}`, { title: `Dentist ${i}` }, [{ text: 'dentist dentist' }]);
  await thread('said', { title: 'Friday', view: 'inbox' }, [{ text: `ring the dentist, ${filler}` }, { text: filler }]);
  const found = await search('dentist');
  assert.equal(found[30], 'said', 'after the thirty by name, before any more of those');
  assert.deepEqual([found.length, new Set(found).size], [40, 40], 'and the places left over go to the rest by name');
});

test('messages take nothing from the thirty by name: ten more at most, or up to thirty in all', async () => {
  for (const [names, all] of [[40, 40], [28, 38], [12, 30]] as const) {
    const { thread, search } = await setup();
    for (let i = 0; i < names; i++) await thread(`named${i}`, { title: `Dentist ${i}` });
    const byName = await search('dentist');
    assert.equal(byName.length, Math.min(names, 30));
    for (let i = 0; i < 25; i++) await thread(`said${i}`, {}, [{ text: `the dentist, ${filler}` }]);
    const found = await search('dentist');
    assert.equal(found.length, all, `${names} by name`);
    assert.deepEqual(found.slice(0, byName.length), byName);
  }
});

test('few by name: the rest of the thirty are threads found by a message, each thread once', async () => {
  const { thread, search } = await setup();
  await thread('both', { title: 'Dentist' }, [{ text: 'the dentist rang' }, { text: 'the dentist rang again' }]);
  for (let i = 0; i < 40; i++) await thread(`said${i}`, {}, [{ text: `the dentist, ${filler}` }]);
  const found = await search('dentist');
  assert.deepEqual([found.length, new Set(found).size, found[0]], [30, 30, 'both']);
});

test("one long thread full of the word doesn't keep the others out, and what's read has an end", async () => {
  const { b, thread, search } = await setup();
  await thread('long', {}, Array.from({ length: 150 }, () => ({ text: 'dentist dentist dentist' })));
  for (let i = 0; i < 5; i++) await thread(`other${i}`, {}, [{ text: `the dentist, ${filler}` }]);
  assert.deepEqual((await search('dentist')).sort(), ['long', 'other0', 'other1', 'other2', 'other3', 'other4']);
  await thread('longer', {}, Array.from({ length: 900 }, () => ({ text: 'plumber plumber plumber' })));
  b.resetReads();
  assert.deepEqual(await search('plumber'), ['longer']);
  assert.ok(b.reads() < 210, `${b.reads()} rows`);
  // Long messages end it sooner.
  await thread('longest', {}, Array.from({ length: 150 }, () => ({ text: `roofer ${'x'.repeat(11_000)}` })));
  b.resetReads();
  assert.deepEqual(await search('roofer'), ['longest']);
  assert.ok(b.reads() < 60 && b.bytesRead() < 700_000, `${b.reads()} rows, ${b.bytesRead()} bytes`);
});

test('places no message takes go to the names past the thirty', async () => {
  const { thread, search } = await setup();
  for (let i = 0; i < 25; i++) await thread(`title${i}`, { title: `Dentist ${i}` });
  for (let i = 0; i < 25; i++) await thread(`preview${i}`, { preview: 'the dentist rang' }, i < 3 ? [{ text: 'dentist' }] : []);
  await thread('said', {}, [{ text: `the dentist, ${filler}` }]);
  const found = await search('dentist');
  assert.deepEqual([found.length, new Set(found).size, found[30]], [40, 40, 'said']);
});

test("accents count, as in Convex's search: one said without is found by the message", async () => {
  const { thread, search } = await setup();
  for (let i = 0; i < 40; i++) await thread(`named${i}`, { title: `Cafe ${i}` }, [{ text: 'cafe cafe' }]);
  await thread('accent', { title: 'Café' }, [{ text: `the cafe, ${filler}` }]);
  assert.equal((await search('cafe'))[30], 'accent');
});

test("a login's note finds no thread", async () => {
  const { thread, search } = await setup();
  await thread('noted', {}, [{ text: 'moved to the dentist login', role: 'note' }, { text: filler }]);
  assert.deepEqual(await search('dentist'), []);
});

test('an older app, which sends no `everywhere`: archived threads by name, and no message read', async () => {
  const { b, thread, search } = await setup();
  for (let i = 0; i < 40; i++) await thread(`named${i}`, { title: `Dentist ${i}` });
  await thread('live', { title: 'Dentist', view: 'inbox' });
  await thread('said', {}, [{ text: 'the dentist rang' }]);
  b.resetReads();
  const found = await search('dentist', false);
  assert.equal(found.length, 30);
  assert.ok(found.every((id) => id.startsWith('named')));
  assert.deepEqual(await search('rang', false), []);
});
