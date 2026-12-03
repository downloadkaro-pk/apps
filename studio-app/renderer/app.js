'use strict';
/* STUDIO — Integrated renderer
   Gallery (gallery-data/*.json) + Script parser (engine/parser.js, IPC) +
   asal awaz (engine/tts.js, IPC) + ported scene engine (scene-engine.js).
   Export (MP4) abhi pending hai — nakli progress nahi chalta. */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

/* ================= Helpers ================= */
let toastTimer = null;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3400);
}
function setStatus(msg) { $('#statusMsg').textContent = msg; }

let dirty = true;
function markDirty() {
  dirty = true;
  $('#dirtyDot').classList.remove('off');
}

function fmtDur(sec) {
  sec = Math.max(0, Math.round(sec || 0));
  return Math.floor(sec / 60) + ':' + String(sec % 60).padStart(2, '0');
}
function fmtETA(sec) {
  sec = Math.max(0, Math.round(sec));
  const m = Math.floor(sec / 60); const s = sec % 60;
  return String(m).padStart(2, '0') + ':' + String(s).padStart(2, '0');
}

/* ================= Media Pool — asal gallery data ================= */
const poolEl = $('#mediaPool');
const itemById = new Map();
let gallery = null;

function poolItem(id, name, thumb, tag, dur, type, fields) {
  return { id, name, thumb, tag: tag || '', dur: dur || '', type, fields: fields || [] };
}

function binsFromGallery(g) {
  const bins = [];
  const chars = (g.characters && g.characters.characters) || [];
  bins.push({
    title: 'Characters', sub: '(Kirdaar)', count: String(chars.length),
    items: chars.map((c, i) => poolItem(
      'char-' + c.id,
      String(i + 1).padStart(3, '0') + '_KIRDAAR_' + c.name.replace(/\s+/g, '_'),
      'th-k', c.category === 'Horror' ? 'HORROR' : '',
      c.voice && c.voice.preset ? c.voice.preset : '',
      'Character · ' + (c.category || ''),
      [['Voice preset', (c.voice && c.voice.preset) || '—'],
       ['Engine voice', (c.voice && c.voice.voice) || '—'],
       ['Rate / Pitch', ((c.voice && c.voice.rate) || '') + ' / ' + ((c.voice && c.voice.pitch) || '')],
       ['Style', '2D Cartoon — Studio engine']]
    )),
  });
  const locs = (g.locations && g.locations.locations) || [];
  bins.push({
    title: 'Locations', sub: '(Jagahen)', count: String(locs.length),
    items: locs.map((l, i) => poolItem(
      'loc-' + l.id,
      String(i + 1).padStart(3, '0') + '_JAGAH_' + l.name.replace(/\s+/g, '_'),
      'th-j', '', 'Scene',
      'Location',
      [['Location id', l.id], ['Engine', 'Ported scene engine'], ['Zinda mahol', 'Darakht, parinde, mausam']]
    )),
  });
  const voices = (g.voices && g.voices.voices) || [];
  bins.push({
    title: 'Voices', sub: '(Awazein)', count: String(voices.length),
    items: voices.map((v, i) => poolItem(
      'voice-' + v.id + '-' + i,
      String(i + 1).padStart(3, '0') + '_AWAAZ_' + v.id,
      'th-a', (v.language || '').toUpperCase(), v.rate || '',
      'Voice · ' + (v.language || ''),
      [['Role', v.role || v.id], ['Engine voice', v.voice || '—'],
       ['Rate', v.rate || '—'], ['Pitch', v.pitch || '—'], ['Gender', v.gender || '—']]
    )),
  });
  const sounds = (g.sounds && g.sounds.sounds) || [];
  bins.push({
    title: 'Sounds', sub: '(Sound Bank)', count: String(sounds.length),
    items: sounds.map((s) => poolItem(
      'sound-' + s.id,
      s.id.toUpperCase() + '_' + (s.name || '').replace(/\s+/g, '_'),
      'th-s', (s.category || '').split('-')[0].toUpperCase(), fmtDur(s.duration_s),
      'Sound · ' + (s.category || ''),
      [['Duration', fmtDur(s.duration_s)], ['Category', s.category || '—'],
       ['File', s.file || '—'], ['Source', 'Sound Bank — own synthesis']]
    )),
  });
  return bins;
}

