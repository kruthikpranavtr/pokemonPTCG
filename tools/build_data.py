"""Makes data.json from the data folder of the pokemon_tcg repository.   python tools/build_data.py ../pokemon_tcg"""
import json, sys
from pathlib import Path

src = Path(sys.argv[1]) / 'data'
load = lambda name: json.loads((src / name).read_text(encoding='utf-8'))
cards = load('cards_dataset.json')
cards = cards['cards'] if isinstance(cards, dict) else cards
decks = load('tournament_decks.json')
ENERGY = dict(G='Grass', R='Fire', W='Water', L='Lightning', P='Psychic', F='Fighting', D='Darkness', M='Metal')

def name(card):
    text = card['name'].replace('’', "'")
    for letter, word in ENERGY.items():
        text = text.replace(f'Basic {{{letter}}} Energy', f'Basic {word} Energy')
    return text

def kind(card):
    if card['supertype'] == 'Pokémon':
        return card['stage'] or 'Basic'
    return next(s for s in card['subtypes'] if s != 'ACE SPEC')

known = {name(c) for c in cards}
rows, index = [], {}
for c in cards:
    index[c['card_id']] = len(rows)
    old = c['evolves_from'] if c['stage'] in ('Stage 1', 'Stage 2') else None
    row = [name(c), c['expansion'] or '', str(c['collection_no'] or ''), kind(c), (old or '').replace('’', "'"),
           {True: 1, False: 0, None: 2}[c['standard_legal']], int('ACE SPEC' in c['subtypes'])]
    rows.append(row)

# The best placed deck of each type, most played types first
types = {}
for d in decks['decks']:
    types.setdefault(d['archetype'], []).append(d)
types.pop('Other', None)
samples = []
for kind_name, group in sorted(types.items(), key=lambda t: -len(t[1]))[:16]:
    best = min(group, key=lambda d: d['place'])
    samples.append({'name': kind_name, 'place': best['place'], 'players': len(group), 'cards': [[index[i], n] for i, n in best['cards'].items()]})
out = {'event': decks['event'], 'date': decks['date'], 'format': decks['format'], 'source': decks['source'], 'players': len(decks['decks']), 'cards': rows, 'decks': samples}
Path(__file__).parent.parent.joinpath('data.json').write_text(json.dumps(out, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
print(len(rows), 'cards,', len(samples), 'decks')
