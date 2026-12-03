'use strict';
/*
 * scene-engine.js — STUDIO renderer: canvas scene engine.
 *
 * Port of the drawing core of the owner's 3D Animation Studio website
 * (~/workspace/studio3d-site/index.html), which is itself the faithful web
 * port of his PC app (scene_engine.py): wohi kirdaar, wohi rang, wohi
 * harkat, wohi zinda mahol (hilte darakht, parinde, barish, dhuan, machhli).
 *
 * Adaptations for the desktop app (not a blind copy):
 *   - Scenes are the APP PARSER's objects (engine/parser.js): fields are
 *     location / timeOfDay / characters / lines[] — the ported functions
 *     read those names directly.
 *   - No DOM access, no global page state (the site's capChk / slide /
 *     selectedChar interactive-stage state is not ported). The caller
 *     passes everything in: renderScene(ctx2d, scene, tSec, prog, opts).
 *   - Captions are drawn from opts.captionText (the current spoken line,
 *     exactly as written in the script — captions stay as typed, Roman
 *     script lines stay Roman), word-wrapped, max 2 lines.
 *   - Deliberately NOT ported: the site's recording / export-mode /
 *     upload code. Video export is a separate, later step.
 *
 * opts: { speaking: bool, captionText: string|null, showCaption: bool }
 */

// ---------------------------------------------------------------------------
// Drawing helpers (site's helpers, same math — canvas forms of the Python
// app's _lerp_color / _draw_shaded_sphere etc.)
// ---------------------------------------------------------------------------
let ctx = null; // set by renderScene() for the duration of one frame

function lerpC(c1, c2, t) {
  t = Math.max(0, Math.min(1, t));
  return [Math.round(c1[0] + (c2[0] - c1[0]) * t), Math.round(c1[1] + (c2[1] - c1[1]) * t), Math.round(c1[2] + (c2[2] - c1[2]) * t)];
}
function rgb(c) { return 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')'; }
function ell(x1, y1, x2, y2, fill) { ctx.fillStyle = rgb(fill); ctx.beginPath(); ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, 0, Math.PI * 2); ctx.fill(); }
function circ(cx, cy, r, fill) { ctx.fillStyle = rgb(fill); ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); }
function rect(x1, y1, x2, y2, fill) { ctx.fillStyle = rgb(fill); ctx.fillRect(x1, y1, x2 - x1, y2 - y1); }
function poly(points, fill, stroke, lw) {
  ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.closePath();
  if (fill) { ctx.fillStyle = rgb(fill); ctx.fill(); }
  if (stroke) { ctx.strokeStyle = rgb(stroke); ctx.lineWidth = lw || 2; ctx.stroke(); }
}
function line(points, fill, lw) {
  ctx.strokeStyle = rgb(fill); ctx.lineWidth = lw; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  ctx.beginPath(); ctx.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1]);
  ctx.stroke();
}
function rrect(x1, y1, x2, y2, r, fill, stroke, lw) {
  ctx.beginPath();
  if (typeof ctx.roundRect === 'function') ctx.roundRect(x1, y1, x2 - x1, y2 - y1, r);
  else ctx.rect(x1, y1, x2 - x1, y2 - y1);
  if (fill) { ctx.fillStyle = rgb(fill); ctx.fill(); }
  if (stroke) { ctx.strokeStyle = rgb(stroke); ctx.lineWidth = lw || 2; ctx.stroke(); }
}
function arcStroke(x1, y1, x2, y2, startDeg, endDeg, fill, lw) {
  ctx.strokeStyle = rgb(fill); ctx.lineWidth = lw; ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.ellipse((x1 + x2) / 2, (y1 + y2) / 2, Math.abs(x2 - x1) / 2, Math.abs(y2 - y1) / 2, 0, startDeg * Math.PI / 180, endDeg * Math.PI / 180);
  ctx.stroke();
}
// Shaded sphere: roshni upar-bayein se
function sphere(cx, cy, r, base) {
  const g = ctx.createRadialGradient(cx - r * 0.32, cy - r * 0.35, r * 0.08, cx, cy, r * 1.02);
  g.addColorStop(0, rgb(lerpC(base, [255, 255, 255], 0.38)));
  g.addColorStop(0.45, rgb(lerpC(base, [255, 255, 255], 0.10)));
  g.addColorStop(0.8, rgb(base));
  g.addColorStop(1, rgb(lerpC(base, [0, 0, 0], 0.20)));
  ctx.fillStyle = g; ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
}

// ---------------------------------------------------------------------------
// Character visual library — the website's CHARS, verbatim colours/props
// (app ki DEFAULT_CHARACTERS). Parser only detects ids; drawing lives here.
// ---------------------------------------------------------------------------
const CHARS = {
  chudail:    { label: 'Chudail', cat: 'Horror', shirt: [32,34,42], vest: [18,18,24], pants: [24,24,30], skin: [198,212,204], hair: [14,14,18], iris: [235,38,42], hat: 'witch_hair', beard: false, prop: 'lantern', glow: [180,40,255], scale: 1.05 },
  bhoot:      { label: 'Bhoot', cat: 'Horror', shirt: [185,205,225], vest: [140,165,195], pants: [155,180,205], skin: [210,228,242], hair: [190,205,220], iris: [56,220,255], hat: null, beard: false, prop: null, glow: [80,210,255], scale: 1.04 },
  kankal:     { label: 'Kankal', cat: 'Horror', shirt: [42,44,48], vest: [225,222,210], pants: [36,38,42], skin: [232,228,214], hair: [210,205,195], iris: [255,80,40], hat: 'bald', beard: false, prop: 'staff', glow: [255,95,45], scale: 1.0 },
  lakkadhara: { label: 'Lakkadhara', cat: 'Characters', shirt: [194,98,44], vest: [108,54,26], pants: [58,72,92], skin: [240,188,150], hair: [68,40,20], iris: [78,50,28], hat: 'woodcutter', beard: true, prop: 'axe_wood', scale: 1.04 },
  ladka:      { label: 'Ladka', cat: 'Characters', shirt: [222,62,56], vest: null, pants: [38,66,122], skin: [252,206,172], hair: [45,26,16], iris: [48,92,158], hat: null, beard: false, prop: null, scale: 0.96 },
  ladki:      { label: 'Ladki', cat: 'Characters', shirt: [205,68,142], vest: [242,192,68], pants: [152,44,102], skin: [255,214,184], hair: [32,18,14], iris: [52,118,92], hat: 'scarf', beard: false, prop: null, scale: 0.94 },
  buzurg:     { label: 'Buzurg', cat: 'Characters', shirt: [228,224,212], vest: [96,70,48], pants: [196,190,178], skin: [232,186,154], hair: [228,228,234], iris: [70,82,95], hat: 'turban', beard: true, prop: 'staff', scale: 1.0 },
  badshah:    { label: 'Badshah', cat: 'Characters', shirt: [172,34,46], vest: [224,178,46], pants: [46,46,62], skin: [246,200,166], hair: [44,28,18], iris: [92,58,28], hat: 'crown', beard: true, prop: 'sword', scale: 1.08 },
  sher:       { label: 'Sher', cat: 'Animals', kind: 'animal_lion', scale: 1.02 },
  hiran:      { label: 'Hiran', cat: 'Animals', kind: 'animal_deer', scale: 0.95 },
  parinda:    { label: 'Parinda', cat: 'Animals', kind: 'bird', scale: 1.0 },
  chamgadar:  { label: 'Chamgadar', cat: 'Horror', kind: 'bat', scale: 1.0 },
  sipahi:     { label: 'Sipahi', cat: 'Characters', shirt: [40,62,140], vest: [30,46,104], pants: [34,40,66], skin: [240,188,150], hair: [30,22,16], iris: [60,40,24], hat: null, beard: false, prop: 'staff', scale: 1.03 },
  kisan:      { label: 'Kisan', cat: 'Characters', shirt: [84,148,62], vest: [122,92,50], pants: [208,198,168], skin: [226,164,120], hair: [52,34,20], iris: [70,48,28], hat: 'turban', beard: true, prop: 'staff', scale: 1.0 },
  ustaad:     { label: 'Ustaad', cat: 'Characters', shirt: [238,238,240], vest: [72,72,82], pants: [92,92,102], skin: [246,200,166], hair: [40,30,22], iris: [52,70,90], hat: null, beard: false, prop: null, scale: 1.0 },
  maa:        { label: 'Maa', cat: 'Characters', shirt: [152,42,72], vest: [206,156,64], pants: [122,32,56], skin: [252,206,172], hair: [36,22,16], iris: [88,50,30], hat: 'scarf', beard: false, prop: null, scale: 0.97 },
  chor:       { label: 'Chor', cat: 'Horror', shirt: [32,32,38], vest: [22,22,27], pants: [27,27,33], skin: [236,180,140], hair: [16,14,12], iris: [120,30,30], hat: null, beard: false, prop: null, scale: 0.99 },
  doctor:     { label: 'Doctor', cat: 'Characters', shirt: [246,246,248], vest: [186,204,218], pants: [72,82,96], skin: [248,202,168], hair: [34,26,18], iris: [48,92,158], hat: null, beard: false, prop: null, scale: 1.0 },
  rajkumari:  { label: 'Rajkumari', cat: 'Characters', shirt: [232,122,182], vest: [248,204,48], pants: [192,82,142], skin: [255,214,184], hair: [30,18,12], iris: [120,60,120], hat: 'crown', beard: false, prop: null, scale: 0.95 },
  ghoda:      { label: 'Ghoda', cat: 'Animals', kind: 'animal_horse', scale: 1.06 },
  kutta:      { label: 'Kutta', cat: 'Animals', kind: 'animal_dog', scale: 0.8 },
  bakri:      { label: 'Bakri', cat: 'Animals', kind: 'animal_goat', scale: 0.85 },
};

