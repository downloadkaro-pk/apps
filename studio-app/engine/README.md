# Studio ENGINE — script parser + voice (TTS) client

The engine module of the **3D Animation Studio** desktop app (Electron + Node).
It turns a typed episode script into structured scenes, and turns each spoken
line into an MP3 in the owner's app voices (Madhur / Swara). Pure Node —
no npm dependencies, CommonJS, safe to `require()` from the Electron main
process.

| File | What it is |
|---|---|
| `parser.js` | Script text → structured scenes/lines. Faithful port of the owner's proven parsers. |
| `tts.js` | `{ text, voice, rate, pitch }` → MP3 file path, via the website's `/api/tts` edge-tts path. Includes the Roman→Devanagari transliteration step. |
| `test-parser.js` | Offline self-test: `node engine/test-parser.js` (prints the parsed JSON + checks). |
| `README.md` | This file. |

## Script format (the owner's format, unchanged)

One scene per line:

```
Scene N: <visual cues in Roman Urdu> | [Voice: tag] <dialogue>
```

- `|` separates the visual/cue part from the spoken part.
- `[Voice: tag]` is optional. Tags: `narrator, male, female, elder, king,
  boy, girl, chudail, bhoot`. Without a tag, the speaker is inferred from
  the characters present (the owner's `pickVoice` rules).
- Dialogue may be Devanagari (the owner's own scripts) or Roman Urdu —
  Roman dialogue is transliterated before synthesis (see below); captions
  always keep the original text.
- A line without `|` is a visual-only scene.

## parser.js

```js
const { parseScript } = require('./engine/parser');

const scenes = parseScript(scriptText, {
  // optional, mirrors the Python app's controls:
  forcedLocation: 'auto',   // or a location id
  forcedChar: 'auto',       // character id forced into every scene
  forcedDoor: 'auto',       // 'open' | 'closed'
  defaultLevel: 'midground',
});
```

Each scene:

```js
{
  index, number,          // position / declared "Scene N:"
  cue, text,              // visual part, verbatim
  location,               // interior|bhoot_bangla|bazaar|khet|school|city|
                          // haveli|river|village|forest
  timeOfDay,              // night|sunset|morning
  weather,                // rain|snow|windy|breeze
  doorOpen,               // boolean
  characters,             // up to 4 character ids present
  action,                 // stairs_down|chop|carry|run|cycle|drive|idle|walk
  level, hasBirds, isHorror,
  soundCues,              // [{ type: 'weather'|'ambience'|'sfx'|'explicit', name }]
  lines: [{               // 1 spoken line per scene in this format
    speaker,              // resolved voice role, e.g. 'narrator'
    voiceTag,             // raw [Voice: ...] tag, or null
    voice,                // { name, rate, pitch } — ready for tts.js
    dialogue,             // dialogue exactly as written
    soundCues,            // cues attached to this line
  }],
  dialogue, voiceTag,     // convenience mirrors of lines[0]
}
```

Detection rules (keywords for time, weather, location, door, characters,
action) are copied verbatim from the owner's website parser
(`studio3d-site/index.html`), which itself is a faithful port of his Python
`scene_engine.parse_script()` — including the rule that `bhoot_bangla` must
not falsely trigger the `bhoot` character.

**Sound cues:** the owner's format has no explicit sound tag — his engine
derives ambience (rain bed, horror drone, birds/bats, door). `soundCues`
therefore contains *derived* cues, plus any explicit `[Sound: name]` tags if
a script uses them (documented extension in `parser.js`; owner scripts
without them are unaffected).

## tts.js

```js
const { synthesizeLine, synthesizeSpeech } = require('./engine/tts');

// From a parser line (voice triple already resolved):
const mp3Path = await synthesizeLine(scene.lines[0], { outDir: 'cache/voices' });

// Or directly:
const mp3Path2 = await synthesizeSpeech(
  { text: '...', voice: 'hi-IN-MadhurNeural', rate: '-4%', pitch: '-4Hz' },
  { outDir: 'cache/voices' }
);
```

How it works:

1. **Transliterate** — `transliterateRomanToDevanagari(text)` converts
   Roman Urdu/Hindi dialogue to Devanagari (word dictionary + phonetic
   fallback). Proven production rule: TTS fed Roman script slips into an
   English accent; Devanagari is spoken correctly. Text already in
   Devanagari passes through unchanged. The function is exported on its
   own and replaceable via `options.transliterate` — swap in a better
   transliterator in exactly one place.
2. **Synthesise** — `GET {apiBase}/api/tts?text=&voice=&rate=&pitch=`
   returns `audio/mpeg`. This is the same edge-tts path the website worker
   (`studio3d-site/_worker.js`) uses — Microsoft Edge TTS, Madhur/Swara —
   and the same contract the website's own player calls. Validation mirrors
   the worker exactly (text ≤ 800 chars; only the two hi-IN voices;
   rate `±N%`, pitch `±NHz`). Files are cached by content hash
   (`options.useCache`, default on), with 2 retries on failure.
   `apiBase` defaults to `https://3d-animation-studio.pages.dev`, override
   with `options.apiBase` or the `STUDIO_TTS_API_BASE` env var.
3. Returns the absolute MP3 path.

**Why not edge-tts directly from Node (yet)?** The Edge endpoint rejects
the old v1 Sec-MS-GEC token; the worker carries a byte-exact v2 port plus a
WebSocket client that needs custom headers, which Node's built-in
WebSocket cannot send (needs the `ws` package + a GEC port). That is a
planned offline upgrade — the `/api/tts` route is the proven path today.
(The worker's binary-frame fix, `buf.subarray(2 + hlen)`, lives server-side
and is untouched.)

## How the UI will call it

The renderer must not call Node modules directly (contextIsolation is on).
The main process will expose two IPC handlers backed by this module, e.g.:

- `studio:parse-script` → `parseScript(text, options)` → scenes for the
  timeline/inspector.
- `studio:synthesize-line` → `synthesizeLine(line, { outDir })` → MP3 path
  the preview player loads (per scene, cached; re-synthesis only when the
  line's text or voice changes).

## What is tested — honestly

**Live-tested (3 Dec 2026, from this machine):**

- `node engine/test-parser.js` — **11/11 checks pass**: tagged/untagged
  lines, speaker inference, voice triples, locations, derived + explicit
  sound cues, visual-only lines, empty-script fallback, forced options.
- End-to-end TTS through `tts.js` against the live `/api/tts`:
  - a Roman Urdu line (elder voice) → transliterated → real MP3
    (24 kHz mono MPEG, the worker's format);
  - a Devanagari line (narrator/Madhur) → real MP3.
- **Whisper verification** (faster-whisper small, Hindi) of both MP3s:
  every content word of both lines is present and correct in the
  transcripts — the transliteration → synthesis chain speaks the intended
  sentences. (Sandbox note: Node needed
  `NODE_EXTRA_CA_CERTS=/usr/local/share/ca-certificates/hatch-egress-ca.crt`
  for the sandbox's egress CA; a normal Windows PC needs nothing.)

**Contract-only / not yet tested:**

- Direct edge-tts from Node (no server round-trip) — not implemented, see
  above; today all synthesis goes through the live `/api/tts` contract.
- The transliterator is a **heuristic**: dictionary-verified on the owner's
  common vocabulary, phonetic fallback elsewhere. Unusual words, names and
  English loanwords may come out approximate — it is structured as one
  replaceable step for that reason.
- Cache eviction, very long scripts (per-line ≤ 800 chars is the worker's
  limit; splitting long dialogue is the caller's job), and Electron IPC
  wiring are not part of this module yet.
