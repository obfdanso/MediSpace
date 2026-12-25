import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

let vite, summarise, findEmergency, passwordProblem
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
  ;({ findEmergency } = await vite.ssrLoadModule('/lib/emergency.ts'))
  ;({ summarise } = await vite.ssrLoadModule('/lib/symptoms.ts'))
  ;({ passwordProblem } = await vite.ssrLoadModule('/lib/password.ts'))
})
after(() => vite.close())

test('danger signs are spotted', () => {
  for (const t of [
    'I have chest pain', 'my chest hurts', 'pain in my chest since morning', "I can't breathe", 'I can’t breathe well', 'he is not breathing',
    'my son has trouble breathing', 'I think its a STROKE', 'my father collapsed', "she won't wake up", 'I took too many tablets',
    'paracetamol overdose what to do', 'my baby swallowed bleach', 'he is bleeding heavily', "it won't stop bleeding", 'my tongue is swelling',
    'coughing up blood', 'my child is convulsing', 'bitten by a snake',
    "My father's face is drooping on one side", 'his speech is slurred', 'A snake just bit my brother', 'I took 20 paracetamol tablets last night',
  ]) assert.equal(findEmergency(t), 'medical', t)
  for (const t of ['I want to kill myself', 'having suicidal thoughts', 'i want to die', "I don't want to live anymore", 'I keep hurting myself', 'I want to end my life'])
    assert.equal(findEmergency(t), 'crisis', t)
})

test('everyday questions are left alone', () => {
  for (const t of [
    'What could be causing my headaches?', 'How much water should I drink a day?', 'Tips for better sleep', 'Explain my blood pressure reading',
    'I have a chest cold', 'is heartburn normal', 'breathing exercises for stress', 'my diet is going well', 'which foods lower cholesterol', 'I took 2 paracetamol tablets',
  ]) assert.equal(findEmergency(t), null, t)
})

test('symptoms are grouped with the right counts, average and dates', () => {
  const log = (symptom, severity, happened_at) => ({ id: happened_at, symptom, severity, note: null, happened_at })
  assert.deepEqual(summarise([]), [])
  assert.deepEqual(summarise([
    log('Cough', 9, '2026-12-03T10:00:00+00:00'),
    log('Headache', 4, '2026-12-05T10:00:00+00:00'),
    log(' headache', 7, '2026-12-01T10:00:00+00:00'),
    log('HEADACHE', 2, '2026-12-02T10:00:00+00:00'),
  ]), [
    { symptom: 'Headache', times: 3, average: 4.3, worst: 7, first: '2026-12-01T10:00:00+00:00', last: '2026-12-05T10:00:00+00:00' },
    { symptom: 'Cough', times: 1, average: 9, worst: 9, first: '2026-12-03T10:00:00+00:00', last: '2026-12-03T10:00:00+00:00' },
  ])
})

test('weak or mismatched passwords are refused', () => {
  assert.match(passwordProblem('abc123', 'abc123'), /8 characters/)
  assert.match(passwordProblem('abcdefgh', 'abcdefgh'), /number/)
  assert.match(passwordProblem('12345678', '12345678'), /letter/)
  assert.match(passwordProblem('kumasi2026', 'kumasi2025'), /match/)
  assert.equal(passwordProblem('kumasi2026', 'kumasi2026'), null)
})
