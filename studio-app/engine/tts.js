'use strict';
/*
 * tts.js — 3D Animation Studio ENGINE: voice (TTS) client.
 *
 * Given { text, voice, rate, pitch } it returns the path of an MP3 file with
 * the spoken line, produced by the SAME edge-tts path the owner's website
 * uses: the /api/tts endpoint of the 3D Animation Studio site
 * (studio3d-site/_worker.js), which synthesises with Microsoft Edge TTS
 * (hi-IN-MadhurNeural / hi-IN-SwaraNeural) server-side. The desktop app
 * calls that endpoint over HTTPS — the exact contract the website's own
 * player uses (GET /api/tts?text=&voice=&rate=&pitch= -> audio/mpeg).
 *
 * WHY NOT edge-tts DIRECTLY FROM NODE (yet): the Edge endpoint now rejects
 * the old v1 Sec-MS-GEC token; the worker carries a byte-exact v2
 * (custom SHA-256 + CS64) port plus a WebSocket client with custom headers,
 * which Node's built-in WebSocket cannot send (it would need the `ws`
 * package + a port of the worker's GEC code). That is planned as an offline
 * upgrade; until then the /api/tts route IS the proven path. Note the
 * worker's binary-frame fix (`buf.subarray(2 + hlen)` — never +2) lives
 * server-side in _worker.js and is untouched by this client.
 *
 * TRANSLITERATION (proven production rule): dialogue fed to the TTS in
 * Roman script comes out with an English accent and wrong pronunciation;
 * the same line in Devanagari is spoken correctly. Captions stay Roman —
 * ONLY the TTS feed is transliterated. The owner's own scripts are already
 * written in Devanagari, in which case transliteration is a no-op.
 * The step is a single explicit function (transliterateRomanToDevanagari),
 * exported on its own and replaceable via options.transliterate.
 *
 * LIVE STATUS (honest): the /api/tts call path is live-tested from this
 * machine (see README.md). The transliterator is a heuristic (dictionary +
 * phonetic fallback) — unit-verified on common words, NOT a linguistic
 * guarantee; unusual words may come out approximate.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// ---------------------------------------------------------------------------
// Contract constants — mirror studio3d-site/_worker.js validation exactly.
// ---------------------------------------------------------------------------
const DEFAULT_API_BASE = 'https://3d-animation-studio.pages.dev';
const ALLOWED_VOICES = new Set(['hi-IN-MadhurNeural', 'hi-IN-SwaraNeural']);
const MAX_TEXT_LEN = 800; // worker rejects longer text with HTTP 400
const RATE_RE = /^[+-]?\d+%$/;
const PITCH_RE = /^[+-]?\d+Hz$/;

// ===========================================================================
// STEP 1 — Roman Urdu/Hindi -> Devanagari transliteration (replaceable)
// ===========================================================================

// Word dictionary: the common narration/dialogue vocabulary of the owner's
// scripts. Exact spellings beat the phonetic fallback, so frequent words
// (and irregular ones like 'ladka' -> लड़का) live here.
const WORD_DICT = {
  hai: 'है', hain: 'हैं', tha: 'था', thi: 'थी', the: 'थे', ho: 'हो', hun: 'हूँ',
  ek: 'एक', do: 'दो', teen: 'तीन', chaar: 'चार', paanch: 'पाँच',
  aur: 'और', ya: 'या', bhi: 'भी', hi: 'ही', to: 'तो', na: 'ना',
  mein: 'में', mai: 'मैं', main: 'मैं', ne: 'ने', se: 'से', ka: 'का', ki: 'की',
  ke: 'के', ko: 'को', par: 'पर', pe: 'पे', tak: 'तक', baad: 'बाद', pehle: 'पहले',
  ye: 'यह', yeh: 'यह', woh: 'वह', wo: 'वह', is: 'इस', us: 'उस', in: 'इन', un: 'उन',
  kya: 'क्या', kyun: 'क्यों', kyunki: 'क्योंकि', kab: 'कब', kahan: 'कहाँ',
  yahan: 'यहाँ', wahan: 'वहाँ', kaun: 'कौन', koi: 'कोई', kuch: 'कुछ', sab: 'सब',
  nahi: 'नहीं', nahin: 'नहीं', mat: 'मत', kabhi: 'कभी', abhi: 'अभी', ab: 'अब',
  jab: 'जब', tab: 'तब', phir: 'फिर', aaj: 'आज', kal: 'कल', roz: 'रोज़',
  bahut: 'बहुत', bohat: 'बहुत', accha: 'अच्छा', acha: 'अच्छा', theek: 'ठीक',
  gaya: 'गया', gayi: 'गई', gaye: 'गए', aaya: 'आया', aayi: 'आई', aaye: 'आए',
  raha: 'रहा', rahi: 'रही', rahe: 'रहे', hua: 'हुआ', hui: 'हुई', hue: 'हुए',
  kar: 'कर', karo: 'करो', karke: 'करके', diya: 'दिया', liya: 'लिया',
  dekho: 'देखो', dekha: 'देखा', suno: 'सुनो', suna: 'सुना', bolo: 'बोलो',
  chalo: 'चलो', chala: 'चला', chali: 'चली', ruk: 'रुक', ruko: 'रुको',
  bhaag: 'भाग', bhaago: 'भागो', jaldi: 'जल्दी', aao: 'आओ', jao: 'जाओ',
  andar: 'अंदर', bahar: 'बाहर', upar: 'ऊपर', neeche: 'नीचे', neechay: 'नीचे',
  saamne: 'सामने', peeche: 'पीछे', aage: 'आगे', paas: 'पास', door: 'दूर',
  ghar: 'घर', gaon: 'गाँव', shehar: 'शहर', jungle: 'जंगल', haveli: 'हवेली',
  darwaza: 'दरवाज़ा', darwaze: 'दरवाज़े', kamra: 'कमरा', kamre: 'कमरे',
  raat: 'रात', din: 'दिन', subah: 'सुबह', shaam: 'शाम', dopahar: 'दोपहर',
  baarish: 'बारिश', barish: 'बारिश', hawa: 'हवा', paani: 'पानी', pani: 'पानी',
  nadi: 'नदी', darya: 'दरिया', darakht: 'दरख़्त', patte: 'पत्ते',
  ladka: 'लड़का', ladke: 'लड़के', ladki: 'लड़की', ladkiyan: 'लड़कियाँ',
  buzurg: 'बुज़ुर्ग', baba: 'बाबा', maa: 'माँ', ammi: 'अम्मी', bhai: 'भाई',
  badshah: 'बादशाह', raja: 'राजा', sipahi: 'सिपाही', kisan: 'किसान',
  lakkadhara: 'लकड़हारा', chudail: 'चुड़ैल', bhoot: 'भूत', kankal: 'कंकाल',
  sher: 'शेर', hiran: 'हिरण', parinde: 'परिंदे', parinda: 'परिंदा',
  chamgadar: 'चमगादड़', kutta: 'कुत्ता', ghoda: 'घोड़ा', bakri: 'बकरी',
  waqt: 'वक़्त', kahani: 'कहानी', awaaz: 'आवाज़', awaz: 'आवाज़',
  khul: 'खुल', khula: 'खुला', band: 'बंद', khada: 'खड़ा', khadi: 'खड़ी',
  dekh: 'देख', chand: 'चाँद', taare: 'तारे',
  andhera: 'अंधेरा', roshni: 'रोशनी', dar: 'डर', khauf: 'ख़ौफ़',
  zinda: 'ज़िंदा', bahir: 'बाहर', nikla: 'निकला', nikli: 'निकली',
  dost: 'दोस्त', dushman: 'दुश्मन', khazana: 'ख़ज़ाना', shraap: 'श्राप',
  aatma: 'आत्मा', taala: 'ताला', chaabi: 'चाबी', ghanti: 'घंटी',
  seedhi: 'सीढ़ी', seedhiyan: 'सीढ़ियाँ', kulhari: 'कुल्हाड़ी', lakdiyan: 'लकड़ियाँ',
  safar: 'सफ़र', manzil: 'मंज़िल', rasta: 'रास्ता', raasta: 'रास्ता',
  khubsurat: 'ख़ूबसूरत', purana: 'पुराना', purani: 'पुरानी', naya: 'नया', nayi: 'नई',
  bada: 'बड़ा', badi: 'बड़ी', chhota: 'छोटा', chhoti: 'छोटी',
  tez: 'तेज़', dheere: 'धीरे', achanak: 'अचानक', aahista: 'आहिस्ता',
  sach: 'सच', jhooth: 'झूठ', khabar: 'ख़बर', intezaar: 'इंतज़ार',
  shukriya: 'शुक्रिया', dhanyavaad: 'धन्यवाद', alvida: 'अलविदा',
  beta: 'बेटा', beti: 'बेटी', bacha: 'बच्चा', bachay: 'बच्चे', bachon: 'बच्चों',
  mela: 'मेला', mele: 'मेले', purane: 'पुराने', naye: 'नए',
  bangla: 'बंगला', wala: 'वाला', wali: 'वाली', wale: 'वाले',
  kaisa: 'कैसा', kaisi: 'कैसी', aisa: 'ऐसा', aisi: 'ऐसी', jaisa: 'जैसा',
  mera: 'मेरा', meri: 'मेरी', tera: 'तेरा', uska: 'उसका', iska: 'इसका',
  apna: 'अपना', apni: 'अपनी', hum: 'हम', tum: 'तुम', aap: 'आप',
  lekin: 'लेकिन', magar: 'मगर', agar: 'अगर', shayad: 'शायद', zaroor: 'ज़रूर',
  sirf: 'सिर्फ़', saath: 'साथ', liye: 'लिए', bina: 'बिना', baare: 'बारे',
  karna: 'करना', hona: 'होना', rehna: 'रहना', milna: 'मिलना',
};

// Phonetic fallback tables (greedy longest-match). Deliberately simple:
// consonant + following vowel sign; a consonant before another consonant
// takes a halant; a word-final consonant is written bare (Hindi schwa
// deletion). 'n'/'m' before a stop consonant becomes anusvara (ं), which
// is the standard Hindi spelling (जंगल, अंदर, लंबा).
const CONS_GRAPHEMES = {
  chh: 'छ', kh: 'ख', gh: 'घ', ch: 'च', jh: 'झ', th: 'थ', dh: 'ध',
  ph: 'फ', bh: 'भ', sh: 'श',
  k: 'क', g: 'ग', j: 'ज', t: 'त', d: 'द', n: 'न', p: 'प', b: 'ब', m: 'म',
  y: 'य', r: 'र', l: 'ल', v: 'व', w: 'व', s: 'स', h: 'ह',
  z: 'ज़', f: 'फ़', q: 'क़', c: 'क', x: 'क्स',
};
const VOWEL_GRAPHEMES = {
  aa: ['आ', 'ा'], ee: ['ई', 'ी'], ii: ['ई', 'ी'], oo: ['ऊ', 'ू'], uu: ['ऊ', 'ू'],
  ai: ['ऐ', 'ै'], au: ['औ', 'ौ'], ae: ['ऐ', 'ै'],
  a: ['अ', ''], i: ['इ', 'ि'], u: ['उ', 'ु'], e: ['ए', 'े'], o: ['ओ', 'ो'],
};
const CONS_KEYS = Object.keys(CONS_GRAPHEMES).sort((x, y) => y.length - x.length);
const VOWEL_KEYS = Object.keys(VOWEL_GRAPHEMES).sort((x, y) => y.length - x.length);
const STOP_CONSONANTS = new Set(['k', 'g', 'kh', 'gh', 'ch', 'chh', 'jh', 't', 'd', 'th', 'dh', 'p', 'b', 'ph', 'bh']);

function matchAt(word, pos, keys) {
  for (const key of keys) {
    if (word.startsWith(key, pos)) return key;
  }
  return null;
}

/** Phonetic fallback for a single lowercase ASCII word. */
function transliterateWordPhonetic(word) {
  let out = '';
  let pending = null; // { dev, roman } consonant waiting for its vowel
  const flushPending = (withHalant) => {
    if (!pending) return;
    out += pending.dev + (withHalant ? '्' : '');
    pending = null;
  };
  let pos = 0;
  while (pos < word.length) {
    const rest = word.slice(pos);
    const ck = matchAt(rest, 0, CONS_KEYS);
    if (ck) {
      if (pending && (pending.roman === 'n' || pending.roman === 'm') && STOP_CONSONANTS.has(ck)) {
        out += 'ं'; // nasal assimilation: n/m + stop -> anusvara
        pending = null;
      } else {
        flushPending(true);
      }
      pending = { dev: CONS_GRAPHEMES[ck], roman: ck };
      pos += ck.length;
      continue;
    }
    const vk = matchAt(rest, 0, VOWEL_KEYS);
    if (vk) {
      const [indep, matra] = VOWEL_GRAPHEMES[vk];
      if (pending) {
        out += pending.dev + matra;
        pending = null;
      } else {
        out += indep;
      }
      pos += vk.length;
      continue;
    }
    // Unknown character (digit, symbol): flush and pass through.
    flushPending(false);
    out += word[pos];
    pos += 1;
  }
  flushPending(false); // word-final consonant: bare (schwa deletion)
  return out;
}