const LEVEL_SPECS = { background: { y: 0.67, scale: 0.68 }, midground: { y: 0.76, scale: 1.00 }, foreground: { y: 0.83, scale: 1.15 } };

const LOC_NAMES = { forest: 'Jungle', bhoot_bangla: 'Bhoot Bangla', interior: 'Andar ka Kamra', haveli: 'Haveli', village: 'Gaon', city: 'Shehar', river: 'Nadi', bazaar: 'Bazaar', khet: 'Khet', school: 'School' };

// ---------------------------------------------------------------------------
// Darakht (site's drawTree)
// ---------------------------------------------------------------------------
function drawTree(tx, ty, sc, wind, tod, isHorror, chopShake, variant) {
  if (variant === 3) { // nariyal (palm) — nadi kinare
    const trunkH = 150 * sc, trunkW = 11 * sc;
    const barkMidP = (tod === 'night' || isHorror) ? [64,44,34] : [110,74,40];
    const lean = wind * 0.35;
    ell(tx - 40*sc, ty - 6*sc, tx + 40*sc, ty + 10*sc, [12,42,24]);
    poly([[tx - trunkW*0.7, ty + 5],[tx + trunkW*0.7, ty + 5],[tx + lean + trunkW*0.3, ty - trunkH],[tx + lean - trunkW*0.3, ty - trunkH]], barkMidP);
    const px = tx + lean, py = ty - trunkH;
    const frondC = (tod === 'night' || isHorror) ? [20,58,44] : [34,150,60];
    [-1, -0.55, 0, 0.55, 1].forEach(dx => {
      line([[px, py],[px + dx*36*sc, py - 18*sc],[px + dx*56*sc, py + 8*sc]], frondC, Math.max(3, 4*sc));
    });
    circ(px - 6*sc, py + 5*sc, Math.max(3, 5*sc), [110,74,40]);
    circ(px + 6*sc, py + 6*sc, Math.max(3, 5*sc), [96,64,34]);
    return;
  }
  const sw = wind * sc + (chopShake || 0);
  const trunkH = 145 * sc, trunkW = 14 * sc;
  const barkDark = (tod === 'night' || isHorror) ? [40,26,20] : [56,34,18];
  const barkMid  = (tod === 'night' || isHorror) ? [64,44,34] : [100,60,32];
  const barkLight= (tod === 'night' || isHorror) ? [86,62,48] : [138,88,52];
  ell(tx - 55*sc, ty - 8*sc, tx + 55*sc, ty + 12*sc, [12,42,24]);
  poly([[tx - trunkW*1.9, ty + 5],[tx + trunkW*1.9, ty + 5],[tx + trunkW, ty - 22*sc],[tx - trunkW, ty - 22*sc]], barkDark);
  const topX = tx + sw * 0.22, topY = ty - trunkH;
  poly([[tx - trunkW, ty],[tx + trunkW, ty],[topX + trunkW*0.52, topY],[topX - trunkW*0.52, topY]], barkDark);
  poly([[tx - trunkW*0.35, ty],[tx + trunkW*0.55, ty],[topX + trunkW*0.25, topY],[topX - trunkW*0.2, topY]], barkMid);
  line([[tx - trunkW*0.12, ty - 6],[topX - trunkW*0.08, topY + 12]], barkLight, Math.max(2, 3*sc));
  const b1 = [tx - 50*sc + sw*0.55, ty - trunkH*0.86];
  const b2 = [tx + 52*sc + sw*0.65, ty - trunkH*0.90];
  const b3 = [tx + 8*sc + sw*0.72, ty - trunkH*1.15];
  line([[tx + sw*0.14, ty - trunkH*0.62], b1], barkDark, Math.max(3, 6*sc));
  line([[tx + sw*0.18, ty - trunkH*0.68], b2], barkDark, Math.max(3, 6*sc));
  line([[topX, topY + 4], b3], barkMid, Math.max(3, 5*sc));
  let cDeep, cMid, cTop;
  if (tod === 'night' || isHorror) { cDeep = [16,42,36]; cMid = [24,62,50]; cTop = [36,84,66]; }
  else if (tod === 'sunset') { cDeep = [28,86,36]; cMid = [54,132,46]; cTop = [138,174,58]; }
  else { cDeep = [20,88,32]; cMid = [38,142,48]; cTop = [82,190,72]; }
  const clusters = [
    [b1[0] - 12*sc, b1[1] - 6*sc, 38*sc, cDeep], [b2[0] + 10*sc, b2[1] - 6*sc, 40*sc, cDeep],
    [topX, topY - 24*sc, 48*sc, cMid], [b1[0] + 10*sc, b1[1] - 24*sc, 35*sc, cMid],
    [b2[0] - 8*sc, b2[1] - 26*sc, 36*sc, cMid], [b3[0], b3[1] - 22*sc, 38*sc, cTop],
    [topX - 16*sc, topY - 48*sc, 28*sc, cTop], [topX + 18*sc, topY - 42*sc, 26*sc, cTop]
  ];
  clusters.forEach(c => sphere(c[0], c[1], Math.max(8, c[2]), c[3]));
  if (variant === 1 && tod !== 'night' && !isHorror) { // aam ke phal
    [[-30,-118],[24,-130],[-6,-94],[38,-98],[-42,-86],[12,-146],[30,-74],[-20,-138]].forEach(f => circ(tx + f[0]*sc + sw*0.6, ty + f[1]*sc, Math.max(3, 5*sc), [248,178,32]));
  }
  if (variant === 2) { // bargad ki lattein
    [[-44,-118],[-18,-130],[16,-126],[40,-110]].forEach(r => line([[tx + r[0]*sc + sw*0.55, ty + r[1]*sc],[tx + r[0]*sc + sw*0.3, ty + r[1]*sc + 54*sc]], barkDark, Math.max(2, 2*sc)));
  }
}

// ---------------------------------------------------------------------------
// Bari Haveli (site's drawGrandHouse — hilta darwaza ke saath)
// ---------------------------------------------------------------------------
function drawGrandHouse(hx, hy, w, h, tod, isHaunted, doorOpen, t, wind) {
  const hw = w * 0.25, hh = h * 0.52;
  const wallC = isHaunted ? [64,68,86] : (tod === 'night' ? [135,118,102] : [218,194,158]);
  const wallSide = lerpC(wallC, [15,18,28], 0.30);
  const roofC = isHaunted ? [44,30,48] : [148,52,42];
  const trimC = isHaunted ? [95,98,118] : [155,112,72];
  const sideW = hw * 0.35;
  poly([[hx + hw, hy - hh],[hx + hw + sideW, hy - hh + 24],[hx + hw + sideW, hy - 12],[hx + hw, hy]], wallSide);
  rect(hx - hw, hy - hh, hx + hw, hy, wallC);
  ctx.strokeStyle = rgb([36,36,46]); ctx.lineWidth = 3; ctx.strokeRect(hx - hw, hy - hh, hw * 2, hh);
  rrect(hx - hw*0.45, hy - 14, hx + hw*0.45, hy + 8, 2, [120,118,128], [50,50,58], 2);
  poly([[hx - hw*1.12, hy - hh],[hx, hy - hh*1.48],[hx + hw*1.12, hy - hh]], roofC, [28,22,32], 3);
  poly([[hx + hw*0.6, hy - hh],[hx + hw*0.9, hy - hh*1.56],[hx + hw*1.18, hy - hh]], lerpC(roofC, [20,15,25], 0.25));
  const flicker = isHaunted ? 0.75 + 0.25 * Math.sin(t * Math.PI * 5) : 1.0;
  const winGlow = (tod === 'night' || isHaunted) ? lerpC([110,45,20], [255,195,78], flicker) : [120,185,225];
  [-hw*0.62, hw*0.32].forEach(xo => {
    [-hh*0.78, -hh*0.42].forEach(yo => {
      const wx1 = hx + xo, wy1 = hy + yo, wx2 = wx1 + hw*0.30, wy2 = wy1 + hh*0.22;
      rrect(wx1, wy1, wx2, wy2, 8, winGlow, trimC, 3);
      line([[(wx1 + wx2)/2, wy1],[(wx1 + wx2)/2, wy2]], trimC, 2);
      line([[wx1, (wy1 + wy2)/2],[wx2, (wy1 + wy2)/2]], trimC, 2);
    });
  });
  const leafC = (tod === 'night' || isHaunted) ? [28,72,42] : [48,148,56];
  [-hw*0.85, -hw*0.2, hw*0.78].forEach(vx => {
    for (let vi = 0; vi < 5; vi++) {
      const lx = hx + vx + wind * 0.25 * (vi / 4), ly = hy - hh + 16 + vi * 24;
      ell(lx - 9, ly - 5, lx + 9, ly + 5, leafC);
    }
  });
  const dw = hw * 0.34, dh = hh * 0.42;
  const dx1 = hx - dw, dy1 = hy - dh, dx2 = hx + dw, dy2 = hy;
  const innerC = !isHaunted ? [255,185,85] : [95,28,130];
  rrect(dx1, dy1, dx2, dy2, 18, doorOpen ? innerC : [42,24,14], [30,20,12], 3);
  if (doorOpen) {
    const ang = Math.min(1.0, 0.25 + t * 0.75);
    const leafW = Math.max(8, dw * 2 * (1.0 - ang * 0.78));
    poly([[dx1, dy1 + 10],[dx1 + leafW, dy1 + 22],[dx1 + leafW, dy2 - 6],[dx1, dy2]], [78,46,24], [42,24,12], 2);
  } else {
    line([[hx, dy1 + 8],[hx, dy2]], [24,14,8], 3);
    ell(hx - 10, (dy1 + dy2)/2 - 4, hx - 4, (dy1 + dy2)/2 + 4, [225,185,65]);
  }
}

