import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { compose } from '../functions/via-reminders/compose.ts';

const r = { role_id: 'r1', user_id: 'u1', starts_at: '2027-01-02T02:00:00+00:00', to: 'ann@example.com', name: 'Ann',
  title: 'Maths <b>help</b>', org: 'Bedok CC', day: 'Sat 2 Jan', start: '10:00 am', end: '12:00 pm', where: 'Room 2, Bedok CC' };

test('the email says what, when and where, and escapes what people typed', () => {
  const m = compose(r, 'https://rung.example');
  assert.equal(m.subject, 'Reminder: Maths <b>help</b>, Sat 2 Jan at 10:00 am');
  assert.match(m.text, /When: Sat 2 Jan, 10:00 am to 12:00 pm\nWhere: Room 2, Bedok CC/);
  assert.match(m.html, /Maths &lt;b&gt;help/);
  assert.ok(!/tomorrow/i.test(m.text + m.html));
});

test('sends, reports each result, and never claims before email is set up', async () => {
  const env = { SUPABASE_URL: 'https://db', SUPABASE_SECRET_KEYS: '{"default":"sb_secret_x"}', RESEND_API_KEY: 'k' };
  let handler; const calls = [];
  globalThis.Deno = { env: { get: (k) => env[k] }, serve: (h) => { handler = h; } };
  const resend = [new Response('{}'), new Response('bad address', { status: 422 }), new Response('{"name":"invalid_idempotent_request"}', { status: 409 })];
  mock.method(globalThis, 'fetch', async (url, o) => {
    calls.push([url, o]);
    if (url.includes('resend')) return resend.shift();
    return url.endsWith('claim_via_reminders') ? Response.json([r, { ...r, user_id: 'u2' }, { ...r, user_id: 'u3' }]) : new Response(null, { status: 204 });
  });
  const call = (h = { 'x-webhook-secret': 's' }) => handler(new Request('https://f', { method: 'POST', headers: h }));
  await import('../functions/via-reminders/index.ts');
  assert.equal((await call({})).status, 401);
  assert.equal((await call()).status, 503);
  assert.equal(calls.length, 0);

  env.EMAIL_FROM = 'Rung <hi@rung.example>';
  assert.deepEqual(await (await call()).json(), { due: 3, sent: 2 });
  const mails = calls.filter(([u]) => u.includes('resend'));
  assert.equal(mails[0][1].headers['Idempotency-Key'], 'via-reminder/r1/u1/2027-01-02T02:00:00+00:00');
  const done = calls.filter(([u]) => u.endsWith('finish_via_reminder')).map(([, o]) => JSON.parse(o.body).p_error);
  assert.deepEqual(done, [null, 'Resend 422: bad address', null]);   // sent, failed, already sent
});
