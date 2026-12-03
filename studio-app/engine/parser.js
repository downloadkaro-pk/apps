'use strict';
/*
 * parser.js — 3D Animation Studio ENGINE: script parser.
 *
 * Faithful Node port of the owner's proven parsers:
 *   - Python app:  owner-app-review/scene_engine.py  -> parse_script()
 *   - Website:     studio3d-site/index.html           -> parseScript() + pickVoice()
 * Where the two differ, the WEBSITE version wins (it is the newer product:
 * 22 characters instead of 12, extra locations bazaar/khet/school, extra
 * actions cycle/drive, and extra speaker fallbacks in pickVoice).
 *
 * SCRIPT FORMAT (exactly as the owner's apps accept it) — one scene per line:
 *
 *   Scene N: <visual cues in Roman Urdu> | [Voice: tag] <dialogue>
 *
 *   - The "|" separates the visual/cue part (left) from the spoken part (right).
 *   - "[Voice: tag]" is OPTIONAL. Without it the whole right side is dialogue
 *     and the speaker is inferred from the characters present (pickVoice rules).
 *   - The dialogue in the owner's own scripts is written in Devanagari Hindi,
 *     but Roman Urdu dialogue is accepted too (tts.js transliterates it before
 *     synthesis — Roman script fed raw to the TTS slips into an English accent).
 *   - A line without "|" is treated as a visual-only scene (no dialogue).
 *   - Blank lines are skipped. An empty script yields the owner's default
 *     one-line jungle scene (same fallback as both reference parsers).
 *
 * ASSUMPTIONS / EXTENSIONS (documented, none of them change owner behaviour
 * for scripts in the owner's current format):
 *   1. The owner's parsers keep "Scene N:" inside the visual text and number
 *      scenes by line order. We do the same (scene.text is verbatim), but we
 *      additionally expose scene.number = the N declared in "Scene N:" when
 *      present (falling back to line order).
 *   2. Each scene exposes `lines: [...]`. The owner's format has exactly one
 *      spoken line per scene, so `lines` normally holds one entry; the array
 *      keeps the structure ready if multi-line scenes are ever supported.
 *      For convenience scene.dialogue / scene.voiceTag mirror lines[0].
 *   3. SOUND CUES: the owner's format has NO explicit sound tag — ambience is
 *      derived by his engine (rain bed, horror drone, birds...). We therefore
 *      DERIVE scene soundCues from the parsed features (see deriveSoundCues).
 *      As a forward-compatible extension we also honour an explicit
 *      "[Sound: name]" tag anywhere in the line: it is extracted into
 *      soundCues as { type: 'explicit', name } and removed from the text,
 *      exactly the way "[Voice: ...]" is handled. Owner scripts that do not
 *      use it are completely unaffected.
 */

