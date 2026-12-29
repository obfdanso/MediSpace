import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'vite'

let vite, summarise, findEmergency, passwordProblem, addToList
before(async () => {
  vite = await createServer({ server: { middlewareMode: true, hmr: false, ws: false }, appType: 'custom', logLevel: 'error', optimizeDeps: { noDiscovery: true } })
  ;({ findEmergency } = await vite.ssrLoadModule('/lib/emergency.ts'))
  ;({ summarise } = await vite.ssrLoadModule('/lib/symptoms.ts'))
  ;({ addToList } = await vite.ssrLoadModule('/lib/health.ts'))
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
    'I took 20 paracetamol', 'I took a whole bottle of pills', 'he drank DDT', 'my baby swallowed a battery', 'I can barely breathe', 'it hurts to breathe',
    'my chest feels tight', 'tightness in my chest', 'he is having a fit', 'my baby is not responding', 'he cannot move one side of his body',
    'her lips are blue', 'my son is turning blue', 'he is gasping for air', 'he got an electric shock', 'I have been stabbed',
    "she isn't breathing", 'my baby isnt breathing', 'he is no longer breathing', 'my chest is paining me', 'chest dey pain me', "he isn't waking up", "she isn't responding",
    "my father doesn't wake up", 'I took twenty paracetamol tablets', 'I took a lot of paracetamol', 'I took all my pills', 'I took 20 500mg paracetamol',
    'I am having trouble catching my breath', "I can't feel my left arm", 'sudden weakness on one side',
  ]) assert.equal(findEmergency(t), 'medical', t)
  for (const t of ['I want to kill myself', 'having suicidal thoughts', 'i want to die', "I don't want to live anymore", 'I keep hurting myself', 'I want to end my life', 'I want to kill my self', 'I dont want to be here anymore', 'they are better off dead without me', 'I have no reason to live', 'life is not worth living'])
    assert.equal(findEmergency(t), 'crisis', t)
})

test('everyday questions are left alone', () => {
  for (const t of [
    'What could be causing my headaches?', 'How much water should I drink a day?', 'Tips for better sleep', 'Explain my blood pressure reading',
    'I have a chest cold', 'is heartburn normal', 'breathing exercises for stress', 'my diet is going well', 'which foods lower cholesterol', 'I took 2 paracetamol tablets',
    'I took 500 mg paracetamol', 'I drank a whole bottle of water', 'my rash is not responding to treatment', 'how do I keep fit', 'what is the blue pill for', 'my shoulders feel tight',
    "my skin isn't responding to treatment", 'I took two tablets of paracetamol', 'I had chest physiotherapy', 'I wake up tired',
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

test('a typed allergy is added once and replaces None', () => {
  assert.deepEqual(addToList(['None'], ' Ibuprofen '), ['Ibuprofen'])
  assert.deepEqual(addToList(['Ibuprofen'], 'Ibuprofen'), ['Ibuprofen'])
  assert.deepEqual(addToList(['None'], '  '), ['None'])
})

test('weak or mismatched passwords are refused', () => {
  assert.match(passwordProblem('abc123', 'abc123'), /8 characters/)
  assert.match(passwordProblem('abcdefgh', 'abcdefgh'), /number/)
  assert.match(passwordProblem('12345678', '12345678'), /letter/)
  assert.match(passwordProblem('kumasi2026', 'kumasi2025'), /match/)
  assert.equal(passwordProblem('kumasi2026', 'kumasi2026'), null)
})