// Bridge na mile (masalan seedha browser mein khula) to UI murda na ho —
// chhota fallback, aur status mein saaf note.
function fallbackBins() {
  return [{
    title: 'Characters', sub: '(Kirdaar)', count: '3 (fallback)',
    items: [
      poolItem('f1', '001_KIRDAAR_Lakkadhara', 'th-k', '', 'narrator', 'Character', [['Note', 'Electron bridge nahi mila — fallback data']]),
      poolItem('f2', '002_KIRDAAR_Chudail', 'th-k', 'HORROR', 'chudail', 'Character', [['Note', 'Electron bridge nahi mila — fallback data']]),
      poolItem('f3', '003_KIRDAAR_Ladka', 'th-k', '', 'boy', 'Character', [['Note', 'Electron bridge nahi mila — fallback data']]),
    ],
  }];
}

function buildPool(bins) {
  poolEl.innerHTML = '';
  itemById.clear();
  let total = 0;
  for (const bin of bins) {
    const cap = document.createElement('div');
    cap.className = 'bin-cap';
    cap.innerHTML = `${bin.title} ${bin.sub ? `<span class="bin-sub">${bin.sub}</span>` : ''}<span class="n">${bin.count}</span>`;
    poolEl.appendChild(cap);
    for (const item of bin.items) {
      total++;
      itemById.set(item.id, item);
      const row = document.createElement('button');
      row.type = 'button';
      row.className = 'clip-row';
      row.dataset.itemId = item.id;
      row.innerHTML =
        `<span class="thumb ${item.thumb}"></span>` +
        `<span class="clip-name"></span>` +
        (item.tag ? `<span class="clip-tag">${item.tag}</span>` : '') +
        `<span class="clip-dur">${item.dur}</span>`;
      row.querySelector('.clip-name').textContent = item.name;
      row.addEventListener('click', () => selectItem(item.id));
      poolEl.appendChild(row);
    }
  }
  $('#poolCount').textContent = total + ' files';
  $('#galleryCount').textContent = 'Gallery: ' + total + ' files';
  const sounds = (gallery && gallery.sounds && gallery.sounds.sounds) || [];
  $('#soundCount').textContent = 'Sound Bank: ' + sounds.length + ' sounds';
}

function selectItem(id) {
  const item = itemById.get(id);
  if (!item) return;
  $$('.clip-row').forEach((r) => r.classList.toggle('sel', r.dataset.itemId === id));
  $('#selName').textContent = item.name;
  $('#selType').textContent = item.type;
  $('#selThumb').className = `sel-thumb thumb ${item.thumb}`;
  const fields = $('#selFields');
  fields.innerHTML = '';
  for (const [k, v] of item.fields) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    fields.append(dt, dd);
  }
  markDirty();
}

/* ================= Save (demo tasdeeq — asal save pending) ================= */
$('#saveBtn').addEventListener('click', async () => {
  const name = $('#projectName').textContent.trim();
  if (window.studio && window.studio.saveProject) {
    const res = await window.studio.saveProject(name);
    if (res && res.ok) {
      dirty = false;
      $('#dirtyDot').classList.add('off');
      toast('Saved ✓ — tasdeeq aa gayi (asal file save abhi pending)');
      setStatus('Saved just now · Demo save');
      return;
    }
  }
  dirty = false;
  $('#dirtyDot').classList.add('off');
  toast('Saved ✓ (demo)');
});

