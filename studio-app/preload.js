// Studio — preload bridge
// Renderer ko sirf mehfooz, mehdood API deta hai (contextIsolation on hai).
// Engine (parser + TTS) main process mein chalta hai; yahan sirf IPC hai.

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('studio', {
  appVersion: '0.2.0-integrated',
  platform: process.platform,
  saveProject: (projectName) => ipcRenderer.invoke('studio:save-project', projectName),
  // Gallery data (characters/locations/voices/sounds JSON)
  getGallery: () => ipcRenderer.invoke('studio:get-gallery'),
  // Script -> scenes (engine/parser.js)
  parseScript: (text) => ipcRenderer.invoke('studio:parse-script', text),
  // Saari lines ki awaz banana — progress 'studio:voice-progress' events se
  generateVoices: (lines) => ipcRenderer.invoke('studio:generate-voices', lines),
  cancelVoices: () => ipcRenderer.send('studio:cancel-voices'),
  onVoiceProgress: (cb) => {
    const listener = (_event, data) => { try { cb(data); } catch (e) { /* renderer ki ghalti main ko na giraye */ } };
    ipcRenderer.on('studio:voice-progress', listener);
    return () => ipcRenderer.removeListener('studio:voice-progress', listener);
  },
});
