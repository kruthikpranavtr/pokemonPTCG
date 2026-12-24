# PTCG Deck Lab

Check a Pokémon TCG deck, see its odds and draw real test hands. Plain HTML and JavaScript, no account.

**Open it:** https://kruthikpranavtr.github.io/pokemonPTCG/

- **Deck**: paste a list from Pokémon TCG Live, type one, or start from one of 16 tournament decks. The page knows 1,682 cards and checks 60 cards, 4 copies, one ACE SPEC, Basic Pokémon, missing evolutions and Standard legality. Copy the list back to the game, save decks in the browser, or share a link that holds the deck.
- **Odds**: mulligans, a Supporter or Energy on turn 1, the chance to have any card (or several together) by turn 4, and how often it is stuck in the Prize cards.
- **Test hand**: a real start with mulligans and six Prize cards. Draw, play, discard, search, take a Prize, undo.

The odds do not count search cards and extra draws from cards, so with good play the real chance is higher.

Fan-made tool, not affiliated with Nintendo, Creatures, GAME FREAK or The Pokémon Company.

## Files

| File | What |
| --- | --- |
| `deck.js` | reads lists, rules, odds |
| `app.js`, `index.html`, `style.css` | the page |
| `data.json` | cards and decks, made from the [pokemon_tcg](https://github.com/kruthikpranavtr/pokemon_tcg) data: `python tools/build_data.py ../pokemon_tcg` |

Sources: [pokemon-tcg-data](https://github.com/PokemonTCG/pokemon-tcg-data) and [Limitless TCG](https://limitlesstcg.com/tournaments/587/decklists) (Las Vegas Regional, 3 December 2026).

```bash
python -m http.server            # http://localhost:8000
node --test tests/deck.test.js   # rules and odds
python tests/browser_flows.py    # the page in Chrome (pip install playwright)
```
