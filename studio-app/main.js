// Studio — main process (Electron)
// Window + ENGINE bridge: renderer ko gallery data, script parser aur
// asal TTS (engine/tts.js) IPC ke zariye milta hai. Awaz ki files
// userData/voice-cache mein rehti hain (tts.js apna cache bhi rakhta hai).

const { app, BrowserWindow, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');

const parser = require('./engine/parser');
const tts = require('./engine/tts');

const GALLERY_DIR = path.join(__dirname, 'gallery-data');

function readGalleryFile(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(GALLERY_DIR, name), 'utf8'));
  } catch (e) {
    return null;
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 640,
    backgroundColor: '#0a0c11',
    title: 'STUDIO — 3D Animation Studio',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
  return win;
}

app.whenReady().then(() => {
  createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

// Demo save tasdeeq (asal project save abhi pending hai — INTEGRATION.md dekhein)
ipcMain.handle('studio:save-project', async (_event, projectName) => {
  return { ok: true, demo: true, project: projectName || 'Untitled', savedAt: new Date().toISOString() };
});

// Gallery: chaaron JSON files aik saath
ipcMain.handle('studio:get-gallery', async () => {
  return {
    characters: readGalleryFile('characters.json'),
    locations: readGalleryFile('locations.json'),
    voices: readGalleryFile('voices.json'),
    sounds: readGalleryFile('sounds.json'),
  };
});

// Script parse: engine/parser.js ka parseScript
ipcMain.handle('studio:parse-script', async (_event, text) => {
  return parser.parseScript(String(text || ''));
});

// ---------------------------------------------------------------------------
// Awaz banana (TTS) — aik aik line, asal progress events ke saath.
// Progress: { done, total, label, elapsedMs, etaMs } — ETA pichli lines ki
// asal raftaar (measured pace) se banta hai, andaza nahi lagaya jata.
// Cancel: 'studio:cancel-voices' flag set karta hai; maujooda line ke baad
// ruk jata hai aur jitni lines ban gayin wohi wapas jati hain.
// ---------------------------------------------------------------------------
let voiceJob = null; // { cancelled: bool }

ipcMain.on('studio:cancel-voices', () => {
  if (voiceJob) voiceJob.cancelled = true;
});

ipcMain.handle('studio:generate-voices', async (event, lines) => {
  const list = Array.isArray(lines) ? lines : [];
  const outDir = path.join(app.getPath('userData'), 'voice-cache');
  const job = { cancelled: false };
  voiceJob = job;
  const startedAt = Date.now();
  const results = [];

  for (let i = 0; i < list.length; i++) {
    if (job.cancelled) break;
    const line = list[i] || {};
    const label = line.label || ('Line ' + (i + 1));
    let result;
    try {
      const filePath = await tts.synthesizeLine(
        { dialogue: line.dialogue, voice: line.voice || {} },
        { outDir }
      );
      const buf = fs.readFileSync(filePath);
      result = { ok: true, index: i, base64: buf.toString('base64'), filePath };
    } catch (err) {
      result = { ok: false, index: i, error: String((err && err.message) || err) };
    }
    results.push(result);
    const done = results.length;
    const elapsedMs = Date.now() - startedAt;
    const avgMs = done > 0 ? elapsedMs / done : 0;
    const etaMs = Math.round(avgMs * (list.length - done));
    if (!event.sender.isDestroyed()) {
      event.sender.send('studio:voice-progress', {
        done, total: list.length, label, elapsedMs, etaMs, lastOk: result.ok,
      });
    }
  }

  if (voiceJob === job) voiceJob = null;
  return { cancelled: job.cancelled, results, total: list.length };
});