// ---------------------------------------------------------------------------
// Character library — keywords/labels only. Visual attributes (colours, hats,
// props, scale) live in the renderer's own library (studio3d-site CHARS /
// scene_engine.DEFAULT_CHARACTERS); the parser only needs detection keywords.
// This is the website's 22-character set.
// ---------------------------------------------------------------------------
const CHARACTER_LIBRARY = {
  chudail:    { label: 'Chudail',    category: 'Horror',     keywords: ['chudail', 'chudel', 'witch', 'dayan', 'चुड़ैल', 'डायन'] },
  bhoot:      { label: 'Bhoot',      category: 'Horror',     keywords: ['bhoot', 'ghost', 'pret', 'aatma', 'भूत', 'आत्मा', 'परछाई'] },
  kankal:     { label: 'Kankal',     category: 'Horror',     keywords: ['kankal', 'skeleton', 'haddi', 'zombie', 'कंकाल'] },
  lakkadhara: { label: 'Lakkadhara', category: 'Characters', keywords: ['lakkad', 'lakad', 'lakkadhara', 'lakadhara', 'woodcutter', 'kulhari', 'axe', 'लकड़हारा'] },
  ladka:      { label: 'Ladka',      category: 'Characters', keywords: ['ladka', 'larka', 'boy', 'bacha', 'hero', 'ali', 'ahmed', 'raju', 'लड़का'] },
  ladki:      { label: 'Ladki',      category: 'Characters', keywords: ['ladki', 'larki', 'girl', 'bachi', 'shehzadi', 'princess', 'meera', 'लड़की'] },
  buzurg:     { label: 'Buzurg',     category: 'Characters', keywords: ['buzurg', 'baba', 'boodha', 'budha', 'old man', 'dada', 'elder', 'बाबा', 'बुजुर्ग'] },
  badshah:    { label: 'Badshah',    category: 'Characters', keywords: ['badshah', 'king', 'raja', 'राजा', 'बादशाह'] },
  sher:       { label: 'Sher',       category: 'Animals',    keywords: ['sher', 'lion', 'janwar', 'tiger', 'शेर'] },
  hiran:      { label: 'Hiran',      category: 'Animals',    keywords: ['hiran', 'deer', 'हिरण'] },
  parinda:    { label: 'Parinda',    category: 'Animals',    keywords: ['parinda', 'parinde', 'bird', 'chidiya', 'tota', 'kabootar', 'पक्षी', 'चिड़िया'] },
  chamgadar:  { label: 'Chamgadar',  category: 'Horror',     keywords: ['chamgadar', 'bat', 'ullu', 'kawwa', 'crow', 'चमगादड़', 'उल्लू'] },
  sipahi:     { label: 'Sipahi',     category: 'Characters', keywords: ['sipahi', 'police', 'daroga', 'सिपाही', 'पुलिस'] },
  kisan:      { label: 'Kisan',      category: 'Characters', keywords: ['kisan', 'farmer', 'किसान'] },
  ustaad:     { label: 'Ustaad',     category: 'Characters', keywords: ['ustaad', 'ustad', 'teacher', 'master', 'अध्यापक', 'मास्टर'] },
  maa:        { label: 'Maa',        category: 'Characters', keywords: ['maa ', 'ammi', 'mother', 'माँ', 'अम्मी'] },
  chor:       { label: 'Chor',       category: 'Horror',     keywords: ['chor', 'thief', 'चोर'] },
  doctor:     { label: 'Doctor',     category: 'Characters', keywords: ['doctor', 'hakim', 'डॉक्टर', 'हकीम'] },
  rajkumari:  { label: 'Rajkumari',  category: 'Characters', keywords: ['rajkumari', 'princess', 'shehzadi', 'राजकुमारी'] },
  ghoda:      { label: 'Ghoda',      category: 'Animals',    keywords: ['ghoda', 'horse', 'घोड़ा'] },
  kutta:      { label: 'Kutta',      category: 'Animals',    keywords: ['kutta', 'dog', 'कुत्ता'] },
  bakri:      { label: 'Bakri',      category: 'Animals',    keywords: ['bakri', 'bakra', 'goat', 'बकरी'] },
};

// ---------------------------------------------------------------------------
// Voice map — copied verbatim from voice_ai.py VOICE_MAP (identical in the
// website). tag -> [edge-tts voice name, rate, pitch]
// ---------------------------------------------------------------------------
const VOICE_MAP = {
  narrator: ['hi-IN-MadhurNeural', '-4%', '-4Hz'],
  male:     ['hi-IN-MadhurNeural', '+0%', '+0Hz'],
  female:   ['hi-IN-SwaraNeural',  '+0%', '+2Hz'],
  elder:    ['hi-IN-MadhurNeural', '-10%', '-14Hz'],
  king:     ['hi-IN-MadhurNeural', '-6%', '-8Hz'],
  boy:      ['hi-IN-MadhurNeural', '+6%', '+14Hz'],
  girl:     ['hi-IN-SwaraNeural',  '+6%', '+12Hz'],
  chudail:  ['hi-IN-SwaraNeural',  '-14%', '-24Hz'],
  bhoot:    ['hi-IN-MadhurNeural', '-16%', '-28Hz'],
};

/**
 * Resolve which voice-role speaks a line.
 * Port of the website's pickVoice() (which extends the Python
 * pick_voice_for_line() with maa/rajkumari/ustaad/sipahi/doctor/chor/kisan).
 *
 * @param {string|null} voiceTag  raw [Voice: ...] tag (lowercased) or null
 * @param {string[]} characters   character ids detected in the scene
 * @param {string} dialogue       dialogue text (Devanagari name checks)
 * @returns {string} a key of VOICE_MAP
 */
