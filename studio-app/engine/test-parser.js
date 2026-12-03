'use strict';
/*
 * test-parser.js — self-test for engine/parser.js (no network, no Electron).
 *
 *   node engine/test-parser.js
 *
 * Feeds a sample script in the owner's exact format — Roman Urdu scene cues,
 * [Voice:] tags, one untagged line (speaker must be inferred), a Roman Urdu
 * dialogue line, and one [Sound:] extension line — prints the parsed
 * structure as JSON, then checks the expectations and exits non-zero on
 * any failure.
 */

const assert = require('assert');
const { parseScript } = require('./parser');

const SAMPLE_SCRIPT = [
  // Tagged narrator line, night rain at the haunted mansion, door opening.
  'Scene 1: Raat ko jungle mein bhoot_bangla haveli nazar aati hai, darwaza khulna shuru hota hai aur chamgadar ud rahe hain. | [Voice: narrator] आधी रात को उस डरावनी हवेली का दरवाजा अपने आप चरमराकर खुल गया।',
  // Tagged chudail line, interior stairs.
  'Scene 2: Ghar ke andar raat ko chudail seedhiyon se niche utar kar aa rahi hai. | [Voice: chudail] कौन है यहाँ? आज इस हवेली से कोई जिंदा बाहर नहीं जाएगा!',
  // NO [Voice:] tag — speaker must be inferred (lakkadhara + ladka present,
  // running in the rain -> the boy speaks, per pickVoice rules).
  // (Note: had the dialogue itself named the chudail, BOTH reference parsers
  // would resolve the chudail voice instead — her keyword/voice checks run
  // on visual + dialogue text and outrank the boy.)
  'Scene 3: Lakkadhara aur ladka dar kar haveli ke bahar bhaag rahe hain, tez baarish ho rahi hai. | जल्दी भागो! वह हमारे पीछे आ रही है!',
  // Roman Urdu dialogue (tts.js will transliterate it before synthesis).
  'Scene 4: Gaon mein subah ka waqt hai, buzurg darakht ke neeche baitha hai aur parinde ud rahe hain. | [Voice: elder] Beta, aaj gaon mein mela hai, sab bachay khush hain.',
  // [Sound:] extension tag + river location + girl speaker.
  'Scene 5: Shaam ko nadi ke kinare ladki ruk kar paani dekh rahi hai. [Sound: river-flow] | [Voice: girl] कितना सुहाना मंज़र है!',
  // Visual-only line (no "|") — no dialogue, no lines[] entry.
  'Scene 6: Shehar ki sarak par subah ko log chal rahe hain.',
].join('\n');

const scenes = parseScript(SAMPLE_SCRIPT);

console.log(JSON.stringify(scenes, null, 2));
console.log('\n--- checks ---');

let passed = 0;
function check(name, fn) {
  fn();
  passed += 1;
  console.log('ok -', name);
}

check('6 scenes parsed', () => assert.strictEqual(scenes.length, 6));

check('scene 1: number/index, bhoot_bangla, night, door open, horror', () => {
  const s = scenes[0];
  assert.strictEqual(s.index, 1);
  assert.strictEqual(s.number, 1);
  assert.strictEqual(s.location, 'bhoot_bangla');
  assert.strictEqual(s.timeOfDay, 'night');
  assert.strictEqual(s.doorOpen, true);
  assert.strictEqual(s.isHorror, true);
  // 'bhoot_bangla' must NOT falsely add the 'bhoot' character (owner rule),
  // but 'chamgadar' in the cue is a real character.
  assert.ok(!s.characters.includes('bhoot'));
  assert.ok(s.characters.includes('chamgadar'));
});

check('scene 1: narrator line with Madhur voice triple', () => {
  const l = scenes[0].lines[0];
  assert.strictEqual(l.speaker, 'narrator');
  assert.strictEqual(l.voiceTag, 'narrator');
  assert.deepStrictEqual(l.voice, { name: 'hi-IN-MadhurNeural', rate: '-4%', pitch: '-4Hz' });
  assert.ok(l.dialogue.startsWith('आधी रात को'));
  assert.strictEqual(scenes[0].dialogue, l.dialogue); // convenience mirror
});

check('scene 1: derived sound cues (bats + door + horror drone)', () => {
  const names = scenes[0].soundCues.map((c) => c.name);
  assert.ok(names.includes('bats'));
  assert.ok(names.includes('door-open'));
  assert.ok(names.includes('horror-drone'));
});

check('scene 2: interior, stairs_down action, chudail voice (Swara)', () => {
  const s = scenes[1];
  assert.strictEqual(s.location, 'interior');
  assert.strictEqual(s.action, 'stairs_down');
  const l = s.lines[0];
  assert.strictEqual(l.speaker, 'chudail');
  assert.deepStrictEqual(l.voice, { name: 'hi-IN-SwaraNeural', rate: '-14%', pitch: '-24Hz' });
  assert.ok(s.soundCues.map((c) => c.name).includes('footsteps-stairs'));
});

check('scene 3: untagged line -> inferred speaker "boy", rain + run', () => {
  const s = scenes[2];
  assert.strictEqual(s.weather, 'rain');
  assert.strictEqual(s.action, 'run');
  assert.ok(s.characters.includes('lakkadhara') && s.characters.includes('ladka'));
  const l = s.lines[0];
  assert.strictEqual(l.voiceTag, null);
  assert.strictEqual(l.speaker, 'boy'); // pickVoice: ladka present -> boy
  assert.deepStrictEqual(l.voice, { name: 'hi-IN-MadhurNeural', rate: '+6%', pitch: '+14Hz' });
});

check('scene 4: village morning, elder tag, Roman dialogue kept verbatim', () => {
  const s = scenes[3];
  assert.strictEqual(s.location, 'village');
  assert.strictEqual(s.timeOfDay, 'morning');
  const l = s.lines[0];
  assert.strictEqual(l.speaker, 'elder');
  assert.strictEqual(l.dialogue, 'Beta, aaj gaon mein mela hai, sab bachay khush hain.');
});

check('scene 5: [Sound:] extracted, river + sunset, girl voice', () => {
  const s = scenes[4];
  assert.strictEqual(s.location, 'river');
  assert.strictEqual(s.timeOfDay, 'sunset');
  assert.ok(!s.text.includes('[Sound:')); // tag stripped from the cue text
  const explicit = s.soundCues.find((c) => c.type === 'explicit');
  assert.ok(explicit && explicit.name === 'river-flow');
  assert.strictEqual(s.lines[0].speaker, 'girl');
  assert.deepStrictEqual(s.lines[0].soundCues, [{ type: 'explicit', name: 'river-flow' }]);
});

check('scene 6: visual-only line -> city, no spoken line', () => {
  const s = scenes[5];
  assert.strictEqual(s.location, 'city');
  assert.strictEqual(s.lines.length, 0);
  assert.strictEqual(s.dialogue, '');
});

check('empty script -> owner default jungle scene', () => {
  const d = parseScript('');
  assert.strictEqual(d.length, 1);
  assert.strictEqual(d[0].location, 'forest');
  assert.strictEqual(d[0].lines[0].speaker, 'narrator');
});

check('options: forcedLocation wins over keywords', () => {
  const f = parseScript('Scene 1: Jungle mein subah hai. | [Voice: narrator] नमस्ते।', { forcedLocation: 'river' });
  assert.strictEqual(f[0].location, 'river');
});

console.log(`\nPASS — ${passed} checks, ${scenes.length} scenes parsed as expected.`);
