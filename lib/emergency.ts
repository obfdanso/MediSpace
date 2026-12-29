/**
 * Spots messages that may describe an emergency, so the chat can show who to
 * call at once instead of waiting for the AI. Shown too often is better than
 * missed, so it doesn't try to tell a question from something happening now.
 */
export type Emergency = 'medical' | 'crisis'

const CRISIS = [
  /\bsuicid/, /\bkill(ing)? my ?self\b/, /\bend(ing)? (my|it) (own )?(life|all)\b/, /\b(want|wanna|going) (to )?die\b/,
  /\b(hurt|harm|cut)(ing|ting)? my ?self\b/, /\bself[- ]?harm/, /\b(don't|dont|do not) want to (live|be alive|be here any ?more)\b/, /\bbetter off dead\b/,
]

const MEDICAL = [
  /\b(chest|heart) (pain|hurts?|is hurting|tightness|pressure)/, /\bpain in (my|his|her|the|their) chest\b/, /\bchest (is |feels |feeling )?(very |really |so )?(tight|heavy)\b/, /\btight(ness)? in (my|his|her|the|their) chest\b/, /\bheart attack\b/, /\bstroke\b/, /\bslurr(ed|ing)\b/, /\b(face|mouth)\b[^.?!]{0,25}\bdroop/, /\bdroop(ing|y) (face|mouth)\b/,
  /\b(can't|cant|cannot|can not|not|stopped|struggling to|hard to|barely|hardly|hurts to|painful to) breath/, /\bgasping\b/, /\b(trouble|difficulty|problems?) (in |with )?breathing\b/, /\bshort(ness)? of breath\b/, /\bchok(e|ed|ing)\b/,
  /\b(unconscious|unresponsive|passed out|faint(ed|ing)?|collapsed)\b/, /\b(won't|wont|not|can't|cant) wak(e|ing)\b/,
  /\bnot respon(ding|sive)\b(?! to (the |my |his |her )?(treatment|medic|antibiotic|drug|cream))/, /\b(turning|turned|going|gone) blue\b/, /\b(baby|child|son|daughter|lips?|face) (is |are )?blue\b/,
  /\b(can't|cant|cannot|can not) move (one|(my|his|her|the) (left|right)) side\b/, /\belectrocuted\b|\belectric shock\b/, /\b(been|was|got) (stabbed|shot)\b/,
  /\b(seizures?|convuls\w*)\b/, /\b(having|had) (a fit|fits)\b/, /\boverdos/, /\b(took|taken|swallowed) \d{2,} (?!m?c?g\b|ml\b)([a-z]+ ){0,2}(pills|tablets|capsules|paracetamols?|painkillers)\b/, /\b(whole|entire|full) (bottle|pack|packet|box|strip) of ([a-z]+ )?(pills|tablets|capsules|medicines?|paracetamol|painkillers)\b/, /\btoo many (pills|tablets|capsules|paracetamol|painkillers)\b/,
  /\b(drank|swallowed|ingested) (some |a |rat )?(bleach|poison|acid|kerosene|petrol|pesticide|insecticide|weedicide|weed ?killer|ddt|detergent|batter)/, /\bpoisoned\b/,
  /\b(severe|heavy|heavily|badly|uncontrolled) bleed/, /\bbleeding (heavily|badly|a lot|won't stop|wont stop)\b/, /\b(won't|wont|can't|cant) stop (the )?bleeding\b/,
  /\b(vomiting|coughing( up)?|throwing up) blood\b/, /\banaphyla/, /\bthroat (is )?(closing|swelling|swollen)\b/,
  /\b(face|lips?|tongue) (is |are )?(swelling|swollen)\b/, /\bswollen (face|lips?|tongue|throat)\b/, /\bsnake ?bite\b|\bbitten by a snake\b|\bsnake\b[^.?!]{0,15}\bbit\b/,
]

export function findEmergency(text: string): Emergency | null {
  const t = text.toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ')
  if (CRISIS.some(re => re.test(t))) return 'crisis'
  return MEDICAL.some(re => re.test(t)) ? 'medical' : null
}