/* ================= Inspector controls ================= */
$('#langGrid').addEventListener('click', (e) => {
  const btn = e.target.closest('.lang');
  if (!btn) return;
  $$('#langGrid .lang').forEach((b) => b.classList.toggle('sel', b === btn));
  const voiceByLang = {
    Hindi: 'Madhur — Narrator', English: 'Ryan — Narrator', Spanish: 'Álvaro — Narrator',
    Arabic: 'Hamed — Narrator', Portuguese: 'Antonio — Narrator', Indonesian: 'Ardi — Narrator',
  };
  if (!selectedLine) $('#voiceName').textContent = voiceByLang[btn.textContent.trim()] || 'Madhur — Narrator';
  markDirty();
});

function bindSlider(inputId, valId, format, onChange) {
  const input = $(inputId); const val = $(valId);
  const update = () => { val.textContent = format(Number(input.value)); markDirty(); if (onChange) onChange(Number(input.value)); };
  input.addEventListener('input', update);
  update();
}
bindSlider('#volSlider', '#volVal', (v) => String(v), (v) => {
  if (currentAudio) currentAudio.volume = v / 100;
});
bindSlider('#speedSlider', '#speedVal', (v) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}%`.replace('−0%', '0%'));
bindSlider('#pitchSlider', '#pitchVal', (v) => (v > 0 ? `+${v}` : String(v)));

const fx = { rain: $('#fxRain'), fog: $('#fxFog'), scream: $('#fxScream'), music: $('#fxMusic') };
for (const el of Object.values(fx)) el.addEventListener('change', markDirty);

/* ================= Script + Scenes ================= */
const DEFAULT_SCRIPT = [
  'Scene 1: Raat ko jungle mein bhoot_bangla haveli nazar aati hai, darwaza khulna shuru hota hai aur parinde ud rahe hain. | [Voice: narrator] Aadhi raat ko us darawni haveli ka darwaza apne aap khul gaya.',
  'Scene 2: Ghar ke andar raat ko chudail seedhiyon se niche utar kar aa rahi hai. | [Voice: chudail] Kaun hai yahan? Aaj koi zinda bahar nahi jayega!',
  'Scene 3: Lakkadhara aur ladka dar kar baarish mein jungle ki taraf bhaag rahe hain. | [Voice: boy] Jaldi bhaago! Ye chudail hamare peeche aa rahi hai!',
].join('\n');

let scenes = [];               // parser scenes (engine/parser.js output)
let sceneDur = [];             // har scene ki duration (sec) — awaz aane par update
let sceneStart = [];           // har scene ka global start (sec)
let totalDur = 0;
let curScene = 0;
let sceneElapsed = 0;
let playing = false;
let selectedLine = null;       // { sceneIdx, lineIdx }
const lineAudio = new Map();   // "s<scene>l<line>" -> { url, audio, duration }
let currentAudio = null;

function lineKey(s, l) { return 's' + s + 'l' + l; }

function recomputeTimes() {
  sceneStart = [];
  let acc = 0;
  scenes.forEach((sc, i) => { sceneStart.push(acc); acc += sceneDur[i] || 3; });
  totalDur = acc;
}

function sceneLabel(i) {
  const sc = scenes[i];
  if (!sc) return 'Scene ' + (i + 1);
  const locName = (window.SceneEngine && SceneEngine.LOC_NAMES[sc.location]) || sc.location;
  return 'Scene ' + (i + 1) + ' — ' + locName;
}

function currentLine() {
  if (!selectedLine) return null;
  const sc = scenes[selectedLine.sceneIdx];
  return sc && sc.lines ? sc.lines[selectedLine.lineIdx] || null : null;
}

async function parseAndBuild() {
  const text = $('#scriptBox').value;
  if (!window.studio || !window.studio.parseScript) {
    $('#scriptStatus').innerHTML = '<b>Engine bridge nahi mila</b> — app Electron se chalegi tabhi parse hoga.';
    return;
  }
  try {
    scenes = await window.studio.parseScript(text);
  } catch (err) {
    $('#scriptStatus').innerHTML = '<b>Parse fail:</b> ' + String((err && err.message) || err);
    return;
  }
  // Purani awazein naye parse par lagu nahi — saaf karo
  for (const entry of lineAudio.values()) {
    try { entry.audio.pause(); } catch (e) {}
    URL.revokeObjectURL(entry.url);
  }
  lineAudio.clear();
  currentAudio = null;
  sceneDur = scenes.map((sc) => SceneEngine.estimateSceneDuration(sc));
  curScene = 0; sceneElapsed = 0; setPlaying(false);
  selectedLine = null;
  recomputeTimes();
  buildTimeline();
  selectScene(0, false);
  const lineCount = scenes.reduce((a, sc) => a + (sc.lines ? sc.lines.length : 0), 0);
  $('#scriptStatus').innerHTML =
    '<b>' + scenes.length + ' scenes</b>, ' + lineCount + ' awaz wali lines — kul ' + fmtDur(totalDur) +
    '. Generate dabayein to saari awazein banti hain; kisi A1 clip par click karke aik line bhi ban sakti hai.';
  setStatus('Script parse ho gaya · ' + scenes.length + ' scenes');
  markDirty();
}

$('#parseBtn').addEventListener('click', parseAndBuild);
$('#scriptBox').addEventListener('input', markDirty);

/* ================= Timeline (asal scenes se) ================= */
function buildTimeline() {
  const lanes = { V1: $('#laneV1'), A1: $('#laneA1'), A2: $('#laneA2'), T1: $('#laneT1') };
  for (const lane of Object.values(lanes)) lane.innerHTML = '';
  const ruler = $('#rulerNums');
  ruler.innerHTML = '';
  const steps = 6;
  for (let i = 0; i <= steps; i++) {
    const s = document.createElement('span');
    s.textContent = fmtDur((totalDur * i) / steps);
    ruler.appendChild(s);
  }
  $('#tcTotal').textContent = '/ ' + fmtTC(totalDur);
  if (!scenes.length || totalDur <= 0) return;

  scenes.forEach((sc, i) => {
    const left = (sceneStart[i] / totalDur) * 100;
    const width = Math.max(1.2, (sceneDur[i] / totalDur) * 100);

    const v = document.createElement('span');
    v.className = 'clip v' + (i % 3 === 1 ? ' d2' : i % 3 === 2 ? ' d3' : '');
    v.style.left = left + '%'; v.style.width = width + '%';
    v.textContent = sceneLabel(i);
    v.title = sc.cue || '';
    v.addEventListener('click', (e) => { e.stopPropagation(); selectScene(i, true); });
    lanes.V1.appendChild(v);

    (sc.lines || []).forEach((ln, li) => {
      const a = document.createElement('span');
      const got = lineAudio.get(lineKey(i, li));
      a.className = 'clip a1' + (got ? ' gen' : '');
      a.style.left = left + '%'; a.style.width = width + '%';
      a.textContent = (ln.speaker || 'narrator') + ' · S' + (i + 1);
      a.title = ln.dialogue || '';
      a.addEventListener('click', (e) => { e.stopPropagation(); selectLine(i, li); });
      lanes.A1.appendChild(a);

      const t = document.createElement('span');
      t.className = 'clip t1';
      t.style.left = left + '%'; t.style.width = width + '%';
      t.textContent = ln.dialogue || '';
      t.title = ln.dialogue || '';
      t.addEventListener('click', (e) => { e.stopPropagation(); selectLine(i, li); });
      lanes.T1.appendChild(t);
    });
    if (!sc.lines || !sc.lines.length) {
      const a = document.createElement('span');
      a.className = 'clip a1 nodlg';
      a.style.left = left + '%'; a.style.width = width + '%';
      a.textContent = '(awaz nahi)';
      lanes.A1.appendChild(a);
    }

    if (sc.soundCues && sc.soundCues.length) {
      const s2 = document.createElement('span');
      s2.className = 'clip a2';
      s2.style.left = left + '%'; s2.style.width = width + '%';
      s2.textContent = sc.soundCues.map((c) => c.name).join(' + ');
      s2.title = 'Sound cues (parser derived)';
      lanes.A2.appendChild(s2);
    }
  });
  renderPlayhead();
}

function selectScene(i, seek) {
  if (!scenes.length) return;
  curScene = Math.max(0, Math.min(scenes.length - 1, i));
  if (seek) sceneElapsed = 0;
  $('#sceneName').textContent = sceneLabel(curScene);
  $('#sceneTag').textContent = sceneLabel(curScene);
  const sc = scenes[curScene];
  if (sc && sc.lines && sc.lines.length) selectLine(curScene, 0, true);
  renderPlayhead();
}

function selectLine(si, li, quiet) {
  selectedLine = { sceneIdx: si, lineIdx: li };
  const ln = currentLine();
  $('#genLineBtn').disabled = !ln;
  if (!ln) return;
  $$('#laneA1 .clip, #laneT1 .clip').forEach((c) => c.classList.remove('sel'));
  const got = lineAudio.get(lineKey(si, li));
  $('#selName').textContent = 'Line — Scene ' + (si + 1) + ' · ' + (ln.speaker || 'narrator');
  $('#selType').textContent = 'Voice line · ' + (got ? 'Awaz tayyar ✓' : 'Awaz pending');
  $('#selThumb').className = 'sel-thumb thumb th-a';
  const fields = $('#selFields');
  fields.innerHTML = '';
  const rows = [
    ['Speaker', ln.speaker || 'narrator'],
    ['Engine voice', (ln.voice && ln.voice.name) || '—'],
    ['Rate / Pitch', ((ln.voice && ln.voice.rate) || '') + ' / ' + ((ln.voice && ln.voice.pitch) || '')],
    ['Dialogue', (ln.dialogue || '').slice(0, 60)],
    ['Status', got ? 'Generated — play par sunegi' : 'Generate dabayein'],
  ];
  for (const [k, v] of rows) {
    const dt = document.createElement('dt'); dt.textContent = k;
    const dd = document.createElement('dd'); dd.textContent = v;
    fields.append(dt, dd);
  }
  $('#voiceName').textContent = ((ln.voice && ln.voice.name) || '').includes('Swara') ? 'Swara — ' + ln.speaker : 'Madhur — ' + ln.speaker;
  if (!quiet) markDirty();
}

/* ================= Transport + Playback ================= */
function fmtTC(sec) {
  sec = Math.max(0, Math.min(totalDur || 0, sec || 0));
  const f = Math.floor((sec % 1) * 24);
  const s = Math.floor(sec) % 60;
  const m = Math.floor(sec / 60) % 60;
  const h = Math.floor(sec / 3600);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(h)}:${p(m)}:${p(s)}:${p(f)}`;
}