function resolveSpeaker(voiceTag, characters, dialogue) {
  const tag = (voiceTag || '').toLowerCase().trim();
  if (tag && VOICE_MAP[tag]) return tag;
  const cs = characters || [];
  const dlg = dialogue || '';
  if (cs.includes('chudail') || dlg.includes('चुड़ैल')) return 'chudail';
  if (cs.includes('bhoot') || cs.includes('kankal') || dlg.includes('भूत')) return 'bhoot';
  if (cs.includes('ladki')) return 'female';
  if (cs.includes('buzurg')) return 'elder';
  if (cs.includes('badshah')) return 'king';
  if (cs.includes('ladka')) return 'boy';
  if (cs.includes('maa')) return 'female';
  if (cs.includes('rajkumari')) return 'girl';
  if (cs.includes('ustaad')) return 'elder';
  if (cs.includes('sipahi') || cs.includes('doctor') || cs.includes('chor') || cs.includes('kisan')) return 'male';
  return 'narrator';
}

/** Voice triple { name, rate, pitch } for a VOICE_MAP role. */
function voiceForRole(role) {
  const v = VOICE_MAP[role] || VOICE_MAP.narrator;
  return { name: v[0], rate: v[1], pitch: v[2] };
}

function hasAny(low, words) {
  return words.some((w) => low.includes(w));
}

/**
 * Derived ambience/SFX cues (see header note 3). The owner's engine beds a
 * scene with rain/wind/horror-drone audio and living-world sounds; these cue
 * names are the contract the sound module will consume.
 */
function deriveSoundCues(scene, low) {
  const cues = [];
  if (scene.weather === 'rain') cues.push({ type: 'weather', name: 'rain' });
  if (scene.weather === 'snow') cues.push({ type: 'weather', name: 'snow-wind' });
  if (scene.weather === 'windy') cues.push({ type: 'weather', name: 'wind' });
  if (hasAny(low, ['bijli', 'garaj', 'thunder', 'बिजली'])) cues.push({ type: 'weather', name: 'thunder' });
  if (scene.hasBirds) {
    cues.push({ type: 'ambience', name: scene.characters.includes('chamgadar') || scene.timeOfDay === 'night' ? 'bats' : 'birds' });
  }
  if (scene.doorOpen) cues.push({ type: 'sfx', name: 'door-open' });
  if (scene.action === 'stairs_down') cues.push({ type: 'sfx', name: 'footsteps-stairs' });
  if (scene.isHorror) cues.push({ type: 'ambience', name: 'horror-drone' });
  return cues;
}

const DEFAULT_SCENE_LINE =
  'Scene 1: Jungle mein subah ka waqt hai. | [Voice: narrator] एक घने जंगल में सुबह का वक्त था।';

/**
 * Parse an episode script into structured scenes.
 *
 * @param {string} scriptText  the raw script (one scene per line)
 * @param {object} [options]
 * @param {object} [options.characterLibrary]  replacements/additions to
 *        CHARACTER_LIBRARY (same shape: id -> { keywords: [...] })
 * @param {string} [options.forcedChar]        character id to force into
 *        every scene ('auto'/undefined = off) — mirrors the Python app
 * @param {string} [options.forcedLocation]    location id to force
 *        ('auto'/undefined = off)
 * @param {string} [options.forcedDoor]        'open' | 'closed' | 'auto'
 * @param {string} [options.defaultLevel]      depth level, default 'midground'
 * @returns {Array<object>} scenes:
 *   {
 *     index,            // 1-based position in the script (owner behaviour)
 *     number,           // N from "Scene N:" if declared, else index
 *     cue, text,        // visual/cue part, verbatim (both keys, owner parity)
 *     location,         // interior|bhoot_bangla|bazaar|khet|school|city|
 *                       // haveli|river|village|forest
 *     timeOfDay,        // night|sunset|morning
 *     weather,          // rain|snow|windy|breeze
 *     doorOpen,         // boolean
 *     characters,       // up to 4 character ids present
 *     action,           // stairs_down|chop|carry|run|cycle|drive|idle|walk
 *     level,            // depth level
 *     hasBirds, isHorror,
 *     soundCues,        // derived + explicit cues for the whole scene
 *     lines: [{         // spoken lines (exactly 1 in the owner's format)
 *       speaker,        // resolved VOICE_MAP role, e.g. 'narrator'
 *       voiceTag,       // raw [Voice: ...] tag lowercased, or null
 *       voice,          // { name, rate, pitch } ready for tts.js
 *       dialogue,       // dialogue text exactly as written
 *       soundCues,      // cues attached to this line (explicit [Sound:] tags)
 *     }],
 *     dialogue, voiceTag // convenience mirrors of lines[0]
 *   }
 */