// ---------------------------------------------------------------------------
// Ghar ke andar (site's drawInterior: seedhiyan, sofa, lamp, chaand khirki)
// ---------------------------------------------------------------------------
function drawInterior(w, h, tod, isHorror, t) {
  const wallC = isHorror ? [32,28,46] : [168,148,126];
  const floorC = isHorror ? [46,32,24] : [126,82,48];
  const trimC = isHorror ? [22,18,30] : [92,58,32];
  rect(0, 0, w, h * 0.72, wallC);
  poly([[0,0],[w*0.14, h*0.10],[w*0.14, h*0.72],[0, h*0.86]], lerpC(wallC, [0,0,0], 0.22));
  poly([[w,0],[w*0.86, h*0.10],[w*0.86, h*0.72],[w, h*0.86]], lerpC(wallC, [0,0,0], 0.28));
  rect(0, h * 0.72, w, h, floorC);
  for (let fx = 0; fx < w; fx += w * 0.08) line([[fx, h*0.72],[fx - w*0.06, h]], trimC, 2);
  const rugC = isHorror ? [115,28,42] : [165,52,58];
  poly([[w*0.28, h*0.78],[w*0.72, h*0.78],[w*0.80, h*0.94],[w*0.20, h*0.94]], rugC, [220,180,80], 3);
  const wx1 = w*0.43, wy1 = h*0.16, wx2 = w*0.61, wy2 = h*0.44;
  const winSky = (tod === 'night' || isHorror) ? [12,18,48] : [98,178,240];
  rect(wx1, wy1, wx2, wy2, winSky);
  ctx.strokeStyle = rgb(trimC); ctx.lineWidth = 6; ctx.strokeRect(wx1, wy1, wx2 - wx1, wy2 - wy1);
  if (tod === 'night' || isHorror) ell(wx1 + 26, wy1 + 18, wx1 + 66, wy1 + 58, [235,242,255]);
  line([[(wx1 + wx2)/2, wy1],[(wx1 + wx2)/2, wy2]], trimC, 4);
  line([[wx1, (wy1 + wy2)/2],[wx2, (wy1 + wy2)/2]], trimC, 4);
  for (let si = 0; si < 9; si++) {
    const sx1 = w*0.08 + si * (w*0.026), sy1 = h*0.14 + si * (h*0.066);
    rrect(sx1, sy1, sx1 + w*0.15, sy1 + h*0.045, 1, lerpC(floorC, [240,210,175], 0.12), trimC, 2);
  }
  line([[w*0.08, h*0.06],[w*0.32, h*0.62]], trimC, 6);
  const sfX = w*0.66, sfY = h*0.62;
  rrect(sfX, sfY, sfX + w*0.18, sfY + h*0.14, 10, [92,42,48], [45,20,24], 3);
  rrect(sfX - 10, sfY + h*0.06, sfX + w*0.19, sfY + h*0.15, 8, [118,52,58]);
  const tx = w*0.86, ty = h*0.64;
  rect(tx - 24, ty, tx + 24, ty + 10, trimC);
  rect(tx - 6, ty + 10, tx + 6, ty + 52, trimC);
  const lampF = 0.8 + 0.2 * Math.sin(t * Math.PI * 7);
  const glowC = lerpC([180,110,40], [255,225,130], lampF);
  ell(tx - 28, ty - 48, tx + 28, ty + 8, lerpC(wallC, glowC, 0.35));
  poly([[tx - 14, ty - 16],[tx + 14, ty - 16],[tx + 9, ty - 34],[tx - 9, ty - 34]], glowC);
}

