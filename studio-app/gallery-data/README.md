# Studio App — Gallery Data Pack

Starter built-in Gallery data for the "3D Animation Studio" Electron app.
Every entry is taken from an existing, verified source — nothing is invented.
No audio or image files are copied here; these are data/index files only.

## Files

### characters.json — 22 characters
The owner's existing cartoon characters from his 3D Animation Studio website
build: `~/workspace/studio3d-site/index.html` (`const CHARS`, a faithful port
of `DEFAULT_CHARACTERS` in `~/workspace/owner-app-review/scene_engine.py`).

Each entry: `id`, `name`, `category` (Horror / Characters / Animals), `kind`
for animals only, and `voice` — the voice the engine actually gives that
character when it speaks. Voice assignment follows the engine's own
`pickVoice()` rules (site `index.html`; same logic in
`~/workspace/owner-app-review/voice_ai.py` → `pick_voice_for_line`) applied to
the `VOICE_MAP` presets. Characters with no character-specific rule in the
source speak with the narrator preset; their voice object is marked
`"default": true`.

### locations.json — 10 locations
The location list of the same website build (`const LOC_NAMES` and the
location selectors in `~/workspace/studio3d-site/index.html`). The first seven
(forest, bhoot_bangla, interior, haveli, village, city, river) are also
auto-detected from script text by the app parser in
`~/workspace/owner-app-review/scene_engine.py`; bazaar, khet and school are
selectable locations in the website build.

### voices.json — 24 voices
Two groups:

- **studio-hindi (9 presets)** — the app's own `VOICE_MAP`
  (`~/workspace/owner-app-review/voice_ai.py`, identical in the website
  build): narrator, male, female, elder, king, boy, girl, chudail, bhoot —
  all built on hi-IN-MadhurNeural / hi-IN-SwaraNeural with per-role rate and
  pitch.
- **dub casts (15)** — the locked voice casts used for the Raat Ke Saaye
  channel's dubbed audio tracks, taken from
  `~/workspace/dub-pipeline/*/report-*.md` and the English build files in
  `~/workspace/train-english/`: English (Ryan/Aria/Christopher), Spanish
  (Alvaro/Elvira/Jorge), Arabic (Hamed/Zariyah/Shakir), Portuguese
  (Antonio/Francisca/Duarte), Indonesian (Ardi/Gadis — male characters reuse
  Ardi at a slower rate; edge-tts offers only two Indonesian voices).

Each entry: `id`, `voice` (full edge-tts voice name), `language`, `gender`,
`role`, `rate`, and `pitch` where the source defines one (studio presets
only).

### sounds.json — 21 sounds
Index of the Sound Bank: a reference copy of the entries in
`~/workspace/raat-studio-starter/sound-bank/catalog.json` (id, category,
file, name, duration). All 21 sounds are the channel's own synthesis
(free/legal). The `file` paths are relative to the sound-bank folder; the
audio files themselves are **not** copied into the app. The catalog's
cheekhein-screams and kadam-footsteps folders exist but have no catalogued
entries yet, so they do not appear here.
