// Answer-matcher regression test. Runs in a browser page (see run_all.py) or with node:  node qa/matcher_test.mjs
// 1. every answer and alias on every board must match ITSELF (no misroutes to another answer)
// 2. filler / generic words must match NOTHING on any board
// 3. real typos and speech mix-ups we've seen must match the right answer
const base = typeof window === "undefined" ? new URL("../docs/js/", import.meta.url).href : new URL("../docs/js/", location.href).href;
const { SURVEY_BANK, FAST_MONEY_BANK, CAROLS, EMOJI_PUZZLES } = await import(base + "data.js");
const { matchAnswer, answerScore, coverage } = await import(base + "match.js");

const fails = [];
const boards = [...SURVEY_BANK.map(b => ({ id: b.id, q: b.q, a: b.a })), ...FAST_MONEY_BANK.map((b, i) => ({ id: "fm" + i, q: b.q, a: b.a }))];

// 1. self-match
let selfChecks = 0;
for (const b of boards) b.a.forEach((ans, i) => {
  for (const v of [...ans[0].split("/"), ...(ans[2] || [])]) {
    selfChecks++;
    const got = matchAnswer(v, b.a);
    if (got !== i) fails.push(`self   ${b.id} "${v}" -> ${got < 0 ? "nothing" : `"${b.a[got][0]}"`} (want "${ans[0]}")`);
  }
});

// 2. negatives: filler and very generic words (from the audit plus our own list)
const NEG = ["i don't know", "i dont know", "idk", "no idea", "not sure", "um", "uh", "hmm", "pass", "nothing", "something", "thing", "things", "stuff",
  "people", "person", "christmas", "holiday", "the", "a", "and", "yes", "no", "okay", "maybe", "i think", "what", "who", "whatever", "anything", "everything", "good", "bad", "nice"];
let negChecks = 0;
for (const b of boards) for (const g of NEG) {
  negChecks++;
  const got = matchAnswer(g, b.a);
  if (got >= 0 && !b.a[got][0].toLowerCase().split("/").includes(g) && !(b.a[got][2] || []).includes(g)) fails.push(`neg    ${b.id} "${g}" -> "${b.a[got][0]}"   [${b.q}]`);
}

// a few targeted ones: words that are a letter away from a different answer
for (const [q, g] of [["running late", "story"], ["dinner food", "stuff"], ["shepherd carries", "stuff"], ["title the Bible gives baby Jesus", "christmas"]]) {
  negChecks++; const b = boards.find(b => b.q.toLowerCase().includes(q.toLowerCase())); const got = b ? matchAnswer(g, b.a) : -1;
  if (got >= 0) fails.push(`neg    "${g}" on "${b.q}" -> "${b.a[got][0]}"`); }

// 3. typos + speech mix-ups that must still count
const findB = s => boards.find(b => b.q.toLowerCase().includes(s.toLowerCase()));
const POS = [
  ["find in a stable", "hey", "Hay"], ["find in a stable", "hey bales", "Hay"], ["Bethlehem sky", "starr", "Star"], ["Bethlehem sky", "angles", "Angels"],
  ["visited baby Jesus", "sheperds", "Shepherds"], ["visited baby Jesus", "the wisemen", "Wise men"], ["visited baby Jesus", "maggie", "Wise men"],
  ["Nativity set", "manager", "Manger"], ["warm in winter", "hot chocolat", "Hot cocoa"],
  ["One of Santa's reindeer", "rudolf", "Rudolph"], ["gift the wise men brought", "frankincence", "Frankincense"], ["gift the wise men brought", "mur", "Myrrh"],
  ["Christmas dessert", "cookys", "Cookies"],
];
let posChecks = 0;
for (const [q, guess, want] of POS) {
  posChecks++;
  const b = findB(q); if (!b) { fails.push(`pos    no board for "${q}"`); continue; }
  const got = matchAnswer(guess, b.a);
  if (got < 0 || b.a[got][0] !== want) fails.push(`pos    "${guess}" on "${b.q}" -> ${got < 0 ? "nothing" : `"${b.a[got][0]}"`} (want "${want}")`);
}

// 4. carol titles the way people actually say them
const carolOk = (t, id) => { const now = CAROLS.find(c => c.id === id), mine = [now.title, 1, now.aliases || []];
  const sc = answerScore(t, mine);
  return sc >= 0.7 && coverage(t, mine) >= 0.6 && !CAROLS.filter(c => c !== now).some(c => answerScore(t, [c.title, 1, c.aliases || []]) > sc); };
const CAROL_SAYS = [["god rest ye merry", "god-rest-ye-merry"], ["god rest you merry gentlemen", "god-rest-ye-merry"], ["god rest ye merry gentlemen", "god-rest-ye-merry"],
  ["silent night", "silent-night"], ["joy to the world", "joy-to-the-world"], ["hark the herald angels", "hark-the-herald"], ["away in the manger", "away-in-a-manger"], ["the first noel", "the-first-noel"], ["deck the halls", "deck-the-halls"], ["we wish you a merry christmas", "we-wish-you-a-merry-christmas"]];
let carolChecks = 0;
for (const [t, id] of CAROL_SAYS) { if (!CAROLS.find(c => c.id === id)) continue; carolChecks++; if (!carolOk(t, id)) fails.push(`carol  "${t}" not accepted for ${id}`); }
for (const g of NEG) { carolChecks++; if (CAROLS.some(c => carolOk(g, c.id))) fails.push(`carol  filler "${g}" accepted`); }

const summary = `${selfChecks} self-matches, ${negChecks} filler checks, ${posChecks} typo/speech checks, ${carolChecks} carol checks: ${fails.length} problem(s)`;
if (typeof window !== "undefined") window.__matcher = { fails, summary };
else { console.log(fails.slice(0, 60).join("\n")); console.log(summary); process.exitCode = fails.length ? 1 : 0; }