// ---------------------------------------------------------------------------
// Mahol (site's drawEnvironment) — parser field names par adapted
// ---------------------------------------------------------------------------
function drawEnvironment(w, h, sc, t, wind) {
  const tod = sc.timeOfDay, loc = sc.location, isHorror = sc.isHorror;
  if (loc === 'interior') { drawInterior(w, h, tod, isHorror, t); return; }
  let skyTop, skyBot;
  if (tod === 'night') { skyTop = [6,10,32]; skyBot = [24,34,76]; }
  else if (tod === 'sunset') { skyTop = [42,34,94]; skyBot = [232,122,68]; }
  else { skyTop = [38,124,218]; skyBot = [170,224,250]; }
  const horizonY = h * 0.62;
  for (let y = 0; y < horizonY; y += 4) rect(0, y, w, y + 4, lerpC(skyTop, skyBot, y / horizonY));
  if (tod === 'night') {
    for (let s = 0; s < 34; s++) {
      const sx = (s * 97 + 31) % w, sy = (s * 53 + 19) % (horizonY * 0.72);
      const tw = (Math.floor(t * 10 + s) % 3 === 0) ? 3 : 2;
      ell(sx, sy, sx + tw, sy + tw, [242,246,255]);
    }
    sphere(w * 0.80, h * 0.20, w * 0.044, [235,240,252]);
  } else {
    const sx = w * (tod === 'morning' ? 0.76 : 0.72), sy = h * (tod === 'morning' ? 0.18 : 0.42);
    const sunC = tod === 'morning' ? [255,244,180] : [255,178,86];
    circ(sx, sy, w * 0.065, lerpC(sunC, skyBot, 0.55));
    circ(sx, sy, w * 0.042, sunC);
    for (let ci = 0; ci < 3; ci++) {
      const cx = ((ci * (w * 0.36) + t * w * 0.09) % (w + 180)) - 90;
      const cy = h * (0.12 + ci * 0.075);
      const cloudC = tod === 'morning' ? [248,250,255] : [255,205,175];
      const cw = w * 0.06;
      ell(cx - cw, cy - cw/2, cx + cw, cy + cw/2, cloudC);
      ell(cx - cw*0.6, cy - cw*0.75, cx + cw*0.4, cy + cw*0.3, cloudC);
      ell(cx, cy - cw*0.65, cx + cw*0.9, cy + cw*0.35, cloudC);
    }
  }
  const m1 = tod === 'night' ? [20,28,56] : (tod === 'sunset' ? [68,72,108] : [64,108,138]);
  const m2 = tod === 'night' ? [16,40,48] : (tod === 'sunset' ? [52,68,74] : [48,122,94]);
  poly([[0,h],[0,h*0.48],[w*0.18,h*0.34],[w*0.38,h*0.49],[w*0.58,h*0.32],[w*0.78,h*0.46],[w,h*0.36],[w,h]], m1);
  poly([[0,h],[0,h*0.54],[w*0.22,h*0.44],[w*0.45,h*0.55],[w*0.70,h*0.43],[w,h*0.52],[w,h]], m2);
  const groundY = h * 0.63;
  const g1 = tod === 'night' ? [14,48,32] : [36,120,50];
  const g2 = tod === 'night' ? [10,36,24] : [26,96,40];
  rect(0, groundY, w, h, g1);
  ell(-w*0.12, groundY + h*0.05, w*1.12, h + h*0.38, g2);
  if (loc === 'city') {
    rect(0, groundY + h*0.09, w, h - h*0.06, [48,52,64]);
    for (let dash = 0; dash < w + 100; dash += w * 0.11) {
      const dx = ((dash - t * w * 0.14) % (w + 80) + (w + 80)) % (w + 80) - 40;
      rect(dx, groundY + h*0.18, dx + w*0.05, groundY + h*0.195, [238,204,62]);
    }
  } else if (loc === 'river') {
    const waterC = tod === 'night' ? [26,74,128] : [44,148,210];
    poly([[0, groundY + h*0.11],[w, groundY + h*0.06],[w, h - h*0.04],[0, h]], waterC);
    ctx.strokeStyle = rgb([190,236,255]); ctx.lineWidth = Math.max(2, w / 320);
    for (let ri = 0; ri < 14; ri++) {
      const rx = (ri * (w * 0.11) + t * w * 0.16) % w;
      const ry = groundY + h*0.13 + (ri % 4) * (h * 0.04);
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx + w*0.05, ry); ctx.stroke();
    }
  } else if (loc === 'khet') {
    const bandC = [[104,168,60],[232,196,84],[92,152,54],[226,186,74]];
    for (let bi = 0; bi < 4; bi++) rect(0, groundY + h*0.10 + bi * h*0.075, w, groundY + h*0.10 + (bi + 1) * h*0.075, tod === 'night' ? lerpC(bandC[bi], [8,10,20], 0.55) : bandC[bi]);
    for (let ri = 0; ri < 26; ri++) { const rx = (ri + 0.5) * (w / 26); line([[rx, groundY + h*0.115],[rx - 4, groundY + h*0.085]], [70,130,46], 2); line([[rx, groundY + h*0.115],[rx + 4, groundY + h*0.085]], [70,130,46], 2); }
  } else {
    const pathC = tod === 'night' ? [72,54,36] : [146,112,72];
    poly([[0, groundY + h*0.13],[w, groundY + h*0.10],[w, h - h*0.06],[0, h - h*0.03]], pathC);
  }
  const grassC = tod === 'night' ? [22,72,42] : [58,162,66];
  for (let gi = 0; gi < 18; gi++) {
    const gx = (gi + 0.5) * (w / 18), gy = groundY + h*0.04 + (gi % 3) * (h*0.025);
    const gsw = wind * 0.35;
    line([[gx, gy],[gx - 5 + gsw, gy - h*0.035]], grassC, Math.max(2, w / 350));
    line([[gx, gy],[gx + 5 + gsw, gy - h*0.03]], grassC, Math.max(2, w / 350));
  }
  const treeSc = h / 384.0;
  if (loc === 'city') {
    const buildings = [[0.05,0.30,0.12],[0.19,0.24,0.13],[0.35,0.33,0.11],[0.74,0.27,0.13],[0.89,0.32,0.10]];
    buildings.forEach(b => {
      const bx = w * b[0], bh = h * b[1], bw = w * b[2], by = groundY + h*0.04 - bh;
      const bCol = tod === 'night' ? [40,46,64] : [106,120,140];
      rect(bx, by, bx + bw, groundY + h*0.05, bCol);
      ctx.strokeStyle = rgb([28,34,44]); ctx.lineWidth = 2; ctx.strokeRect(bx, by, bw, groundY + h*0.05 - by);
      for (let wy = by + h*0.03; wy < groundY; wy += h*0.055)
        for (let wx = bx + w*0.015; wx < bx + bw - w*0.022; wx += w*0.032)
          rect(wx, wy, wx + w*0.016, wy + h*0.03, tod === 'night' ? [252,218,102] : [180,220,244]);
    });
    drawTree(w * 0.58, groundY + h*0.06, 0.85 * treeSc, wind, tod, isHorror, 0, 0);
  } else if (loc === 'haveli' || loc === 'bhoot_bangla' || loc === 'village') {
    drawTree(w * 0.12, groundY + h*0.08, 1.15 * treeSc, wind, tod, isHorror, 0, 1);
    drawTree(w * 0.34, groundY + h*0.03, 0.78 * treeSc, wind, tod, isHorror, 0, 0);
    if (loc === 'village') {
      const hx = w * 0.72, hy = groundY + h*0.06, hw2 = w * 0.145, hh2 = h * 0.27;
      rect(hx - hw2, hy - hh2, hx + hw2, hy, [214,186,145]);
      ctx.strokeStyle = rgb([110,82,52]); ctx.lineWidth = 2; ctx.strokeRect(hx - hw2, hy - hh2, hw2 * 2, hh2);
      poly([[hx - hw2*1.25, hy - hh2],[hx, hy - hh2*1.65],[hx + hw2*1.25, hy - hh2]], [172,122,54]);
      rect(hx - hw2*0.25, hy - hh2*0.65, hx + hw2*0.25, hy, [82,48,25]);
    } else {
      drawGrandHouse(w * 0.65, groundY + h*0.08, w, h, tod, loc === 'bhoot_bangla', sc.doorOpen, t, wind);
    }
  } else if (loc === 'bazaar') {
    drawTree(w * 0.05, groundY + h*0.07, 0.9 * treeSc, wind, tod, isHorror, 0, 0);
    const p1x = w*0.14, p2x = w*0.88, py = groundY - h*0.17;
    line([[p1x, groundY + h*0.05],[p1x, py]], [70,52,36], 4);
    line([[p2x, groundY + h*0.05],[p2x, py]], [70,52,36], 4);
    for (let bi = 0; bi <= 10; bi++) {
      const bx = p1x + (p2x - p1x) * (bi / 10);
      const by = py + Math.sin((bi / 10) * Math.PI) * h * 0.045 + 4;
      line([[bx, by - 6],[bx, by]], [60,48,32], 2);
      circ(bx, by + 4, Math.max(3, w*0.006), tod === 'night' ? [255,214,110] : [255,232,160]);
    }
    [[0.24,[196,48,48]],[0.50,[46,120,200]],[0.76,[240,150,30]]].forEach((st, si) => {
      const sx = w * st[0], sy = groundY + h*0.07, sw2 = w*0.10, sh2 = h*0.17;
      rect(sx - sw2, sy - sh2*0.55, sx + sw2, sy, [150,110,70]);
      line([[sx - sw2, sy - sh2*0.55],[sx - sw2, sy - sh2]], [90,64,38], 5);
      line([[sx + sw2, sy - sh2*0.55],[sx + sw2, sy - sh2]], [90,64,38], 5);
      for (let aw = 0; aw < 5; aw++) {
        const ax = sx - sw2*1.15 + aw * (sw2*2.3/5);
        poly([[ax, sy - sh2],[ax + sw2*2.3/5, sy - sh2],[ax + sw2*2.3/5 - 4, sy - sh2*0.78],[ax - 4, sy - sh2*0.78]], aw % 2 ? [245,245,245] : st[1]);
      }
      const fruits = [[248,140,20],[120,200,60],[220,50,50],[250,200,40]];
      for (let fi = 0; fi < 7; fi++) circ(sx - sw2*0.7 + fi * sw2*0.22, sy - sh2*0.55 - 6 - (fi % 2) * 7, Math.max(4, w*0.008), fruits[(fi + si) % 4]);
    });
  } else if (loc === 'khet') {
    drawTree(w * 0.90, groundY + h*0.06, 1.05 * treeSc, wind, tod, isHorror, 0, 1);
    const sx = w * 0.60, sy = groundY + h*0.10;
    line([[sx, sy],[sx, sy - h*0.20]], [96,70,44], 5);
    line([[sx - w*0.045, sy - h*0.155],[sx + w*0.045, sy - h*0.155]], [96,70,44], 4);
    poly([[sx - w*0.038, sy - h*0.15],[sx + w*0.038, sy - h*0.15],[sx + w*0.02, sy - h*0.03],[sx - w*0.02, sy - h*0.03]], [196,84,44]);
    sphere(sx, sy - h*0.185, w*0.016, [232,196,150]);
    arcStroke(sx - w*0.02, sy - h*0.215, sx + w*0.02, sy - h*0.185, 175, 365, [120,84,40], 5);
    const hx = w * 0.14, hy = groundY + h*0.07, hw2 = w * 0.07, hh2 = h * 0.13;
    rect(hx - hw2, hy - hh2, hx + hw2, hy, [206,178,138]);
    poly([[hx - hw2*1.25, hy - hh2],[hx, hy - hh2*1.6],[hx + hw2*1.25, hy - hh2]], [160,110,52]);
  } else if (loc === 'school') {
    drawTree(w * 0.07, groundY + h*0.06, 0.95 * treeSc, wind, tod, isHorror, 0, 0);
    drawTree(w * 0.94, groundY + h*0.06, 0.95 * treeSc, wind, tod, isHorror, 0, 1);
    const bx = w * 0.50, by = groundY + h*0.07, bw = w * 0.30, bh = h * 0.30;
    rect(bx - bw/2, by - bh, bx + bw/2, by, tod === 'night' ? [120,110,96] : [232,214,178]);
    ctx.strokeStyle = rgb([110,82,52]); ctx.lineWidth = 2; ctx.strokeRect(bx - bw/2, by - bh, bw, bh);
    poly([[bx - bw*0.58, by - bh],[bx, by - bh*1.22],[bx + bw*0.58, by - bh]], [148,52,42]);
    rect(bx - w*0.028, by - bh*0.52, bx + w*0.028, by, [82,48,25]);
    [-0.36, -0.18, 0.18, 0.36].forEach(o => rect(bx + bw*o - w*0.02, by - bh*0.78, bx + bw*o + w*0.02, by - bh*0.48, tod === 'night' ? [252,218,102] : [170,215,240]));
    rect(bx - w*0.055, by - bh*1.02, bx + w*0.055, by - bh*0.90, [36,84,140]);
    const fx = bx + bw*0.62, fy = by - bh*1.28;
    line([[fx, by],[fx, fy]], [200,200,205], 3);
    const wav = Math.sin(t * 6) * 4;
    poly([[fx, fy],[fx + w*0.055, fy + 4 + wav],[fx + w*0.055, fy + h*0.055 + wav],[fx, fy + h*0.055]], [0,102,50]);
    rect(fx, fy, fx + w*0.013, fy + h*0.055, [245,245,245]);
    circ(fx + w*0.034, fy + h*0.027 + wav*0.6, Math.max(3, w*0.006), [245,245,245]);
    circ(fx + w*0.0375, fy + h*0.024 + wav*0.6, Math.max(2.4, w*0.005), [0,102,50]);
  } else {
    const shake = sc.action === 'chop' ? Math.sin(t * Math.PI * 8) * 5 : 0;
    drawTree(w * 0.13, groundY + h*0.08, 1.12 * treeSc, wind, tod, isHorror, 0, 2);
    drawTree(w * 0.36, groundY + h*0.03, 0.76 * treeSc, wind, tod, isHorror, 0, 0);
    drawTree(w * 0.80, groundY + h*0.07, 1.18 * treeSc, wind, tod, isHorror, shake, (loc === 'river' ? 3 : 1));
    drawTree(w * 0.94, groundY + h*0.04, 0.85 * treeSc, wind, tod, isHorror, 0, 0);
  }
  if (sc.hasBirds || isHorror) {
    const count = isHorror ? 4 : 3;
    for (let bi = 0; bi < count; bi++) {
      const bx = (((bi * 0.24 + t * 0.55) % 1.1) - 0.05) * w;
      const by = h * (0.16 + 0.06 * Math.sin(t * 8 + bi * 2) + (bi % 2) * 0.07);
      const flap = Math.sin(t * Math.PI * 8 + bi * 1.5) * 14;
      line([[bx - 16, by - flap],[bx, by],[bx + 16, by - flap]], isHorror ? [22,20,28] : [42,68,118], Math.max(3, w / 280));
    }
  }
  // Zinda mahol: titliyan (din mein), gaon ka dhuan, nadi ki machhli
  if (tod !== 'night') {
    for (let bi = 0; bi < 2; bi++) {
      const bx = w * (0.3 + 0.35 * bi) + Math.sin(t * 0.9 + bi * 2.4) * w * 0.05;
      const by = groundY - h * 0.05 + Math.sin(t * 1.7 + bi * 1.3) * h * 0.03;
      const flap = Math.abs(Math.sin(t * 14 + bi)) * 7;
      const bc = bi ? [240,120,180] : [250,180,60];
      ell(bx - 8 - flap*0.4, by - 5, bx - 1, by + 4, bc);
      ell(bx + 1, by - 5, bx + 8 + flap*0.4, by + 4, bc);
      line([[bx, by - 4],[bx, by + 5]], [40,32,28], 2);
    }
  }
  if (loc === 'village') {
    const cxp = w * 0.72 + w * 0.12 * 0.55, cyp = groundY + h * 0.06 - h * 0.22 * 1.65;
    for (let pi = 0; pi < 3; pi++) {
      const ph = ((t * 0.25 + pi / 3) % 1);
      ell(cxp - 6 - ph * 6, cyp - ph * h * 0.11 - 4, cxp + 6 + ph * 8, cyp - ph * h * 0.11 + 6, tod === 'night' ? [90,96,110] : [216,220,226]);
    }
  }
  if (loc === 'river') {
    const ph = t % 3.2;
    if (ph < 0.55) {
      const fx = w * 0.52, fy = groundY + h * 0.16 - Math.sin((ph / 0.55) * Math.PI) * h * 0.055;
      ell(fx - 13, fy - 5, fx + 13, fy + 5, [250,140,50]);
      poly([[fx - 12, fy],[fx - 20, fy - 7],[fx - 20, fy + 7]], [240,110,40]);
      ell(fx + 6, fy - 4, fx + 9, fy - 1, [20,20,20]);
    }
  }
  // Mausam: baarish / barf / girte patte
  if (sc.weather === 'rain') {
    ctx.strokeStyle = 'rgba(180,220,255,0.8)'; ctx.lineWidth = 2;
    for (let ri = 0; ri < 48; ri++) {
      const rx = (ri * 97 + t * 360) % w, ry = (ri * 67 + t * 880) % h;
      ctx.beginPath(); ctx.moveTo(rx, ry); ctx.lineTo(rx - 6, ry + 20); ctx.stroke();
    }
  } else if (sc.weather === 'snow') {
    for (let si = 0; si < 36; si++) {
      const sx = ((si * 113 + Math.sin(t * 5 + si) * 32) % w + w) % w, sy = (si * 79 + t * 420) % h;
      ell(sx, sy, sx + 7, sy + 7, [246,250,255]);
    }
  } else if (loc !== 'interior') {
    for (let li = 0; li < 10; li++) {
      const lx = ((95 * li + t * 420) % (w - 30)) + 15;
      const ly = ((190 + Math.sin(t * 6 + li) * 52 + li * 28) % (h - 80) + (h - 80)) % (h - 80);
      ell(lx, ly, lx + 11, ly + 6, [224,168,44]);
    }
  }
}