const playhead = $('#playhead');
function globalTime() { return (sceneStart[curScene] || 0) + sceneElapsed; }

function renderPlayhead() {
  const frac = totalDur > 0 ? globalTime() / totalDur : 0;
  playhead.style.left = `calc(88px + (100% - 88px) * ${frac})`;
  const tc = fmtTC(globalTime());
  $('#tcNow').textContent = tc;
  $('#tcOverlay').textContent = tc;
}

function setPlaying(on) {
  playing = on;
  $('#playIcon').style.display = on ? 'none' : '';
  $('#pauseIcon').style.display = on ? '' : 'none';
  if (!on) stopCurrentAudio();
}

function stopCurrentAudio() {
  if (currentAudio) { try { currentAudio.pause(); } catch (e) {} currentAudio = null; }
}

function startSceneAudio() {
  stopCurrentAudio();
  const sc = scenes[curScene];
  if (!sc || !sc.lines || !sc.lines.length) return;
  const got = lineAudio.get(lineKey(curScene, 0));
  if (!got) return;
  got.audio.currentTime = Math.min(sceneElapsed, Math.max(0, (got.duration || 1) - 0.05));
  got.audio.volume = Number($('#volSlider').value) / 100;
  currentAudio = got.audio;
  got.audio.play().catch(() => {});
}