function parseScript(scriptText, options = {}) {
  const library = Object.assign({}, CHARACTER_LIBRARY, options.characterLibrary || {});
  const forcedChar = options.forcedChar && options.forcedChar !== 'auto' ? options.forcedChar : null;
  const forcedLocation = options.forcedLocation && options.forcedLocation !== 'auto' ? options.forcedLocation : null;
  const forcedDoor = options.forcedDoor && options.forcedDoor !== 'auto' ? options.forcedDoor : null;
  const defaultLevel = options.defaultLevel || 'midground';

  let raw = String(scriptText || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (!raw.length) raw = [DEFAULT_SCENE_LINE];

  return raw.map((lineTxt, i) => {
    // Split visual | spoken on the FIRST '|' (website behaviour: any further
    // '|' characters stay inside the spoken part).
    let visual = lineTxt;
    let voicePart = '';
    const pipeIdx = lineTxt.indexOf('|');
    if (pipeIdx >= 0) {
      visual = lineTxt.slice(0, pipeIdx).trim();
      voicePart = lineTxt.slice(pipeIdx + 1).trim();
    }

    // Explicit [Sound: ...] tags (extension, header note 3) — extracted from
    // both parts before anything else reads them.
    const explicitCues = [];
    const stripSoundTags = (s) =>
      s.replace(/\[Sound:\s*([^\]]+)\]/gi, (_, name) => {
        explicitCues.push({ type: 'explicit', name: name.trim().toLowerCase() });
        return ' ';
      }).replace(/\s+/g, ' ').trim();
    visual = stripSoundTags(visual);
    voicePart = stripSoundTags(voicePart);

    // [Voice: tag] (optional; case-insensitive, like both reference parsers).
    let voiceTag = null;
    let dialogue = voicePart;
    const vm = voicePart.match(/\[Voice:\s*([^\]]+)\]/i);
    if (vm) {
      voiceTag = vm[1].trim().toLowerCase();
      dialogue = voicePart.replace(/\[Voice:\s*[^\]]+\]/i, '').trim();
    }

    // Declared scene number ("Scene 3:" / "Scene 3 -"), else line order.
    const numMatch = visual.match(/^Scene\s+(\d+)\s*[:.\-]?\s*/i);
    const number = numMatch ? parseInt(numMatch[1], 10) : i + 1;

    const low = (visual + ' ' + dialogue).toLowerCase();

    // --- Time of day (owner keyword rules, verbatim) ---
    const timeOfDay = hasAny(low, ['raat', 'night', 'andhera', 'chand', 'moon', 'taare', 'रात', 'अंधेरी'])
      ? 'night'
      : hasAny(low, ['shaam', 'evening', 'sunset', 'dhal', 'शाम'])
        ? 'sunset'
        : 'morning';

    // --- Weather (owner keyword rules, verbatim) ---
    const weather = hasAny(low, ['baarish', 'barish', 'rain', 'barsat', 'toofan', 'बारिश'])
      ? 'rain'
      : hasAny(low, ['barf', 'snow', 'sardi', 'बर्फ'])
        ? 'snow'
        : hasAny(low, ['hawa', 'wind', 'patte', 'tez', 'हवा', 'पत्ते'])
          ? 'windy'
          : 'breeze';

    // --- Location (website chain, verbatim order) ---
    let location;
    if (forcedLocation) location = forcedLocation;
    else if (hasAny(low, ['andar', 'kamra', 'room', 'seedhi', 'सीढ़ियों', 'सीढ़ियाँ', 'कमरा', 'furniture'])) location = 'interior';
    else if (hasAny(low, ['bhoot_bangla', 'bhoot bangla', 'haunted', 'डरावनी हवेली', 'काली हवेली'])) location = 'bhoot_bangla';
    else if (hasAny(low, ['bazaar', 'bazar', 'market', 'mandi', 'बाज़ार', 'बाजार'])) location = 'bazaar';
    else if (hasAny(low, ['khet', 'fasal', 'gehun', 'field', 'खेत', 'फसल'])) location = 'khet';
    else if (hasAny(low, ['school', 'madrassa', 'madrasa', 'स्कूल', 'मदरसा'])) location = 'school';
    else if (hasAny(low, ['shehar', 'city', 'sarak', 'road', 'शहर', 'सड़क'])) location = 'city';
    else if (hasAny(low, ['haveli', 'ghar', 'mahal', 'house', 'darwaza', 'हवेली', 'घर', 'महल'])) location = 'haveli';
    else if (hasAny(low, ['nadi', 'darya', 'river', 'samundar', 'paani', 'pani', 'नदी', 'पानी'])) location = 'river';
    else if (hasAny(low, ['gaon', 'village', 'khet', 'jhopdi', 'गाँव', 'गांव'])) location = 'village';
    else location = 'forest';

    // --- Door state ---
    const doorOpen = forcedDoor ? forcedDoor === 'open' : hasAny(low, ['khul', 'open', 'andar ja', 'दरवाजा', 'प्रवेश']);

    // --- Characters present (owner rule: 'bhoot_bangla' must not falsely
    // trigger the 'bhoot' keyword, so it is masked out first) ---
    const lowClean = low.replace(/bhoot_bangla/g, 'haunted_mansion');
    let characters = Object.keys(library).filter((cid) => {
      const kws = (library[cid] && library[cid].keywords) || [cid];
      return kws.some((k) => lowClean.includes(String(k).toLowerCase()));
    });
    if (forcedChar && library[forcedChar] && !characters.includes(forcedChar)) {
      characters.unshift(forcedChar);
    }
    if (!characters.length) {
      characters = [location === 'bhoot_bangla' || location === 'interior' ? 'chudail' : 'lakkadhara'];
    }
    characters = characters.slice(0, 4);

    // --- Action (website chain, verbatim order) ---
    const action = hasAny(low, ['seedhi', 'utar', 'सीढ़ियों से नीचे', 'उतर'])
      ? 'stairs_down'
      : hasAny(low, ['kaat', 'kat', 'chop', 'kulhari', 'काट', 'कुल्हाड़ी'])
        ? 'chop'
        : hasAny(low, ['utha', 'gathha', 'gatha', 'bojh', 'carry', 'उठा', 'गट्ठर'])
          ? 'carry'
          : hasAny(low, ['daud', 'bhaag', 'bhag', 'run', 'tezi', 'दौड़', 'भाग'])
            ? 'run'
            : hasAny(low, ['cycle', 'saikil', 'साइकिल', 'सायकल'])
              ? 'cycle'
              : hasAny(low, ['gaadi', 'गाड़ी', 'कार चल', 'car chala', 'drive'])
                ? 'drive'
                : hasAny(low, ['ruk', 'khada', 'stop', 'dekh', 'baith', 'sit', 'aaram', 'रुक', 'बैठ'])
                  ? 'idle'
                  : 'walk';

    const hasBirds = hasAny(low, ['parind', 'bird', 'chidiya', 'chamgadar', 'bat', 'पक्षी', 'चिड़िया', 'चमगादड़', 'उल्लू']);
    const isHorror =
      location === 'bhoot_bangla' ||
      location === 'interior' ||
      characters.some((c) => ['chudail', 'bhoot', 'kankal', 'chamgadar'].includes(c));

    const scene = {
      index: i + 1,
      number,
      cue: visual,
      text: visual,
      location,
      timeOfDay,
      weather,
      doorOpen,
      characters,
      action,
      level: defaultLevel,
      hasBirds,
      isHorror,
      soundCues: [],
      lines: [],
      dialogue: '',
      voiceTag: null,
    };
    scene.soundCues = deriveSoundCues(scene, low).concat(explicitCues);

    // --- The spoken line (exactly one in the owner's format) ---
    if (dialogue) {
      const speaker = resolveSpeaker(voiceTag, characters, dialogue);
      scene.lines.push({
        speaker,
        voiceTag,
        voice: voiceForRole(speaker),
        dialogue,
        soundCues: explicitCues.slice(),
      });
      scene.dialogue = dialogue;
      scene.voiceTag = voiceTag;
    }

    return scene;
  });
}

module.exports = {
  parseScript,
  // Alias matching the website's naming, for UI code ported from it.
  parse: parseScript,
  resolveSpeaker,
  voiceForRole,
  VOICE_MAP,
  CHARACTER_LIBRARY,
};