// ---------------------------------------------------------------------------
// Chehra (site's drawFace: jhapak, lip-sync, gaal, naak, daarhi)
// ---------------------------------------------------------------------------
function drawFace(cx, hy, hr, cfg, facing, t, isSpeaking, frontView) {
  const skin = cfg.skin, hair = cfg.hair, irisC = cfg.iris;
  const isFem = /Ladki|Maa|Rajkumari/.test(cfg.label || '');
  const earCol = lerpC(skin, [140,80,60], 0.22);
  if (frontView) {
    const er2 = Math.max(3, hr * 0.22);
    ell(cx - hr - er2/2, hy - er2, cx - hr + er2, hy + er2, earCol);
    ell(cx + hr - er2, hy - er2, cx + hr + er2/2, hy + er2, earCol);
  } else {
    const earX = cx - facing * hr * 0.92, er2 = Math.max(3, hr * 0.24);
    ell(earX - er2, hy - er2, earX + er2, hy + er2, earCol);
  }
  sphere(cx, hy, hr, skin);
  let eyeSpots;
  if (frontView) {
    const cr = Math.max(3, hr * 0.16), cheekCol = lerpC(skin, [235,110,110], 0.26);
    [-1, 1].forEach(s => {
      const ckX = cx + s * hr * 0.45, ckY = hy + hr * 0.22;
      ell(ckX - cr, ckY - cr/2, ckX + cr, ckY + cr/2, cheekCol);
    });
    eyeSpots = [[cx - hr*0.34, hr*0.23],[cx + hr*0.34, hr*0.23]];
  } else {
    const ckX = cx + facing * hr * 0.35, ckY = hy + hr * 0.22, cr = Math.max(3, hr * 0.18);
    ell(ckX - cr, ckY - cr/2, ckX + cr, ckY + cr/2, lerpC(skin, [235,110,110], 0.28));
    eyeSpots = [[cx + facing * hr*0.14, hr*0.25],[cx + facing * hr*0.56, hr*0.21]];
  }
  const blink = Math.abs(Math.sin(t * Math.PI * 0.6)) > 0.995;
  const eyeY = hy - hr * 0.12;
  eyeSpots.forEach(([ex, er]) => {
    const browY = eyeY - er * 1.35;
    arcStroke(ex - er, browY - 3, ex + er, browY + 4, 190, 350, hair, Math.max(2, hr * 0.14));
    if (blink) {
      line([[ex - er, eyeY],[ex + er, eyeY]], [35,25,20], Math.max(2, hr * 0.1));
    } else {
      ell(ex - er, eyeY - er*1.1, ex + er, eyeY + er*1.1, [250,252,255]);
      ctx.strokeStyle = rgb([45,35,30]); ctx.lineWidth = 1;
      ctx.beginPath(); ctx.ellipse(ex, eyeY, er, er*1.1, 0, 0, Math.PI*2); ctx.stroke();
      const ir = Math.max(2, er * 0.65);
      const ix = frontView ? ex : ex + facing * Math.max(1, er * 0.16);
      circ(ix, eyeY, ir, irisC);
      const pr = Math.max(1, ir * 0.52);
      circ(ix, eyeY, pr, [16,18,24]);
      const sp = Math.max(1, er * 0.25);
      ell(ix - ir/2, eyeY - ir/2, ix - ir/2 + sp, eyeY - ir/2 + sp, [255,255,255]);
      ell(ix + ir/3, eyeY + ir/4, ix + ir/3 + sp*0.7, eyeY + ir/4 + sp*0.7, [255,255,255]);
      if (isFem) for (let li = 0; li < 3; li++) {
        const lx0 = ex + (li - 1) * er * 0.55;
        line([[lx0, eyeY - er * 1.02],[lx0 + (li - 1) * er * 0.22, eyeY - er * 1.38]], [30,22,20], Math.max(1.5, hr * 0.06));
      }
    }
  });
  const nx = frontView ? cx : cx + facing * hr * 0.42, ny = hy + hr * 0.14;
  ell(nx - hr*0.13, ny - hr*0.09, nx + hr*0.13, ny + hr*0.09, lerpC(skin, [175,95,75], 0.28));
  if (cfg.beard) arcStroke(cx - hr*0.78, hy + hr*0.05, cx + hr*0.78, hy + hr*1.02, 12, 168, hair, Math.max(4, hr * 0.34));
  const mx = frontView ? cx : cx + facing * hr * 0.30, my = hy + hr * 0.46, mw = Math.max(4, hr * 0.30);
  if (isSpeaking) {
    const openAmt = Math.abs(Math.sin(t * Math.PI * 7));
    const mh = Math.max(2, hr * 0.24 * openAmt);
    ell(mx - mw, my - mh, mx + mw, my + mh, [120,32,42]);
    ctx.strokeStyle = rgb([65,20,28]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.ellipse(mx, my, mw, mh, 0, 0, Math.PI*2); ctx.stroke();
    if (mh >= 3) line([[mx - mw + 2, my - mh + 1],[mx + mw - 2, my - mh + 1]], [250,250,250], Math.max(1, mh/2));
  } else {
    arcStroke(mx - mw, my - 4, mx + mw, my + 5, 10, 170, [140,48,52], Math.max(2, hr * 0.10));
    arcStroke(mx - mw * 0.62, my + 3, mx + mw * 0.62, my + 9, 25, 155, lerpC([140,48,52], skin, 0.45), Math.max(1.5, hr * 0.06));
  }
}

// ---------------------------------------------------------------------------
// Taang (site's drawLeg: ghutna bend ke saath)
// ---------------------------------------------------------------------------
function drawLeg(hipX, hipY, phase, amp, sc, pantsCol, isBack) {
  const col = isBack ? lerpC(pantsCol, [0,0,0], 0.28) : pantsCol;
  const thigh = 17 * sc, shin = 17 * sc;
  const swing = Math.sin(phase) * (amp / 22.0);
  const kneeBend = Math.max(0, Math.cos(phase)) * (amp / 26.0);
  const kneeX = hipX + Math.sin(swing) * thigh, kneeY = hipY + Math.cos(swing) * thigh;
  const ankX = kneeX + Math.sin(swing - kneeBend) * shin, ankY = kneeY + Math.cos(swing - kneeBend) * shin;
  const wLeg = Math.max(4, 7.5 * sc);
  line([[hipX, hipY],[kneeX, kneeY]], col, wLeg);
  line([[kneeX, kneeY],[ankX, ankY]], col, Math.max(4, 6.5 * sc));
  circ(kneeX, kneeY, wLeg/2, col);
  rrect(ankX - 5*sc, ankY - 3*sc, ankX + 9*sc, ankY + 5*sc, 3, [42,26,16]);
}

// ---------------------------------------------------------------------------
// Insaan Kirdaar (site's drawHuman)
// ---------------------------------------------------------------------------
function drawHuman(cx, cy, cfg, action, t, wind, facing, extraScale, isSpeaking) {
  const sc = (cfg.scale || 1.0) * extraScale;
  const skin = cfg.skin, shirt = cfg.shirt, vest = cfg.vest, pants = cfg.pants, hair = cfg.hair;
  const hat = cfg.hat, prop = cfg.prop, glow = cfg.glow;
  let freq, amp;
  if (action === 'run') { freq = 5.2; amp = 18; }
  else if (action === 'walk' || action === 'carry' || action === 'stairs_down') { freq = 3.2; amp = 12; }
  else if (action === 'chop') { freq = 3.2; amp = 4; }
  else if (action === 'cycle') { freq = 3.4; amp = 0; }
  else { freq = 1.6; amp = 1; }
  const phase = t * Math.PI * freq;
  let bob;
  if (action === 'idle' || action === 'cycle') bob = Math.sin(t * Math.PI * 2) * (action === 'cycle' ? 0.8 : 1.4);
  else bob = Math.abs(Math.sin(phase)) * (action === 'run' ? 5 : 2.8);
  cy = Math.round(cy - bob * sc);

  if (glow) {
    const auraR = 42 * sc + Math.sin(t * Math.PI * 1.5) * 5 * sc;
    ell(cx - auraR, cy - auraR * 1.3, cx + auraR, cy + auraR * 0.9, lerpC([18,16,28], glow, 0.25));
  }
  if (action !== 'cycle') ell(cx - 28*sc, cy + 45*sc, cx + 28*sc, cy + 56*sc, [12,36,20]);

  // Pichla baazu
  const backPhase = phase + Math.PI;
  const bxArm = cx - facing * 8*sc + Math.sin(backPhase) * 10*sc;
  line([[cx - facing * 6*sc, cy - 6*sc],[bxArm, cy + 12*sc]], lerpC(shirt, [0,0,0], 0.25), Math.max(4, 5.5*sc));

  // Taangein
  if (action === 'cycle') {
    const crankX = cx + facing * 3*sc, crankY = cy + 42*sc;
    [[phase, true], [phase + Math.PI, false]].forEach(([ph, back]) => {
      const fx2 = crankX + Math.cos(ph) * 8*sc, fy2 = crankY + Math.sin(ph) * 8*sc;
      const hipX = cx + (back ? -5 : 5)*sc, hipY = cy + 14*sc;
      const kneeX = hipX + facing * 15*sc, kneeY = hipY + 17*sc;
      const pc = back ? lerpC(pants, [0,0,0], 0.2) : pants;
      line([[hipX, hipY],[kneeX, kneeY]], pc, Math.max(4, 6*sc));
      line([[kneeX, kneeY],[fx2, fy2]], pc, Math.max(4, 5.5*sc));
      circ(fx2, fy2, 3.5*sc, [40,40,46]);
    });
  } else {
    drawLeg(cx - 5*sc, cy + 14*sc, phase + Math.PI, amp, sc, pants, true);
    drawLeg(cx + 5*sc, cy + 14*sc, phase, amp, sc, pants, false);
  }

  // Lakdiyon ka gathha (kulhari wale / carry par)
  if (prop === 'axe_wood' || action === 'carry') {
    const bx = cx - facing * 18*sc, by = cy - 6*sc;
    [-10, -3, 4, 10].forEach(off => {
      line([[bx - 13*sc, by + off],[bx + 15*sc, by + off - 7]], [134,84,42], Math.max(4, 6*sc));
    });
    line([[bx - 2, by - 16],[bx + 4, by + 15]], [235,208,132], Math.max(2, 2.5*sc));
  }

  // Gardan + Dhad
  rect(cx - 5*sc, cy - 24*sc, cx + 5*sc, cy - 14*sc, lerpC(skin, [140,90,70], 0.18));
  const tw = 17*sc, th = 18*sc;
  rrect(cx - tw, cy - th, cx + tw, cy + th, 7*sc, shirt);
  if (vest) rrect(cx - 13*sc, cy - th + 1, cx + 13*sc, cy + th, 4*sc, vest);
  line([[cx - 5*sc, cy - th + 4],[cx - 5*sc, cy + th - 4]], lerpC(vest || shirt, [255,255,255], 0.25), Math.max(2, 3*sc));

  // Sar + chehra (bolte / rukay hue par saamne ki taraf)
  const headR = 19 * sc;
  const hy = cy - th - headR + 2;
  const frontView = isSpeaking || action === 'idle';
  drawFace(cx, hy, headR, cfg, facing, t, isSpeaking, frontView);

  // Baal / Topi
  const hwWind = wind * 0.35;
  if (hat === 'witch_hair') {
    poly([[cx - 22*sc, hy - 14*sc],[cx + 18*sc, hy - 18*sc],[cx - 28*sc + hwWind, hy + 34*sc],[cx - 8*sc + hwWind, hy + 28*sc]], hair);
  } else if (hat === 'woodcutter') {
    poly([[cx - 21*sc, hy - 8*sc],[cx + 21*sc, hy - 8*sc],[cx + 9*sc, hy - 27*sc],[cx - 12*sc, hy - 27*sc]], [58,86,48]);
  } else if (hat === 'turban') {
    sphere(cx, hy - 11*sc, 16*sc, [236,236,242]);
  } else if (hat === 'crown') {
    poly([[cx - 15*sc, hy - 13*sc],[cx - 12*sc, hy - 29*sc],[cx - 5*sc, hy - 19*sc],[cx, hy - 32*sc],[cx + 5*sc, hy - 19*sc],[cx + 12*sc, hy - 29*sc],[cx + 15*sc, hy - 13*sc]], [248,204,48]);
  } else if (hat === 'scarf') {
    arcStroke(cx - 19*sc, hy - 20*sc, cx + 19*sc, hy + 10*sc, 170, 370, [225,85,148], Math.max(5, 7*sc));
    poly([[cx - facing*14*sc, hy],[cx - facing*28*sc + hwWind, hy + 30*sc],[cx - facing*8*sc + hwWind, hy + 28*sc]], [225,85,148]);
  } else if (hat !== 'bald') {
    arcStroke(cx - 18*sc + hwWind, hy - 21*sc, cx + 18*sc, hy + 4*sc, 175, 365, hair, Math.max(5, 8*sc));
  }

  // Agla baazu + hathyaar/cheez
  const shX = cx + facing * 9*sc, shY = cy - 7*sc;
  let elX, elY, handX, handY;
  if (action === 'cycle') {
    elX = shX + facing * 13*sc; elY = shY + 9*sc;
    handX = cx + facing * 26*sc; handY = cy + 5*sc;
  } else if (action === 'chop') {
    const swing = Math.sin(t * Math.PI * 4);
    elX = shX + facing * 10*sc; elY = shY + 4*sc;
    handX = elX + facing * (12 + swing * 12) * sc;
    handY = elY - (6 - swing * 16) * sc;
  } else {
    elX = shX + facing * 7*sc - Math.sin(phase) * 6*sc; elY = shY + 11*sc;
    handX = elX + facing * 6*sc - Math.sin(phase) * 8*sc; handY = elY + 9*sc;
  }
  line([[shX, shY],[elX, elY]], shirt, Math.max(4, 6*sc));
  line([[elX, elY],[handX, handY]], shirt, Math.max(4, 5.5*sc));
  circ(handX, handY, 4.5*sc, skin);

  if (prop === 'axe_wood') {
    const tipX = handX + facing * 18*sc, tipY = handY - 24*sc;
    line([[handX - facing*5*sc, handY + 13*sc],[tipX, tipY]], [150,96,52], Math.max(3, 4*sc));
    poly([[tipX - 2, tipY],[tipX + facing*15*sc, tipY - 7*sc],[tipX + facing*11*sc, tipY + 10*sc]], [214,224,236]);
  } else if (prop === 'sword') {
    line([[handX, handY],[handX + facing*28*sc, handY - 28*sc]], [224,232,242], Math.max(3, 4*sc));
    line([[handX - 5, handY - 5],[handX + 7, handY + 5]], [238,188,48], Math.max(3, 4*sc));
  } else if (prop === 'staff') {
    line([[handX, handY - 22*sc],[handX + facing*4*sc, cy + 48*sc]], [122,78,42], Math.max(3, 4*sc));
  } else if (prop === 'lantern') {
    ell(handX - 10, handY + 2, handX + 10, handY + 22, [255,190,70]);
  }
}

// ---------------------------------------------------------------------------
// Janwar / Parinde (site's drawAnimal)
// ---------------------------------------------------------------------------
function drawAnimal(cx, cy, kind, action, t, facing, extraScale) {
  const sc = extraScale;
  if (kind === 'bird' || kind === 'bat') {
    const flap = Math.sin(t * Math.PI * 8) * 16 * sc;
    const by = cy - 125*sc + Math.sin(t * Math.PI * 4) * 18 * sc;
    const col = kind === 'bat' ? [28,24,38] : [55,168,238];
    const wing = kind === 'bat' ? [56,46,72] : [98,208,255];
    ell(cx - 14*sc, by - 7*sc, cx + 14*sc, by + 7*sc, col);
    poly([[cx - 4, by],[cx - 26*sc, by - 16*sc + flap],[cx + 4, by - 2]], wing);
    ell(cx + facing*7*sc, by - 3*sc, cx + facing*11*sc, by + 1*sc, kind === 'bat' ? [255,45,45] : [20,20,20]);
    return;
  }
  const osc = Math.sin(t * Math.PI * (action === 'run' ? 9 : 5)) * 12 * sc;
  ell(cx - 32*sc, cy + 38*sc, cx + 32*sc, cy + 49*sc, [12,44,22]);
  if (kind === 'animal_lion') {
    const bodyC = [214,154,58], maneC = [138,72,26];
    line([[cx - facing*26*sc, cy + 8*sc],[cx - facing*46*sc, cy - 6*sc + osc*0.5]], bodyC, Math.max(3, 4*sc));
    line([[cx - 17*sc, cy + 18*sc],[cx - 19*sc - osc, cy + 44*sc]], bodyC, Math.max(4, 6*sc));
    line([[cx + 17*sc, cy + 18*sc],[cx + 19*sc + osc, cy + 44*sc]], bodyC, Math.max(4, 6*sc));
    rrect(cx - 26*sc, cy - 2*sc, cx + 26*sc, cy + 22*sc, 10*sc, bodyC);
    const hx = cx + facing * 24*sc;
    sphere(hx, cy - 4*sc, 18*sc, maneC);
    sphere(hx + facing*3*sc, cy - 4*sc, 12*sc, bodyC);
    ell(hx + facing*5*sc, cy - 9*sc, hx + facing*10*sc, cy - 4*sc, [255,255,255]);
    ell(hx + facing*7*sc, cy - 8*sc, hx + facing*10*sc, cy - 5*sc, [20,20,20]);
  } else if (kind === 'animal_horse') {
    const bodyC = [146,96,58], darkC = [84,54,30];
    line([[cx - facing*24*sc, cy + 2*sc],[cx - facing*44*sc, cy - 14*sc + osc]], darkC, Math.max(3, 5*sc));
    line([[cx - 16*sc, cy + 18*sc],[cx - 18*sc - osc, cy + 46*sc]], bodyC, Math.max(4, 6*sc));
    line([[cx + 16*sc, cy + 18*sc],[cx + 18*sc + osc, cy + 46*sc]], bodyC, Math.max(4, 6*sc));
    rrect(cx - 28*sc, cy - 4*sc, cx + 28*sc, cy + 20*sc, 10*sc, bodyC);
    const hx = cx + facing * 34*sc;
    line([[cx + facing*20*sc, cy],[hx, cy - 26*sc]], bodyC, Math.max(6, 10*sc));
    line([[cx + facing*15*sc, cy - 3*sc],[hx - facing*5*sc, cy - 31*sc]], darkC, Math.max(3, 5*sc));
    sphere(hx + facing*3*sc, cy - 28*sc, 10*sc, bodyC);
    ell(hx + facing*6*sc, cy - 31*sc, hx + facing*9*sc, cy - 28*sc, [20,20,20]);
    line([[hx - facing*2*sc, cy - 36*sc],[hx - facing*5*sc, cy - 44*sc]], bodyC, Math.max(2, 3*sc));
  } else if (kind === 'animal_dog') {
    const bodyC = [196,150,96], darkC = [120,84,48];
    const wag = Math.sin(t * Math.PI * 10) * 8 * sc;
    line([[cx - facing*17*sc, cy + 4*sc],[cx - facing*29*sc, cy - 6*sc + wag]], bodyC, Math.max(3, 4*sc));
    line([[cx - 11*sc, cy + 12*sc],[cx - 12*sc - osc*0.6, cy + 38*sc]], bodyC, Math.max(3, 4*sc));
    line([[cx + 11*sc, cy + 12*sc],[cx + 12*sc + osc*0.6, cy + 38*sc]], bodyC, Math.max(3, 4*sc));
    rrect(cx - 19*sc, cy - 2*sc, cx + 19*sc, cy + 13*sc, 8*sc, bodyC);
    const hx = cx + facing * 20*sc;
    sphere(hx, cy - 6*sc, 9*sc, bodyC);
    ell(hx - facing*3*sc, cy - 14*sc, hx + facing*4*sc, cy - 2*sc, darkC);
    ell(hx + facing*4*sc, cy - 8*sc, hx + facing*7*sc, cy - 5*sc, [20,20,20]);
    ell(hx + facing*7*sc, cy - 3*sc, hx + facing*11*sc, cy, [40,26,20]);
  } else if (kind === 'animal_goat') {
    const bodyC = [226,224,218], darkC = [150,146,138];
    line([[cx - 13*sc, cy + 15*sc],[cx - 14*sc - osc, cy + 38*sc]], darkC, Math.max(3, 4*sc));
    line([[cx + 13*sc, cy + 15*sc],[cx + 14*sc + osc, cy + 38*sc]], darkC, Math.max(3, 4*sc));
    rrect(cx - 21*sc, cy - 2*sc, cx + 21*sc, cy + 16*sc, 9*sc, bodyC);
    const hx = cx + facing * 21*sc;
    line([[cx + facing*13*sc, cy + 2*sc],[hx, cy - 13*sc]], bodyC, Math.max(5, 7*sc));
    sphere(hx + facing*2*sc, cy - 15*sc, 8*sc, bodyC);
    arcStroke(hx - 6*sc, cy - 27*sc, hx + 4*sc, cy - 14*sc, 200, 320, darkC, Math.max(2, 3*sc));
    ell(hx + facing*3*sc, cy - 17*sc, hx + facing*6*sc, cy - 14*sc, [20,20,20]);
    line([[hx + facing*4*sc, cy - 8*sc],[hx + facing*5*sc, cy - 1*sc]], darkC, Math.max(2, 3*sc));
  } else { // animal_deer (default)
    const bodyC = [184,124,68];
    line([[cx - 15*sc, cy + 18*sc],[cx - 17*sc - osc, cy + 44*sc]], bodyC, Math.max(3, 5*sc));
    line([[cx + 15*sc, cy + 18*sc],[cx + 17*sc + osc, cy + 44*sc]], bodyC, Math.max(3, 5*sc));
    rrect(cx - 22*sc, cy, cx + 22*sc, cy + 20*sc, 9*sc, bodyC);
    const hx = cx + facing * 22*sc;
    line([[cx + facing*14*sc, cy + 4*sc],[hx, cy - 15*sc]], bodyC, Math.max(5, 8*sc));
    sphere(hx + facing*2*sc, cy - 17*sc, 9*sc, bodyC);
    ell(hx + facing*4*sc, cy - 20*sc, hx + facing*7*sc, cy - 17*sc, [20,20,20]);
    line([[hx, cy - 24*sc],[hx - 7*sc, cy - 38*sc]], [96,66,38], 2);
    line([[hx + 2, cy - 24*sc],[hx + 9*sc, cy - 38*sc]], [96,66,38], 2);
  }
}

// ---------------------------------------------------------------------------
// Cycle / Gaadi (site's drawCycle / drawCar)
// ---------------------------------------------------------------------------
function drawCycle(gx, gy, S, t, facing) {
  const fx = facing || 1, U = S, G = gy + 47 * U;
  const wheelR = 20 * U, wy = G - 20 * U;
  const rearX = gx - 38 * U * fx, frontX = gx + 38 * U * fx;
  ell(gx - 48*U, G - 3*U, gx + 48*U, G + 5*U, [10,30,18]);
  [rearX, frontX].forEach(wx => {
    arcStroke(wx - wheelR, wy - wheelR, wx + wheelR, wy + wheelR, 0, 360, [30,34,44], Math.max(2.5, 3.5*U));
    for (let k = 0; k < 3; k++) { const a = t * 7 + k * Math.PI / 3; line([[wx, wy],[wx + Math.cos(a) * (wheelR - 2*U), wy + Math.sin(a) * (wheelR - 2*U)]], [120,130,145], Math.max(1.5, 2*U)); }
    circ(wx, wy, 3.5*U, [70,78,92]);
  });
  const frame = [220, 60, 60], fw = Math.max(3, 4.5*U);
  const seatX = gx - 9*U*fx, seatY = G - 52*U, headX = gx + 27*U*fx, headY = G - 58*U, crankX = gx + 3*U*fx, crankY = G - 24*U;
  line([[rearX, wy],[seatX, seatY]], frame, fw);
  line([[seatX, seatY],[headX, headY]], frame, fw);
  line([[headX, headY],[frontX, wy]], frame, fw);
  line([[seatX, seatY],[crankX, crankY]], frame, fw);
  line([[crankX, crankY],[rearX, wy]], frame, fw);
  line([[crankX, crankY],[headX, headY]], frame, fw);
  line([[seatX - 6*U*fx, seatY - 2*U],[seatX + 5*U*fx, seatY - 2*U]], [40,40,48], Math.max(2.5, 4*U));
  line([[headX - 5*U*fx, headY - 3*U],[headX + 6*U*fx, headY - 3*U]], [40,40,48], Math.max(2.5, 3.5*U));
  const pa = t * Math.PI * 3.4;
  circ(crankX, crankY, 4*U, [60,66,78]);
  line([[crankX + Math.cos(pa)*8*U, crankY + Math.sin(pa)*8*U],[crankX - Math.cos(pa)*8*U, crankY - Math.sin(pa)*8*U]], [60,66,78], Math.max(2, 3*U));
}

function drawCar(gx, gy, S, t, driverCfg, isSpeaking) {
  const U = S, G = gy + 47 * U;
  ell(gx - 122*U, G - 3*U, gx + 122*U, G + 5*U, [10,30,18]);
  const body = [214, 64, 64];
  const wy = G - 12 * U;
  [-78, 78].forEach(off => { const wx = gx + off*U; circ(wx, wy, 12*U, [30,34,44]); circ(wx, wy, 6*U, [150,160,175]); const a = t * 9 + off; line([[wx, wy],[wx + Math.cos(a)*9.5*U, wy + Math.sin(a)*9.5*U]], [110,120,135], Math.max(1.5, 2.2*U)); });
  rrect(gx - 125*U, G - 52*U, gx + 125*U, G - 8*U, 10*U, body);
  rrect(gx - 72*U, G - 84*U, gx + 62*U, G - 46*U, 9*U, body);
  rrect(gx - 64*U, G - 79*U, gx - 8*U, G - 50*U, 4*U, [178,226,245]);
  rrect(gx + 0*U, G - 79*U, gx + 54*U, G - 50*U, 4*U, [178,226,245]);
  if (driverCfg) {
    drawFace(gx - 36*U, G - 63*U, 13*U, driverCfg, 1, t, isSpeaking, true);
    if (driverCfg.hair && !driverCfg.hat) arcStroke(gx - 49*U, G - 78*U, gx - 23*U, G - 58*U, 175, 365, driverCfg.hair, Math.max(4, 6*U));
  }
  line([[gx - 4*U, G - 48*U],[gx - 4*U, G - 12*U]], lerpC(body, [0,0,0], 0.25), Math.max(1.5, 2.2*U));
  circ(gx + 118*U, G - 38*U, 5*U, [255,224,130]);
  rect(gx - 133*U, G - 20*U, gx - 124*U, G - 13*U, [90,98,112]);
  rect(gx + 124*U, G - 20*U, gx + 133*U, G - 13*U, [90,98,112]);
}

// ---------------------------------------------------------------------------
// Scene frame — composition (adapted from the site's drawSceneFrame):
// environment, then characters placed by action/progress, vignette, caption.
// prog: 0..1 progress inside the scene. tSec: continuous animation clock.
// ---------------------------------------------------------------------------
function renderScene(targetCtx, sc, tSec, prog, opts) {
  opts = opts || {};
  ctx = targetCtx;
  const w = ctx.canvas.width, h = ctx.canvas.height;
  const wind = Math.sin(tSec * Math.PI * 0.8) * (sc.weather === 'windy' ? 26 : 14);
  drawEnvironment(w, h, sc, tSec, wind);
  const lvl = LEVEL_SPECS[sc.level] || LEVEL_SPECS.midground;
  const baseScale = (h / 384.0) * lvl.scale * 0.72;
  const baseY = h * lvl.y;
  const speaking = !!opts.speaking;

  (sc.characters || []).forEach((cid, idx) => {
    const cfg = CHARS[cid] || CHARS.ladka;
    const kind = cfg.kind || 'human';
    let cx, cy, facing = 1;
    if (sc.action === 'stairs_down' && sc.location === 'interior' && idx === 0) {
      cx = (0.14 + prog * 0.24) * w;
      cy = (0.20 + prog * 0.52) * h;
    } else if (sc.doorOpen && (sc.location === 'haveli' || sc.location === 'bhoot_bangla' || sc.location === 'village') && idx === 0) {
      cx = (0.20 + prog * 0.45) * w;
      cy = baseY;
    } else if (sc.action === 'walk' || sc.action === 'run' || sc.action === 'carry' || sc.action === 'cycle' || sc.action === 'drive') {
      const startP = 0.16 + idx * 0.14;
      const speed = sc.action === 'run' ? 0.52 : sc.action === 'cycle' ? 0.55 : sc.action === 'drive' ? 0.7 : 0.34;
      cx = (((startP + prog * speed) % 0.82) + 0.08) * w;
      cy = baseY + (idx % 2) * h * 0.025;
    } else if (sc.action === 'chop') {
      cx = 0.72 * w - idx * (w * 0.14);
      cy = baseY + (idx % 2) * h * 0.025;
    } else {
      cx = (0.36 + idx * 0.18) * w;
      cy = baseY + (idx % 2) * h * 0.025;
      facing = idx % 2 === 0 ? 1 : -1;
    }
    // Zameen par naram saya — kirdaar floating na lage
    if (kind !== 'bird' && kind !== 'bat' && sc.action !== 'stairs_down') {
      const shW = (kind === 'human' ? 30 : 40) * baseScale * (cfg.scale || 1);
      ell(cx - shW, cy + 43 * baseScale, cx + shW, cy + 53 * baseScale, [10, 30, 18]);
    }
    if (sc.action === 'drive' && idx === 0) {
      drawCar(cx, cy, baseScale * (cfg.scale || 1), tSec, kind === 'human' ? cfg : null, speaking);
    } else if (sc.action === 'cycle' && idx === 0 && kind === 'human') {
      const Sv = baseScale * (cfg.scale || 1);
      drawCycle(cx, cy, Sv, tSec, facing);
      drawHuman(cx, cy - 19 * Sv, cfg, 'cycle', tSec, wind, facing, baseScale, speaking);
    } else if (kind === 'human') {
      drawHuman(cx, cy, cfg, sc.action, tSec, wind, facing, baseScale, speaking && idx === 0);
    } else {
      drawAnimal(cx, cy, kind, sc.action, tSec, facing, baseScale);
    }
  });

  // Halki vignette — cinema jaisi gehraai (caption is ke upar saaf rehta hai)
  const vg = ctx.createRadialGradient(w/2, h/2, h*0.42, w/2, h/2, h*0.88);
  vg.addColorStop(0, 'rgba(0,0,0,0)');
  vg.addColorStop(1, 'rgba(0,0,0,0.20)');
  ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);

  // Caption strip — current line, word-wrap, zyada se zyada 2 lines
  if (opts.showCaption !== false && opts.captionText) {
    const stripH = Math.max(30, Math.round(h * 0.088));
    rect(0, h - stripH, w, h, [10,15,28]);
    const cap = String(opts.captionText);
    ctx.fillStyle = '#F1F5F9';
    ctx.font = Math.max(11, Math.round(h * 0.036)) + "px 'Segoe UI', system-ui, sans-serif";
    ctx.textBaseline = 'middle';
    const words = cap.split(/\s+/).filter(Boolean);
    const lines = []; let cur = '';
    words.forEach(wd => {
      if (ctx.measureText(cur + ' ' + wd).width > w - 28 && cur) { lines.push(cur); cur = wd; }
      else cur = cur ? cur + ' ' + wd : wd;
    });
    if (cur) lines.push(cur);
    const show = lines.slice(0, 2);
    if (lines.length > 2 && show[1]) show[1] = show[1].slice(0, Math.max(0, show[1].length - 3)) + '...';
    const lineH = stripH / (show.length + 0.6);
    show.forEach((ln, i) => ctx.fillText(ln, 14, h - stripH + lineH * (i + 0.8)));
    ctx.textBaseline = 'alphabetic';
  }
  ctx = null;
}

// Scene duration estimate (jab tak asal awaz ki duration na mile):
// alfaz ki taadad par mabni saada andaza, website wale usool ke qareeb.
function estimateSceneDuration(scene) {
  const dlg = scene && scene.lines && scene.lines[0] ? scene.lines[0].dialogue : '';
  const words = dlg ? dlg.trim().split(/\s+/).filter(Boolean).length : 6;
  return Math.max(2.8, Math.min(12, words * 0.45 + 1.4));
}

window.SceneEngine = { CHARS, LOC_NAMES, LEVEL_SPECS, renderScene, estimateSceneDuration };
