/* Reading deck lists, the deck rules and the odds. No page code, so the tests can run it in Node. */
(function (root, factory) {
  if (typeof module === 'object') module.exports = factory();
  else root.Deck = factory();
})(typeof self === 'undefined' ? this : self, () => {
  const POKEMON = ['Basic', 'Stage 1', 'Stage 2'];
  const isPokemon = (c) => POKEMON.includes(c.kind);
  const group = (c) => (isPokemon(c) ? 'Pokémon' : /Energy/.test(c.kind) ? 'Energy' : 'Trainer');
  const key = (s) => s.toLowerCase().replace(/[’‘`]/g, "'").normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\s+/g, ' ').trim();
  const LETTERS = { g: 'grass', r: 'fire', w: 'water', l: 'lightning', p: 'psychic', f: 'fighting', d: 'darkness', m: 'metal' };

  /** Makes the card list searchable. Rows: name, set, number, kind, evolves from, legal (1 yes, 0 no, 2 not known), ACE SPEC */
  function makeDb(rows) {
    const cards = rows.map(([name, set, number, kind, from, legal, ace]) => ({ name, set, number, kind, from, legal: [false, true, null][legal], ace: Boolean(ace) }));
    const byName = new Map();
    const byCode = new Map();
    for (const c of cards) {
      const k = key(c.name);
      if (!byName.has(k)) byName.set(k, []);
      byName.get(k).push(c);
      if (c.set) byCode.set(`${c.set} ${c.number}`.toLowerCase(), c);
    }
    return { cards, byName, byCode };
  }

  const basicEnergy = (text) => {
    const m = key(text).match(/^(?:basic )?(?:\{([grwlpfdm])\}|(grass|fire|water|lightning|psychic|fighting|darkness|metal)) energy( energy)?$/);
    return m ? `basic ${m[1] ? LETTERS[m[1]] : m[2]} energy` : null;
  };

  /** One line of a list, such as "4 Dreepy TWM 128", "4x Dreepy" or "Dreepy x4" */
  function findCard(text, db) {
    const m = text.match(/^(.*?)\s+([A-Z0-9]{2,5}(?:-[A-Z]{2})?|Energy)\s+([A-Za-z]{0,3}\d+[a-z]?)(?:\s+(?:PH|RH))?$/);
    const name = m && m[1] ? m[1].trim() + (m[2] === 'Energy' ? ' Energy' : '') : text.replace(/\s*\((?:[A-Z0-9]{2,5}\s+)?\d+\)$/, '').trim();
    const energy = basicEnergy(name);
    const list = db.byName.get(energy || key(name)) || db.byName.get(key(text));
    const code = m ? { set: m[2], number: m[3] } : null;
    if (!list) return { name, code, card: null };
    return { name: list[0].name, code, card: (code && list.find((c) => c.set === code.set && c.number === code.number)) || list.find((c) => c.legal) || list[0] };
  }

  /** Text to deck. Returns the cards and the lines that could not be read. */
  function parse(text, db) {
    const deck = new Map();
    const bad = [];
    let section = null;
    for (const raw of String(text).split(/\r?\n/)) {
      let line = raw.replace(/^[\s*•-]+(?=\d)/, '').trim();
      if (!line || /^(total cards|deck ?type|deck ?name|name:|#|\/\/)/i.test(line)) continue;
      const head = line.match(/^#*\s*(pok[eé]mon|trainers?|supporters?|items?|stadiums?|tools?|energy|energies)\s*(cards)?\s*[:(-]?\s*\d*\)?\s*:?$/i);
      if (head) { section = /^pok/i.test(head[1]) ? 'Pokémon' : /^energ/i.test(head[1]) ? 'Energy' : 'Trainer'; continue; }
      const star = /\s\*$/.test(line);
      if (star) line = line.replace(/\s*\*$/, '');
      const m = line.match(/^(\d{1,2})\s*[x×]?\s+(.+)$/i) || (line.match(/^(.+?)\s+[x×]\s*(\d{1,2})$/i) || []).reduce((a, v, i) => { a[[0, 2, 1][i]] = v; return a; }, []);
      if (!m[2] || !Number(m[1])) { bad.push(raw.trim()); continue; }
      const { name, code, card } = findCard(m[2], db);
      const id = card ? key(card.name) + (isPokemon(card) ? ` ${card.set} ${card.number}` : '') : key(name);
      const entry = deck.get(id) || (card ? { ...card, count: 0, known: true, code } : { name, set: code?.set || '', number: code?.number || '', kind: star ? 'Basic' : section === 'Pokémon' ? 'Pokémon?' : section === 'Energy' ? 'Special Energy' : section === 'Trainer' ? 'Item' : '?', from: '', legal: null, ace: false, count: 0, known: false, code });
      if (star && !entry.known) entry.kind = 'Basic';
      entry.count += Number(m[1]);
      deck.set(id, entry);
    }
    return { cards: sort([...deck.values()]), bad };
  }
  const ORDER = ['Pokémon', 'Trainer', 'Energy'];
  const KINDS = ['Supporter', 'Item', 'Tool', 'Stadium', 'Special Energy', 'Basic Energy'];
  const sort = (cards) => cards.sort((a, b) => ORDER.indexOf(group(a)) - ORDER.indexOf(group(b)) || KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || b.count - a.count || a.name.localeCompare(b.name));

  const total = (cards) => cards.reduce((s, c) => s + c.count, 0);
  const basics = (cards) => total(cards.filter((c) => c.kind === 'Basic'));

  /** Text in the form that Pokémon TCG Live reads */
  function toText(cards) {
    return ORDER.map((g) => {
      const list = cards.filter((c) => group(c) === g);
      return list.length ? `${g}: ${total(list)}\n${list.map((c) => { const at = c.code || c; return `${c.count} ${c.name}${at.set && at.number ? ` ${at.set} ${at.number}` : ''}${c.known || c.kind !== 'Basic' ? '' : ' *'}`; }).join('\n')}` : '';
    }).filter(Boolean).join('\n\n') + `\n\nTotal Cards: ${total(cards)}`;
  }

  /** Problems break a rule. Hints are allowed, but probably a mistake. */
  function check(cards) {
    const problems = [];
    const hints = [];
    const n = total(cards);
    if (n !== 60) problems.push(n < 60 ? `${n} cards: ${60 - n} missing.` : `${n} cards: ${n - 60} too many.`);
    const names = new Map();
    for (const c of cards) names.set(c.name, (names.get(c.name) || 0) + c.count);
    for (const [name, count] of names) if (count > 4 && !cards.some((c) => c.name === name && c.kind === 'Basic Energy')) problems.push(`${name}: ${count} copies, 4 are allowed.`);
    const ace = cards.filter((c) => c.ace);
    if (total(ace) > 1) problems.push(`Only one ACE SPEC card is allowed: ${ace.map((c) => `${c.count} ${c.name}`).join(', ')}.`);
    if (!basics(cards)) problems.push('No Basic Pokémon.');
    const old = cards.filter((c) => c.legal === false);
    if (old.length) problems.push(`Not legal in Standard: ${old.map((c) => c.name).join(', ')}.`);
    const candy = names.has('Rare Candy');
    const missing = [];
    for (const c of cards) if (c.from && !names.has(c.from) && !(c.kind === 'Stage 2' && candy)) missing.push(`${c.name} evolves from ${c.from}, which is not in the deck.`);
    hints.push(...new Set(missing));
    const unsure = cards.filter((c) => !c.known);
    if (unsure.length) hints.push(`Not in the card list of this page: ${unsure.map((c) => c.name).join(', ')}. Check the spelling, or set its kind in the table.`);
    return { problems, hints, total: n };
  }

  // ---------- odds ----------
  /** Chance that n cards drawn from N have none of k chosen ones */
  function none(N, k, n) {
    if (n > N - k) return 0;
    let p = 1;
    for (let i = 0; i < n; i++) p *= (N - k - i) / (N - i);
    return p;
  }
  /** Chance of a mulligan: no Basic Pokémon in the first seven */
  const mulligan = (N, basic) => none(N, basic, 7);

  /** Chance to have seen at least one wanted card after `draws` extra cards, in a hand that was kept (with a Basic).
      wanted: number of wanted cards; both: how many of them are Basic Pokémon */
  function seen(N, basic, wanted, both, draws = 0) {
    const kept = 1 - none(N, basic, 7);
    if (kept <= 0 || !wanted) return 0;
    const more = Math.min(draws, N - 7);
    const missAll = none(N, wanted, 7 + more);
    const missAndMulligan = none(N, wanted + basic - both, 7) * none(N - 7, wanted, more);
    return 1 - (missAll - missAndMulligan) / kept;
  }
  /** Chances that 0, 1, 2 … of the k copies are among the six Prize cards */
  function prized(N, k, prizes = 6) {
    const c = (a, b) => { if (b < 0 || b > a) return 0; let r = 1; for (let i = 0; i < b; i++) r *= (a - i) / (i + 1); return r; };
    return Array.from({ length: Math.min(k, prizes) + 1 }, (_, i) => (c(k, i) * c(N - k, prizes - i)) / c(N, prizes));
  }

  // ---------- drawing ----------
  function shuffled(list, random = Math.random) {
    const a = [...list];
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  const pile = (cards) => cards.flatMap((c) => Array.from({ length: c.count }, () => c));
  /** A real start: seven cards, again while there is no Basic, then six Prize cards */
  function start(cards, random = Math.random) {
    if (!basics(cards) || total(cards) < 13) return null;
    const all = pile(cards);
    for (let mulligans = 0; ; mulligans++) {
      const d = shuffled(all, random);
      if (d.slice(0, 7).some((c) => c.kind === 'Basic')) return { mulligans, hand: d.slice(0, 7), prizes: d.slice(7, 13), deck: d.slice(13) };
    }
  }
  /** Many starts. wanted: names; result: chances after `draws` more cards */
  function simulate(cards, { runs = 20000, wanted = [], draws = 1, random = Math.random } = {}) {
    const sum = { all: 0, supporter: 0, energy: 0, oneBasic: 0, mulligans: 0 };
    for (let i = 0; i < runs; i++) {
      const s = start(cards, random);
      if (!s) return null;
      const got = [...s.hand, ...s.deck.slice(0, draws)];
      const has = (test) => got.some(test);
      if (wanted.length && wanted.every((w) => has((c) => c.name === w))) sum.all++;
      if (has((c) => c.kind === 'Supporter')) sum.supporter++;
      if (has((c) => group(c) === 'Energy')) sum.energy++;
      if (s.hand.filter((c) => c.kind === 'Basic').length === 1) sum.oneBasic++;
      sum.mulligans += s.mulligans;
    }
    return Object.fromEntries(Object.entries(sum).map(([k, v]) => [k, v / runs]));
  }

  /** How many cards two decks share, by name */
  function shared(a, b) {
    const count = (cards) => cards.reduce((m, c) => m.set(c.name, (m.get(c.name) || 0) + c.count), new Map());
    const x = count(a);
    const y = count(b);
    return [...x].reduce((s, [name, n]) => s + Math.min(n, y.get(name) || 0), 0);
  }

  return { makeDb, parse, toText, check, sort, group, isPokemon, key, total, basics, none, mulligan, seen, prized, shuffled, start, simulate, shared };
});
