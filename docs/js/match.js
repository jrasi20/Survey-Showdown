// Forgiving answer checker for typed or spoken answers:
// "wisemen", "the magi", "sheperds", "frankinsence", "silent nite" all count.

const STOP = new Set(["christmas","xmas","holiday","holidays","eve","day","time","thing","things","something","stuff","people","person","family","kid","kids","really","very","just","probably","could","lot","lots","get","go","goes","make","makes","take","put","do","does","you","your","we","our","me","us","them","this","that","there","when","what","who","all","any","one","out","up","into","over","then","so","because","with","would","the","a","an","of","to","in","on","and","or","is","it","its","his","her","their","my","at","for","with","be","was","were","they","he","she","did","got","some","from","um","uh","like","maybe","i","think","say","answer","would","be",
  "dont","know","not","no","idk","sure","okay","ok","hmm","guess","whatever","anything","everything","nothing","idea","im","am","are","has","have","had"]);
/* words too vague to earn points on their own ("good" is not "Good news", "bad" is not "Bad weather") */
const WEAK = new Set(["good","bad","nice","yes","what","pass","merry","happy","great","best","fun","big","little","new","old","real","said","lot","very"]);
/* words speech recognition (or spelling) commonly gets wrong for this game: "hey" → hay, "manager" → manger */
const HEARD = { hey: "hay", hays: "hay", manager: "manger", managers: "mangers", maggie: "magi", magee: "magi", maggi: "magi", harold: "herod", herrod: "herod",
  nite: "night", knight: "night", slay: "sleigh", sley: "sleigh", prey: "pray", profit: "prophet", profits: "prophets", sheppard: "shepherd", shepard: "shepherd",
  sheppards: "shepherds", shepards: "shepherds", carrol: "carol", carroll: "carol", carrols: "carols", mur: "myrrh", murr: "myrrh", mir: "myrrh", frankensense: "frankincense",
  bethleham: "bethlehem", rudolf: "rudolph", raindeer: "reindeer", noelle: "noel", emanuel: "emmanuel", imanuel: "immanuel" };
const NUM = { one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10" };

export function norm(s) {
  return String(s).toLowerCase()
    .replace(/[’']/g, "")
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/g, m => NUM[m])
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\brain deer\b/g, "reindeer").replace(/\bwise man\b/g, "wise men")
    .split(" ").map(w => HEARD[w] || w).join(" ")
    .replace(/^(the|a|an) /, "");
}

const stem = w => w.length > 4 ? w.replace(/(ies)$/, "y").replace(/(es|s)$/, "") : w;
const tokens = s => norm(s).split(" ").filter(w => w && !STOP.has(w)).map(stem);

function lev(a, b) {
  if (a === b) return 0;
  const m = a.length, n = b.length;
  if (!m || !n) return m || n;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/* typo-tolerant word compare. 4 letters or fewer: exact. 5 letters: one dropped/added letter or two swapped
   letters, but never a different letter ("stuff" ≠ "staff", "story" ≠ "storm"). Longer words allow more. */
const swapped = (a, b) => { if (a.length !== b.length) return false; const d = [...a].map((c, i) => c !== b[i] ? i : -1).filter(i => i >= 0); return d.length === 2 && d[1] === d[0] + 1 && a[d[0]] === b[d[1]] && a[d[1]] === b[d[0]]; };
const close = (a, b) => {
  if (a === b) return true;
  const L = Math.max(a.length, b.length);
  if (L <= 4) return false;
  if (L === 5) return swapped(a, b) || (a.length !== b.length && lev(a, b) === 1);
  return lev(a, b) <= (L >= 8 ? 2 : 1);
};
const variants = ([text, , aliases = []]) => [...text.split("/"), ...aliases].map(v => v.trim()).filter(Boolean);

function score(guess, variant) {
  const g = norm(guess), v = norm(variant);
  if (!g || !v) return 0;
  const gs = g.replace(/ /g, ""), vs = v.replace(/ /g, "");
  if (g === v || gs === vs) return 1;                              // exactly the answer (filler words included, e.g. "What is it?")
  const gt = tokens(g).filter(w => !WEAK.has(w));
  if (!gt.length) return 0;                                         // only filler or vague words: "i don't know", "thing", "christmas"
  if (close(gs, vs)) return 0.95;                                   // the whole answer with a typo
  const vt = tokens(v).filter(w => w.length >= 3);
  if (!vt.length) return 0;
  const rambling = gt.length > vt.length + 3;
  const hits = vt.filter(w => gt.some(x => close(x, w))).length;     // whole words only: "christ" is not inside "christmas"
  const ratio = hits / vt.length;
  if (!hits || ratio < 0.5 || (rambling && ratio < 1)) return 0;
  return 0.5 + 0.3 * ratio;
}

/* sound-alike code, for words the speech engine mishears ("stalking" ≈ "stocking") */
const sound = w => {
  w = w.toLowerCase().replace(/[^a-z]/g, "");
  if (w.length < 4) return w;
  const first = /[aeiou]/.test(w[0]) ? "A" : w[0];
  return first + w.slice(1)
    .replace(/ph/g, "f").replace(/ck|q|c(?=[aou])|ch/g, "k").replace(/c/g, "s").replace(/z/g, "s").replace(/x/g, "ks")
    .replace(/[aeiouyhw]/g, "").replace(/l(?=k)/g, "").replace(/(.)\1+/g, "$1");
};
function soundsLike(guess, variant) {
  const g = tokens(guess).filter(w => !WEAK.has(w)).map(sound), v = tokens(variant).filter(w => w.length >= 4).map(sound);
  if (!v.length || !g.length) return 0;
  const hits = v.filter(c => c.length >= 4 && g.some(x => x === c)).length;   // exact sound pattern only (no near-misses)
  return hits === v.length ? 0.62 : 0;
}

/** how well a guess matches one answer (0..1), over the answer and its aliases */
export function answerScore(guess, ans) {
  return Math.max(...variants(ans).map(v => Math.max(score(guess, v), soundsLike(guess, v))));
}
/** index of the best-matching answer, or -1 if nothing on the board matches */
export function matchAnswer(guess, answers, min = 0.6) {
  let best = -1, bestScore = 0;
  answers.forEach((ans, i) => {
    const s = answerScore(guess, ans);
    if (s > bestScore) { bestScore = s; best = i; }
  });
  return bestScore >= min ? best : -1;
}

/** best share (0..1) of an answer's key words that the guess actually says, over the answer and its aliases.
    Used for phrase answers so one word ("santa") can't claim a whole phrase ("cookies and milk for santa"). */
export function coverage(guess, ans) {
  const gt = tokens(guess);
  if (!gt.length) return 0;
  return Math.max(0, ...variants(ans).map(v => {
    if (norm(v) === norm(guess)) return 1;
    const vt = tokens(v).filter(w => w.length >= 3);
    return vt.length ? vt.filter(w => gt.some(x => close(x, w))).length / vt.length : 0;
  }));
}
