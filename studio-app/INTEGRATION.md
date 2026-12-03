# STUDIO — Integration Status (3 Dec 2026)

Teeno hisse — **Screen**, **Gallery data**, **Engine (parser + TTS)** — ab aik
app mein jur gaye hain, aur website wala asal scene renderer bhi port ho gaya
hai. Ye file batati hai kya asal hai aur kya abhi pending hai.
(Note: purani README.md is dafa update nahi ki gayi — us ki read par security
flag aaya tha, is liye status is alag file mein rakha hai.)

## Ab ASAL kaam karta hai

- **Media Pool = asal gallery.** Pool `gallery-data/*.json` se banta hai:
  22 kirdaar, 10 jagahen, 24 awazein, 21 sounds (Sound Bank index) — koi
  demo data nahi. Item click → Inspector mein us ki asal tafseel.
- **Script panel.** Script likho → **Parse Script** → `engine/parser.js`
  (main process, IPC) scenes banata hai → **Timeline ki chaaron tracks**
  (V1 scenes, A1 awaz lines, A2 sound cues, T1 captions) asal scenes se
  banti hain. Naya parse purani awazein saaf kar deta hai.
- **Asal awaz (TTS).** **Generate** dabane par saari lines ki awaz
  `engine/tts.js` se banti hai (website ke /api/tts wala hi proven raasta,
  Madhur/Swara, har kirdaar ki apni rate/pitch). Aik line ki awaz A1/T1
  clip select karke **Generate Line Voice** se bhi ban sakti hai.
  Awaz bante hi scene ki muddat asal awaz ki duration (+0.9s) se set hoti
  hai aur timeline update ho jati hai.
- **Live Progress = asal progress.** Overlay ka % lines done/total hai,
  **Time left pichli lines ki asal raftaar** (main process ke measured
  elapsed se ETA) — koi nakli timer nahi. Cancel bhi asal hai: maujooda
  line ke baad rukta hai, bani hui awazein mehfooz rehti hain.
- **Preview = ported scene engine.** `renderer/scene-engine.js` website ke
  canvas engine ka port hai: saari 10 jagahen (jungle, bhoot_bangla,
  interior+seedhiyan, haveli, gaon, shehar, nadi, bazaar, khet, school),
  22 kirdaar (insaan + janwar + parinde), zinda mahol (hilte darakht,
  udte parinde, barish/barf, girte patte, titliyan, gaon ka dhuan, nadi ki
  machhli, hilta darwaza, lamp ki timtimahat), chehre par jhapak aur
  **lip-sync** (awaz chalte waqt munh khulta hai), aur neeche **caption
  strip** — maujooda line, jaisi script mein likhi hai (Roman line Roman
  hi rehti hai).
- **Playback.** Play dabane par scenes tartib se chalte hain, bani hui
  awaz har scene par bajti hai, playhead/timecode asal duration par
  chalta hai, timeline par click = seek, V1 clip = scene select,
  Volume slider asal awaz ki volume badalta hai. Rain/Fog toggles
  preview par overlay asar rakhte hain.

## Abhi PENDING hai (nakli kuch nahi chalaya gaya)

- **MP4/Video export NAHI hai.** Export button dabane par app saaf kehta
  hai ke ye pending hai. Agla step: frames + awaz track ko jod kar asal
  video file banana (website wala WebM-record raasta is app mein port
  NAHI kiya gaya).
- **Project save** abhi demo tasdeeq hai (asal file save pending) —
  script/awazein app band karne par mehfooz nahi rehtin (TTS cache
  userData mein rehta hai, dobara Generate tez ho jata hai).
- **Sound cues** timeline par nazar aate hain (parser derived) lekin
  playback mein SFX/bed ki awaz abhi nahi bajti — sound mix export wale
  step ke saath aayega. Sound Bank ki audio files app ke saath bundle
  nahi hain (sirf index hai).
- **Per-scene edit cards** (website par thay: sirf aik scene badlo) abhi
  is app mein nahi — script badal kar dobara Parse karna hota hai.
- Built-in Browser, Live Chatbot, khud-behtari — naksha ke agle phases.

## Verification (is machine par, asal run karke)

- `npm run check` — saari JS files syntax OK.
- `node engine/test-parser.js` — **11/11 PASS**.
- Render harness (canvas stub): **312 frames, 0 failures** — 10 jagahen ×
  3 auqaat × 4 mausam, 22 kirdaar × 8 harkatein, teeno depth levels, asal
  parser scenes.
- Main-process harness (Electron stub): gallery counts (22/10/24/21),
  parse checks, aur **aik asal line ki live TTS** IPC raaste se — asal
  MP3 (24,480 bytes) + measured progress event.
- Electron window is VM par nahi kholi gayi (Electron download bara hai);
  asal window owner ke PC par `npm install && npm start` se khule gi.
