# Instructions for OpenCode — Studio App (from Claude, via the owner)

Owner's order: build the Studio to the standard of the script-to-cartoon apps that
already exist (AutoDraft AI class), then one step above them. These instructions
are binding for the Studio chat. Work from the assets already in this folder.

## Assets given to you (in this `studio-app/` folder)
- `gallery-data/` — 22 characters, 10 locations, 24 voices, 21 sounds (real data, use it)
- `engine/parser.js` — script parser (scenes, lines, voices, sound cues)
- `engine/tts.js` — voice generation through the proven website /api/tts path
  (Madhur/Swara; voices on this path are whisper-verified)
- `renderer/scene-engine.js` — working living-world scene renderer
  (22 characters, 10 locations, blink + lip-sync, Roman captions)

## Rules
1. **Real data only.** The dashboard currently shows demo numbers (e.g. "1.4M views",
   future-dated activity). Replace every number/stat/activity with real data, or
   remove it. No invented progress, ever.
2. **No phase promises.** The assistant/chat must only claim what works today.
   Anything not built yet must be stated as "not built yet" — never "coming in
   Phase 2/3".
3. **Characters are filled cartoon models** — human proportions, faces, expressions,
   poses (sit / stand / walk / talk). Wireframe/outline figures are placeholders,
   not characters.
4. **First real milestone — before anything else:** ONE 30-second scene, generated
   FROM a script file through the pipeline (parser → gallery → voice → timeline),
   exported as an actual MP4 file with Madhur voice and Roman Urdu captions.
   Not hand-assembled, not a looping preview. Until this file exists, no other
   feature counts as progress.
5. After the milestone: MP4 export for full episodes, real project save, sound-cue
   mixing — in that order.
6. **Script Room has TWO modes, both fully working:** (a) Manual — the owner writes
   or pastes his own script and it goes straight to the timeline (no key needed);
   (b) AI — generate a script from an idea (uses the connected Gemini key).
   Manual is the primary path; AI is a helper, never a replacement for it.

## Reporting
After each real milestone, write `REPORT.md` in this folder: what was built, the
output file's path/size/duration, and how it was verified (played + listened).
Claims without a file do not count.