$('#playBtn').addEventListener('click', () => {
  if (!scenes.length) { toast('Pehle script parse karein'); return; }
  const willPlay = !playing;
  setPlaying(willPlay);
  if (willPlay) startSceneAudio();
});
$('#prevBtn').addEventListener('click', () => { stopCurrentAudio(); curScene = 0; sceneElapsed = 0; selectScene(0, true); if (playing) startSceneAudio(); });
$('#nextBtn').addEventListener('click', () => { stopCurrentAudio(); if (scenes.length) { curScene = scenes.length - 1; sceneElapsed = Math.max(0, sceneDur[curScene] - 0.01); } setPlaying(false); renderPlayhead(); });

$$('.tl-lane[data-track]').forEach((lane) => {
  lane.addEventListener('click', (e) => {
    if (!scenes.length || totalDur <= 0) return;
    const rect = lane.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    seekTo(frac * totalDur);
  });
});

function seekTo(t) {
  stopCurrentAudio();
  let idx = scenes.length - 1;
  for (let i = 0; i < scenes.length; i++) {
    if (t < sceneStart[i] + sceneDur[i]) { idx = i; break; }
  }
  curScene = idx;
  sceneElapsed = Math.max(0, t - (sceneStart[idx] || 0));
  $('#sceneName').textContent = sceneLabel(curScene);
  $('#sceneTag').textContent = sceneLabel(curScene);
  if (playing) startSceneAudio();
  renderPlayhead();
}

