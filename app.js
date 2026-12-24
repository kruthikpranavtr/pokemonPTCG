(async () => {
  const D = window.Deck;
  const $ = (id) => document.getElementById(id);
  const all = (q) => [...document.querySelectorAll(q)];
  const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const pct = (v) => (v > 0 && v < 0.001 ? '<0.1%' : `${(v * 100).toFixed(1)}%`);
  const memory = {
    get(key, empty) { try { return JSON.parse(localStorage.getItem(key)) ?? empty; } catch (e) { return empty; } },
    set(key, value) { try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch (e) { return false; } },
  };
  let timer;
  function toast(text) { $('toast').textContent = text; $('toast').style.display = 'block'; clearTimeout(timer); timer = setTimeout(() => { $('toast').style.display = 'none'; }, 3500); }

  let data;
  try {
    const res = await fetch('data.json');
    if (!res.ok) throw new Error(res.status);
    data = await res.json();
  } catch (e) {
    $('report').className = 'box bad';
    $('report').textContent = location.protocol === 'file:' ? 'Opened as a file, the card list cannot be read. Run "python -m http.server" in this folder and open http://localhost:8000.' : 'The card list could not be loaded. Check the connection and open the page again.';
    return;
  }
  const db = D.makeDb(data.cards);
  const samples = data.decks.map((s) => ({ ...s, cards: s.cards.map(([i, count]) => ({ ...db.cards[i], count, known: true })) }));

  let deck = [];
  let bad = [];
  let kinds = memory.get('ptcg_kinds', {}); // what the user said about cards that are not in the list
  const wanted = new Set();

  // ---------- the deck ----------
  function read(text) {
    ({ cards: deck, bad } = D.parse(text, db));
    for (const c of deck) if (!c.known && kinds[D.key(c.name)]) c.kind = kinds[D.key(c.name)];
    D.sort(deck);
    changed();
  }
  function write() { $('text').value = deck.length ? D.toText(deck) : ''; bad = []; changed(); }
  function changed() {
    memory.set('ptcg_deck', $('text').value);
    drawReport();
    drawCards();
    drawOdds();
    if (game) { game = null; past = []; }
    all('.empty').forEach((el) => { el.hidden = playable(); });
    all('.content').forEach((el) => { el.hidden = !playable(); });
  }
  const playable = () => D.total(deck) >= 13 && D.basics(deck) > 0;

  function drawReport() {
    const box = $('report');
    if (!deck.length && !bad.length) { box.className = 'box'; box.innerHTML = '<p>Paste a deck, or start from one of the tournament decks.</p>'; return; }
    const { problems, hints, total } = D.check(deck);
    if (bad.length) hints.unshift(`Could not read: ${bad.slice(0, 5).join(' | ')}${bad.length > 5 ? ' …' : ''}`);
    const list = (items) => `<ul>${items.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
    const parts = ['Pokémon', 'Trainer', 'Energy'].map((g) => `${D.total(deck.filter((c) => D.group(c) === g))} ${g}`).join(', ');
    const like = samples.map((s) => [s, D.shared(deck, s.cards)]).sort((a, b) => b[1] - a[1])[0];
    box.className = `box${problems.length ? ' bad' : ''}`;
    box.innerHTML = `<p><b>${problems.length ? 'Not ready for a tournament' : 'Legal Standard deck'}</b></p><p>${total} cards: ${parts}. ${D.basics(deck)} Basic Pokémon.</p>
      ${problems.length ? list(problems) : ''}${hints.length ? `<p class="muted">Please look at this:</p>${list(hints)}` : ''}
      ${like && like[1] >= 25 ? `<p class="muted">Closest tournament deck: ${esc(like[0].name)}, ${like[1]} cards the same.</p>` : ''}`;
  }
  const KINDS = ['Basic', 'Stage 1', 'Stage 2', 'Supporter', 'Item', 'Tool', 'Stadium', 'Special Energy', 'Basic Energy'];
  function drawCards() {
    $('cards').innerHTML = deck.length ? `<table>${['Pokémon', 'Trainer', 'Energy'].map((g) => {
      const rows = deck.map((c, i) => [c, i]).filter(([c]) => D.group(c) === g);
      return rows.length ? `<tr><th colspan="3">${g} (${D.total(rows.map(([c]) => c))})</th></tr>${rows.map(([c, i]) => `<tr><td class="n"><button type="button" data-i="${i}" data-add="-1" aria-label="One ${esc(c.name)} less">−</button><b>${c.count}</b><button type="button" data-i="${i}" data-add="1" aria-label="One ${esc(c.name)} more">+</button></td><td>${esc(c.name)}</td><td class="k">${c.known ? esc(c.kind) : `<select data-kind="${i}" aria-label="Kind of ${esc(c.name)}"><option value="">Kind?</option>${KINDS.map((k) => `<option${k === c.kind ? ' selected' : ''}>${k}</option>`).join('')}</select>`}</td></tr>`).join('')}` : '';
    }).join('')}</table>` : '';
    ['copy', 'share', 'clear'].forEach((id) => { $(id).disabled = !deck.length; });
    $('save').querySelector('button').disabled = !deck.length;
  }
  $('cards').onclick = (e) => {
    const { i, add } = e.target.dataset;
    if (!add) return;
    deck[i].count += Number(add);
    if (deck[i].count < 1) deck.splice(i, 1);
    write();
    $('cards').querySelector(`[data-i="${i}"][data-add="${add}"]`)?.focus();
  };
  $('cards').onchange = (e) => {
    const c = deck[e.target.dataset.kind];
    if (!c) return;
    kinds = { ...kinds, [D.key(c.name)]: e.target.value };
    memory.set('ptcg_kinds', kinds);
    read($('text').value);
  };
  let wait;
  $('text').oninput = () => { clearTimeout(wait); wait = setTimeout(() => { $('sample').value = ''; read($('text').value); }, 250); };
  $('sample').innerHTML += samples.map((s, i) => `<option value="${i}">${esc(s.name)} (place ${s.place}, ${s.players} players)</option>`).join('');
  $('sample').onchange = () => {
    if ($('sample').value === '') return;
    if (deck.length && !isSaved() && !confirm('Replace the deck on this page?')) { $('sample').value = ''; return; }
    deck = D.sort(samples[$('sample').value].cards.map((c) => ({ ...c })));
    write();
  };
  $('find').oninput = () => {
    const q = D.key($('find').value);
    const hits = q.length < 2 ? [] : db.cards.filter((c) => D.key(c.name).includes(q)).sort((a, b) => D.key(b.name).startsWith(q) - D.key(a.name).startsWith(q) || a.name.localeCompare(b.name)).slice(0, 8);
    $('found').innerHTML = hits.map((c) => `<li><button type="button" data-card="${db.cards.indexOf(c)}"><span>${esc(c.name)}</span><small>${esc([c.kind, c.set, c.number].filter(Boolean).join(' '))}</small></button></li>`).join('') || (q.length > 1 ? '<li class="muted">No card with this name.</li>' : '');
  };
  $('found').onclick = (e) => {
    const b = e.target.closest('[data-card]');
    if (!b) return;
    const c = db.cards[b.dataset.card];
    read(`${deck.length ? D.toText(deck) : ''}\n1 ${c.name}${c.set && c.number ? ` ${c.set} ${c.number}` : ''}`);
    write();
    toast(`${c.name} added.`);
  };
  $('clear').onclick = () => { if (isSaved() || confirm('Empty the deck on this page?')) { deck = []; $('sample').value = ''; write(); } };

  async function copy(text, done) {
    try { await navigator.clipboard.writeText(text); toast(done); } catch (e) { prompt('Copy this:', text); }
  }
  $('copy').onclick = () => copy(D.toText(deck), 'Copied. In Pokémon TCG Live: Decks, then Import.');
  $('share').onclick = () => copy(`${location.origin}${location.pathname}#deck=${encodeURIComponent(deck.map((c) => { const at = c.code || c; return `${c.count} ${c.name}${at.set && at.number ? ` ${at.set} ${at.number}` : c.kind === 'Basic' ? ' *' : ''}`; }).join('\n'))}`, 'Link copied. It holds the whole deck.');

  // ---------- saved decks ----------
  const saved = () => memory.get('ptcg_saved', []);
  const isSaved = () => saved().some((s) => s.text === $('text').value);
  function drawSaved() {
    $('saved').innerHTML = saved().map((s, i) => `<li><button type="button" class="open" data-open="${i}">${esc(s.name)}</button><button type="button" data-drop="${i}" aria-label="Delete ${esc(s.name)}">Delete</button></li>`).join('') || '<li class="muted">No saved decks. They stay in this browser.</li>';
  }
  $('save').onsubmit = (e) => {
    e.preventDefault();
    const name = $('name').value.trim();
    if (!name) return;
    write();
    const ok = memory.set('ptcg_saved', [{ name, text: $('text').value }, ...saved().filter((s) => s.name !== name)]);
    toast(ok ? `${name} is saved in this browser.` : 'This browser does not allow saving.');
    drawSaved();
  };
  $('saved').onclick = (e) => {
    const { open, drop } = e.target.dataset;
    const list = saved();
    if (open) {
      if (deck.length && !isSaved() && !confirm('Replace the deck on this page?')) return;
      $('text').value = list[open].text; $('name').value = list[open].name; $('sample').value = ''; read(list[open].text);
    }
    if (drop && confirm(`Delete ${list[drop].name}?`)) { list.splice(drop, 1); memory.set('ptcg_saved', list); drawSaved(); }
  };

  // ---------- odds ----------
  const names = () => [...deck.reduce((m, c) => { const x = m.get(c.name) || { name: c.name, count: 0, basic: 0, kind: c.kind, g: D.group(c) }; x.count += c.count; if (c.kind === 'Basic') x.basic += c.count; return m.set(c.name, x); }, new Map()).values()];
  const bar = (label, value, first) => `<div class="bar${first ? ' first' : ''}"><span>${label}</span><i style="--w:${(value * 100).toFixed(1)}%"></i><b>${pct(value)}</b></div>`;
  function drawOdds() {
    const list = names();
    for (const w of wanted) if (!list.some((c) => c.name === w)) wanted.delete(w);
    if (!playable() || $('odds').hidden) return;
    const N = D.total(deck);
    const B = D.basics(deck);
    const m = D.mulligan(N, B);
    const s = D.simulate(deck, { runs: 10000, draws: 1 });
    $('tiles').innerHTML = [[pct(m), 'of first hands have no Basic (mulligan)'], [pct(s.oneBasic), 'of kept hands have only one Basic'], [pct(s.supporter), 'have a Supporter on turn 1'], [pct(s.energy), 'have an Energy on turn 1']].map(([b, t]) => `<div><b>${b}</b><span>${t}</span></div>`).join('');
    $('want').innerHTML = list.map((c) => `<label><input type="checkbox" value="${esc(c.name)}"${wanted.has(c.name) ? ' checked' : ''}><span>${esc(c.name)}</span><small>${c.count}</small></label>`).join('');
    drawWanted();
  }
  function drawWanted() {
    const list = names().filter((c) => wanted.has(c.name));
    const N = D.total(deck);
    const B = D.basics(deck);
    if (!list.length) { $('want-title').textContent = 'Chance to have them'; $('chart').innerHTML = $('prizes').innerHTML = '<p class="muted">No card is ticked.</p>'; return; }
    $('want-title').textContent = list.length === 1 ? `Chance to have ${list[0].name}` : `Chance to have all ${list.length} cards`;
    // One card: exact. Several cards together: from 20,000 drawn hands.
    const at = (draws) => (list.length === 1 ? D.seen(N, B, list[0].count, list[0].basic, draws) : D.simulate(deck, { wanted: [...wanted], draws }).all);
    $('chart').innerHTML = [['First 7 cards', 0], ['Turn 1', 1], ['Turn 2', 2], ['Turn 3', 3], ['Turn 4', 4]].map(([t, d]) => bar(t, at(d), d === 0)).join('') + (list.length > 1 ? '<p class="muted">Counted in 20,000 drawn hands.</p>' : '');
    $('prizes').innerHTML = list.map((c) => { const p = D.prized(N, c.count); return `<p class="muted">${esc(c.name)}, ${c.count} in the deck</p>${bar('At least one', 1 - p[0])}${bar(c.count === 1 ? 'The only one' : `All ${c.count}`, p[c.count] || 0, true)}`; }).join('');
  }
  $('want').onchange = (e) => { if (e.target.checked) wanted.add(e.target.value); else wanted.delete(e.target.value); drawWanted(); };

  // ---------- test hand ----------
  let game = null;
  let past = [];
  const snapshot = () => past.push(JSON.stringify(game));
  function newGame() {
    const s = D.start(deck);
    let id = 0;
    const tag = (list) => list.map((c) => ({ id: id++, name: c.name, kind: c.kind, g: D.group(c) }));
    game = { mulligans: s.mulligans, hand: tag(s.hand), prizes: tag(s.prizes), deck: tag(s.deck), play: [], discard: [] };
    past = [];
    $('deck-list').hidden = true;
    drawGame();
  }
  function drawGame() {
    if (!game) return;
    $('menu').hidden = true;
    const card = (c, zone) => `<button type="button" data-id="${c.id}" data-zone="${zone}" data-g="${c.g}"><span>${esc(c.name)}</span><small>${esc(c.kind)}</small></button>`;
    for (const zone of ['hand', 'play', 'discard']) $(`z-${zone}`).innerHTML = game[zone].map((c) => card(c, zone)).join('');
    if (!$('deck-list').hidden) $('z-deck').innerHTML = [...game.deck].sort((a, b) => a.g.localeCompare(b.g) || a.name.localeCompare(b.name)).map((c) => card(c, 'deck')).join('');
    $('state').textContent = `${game.deck.length} cards in the deck, ${game.prizes.length} Prize cards left.${game.mulligans ? ` ${game.mulligans} ${game.mulligans === 1 ? 'mulligan' : 'mulligans'} before this hand, so your opponent may draw ${game.mulligans} more.` : ''}`;
    $('draw').disabled = !game.deck.length; $('prize').disabled = !game.prizes.length; $('undo').disabled = !past.length; $('search').disabled = !game.deck.length;
  }
  $('new').onclick = newGame;
  $('draw').onclick = () => { snapshot(); game.hand.push(game.deck.shift()); drawGame(); };
  $('prize').onclick = () => { snapshot(); const c = game.prizes.shift(); game.hand.push(c); drawGame(); toast(`Prize: ${c.name}`); };
  $('undo').onclick = () => { game = JSON.parse(past.pop()); drawGame(); };
  $('search').onclick = () => { $('deck-list').hidden = false; drawGame(); $('deck-list').scrollIntoView({ block: 'nearest' }); };
  $('close-deck').onclick = () => { snapshot(); game.deck = D.shuffled(game.deck); $('deck-list').hidden = true; drawGame(); };
  const MOVES = { play: 'Put into play', discard: 'Discard', hand: 'Take into the hand', top: 'Put on top of the deck', shuffle: 'Shuffle into the deck' };
  function move(id, from, to) {
    snapshot();
    const i = game[from].findIndex((c) => c.id === id);
    const [c] = game[from].splice(i, 1);
    if (to === 'top') game.deck.unshift(c); else if (to === 'shuffle') game.deck = D.shuffled([c, ...game.deck]); else game[to].push(c);
    drawGame();
  }
  document.addEventListener('click', (e) => {
    const card = e.target.closest('.zone [data-id]');
    const act = e.target.closest('#menu [data-to]');
    if (act) return move(Number($('menu').dataset.id), $('menu').dataset.zone, act.dataset.to);
    $('menu').hidden = true;
    if (!card) return;
    const { id, zone } = card.dataset;
    if (zone === 'deck') return move(Number(id), 'deck', 'hand');
    const menu = $('menu');
    menu.innerHTML = Object.entries(MOVES).filter(([to]) => to !== zone).map(([to, text]) => `<button type="button" data-to="${to}">${text}</button>`).join('');
    Object.assign(menu.dataset, { id, zone });
    menu.hidden = false;
    const r = card.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(r.left, innerWidth - menu.offsetWidth - 8)) + scrollX}px`;
    menu.style.top = `${(r.bottom + menu.offsetHeight + 8 > innerHeight && r.top > menu.offsetHeight ? r.top - menu.offsetHeight - 6 : r.bottom + 6) + scrollY}px`;
    menu.firstChild.focus();
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') $('menu').hidden = true; });

  // ---------- pages ----------
  function show(tab) {
    all('main > section').forEach((s) => { s.hidden = s.id !== tab; });
    all('nav button').forEach((b) => { if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); });
    $('menu').hidden = true;
    if (tab === 'odds') drawOdds();
    if (tab === 'hand' && playable() && !game) newGame();
    scrollTo(0, 0);
  }
  all('[data-tab]').forEach((b) => { b.onclick = () => show(b.dataset.tab); });

  $('source').textContent = `${data.cards.length.toLocaleString('en')} cards. Tournament decks: ${data.event}, ${new Date(`${data.date}T00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}, ${data.players} players (limitlesstcg.com). Format: ${data.format}.`;
  function fromLink() {
    const m = location.hash.match(/^#deck=(.+)/);
    if (!m) return false;
    try { $('text').value = decodeURIComponent(m[1]); } catch (e) { return false; }
    history.replaceState(null, '', location.pathname);
    read($('text').value);
    write();
    toast('Deck opened from the link.');
    return true;
  }
  addEventListener('hashchange', fromLink);
  drawSaved();
  if (!fromLink()) { $('text').value = memory.get('ptcg_deck', ''); read($('text').value); }
  show('deck');
})();
