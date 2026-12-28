import * as g from './generator.js';

const $ = id => document.getElementById(id);
const el = { form: $('form'), bed: $('bed'), problem: $('problem'), status: $('status'), go: $('go'), nuts: $('nuts'), plan: $('plan') };
const KEY = 'gridfinity-stack';
const P2S = 256;

function read() {
  const tuned = el.form.printer.value === 'p2s';
  const n = id => ($(id).value.trim() === '' ? NaN : Number($(id).value));
  return { tuned, bedX: tuned ? P2S : n('bedX'), bedY: tuned ? P2S : n('bedY'), nx: n('nx'), ny: n('ny'), stack: n('stack'), ears: $('ears').checked };
}

function problems(o) {
  const bad = {}, whole = v => Number.isInteger(v) && v >= 1;
  for (const k of ['bedX', 'bedY']) if (!(o[k] >= 44 && o[k] <= 1000)) bad[k] = 'Enter a bed size from 44 to 1000 mm.';
  if (!Object.keys(bad).length) for (const [k, b, w] of [['nx', 'bedX', 'wide'], ['ny', 'bedY', 'deep']]) {
    const max = g.maxCells(o[b]);
    if (!whole(o[k]) || o[k] > max) bad[k] = `Enter 1 to ${max} cells ${w} for this bed.`;
  }
  if (!whole(o.stack) || o.stack > g.MAX_STACK) bad.stack = `Enter 1 to ${g.MAX_STACK} plates.`;
  return bad;
}

const mm = x => x.toFixed(1).replace(/\.0$/, '');

function draw(o) {
  const { bedX: X, bedY: Y, nx, ny } = o, cx = X / 2, cy = Y / 2, w = g.tileSize(nx), d = g.tileSize(ny), P = g.PITCH;
  let s = `<rect width="${X}" height="${Y}" rx="4" fill="var(--bed)"/>`, grid = '';
  for (let x = X / 2 % 20; x < X; x += 20) grid += `M${x} 0V${Y}`;
  for (let y = Y / 2 % 20; y < Y; y += 20) grid += `M0 ${y}H${X}`;
  s += `<path d="${grid}" stroke="var(--bedline)" stroke-width=".5" fill="none"/>`;
  if (o.ears) s += `<clipPath id="b"><rect x="1" y="1" width="${X - 2}" height="${Y - 2}"/></clipPath><g clip-path="url(#b)" fill="var(--ear)">` +
    g.earCentres(nx, ny).map(([x, y]) => `<circle cx="${cx + x}" cy="${cy - y}" r="${g.EAR_R}"/>`).join('') + '</g>';
  // plate with its open cells; the bed shows through
  const rr = (x, y, a, b, r) => `M${x + r} ${y}h${a - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${b - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${a - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${b - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;
  let p = rr(cx - w / 2, cy - d / 2, w, d, 4);
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) p += rr(cx + (i - nx / 2) * P + 2.85, cy + (j - ny / 2) * P + 2.85, P - 5.7, P - 5.7, 1.15);
  s += `<path d="${p}" fill-rule="evenodd" fill="var(--petg)"/>`;
  if (o.stack > 1) {
    const t = g.TOWER, tx = cx + g.towerCell(nx), ty = cy - g.towerCell(ny), b = g.TOWER_BRIM;
    s += `<rect x="${tx - t / 2 - b}" y="${ty - t / 2 - b}" width="${t + 2 * b}" height="${t + 2 * b}" rx="4" fill="var(--pla)" opacity=".35"/><rect x="${tx - t / 2}" y="${ty - t / 2}" width="${t}" height="${t}" rx="3" fill="var(--pla)"/>`;
  }
  el.plan.setAttribute('viewBox', `0 0 ${X} ${Y}`);
  el.plan.innerHTML = `<title id="planname">Top view: ${nx} by ${ny} cells centred on a ${mm(X)} by ${mm(Y)} mm bed</title>` + s;
}

let busy = false;
function refresh() {
  const o = read(), bad = problems(o), ok = !Object.keys(bad).length;
  el.bed.hidden = o.tuned; $('p2snotes').hidden = !o.tuned; $('othernotes').hidden = o.tuned;
  for (const id of ['bedX', 'bedY', 'nx', 'ny', 'stack']) $(id).setAttribute('aria-invalid', id in bad);
  el.problem.textContent = Object.values(bad)[0] || '';
  if (!bad.bedX && !bad.bedY) {
    $('nx').max = g.maxCells(o.bedX); $('ny').max = g.maxCells(o.bedY);
    $('limit').textContent = `Up to ${g.maxCells(o.bedX)} by ${g.maxCells(o.bedY)} on a ${mm(o.bedX)} by ${mm(o.bedY)} mm bed.`;
  }
  el.go.disabled = busy || !ok;
  const nuts = ok ? g.peanutCount(o) : 0;
  el.nuts.disabled = busy || !nuts;
  el.nuts.textContent = nuts ? `Download ${nuts} peanuts` : 'Download peanuts';
  $('earkey').hidden = !o.ears;
  $('towerkey').textContent = o.stack === 1 ? 'No prime tower needed' : o.tuned ? 'Prime tower' : 'Suggested prime tower spot';
  if (!ok) return;
  draw(o);
  const facts = [
    ['Each plate', `${mm(g.tileSize(o.nx))} × ${mm(g.tileSize(o.ny))} mm`],
    ['Stack height', `${mm(g.stackHeight(o.stack))} mm`],
    ['Filament changes', String(2 * (o.stack - 1))],
    ['Bed hold', o.ears ? (g.brimFits(o) ? 'Ears' : 'Ears, cut short at the bed edge') : g.brimFits(o) ? 'Automatic brim' : 'None. No room for a brim'],
  ];
  $('facts').innerHTML = facts.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join('');
  try { localStorage.setItem(KEY, JSON.stringify(o)); } catch {}
}

let worker, seq = 0;
function run(kind, options) {
  worker ??= new Worker('./worker.js', { type: 'module' });
  const id = ++seq;
  return new Promise((yes, no) => {
    worker.onmessage = ({ data }) => { if (data.id === id) data.error ? no(new Error(data.error)) : yes(data); };
    worker.onerror = () => { worker.terminate(); worker = null; no(new Error('The generator could not start. Try a current version of Chrome, Edge, Firefox or Safari.')); };
    worker.postMessage({ id, kind, options });
  });
}

async function make(kind, options) {
  if (busy) return;
  busy = true; refresh();
  el.status.textContent = 'Building the file…';
  try {
    const { blob, name } = await run(kind, options);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    el.status.textContent = `Downloaded ${name}`;
  } catch (e) { el.status.textContent = e.message; }
  busy = false; refresh();
}

el.form.addEventListener('input', () => { el.status.textContent = ''; refresh(); });
el.form.addEventListener('submit', e => { e.preventDefault(); const o = read(); if (!Object.keys(problems(o)).length) make('stack', o); });
el.nuts.addEventListener('click', () => { const o = read(); make('peanuts', { count: g.peanutCount(o), bedX: o.bedX, bedY: o.bedY }); });

try {
  const o = JSON.parse(localStorage.getItem(KEY));
  if (o) {
    el.form.printer.value = o.tuned ? 'p2s' : 'other';
    for (const k of ['bedX', 'bedY', 'nx', 'ny', 'stack']) if (o[k]) $(k).value = o[k];
    $('ears').checked = !!o.ears;
  }
} catch {}
refresh();