/* ================= Preview render loop (ported scene engine) ================= */
const canvas = $('#sceneCanvas');
const ctx2d = canvas.getContext('2d');

function drawFxOverlays(t) {
  const W = canvas.width, H = canvas.height;
  if (fx.fog.checked) {
    ctx2d.fillStyle = 'rgba(207,217,232,0.055)';
    ctx2d.fillRect(0, H * 0.62 + Math.sin(t * 0.4) * 3, W, 18);
    ctx2d.fillRect(0, H * 0.72, W, 24);
  }
  if (fx.rain.checked) {
    ctx2d.strokeStyle = 'rgba(180,200,230,0.30)'; ctx2d.lineWidth = 1;
    ctx2d.beginPath();
    for (let i = 0; i < 46; i++) {
      const x = (i * 53.7) % W;
      const y = (i * 97.3 + t * 340) % (H + 16) - 8;
      ctx2d.moveTo(x, y); ctx2d.lineTo(x - 2, y + 9);
    }
    ctx2d.stroke();
  }
}

let lastTs = null;
function loop(ts) {
  if (lastTs == null) lastTs = ts;
  const dt = Math.min(0.05, (ts - lastTs) / 1000);
  lastTs = ts;
  const tSec = ts / 1000;

  if (playing && scenes.length) {
    sceneElapsed += dt;
    if (sceneElapsed >= (sceneDur[curScene] || 3)) {
      sceneElapsed = 0;
      if (curScene < scenes.length - 1) {
        curScene++;
        $('#sceneName').textContent = sceneLabel(curScene);
        $('#sceneTag').textContent = sceneLabel(curScene);
        startSceneAudio();
      } else {
        setPlaying(false);
        sceneElapsed = Math.max(0, (sceneDur[curScene] || 3) - 0.01);
      }
    }
    renderPlayhead();
  }

  const sc = scenes[curScene];
  if (sc && window.SceneEngine) {
    const dur = sceneDur[curScene] || 3;
    const line = sc.lines && sc.lines[0];
    const speaking = currentAudio ? (!currentAudio.paused && !currentAudio.ended) : playing;
    SceneEngine.renderScene(ctx2d, sc, tSec, Math.min(1, sceneElapsed / dur), {
      speaking,
      captionText: line ? line.dialogue : (sc.cue || ''),
      showCaption: true,
    });
    drawFxOverlays(tSec);
  }
  requestAnimationFrame(loop);
}

/* ================= Awaz banana — asal progress ================= */
let voiceRun = null; // { cancelled }

