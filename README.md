# Christmas Bible Survey Showdown

A game-show party game for families, churches and small groups: a QR-code companion to the Bible Explorer Kids printable.

**No build step.** The whole site is plain HTML/CSS/JS in `docs/`, which GitHub Pages serves directly.

## Files
- `docs/index.html`: entry page
- `docs/js/app.js`: screens and game logic for all 12 modes (Survey Showdown, Game Night, Fast Money, Bible Challenge, Name That Carol, Emoji Pictionary, Zoom Reveal, Fact or Fiction, Who Am I?, Finish the Verse, Put It in Order, Odd One Out)
- `docs/js/data.js`: **all questions**. Edit here. Counts (checked by `qa/run_all.py`):

  | Bank | Count |
  |---|---|
  | survey (Survey Showdown) boards | 63 |
  | fast Money questions | 77 |
  | challenge (Bible Challenge) questions | 31 |
  | carols | 15 |
  | emoji (Emoji Pictionary) puzzles | 64 |
  | fact (Fact or Fiction) statements | 37 |
  | who (Who Am I?) mysteries | 18 |
  | verses (KJV) | 20 |
  | order (Put It in Order) sets | 12 |
  | odd (Odd One Out) sets | 16 |
  | zoom (Zoom Reveal) pictures | 18 |
- `docs/css/portrait.css`: the upright (phone/tablet held tall) host layout
- `docs/js/match.js`: forgiving typed-answer matcher (typos, plurals, synonyms)
- `docs/js/audio.js`: sound engine (SFX + music; built-in synth carols when no music file exists)
- `docs/js/fx.js`: snow, confetti, strike X overlays
- `docs/assets/`: images, `audio/` sound effects, `music/` background tracks
- `ASSETS_NEEDED_FROM_JANE.md`: optional art and music that upgrades the look automatically

## Tests
```
pip install -r qa/requirements.txt
python -m playwright install chromium
python -I qa/run_all.py --quick      # needs SHOWDOWN_CODE set to the access code
```
See the top of `qa/run_all.py` for what each check covers.

## Scripture and assets
Scripture quotations in the game are from the King James Version (public domain); other Bible references are summarized in our own words. Where every image, sound, font and library comes from: `ASSET_LEDGER.md`.

## Run locally
```
python -m http.server 5173 --directory docs
```
then open http://localhost:5173

## Updating the live game
After editing, bump `CACHE` in `docs/sw.js` and the `?v=` numbers in `docs/index.html` so phones pick up the new version.

Original game. Not affiliated with or endorsed by any television program.
