// Runs the real API code against fake Supabase and Groq servers: npm test
import { test, before, after, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

Object.assign(process.env, { SUPABASE_URL: 'https://db.test', SUPABASE_SECRET_KEY: 'x', GROQ_API_KEY: 'x' })
const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
let vite, chat, prompt, usageApi, contact, calls, groq, usage, dbDown
const realFetch = globalThis.fetch

before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
  globalThis.fetch = async (input, init = {}) => {
    const url = String(input?.url ?? input), method = init.method ?? 'GET'
    if (url.includes('groq.com')) return JSON.parse(init.body).stream ? groq() : json({ choices: [{ message: { content: 'A Title' } }] })
    const path = new URL(url).pathname.replace('/rest/v1/', '')
    calls.push(`${method} ${path}`)
    if (dbDown) return json({ message: 'down' }, 400)
    if (path === '/auth/v1/user') return json({ id: 'u1', email: 'a@b.c' })
    if (path === 'rpc/try_use_message') return json(usage)
    if (method === 'POST' && path === 'conversations') return json({ id: 'c1' }, 201)
    if (method === 'POST' && path === 'messages') return json({ id: 'm1' }, 201)
    if (path === 'conversations' && method === 'GET') return json([{ id: 'c1', user_id: url.includes('eq.theirs') ? 'u2' : 'u1' }])
    return json([])
  }
  chat = await vite.ssrLoadModule('/api/chat.ts')
  usageApi = await vite.ssrLoadModule('/api/usage.ts')
  contact = await vite.ssrLoadModule('/api/contact.ts')
  prompt = await vite.ssrLoadModule('/api/_lib/prompt.ts')
})
after(async () => { globalThis.fetch = realFetch; await vite.close() })
beforeEach(() => { calls = []; usage = 1; dbDown = false })

const sse = (...parts) => () => new Response([...parts.map(c => `data: ${JSON.stringify({ choices: [{ delta: { content: c } }] })}\n\n`), 'data: [DONE]\n\n'].join(''))
const ask = async (body = {}) => {
  const res = await chat.POST(new Request('https://site.test/api/chat', { method: 'POST', headers: { authorization: 'Bearer t' }, body: JSON.stringify({ message: 'hi', ...body }) }))
  return { status: res.status, text: await res.text() }
}

test('a reply is streamed, saved and not refunded', async () => {
  groq = sse('Drink ', 'water')
  const { text } = await ask()
  assert.match(text, /"type":"done","conversationId":"c1"/)
  assert.equal(calls.filter(c => c === 'POST messages').length, 2)
  assert.ok(!calls.includes('POST rpc/refund_message'))
})

test('an empty first reply is refunded and leaves no empty chat', async () => {
  groq = sse()
  const { text } = await ask()
  assert.match(text, /"type":"error"/)
  assert.ok(calls.includes('POST rpc/refund_message'))
  assert.ok(calls.includes('DELETE conversations'))
})

test('an empty reply in an existing chat removes only the question', async () => {
  groq = sse()
  await ask({ conversationId: 'c1' })
  assert.ok(calls.includes('DELETE messages'))
  assert.ok(!calls.includes('DELETE conversations'))
})

test("someone else's chat can't be used", async () => {
  groq = () => assert.fail('must not reach the AI')
  assert.equal((await ask({ conversationId: 'theirs' })).status, 403)
})

test('the daily limit is enforced', async () => {
  usage = null
  groq = () => assert.fail('must not reach the AI')
  assert.equal((await ask()).status, 429)
})

test('the usage check reports a database that is down', async () => {
  const get = () => usageApi.GET(new Request('https://site.test/api/usage'))
  assert.equal((await get()).status, 200)
  dbDown = true
  assert.equal((await get()).status, 503)
})

test('the contact form saves real messages and stops spam', async () => {
  const send = async form => (await contact.POST(new Request('https://site.test/api/contact', { method: 'POST', body: JSON.stringify(form) }))).status
  const good = { name: 'Ama', email: 'ama@example.com', message: 'Hello', trap: '' }
  assert.equal(await send(good), 200)
  assert.ok(calls.includes('POST contact_messages'))
  calls = []
  assert.equal(await send({ ...good, trap: 'http://spam' }), 400)
  assert.equal(await send({ ...good, email: 'nope' }), 400)
  assert.equal(await send({ ...good, message: '   ' }), 400)
  assert.equal(await send(null), 400)
  usage = null
  assert.equal(await send(good), 429)
  assert.ok(!calls.includes('POST contact_messages'))
})

test('age counts completed years, so a baby born last month is 0', t => {
  t.mock.timers.enable({ apis: ['Date'], now: new Date('2027-01-05') })
  assert.match(prompt.buildSystemPrompt(null, { date_of_birth: '2026-12-10' }), /Age: about 0/)
  assert.match(prompt.buildSystemPrompt(null, { date_of_birth: '1990-06-01' }), /Age: about 36/)
})