function openProgressVoices(title, total) {
  $('#pgTitle').textContent = title;
  $('#pgSubtitle').textContent = 'Awazein ban rahi hain… (asal kaam — jitni lines, utna waqt)';
  $('#pgClose').hidden = true;
  $('#pgCancel').hidden = false;
  $('#progressOverlay').hidden = false;
  $('#enginePill').classList.add('busy');
  $('#enginePill').lastChild.textContent = 'Engine: Working';
  const stepsEl = $('#pgSteps');
  stepsEl.innerHTML = '';
  const stages = [
    { label: 'Script check', sub: 'Parse ho gaya' },
    { label: 'Voices', sub: '0 / ' + total + ' lines' },
    { label: 'Timeline update', sub: 'Awaz ki duration se' },
  ];
  for (const st of stages) {
    const li = document.createElement('li');
    li.innerHTML = `<span class="st-ic">✓</span><span>${st.label}</span><span class="st-sub">${st.sub}</span>`;
    stepsEl.appendChild(li);
  }
  $('#pgPct').textContent = '0';
  $('#pgBarFill').style.width = '0%';
  $('#pgStage').textContent = 'Stage: Tayyari';
  $('#pgEta').textContent = 'Time left: —';
  return [...stepsEl.children];
}

function closeProgress() {
  $('#progressOverlay').hidden = true;
  $('#enginePill').classList.remove('busy');
  $('#enginePill').lastChild.textContent = 'Engine: Running';
}

