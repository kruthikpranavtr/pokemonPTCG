const test = require('node:test');
const assert = require('node:assert/strict');
const D = require('../deck.js');
const data = require('../data.json');
const db = D.makeDb(data.cards);
const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) < e, `${a} is not ${b}`);
const deckOf = (sample) => sample.cards.map(([i, n]) => ({ ...db.cards[i], count: n, known: true }));
// The same random numbers in every run
const seeded = (s = 7) => () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; };

test('reads a Pokémon TCG Live list', () => {
  const { cards, bad } = D.parse(`Pokémon: 3
4 Dreepy TWM 128
3 Drakloak TWM 129
2 Dragapult ex TWM 130

Trainer: 2
4 Ultra Ball MEG 131
1 Boss’s Orders PAL 172 PH

Energy: 2
3 Basic {P} Energy SVE 5
2 Fire Energy 2
2 Psychic Energy

Total Cards: 21`, db);
  assert.deepEqual(bad, []);
  assert.equal(D.total(cards), 21);
  assert.ok(cards.every((c) => c.known), JSON.stringify(cards.filter((c) => !c.known)));
  assert.equal(cards.find((c) => c.name === 'Basic Psychic Energy').count, 5);
  assert.equal(cards.find((c) => c.name === 'Ultra Ball').kind, 'Item');
  assert.match(D.toText(cards), /4 Ultra Ball MEG 131/);
});

test('reads other ways to write a list', () => {
  const { cards, bad } = D.parse('4x dreepy\nDrakloak x3\n- 2 Dragapult ex\nhello\n4 Starter A *\n0 Budew', db);
  assert.deepEqual(bad, ['hello', '0 Budew']);
  assert.deepEqual(cards.map((c) => [c.name, c.count, c.kind]).sort(), [['Dragapult ex', 2, 'Stage 2'], ['Drakloak', 3, 'Stage 1'], ['Dreepy', 4, 'Basic'], ['Starter A', 4, 'Basic']]);
});

test('all tournament decks are legal and come back the same from text', () => {
  assert.ok(data.decks.length >= 10);
  for (const sample of data.decks) {
    const deck = D.sort(deckOf(sample));
    assert.deepEqual(D.check(deck).problems, [], sample.name);
    const again = D.parse(D.toText(deck), db);
    assert.deepEqual(again.bad, []);
    assert.equal(D.shared(deck, again.cards), 60, sample.name);
  }
});

test('finds broken rules', () => {
  const problems = (text) => D.check(D.parse(text, db).cards).problems.join(' ');
  const hints = (text) => D.check(D.parse(text, db).cards).hints.join(' ');
  assert.match(problems('5 Dreepy'), /55 missing.*Dreepy: 5 copies/);
  assert.match(problems('4 Dreepy\n57 Basic Fire Energy'), /1 too many/);
  assert.equal(problems('4 Dreepy\n56 Basic Fire Energy'), '');
  assert.match(problems('60 Basic Fire Energy'), /No Basic Pokémon/);
  const ace = db.cards.filter((c) => c.ace).slice(0, 2).map((c) => `1 ${c.name}`).join('\n');
  assert.match(problems(`4 Dreepy\n${ace}\n54 Fire Energy`), /Only one ACE SPEC/);
  assert.match(hints('4 Dreepy\n2 Dragapult ex\n54 Fire Energy'), /Dragapult ex evolves from Drakloak/);
  assert.equal(hints('4 Dreepy\n2 Dragapult ex\n4 Rare Candy\n50 Fire Energy'), '');
});

test('odds: known values', () => {
  near(D.mulligan(60, 12), 73629072 / 386206920); // C(48,7) / C(60,7)
  near(D.mulligan(60, 4), 0.6005, 1e-4);
  near(D.prized(60, 1)[1], 0.1);
  near(D.prized(60, 4).reduce((a, b) => a + b), 1);
  near(D.seen(60, 60, 4, 4), 1 - D.none(60, 4, 7)); // every hand is kept
  near(D.seen(60, 8, 8, 8), 1); // a kept hand always has a Basic
  assert.ok(D.seen(60, 12, 4, 0, 1) > D.seen(60, 12, 4, 0, 0));
});

test('odds agree with 40,000 drawn hands', () => {
  const deck = deckOf(data.decks[0]);
  const name = deck.find((c) => c.kind === 'Item' && c.count === 4).name;
  const basic = deck.find((c) => c.kind === 'Basic');
  const run = (wanted, draws) => D.simulate(deck, { runs: 40000, wanted: [wanted], draws, random: seeded() }).all;
  near(run(name, 0), D.seen(60, D.basics(deck), 4, 0, 0), 0.01);
  near(run(name, 3), D.seen(60, D.basics(deck), 4, 0, 3), 0.01);
  near(run(basic.name, 2), D.seen(60, D.basics(deck), basic.count, basic.count, 2), 0.01);
  const m = D.mulligan(60, D.basics(deck));
  near(D.simulate(deck, { runs: 40000, random: seeded() }).mulligans, m / (1 - m), 0.02);
});

test('a start has seven cards with a Basic, six Prizes and 47 cards left', () => {
  const s = D.start(deckOf(data.decks[1]), seeded());
  assert.deepEqual([s.hand.length, s.prizes.length, s.deck.length], [7, 6, 47]);
  assert.ok(s.hand.some((c) => c.kind === 'Basic'));
  assert.equal(D.start([{ name: 'x', kind: 'Item', count: 60 }]), null);
});