const DEVANAGARI_RE = /[\u0900-\u097F]/;

/**
 * Transliterate Roman Urdu/Hindi text to Devanagari for the TTS feed.
 * - Text already containing Devanagari is returned UNCHANGED per word
 *   (the owner's scripts are written in Devanagari — proven path).
 * - Known words use WORD_DICT; the rest go through the phonetic fallback.
 * - Punctuation, digits and spacing are preserved.
 * Exported on its own so the UI can preview it and a better transliterator
 * (dictionary service / ML model) can replace it in ONE place.
 *
 * @param {string} text
 * @returns {string} Devanagari text suitable for hi-IN-* voices
 */
function transliterateRomanToDevanagari(text) {
  if (!text) return '';
  if (!/[A-Za-z]/.test(text)) return text; // nothing Roman to convert
  return String(text)
    .split(/(\s+)/)
    .map((token) => {
      if (!token || /^\s+$/.test(token)) return token;
      // Split off leading/trailing punctuation, keep it verbatim.
      const m = token.match(/^([^A-Za-z\u0900-\u097F]*)(.*?)([^A-Za-z\u0900-\u097F]*)$/);
      const [, pre, coreRaw, post] = m;
      if (!coreRaw) return token;
      if (DEVANAGARI_RE.test(coreRaw)) return token; // already Devanagari
      const core = coreRaw.replace(/['’]/g, '');
      if (!/^[A-Za-z_]+$/.test(core)) return token; // mixed/odd token: leave as-is
      // Underscore-joined words (bhoot_bangla) are separate words in the
      // owner's Roman Urdu — transliterate each part and join them.
      const converted = core
        .split('_')
        .filter(Boolean)
        .map((part) => {
          const lower = part.toLowerCase();
          return WORD_DICT[lower] || transliterateWordPhonetic(lower);
        })
        .join('');
      return pre + converted + post;
    })
    .join('');
}

// ===========================================================================
// STEP 2 — /api/tts client (the website worker's edge-tts path)
// ===========================================================================

function cacheFileName(ttsText, voice, rate, pitch) {
  const hash = crypto
    .createHash('sha1')
    .update([voice, rate, pitch, ttsText].join('|'))
    .digest('hex')
    .slice(0, 16);
  return `tts-${hash}.mp3`;
}

function validateTtsParams(text, voice, rate, pitch) {
  if (!text || !String(text).trim()) throw new Error('tts: text required');
  if (String(text).length > MAX_TEXT_LEN) {
    throw new Error(`tts: text too long (${String(text).length} > ${MAX_TEXT_LEN} chars — worker limit)`);
  }
  if (!ALLOWED_VOICES.has(voice)) {
    throw new Error(`tts: voice not allowed by /api/tts contract: ${voice} (allowed: ${[...ALLOWED_VOICES].join(', ')})`);
  }
  if (!RATE_RE.test(rate)) throw new Error(`tts: bad rate "${rate}" (expected like "-4%")`);
  if (!PITCH_RE.test(pitch)) throw new Error(`tts: bad pitch "${pitch}" (expected like "-4Hz")`);
}

/**
 * Synthesise one line of speech to an MP3 file.
 *
 * @param {object} params
 * @param {string} params.text            dialogue (Roman or Devanagari)
 * @param {string} [params.voice]         full edge-tts voice name
 *                                        (default 'hi-IN-MadhurNeural')
 * @param {string} [params.rate]          e.g. '-4%'  (default '+0%')
 * @param {string} [params.pitch]         e.g. '-4Hz' (default '+0Hz')
 * @param {object} [options]
 * @param {string} [options.outDir]       where MP3s are written
 *                                        (default: <engine>/cache)
 * @param {string} [options.apiBase]      /api/tts host
 *                                        (default env STUDIO_TTS_API_BASE or
 *                                        https://3d-animation-studio.pages.dev)
 * @param {function} [options.transliterate]  replacement transliteration step
 * @param {boolean} [options.useCache]    reuse an existing identical file
 *                                        (default true — the website caches too)
 * @param {number} [options.retries]      extra attempts on network/5xx (default 2)
 * @returns {Promise<string>} absolute path of the MP3 file
 */
async function synthesizeSpeech(params, options = {}) {
  const {
    text,
    voice = 'hi-IN-MadhurNeural',
    rate = '+0%',
    pitch = '+0Hz',
  } = params || {};

  const transliterate = options.transliterate || transliterateRomanToDevanagari;
  const ttsText = transliterate(String(text || '')).trim();
  validateTtsParams(ttsText, voice, rate, pitch);

  const outDir = options.outDir || path.join(__dirname, 'cache');
  fs.mkdirSync(outDir, { recursive: true });
  const outPath = path.join(outDir, cacheFileName(ttsText, voice, rate, pitch));

  if (options.useCache !== false && fs.existsSync(outPath) && fs.statSync(outPath).size > 0) {
    return outPath;
  }

  const apiBase = (options.apiBase || process.env.STUDIO_TTS_API_BASE || DEFAULT_API_BASE).replace(/\/+$/, '');
  const url =
    `${apiBase}/api/tts?text=${encodeURIComponent(ttsText)}` +
    `&voice=${encodeURIComponent(voice)}` +
    `&rate=${encodeURIComponent(rate)}` +
    `&pitch=${encodeURIComponent(pitch)}`;

  const retries = options.retries != null ? options.retries : 2;
  let lastErr = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await fetch(url, { method: 'GET' });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        throw new Error(`tts: /api/tts HTTP ${res.status} ${body.slice(0, 200)}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length) throw new Error('tts: empty audio response');
      fs.writeFileSync(outPath, buf);
      return outPath;
    } catch (err) {
      lastErr = err;
      if (attempt < retries) await new Promise((r) => setTimeout(r, 1200));
    }
  }
  throw lastErr;
}

/**
 * Convenience wrapper: synthesise a parser line object
 * (parser.js lines[i] = { dialogue, voice: { name, rate, pitch }, ... }).
 *
 * @param {object} line     a line from parser.parseScript()
 * @param {object} [options]  same options as synthesizeSpeech()
 * @returns {Promise<string>} absolute path of the MP3 file
 */
async function synthesizeLine(line, options = {}) {
  if (!line || !line.dialogue) throw new Error('tts: line has no dialogue');
  const v = line.voice || {};
  return synthesizeSpeech(
    {
      text: line.dialogue,
      voice: v.name || 'hi-IN-MadhurNeural',
      rate: v.rate || '+0%',
      pitch: v.pitch || '+0Hz',
    },
    options
  );
}

module.exports = {
  synthesizeSpeech,
  // Primary name for the {text, voice, rate, pitch} -> file path contract.
  synthesize: synthesizeSpeech,
  synthesizeLine,
  transliterateRomanToDevanagari,
  ALLOWED_VOICES,
  DEFAULT_API_BASE,
  MAX_TEXT_LEN,
};