function applyVoiceResult(si, li, result) {
  const key = lineKey(si, li);
  const old = lineAudio.get(key);
  if (old) { try { old.audio.pause(); } catch (e) {} URL.revokeObjectURL(old.url); lineAudio.delete(key); }
  if (!result || !result.ok) return false;
  const bin = atob(result.base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const url = URL.createObjectURL(new Blob([bytes], { type: 'audio/mpeg' }));
  const audio = new Audio(url);
  audio.preload = 'auto';
  const entry = { url, audio, duration: 0 };
  lineAudio.set(key, entry);
  audio.addEventListener('loadedmetadata', () => {
    if (isFinite(audio.duration) && audio.duration > 0) {
      entry.duration = audio.duration;
      // Website wala usool: scene ki muddat = awaz + 0.9s saans
      sceneDur[si] = Math.max(SceneEngine.estimateSceneDuration(scenes[si]), audio.duration + 0.9);
      recomputeTimes();
      buildTimeline();
    }
  });
  return true;
}

async function generateVoices(targets) {
  // targets: [{ sceneIdx, lineIdx, dialogue, voice, label }]
  if (!window.studio || !window.studio.generateVoices) {
    toast('Engine bridge nahi mila — Electron se chalegi tabhi awaz banegi');
    return;
  }
  if (!targets.length) { toast('Koi awaz wali line nahi mili'); return; }
  const stepLis = openProgressVoices('Generating Voices', targets.length);
  const run = { cancelled: false };
  voiceRun = run;
  const startedAt = performance.now();

  const off = window.studio.onVoiceProgress((p) => {
    if (run.cancelled) return;
    const pct = Math.floor((p.done / p.total) * 100);
    $('#pgPct').textContent = String(pct);
    $('#pgBarFill').style.width = pct + '%';
    $('#pgStage').textContent = 'Stage: Voices — ' + p.label + ' (' + p.done + '/' + p.total + ')';
    $('#pgEta').textContent = 'Time left: ~' + fmtETA(p.etaMs / 1000);
    stepLis[0].classList.add('done');
    stepLis[1].classList.add('doing');
    stepLis[1].querySelector('.st-sub').textContent = p.done + ' / ' + p.total + ' lines';
  });

  let outcome = null;
  try {
    outcome = await window.studio.generateVoices(targets.map((t) => ({
      dialogue: t.dialogue, voice: t.voice, label: t.label,
    })));
  } catch (err) {
    outcome = { error: String((err && err.message) || err), results: [] };
  }
  off();
  voiceRun = null;

  let okCount = 0, failCount = 0;
  (outcome.results || []).forEach((res, i) => {
    const t = targets[i];
    if (!t) return;
    if (applyVoiceResult(t.sceneIdx, t.lineIdx, res)) okCount++;
    else failCount++;
  });
  buildTimeline();
  if (selectedLine) selectLine(selectedLine.sceneIdx, selectedLine.lineIdx, true);

  const elapsed = ((performance.now() - startedAt) / 1000).toFixed(1);
  stepLis[0].classList.add('done');
  stepLis[1].classList.remove('doing'); stepLis[1].classList.add('done');
  stepLis[2].classList.add('done');
  $('#pgPct').textContent = '100';
  $('#pgBarFill').style.width = '100%';
  $('#pgEta').textContent = 'Time left: 00:00';
  if (outcome.error) {
    $('#pgStage').textContent = 'Stage: Masla — ' + outcome.error;
    $('#pgSubtitle').textContent = 'Awaz banane mein masla aaya';
  } else if (outcome.cancelled) {
    $('#pgStage').textContent = 'Stage: Cancel — ' + okCount + ' lines ban gayin';
    $('#pgSubtitle').textContent = 'Cancel ho gaya — bani hui awazein mehfooz hain';
  } else {
    $('#pgStage').textContent = 'Stage: Mukammal ✓';
    $('#pgSubtitle').textContent = okCount + ' awazein tayyar (' + elapsed + 's)' + (failCount ? ' · ' + failCount + ' fail' : '');
  }
  $('#pgCancel').hidden = true;
  $('#pgClose').hidden = false;
  setStatus('Awazein: ' + okCount + ' tayyar' + (failCount ? ', ' + failCount + ' fail' : ''));
  toast(okCount ? 'Awazein tayyar ✓ — Play dabayein, sunai dengi' : 'Koi awaz nahi bani — net/awaz ka masla ho sakta hai');
}

$('#generateBtn').addEventListener('click', () => {
  if (!scenes.length) { toast('Pehle script parse karein'); return; }
  const targets = [];
  scenes.forEach((sc, si) => (sc.lines || []).forEach((ln, li) => {
    targets.push({ sceneIdx: si, lineIdx: li, dialogue: ln.dialogue, voice: ln.voice, label: 'Scene ' + (si + 1) + ' — ' + ln.speaker });
  }));
  generateVoices(targets);
});

$('#genLineBtn').addEventListener('click', () => {
  const ln = currentLine();
  if (!ln || !selectedLine) { toast('Pehle A1/T1 track se koi line chunein'); return; }
  generateVoices([{ sceneIdx: selectedLine.sceneIdx, lineIdx: selectedLine.lineIdx, dialogue: ln.dialogue, voice: ln.voice, label: 'Scene ' + (selectedLine.sceneIdx + 1) + ' — ' + ln.speaker }]);
});

$('#pgCancel').addEventListener('click', () => {
  if (voiceRun) {
    voiceRun.cancelled = true;
    if (window.studio && window.studio.cancelVoices) window.studio.cancelVoices();
    $('#pgStage').textContent = 'Stage: Rok rahe hain… maujooda line ke baad rukega';
  } else {
    closeProgress();
  }
});
$('#pgClose').addEventListener('click', closeProgress);

/* ================= Export — abhi pending (nakli progress nahi) ================= */
$('#exportBtn').addEventListener('click', () => {
  toast('Export (MP4) abhi pending hai — ye agla step hai');
  setStatus('Export pending · Scenes + awaz tayyar hai, MP4 jodna baqi hai');
});

/* ================= Init ================= */
(async function init() {
  $('#scriptBox').value = DEFAULT_SCRIPT;
  if (window.studio && window.studio.getGallery) {
    try {
      gallery = await window.studio.getGallery();
      buildPool(binsFromGallery(gallery));
    } catch (e) {
      buildPool(fallbackBins());
    }
  } else {
    buildPool(fallbackBins());
    setStatus('Electron bridge nahi mila — fallback data');
  }
  const firstRow = poolEl.querySelector('.clip-row');
  if (firstRow) selectItem(firstRow.dataset.itemId);
  dirty = true;
  $('#tlProjName').textContent = 'Episode — Sequence 01';
  await parseAndBuild();
  setStatus('Tayyar · Gallery + parser + scene engine live');
  requestAnimationFrame(loop);
})();
