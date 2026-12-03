# STUDIO — 3D Animation Studio (Sample / Front-Screen Demo)

Ye **File 59 (Studio System — Poora Naksha)** ke mutabiq banaya gaya pehla working sample hai.
Electron + Node par hai — wohi design jo naksha mein dikhaya gaya tha: oopar wali patti (STUDIO,
project, Engine status, Save / Generate / Export), left **Media Pool** (number wale kirdaar,
jagahen, awazein, sounds), beech mein **Preview**, right **Inspector**, aur neeche 4-track
**Timeline** (V1 Video · A1 Voice · A2 Sounds · T1 Captions).

## Windows par chalana

1. **Node.js** install karein (agar pehle se nahi hai): https://nodejs.org — LTS version.
2. Is folder ko PC par rakhein, phir is folder ke andar **Command Prompt / PowerShell** kholein.
3. Pehli dafa sirf aik command:
   ```
   npm install
   ```
   (ye Electron download kare ga — net chahiye, thora waqt lag sakta hai.)
4. Phir jab bhi chalana ho:
   ```
   npm start
   ```
   Studio ki window khul jayegi.

Syntax check (bina window khole): `npm run check`

## Sample mein kya KAAM karta hai (asli interactive)

- **Media Pool** ki har item par click karein → item select hoti hai aur **Inspector** mein us ki
  tafseel (type, poses, awaz, duration waghera) nazar ati hai.
- **Play button** → timeline ka **playhead** chalta hai, timecode badalta hai, preview scene mein
  kashti hilti hai, chaand ki chamak aur (agar on ho) barish chalti hai.
- **Timeline** ki kisi bhi track par click → playhead wahan chala jata hai (seek).
  V1 ke scene clip par click → Inspector ka Scene aur preview ka scene label badal jata hai.
- **Language chips**, **Volume / Speed / Pitch sliders**, **Effects toggles** (Rain / Fog /
  Scream / Music) — sab click/change hote hain; Rain aur Fog preview mein asal asar dikhate hain.
- **Save** → project "saved" ho jata hai (gold dot ghayb) — lekin ye **demo save** hai.
- **Generate / Export** → **Live Progress** wali screen khulti hai: bara **%**, progress bar,
  stage (English + Roman Urdu), aur **Time left (ETA)** jo progress ke sath update hota hai —
  naksha ki lazmi feature ka demo. Cancel bhi hota hai.

## Kya abhi DEMO hai (asal nahi)

- **Koi asal video nahi banti.** Generate/Export sirf progress ka demo hai — koi MP4 file nahi banti.
- **Save asal file mein nahi hota** — sirf tasdeeq ati hai.
- Gallery ke number (1,240 files, 24 kirdaar waghera) **sample data** hain.
- Preview scene aik **canvas par bani demo tasveer** hai (raat, darya, kashti) — asal scenes nahi.
- Awazein (Madhur/Swara/Ryan) sirf naam hain — TTS abhi nahi jura.
- Built-in Browser, Live Chatbot, asal Engine, upload/schedule — ye sab **full version** ke
  phases mein ayenge, naksha ke mutabiq.

## Files

| File | Kaam |
|---|---|
| `package.json` | App ki pehchan + `npm start` |
| `main.js` | Electron main process — window banata hai |
| `preload.js` | Renderer ke liye mehfooz bridge (Save ki tasdeeq) |
| `renderer/index.html` | Poori editor screen ka dhacha |
| `renderer/styles.css` | Design (naksha File 59 wala rang/roop) |
| `renderer/app.js` | Demo data, interactions, canvas scene, Live Progress |
