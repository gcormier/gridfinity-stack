// Geometry and 3MF writing. No DOM access, so it runs in a worker and in Node tests.

export const PITCH = 42;            // Gridfinity cell
export const PLATE_H = 3.6;         // plate height after trimming the sharp top ridge
export const SEP_H = 0.2;           // separator: one layer
export const STEP = PLATE_H + SEP_H;
export const MAX_STACK = 20;
export const BED_MARGIN = 1;        // keep this far from the bed edge
export const EAR_R = 7.5;
export const EAR_H = 0.2;           // one layer
// Outer size of the prime tower, without brim. With rib wall on, Bambu Studio ignores the width setting
// and sizes the tower from the purge volumes, so this is measured from a sliced project.
export const TOWER = 29.4;
export const TOWER_BRIM = 2;

const R = 4;                        // socket corner radius at the 42 mm line
const INSET = 0.05;                 // trim per outside edge so tiles don't bind
const CLEARANCE = 0.15;             // peanut fit, per side
const SEP_GROW = 0.2;
const LOBE_R = 1.75, LOBE_Y = 2.6, NECK = 1.8;
const PEANUT_H = 2.2, POCKET_H = 2.4;
const SEG = 32;

// Horizontal distance from the 42 mm line to the socket wall at height z.
const wallOffset = z => (z < 0.7 ? 2.85 - z : z < 2.5 ? 2.15 : 4.65 - z);

export const tileSize = n => n * PITCH - 2 * INSET;
export const stackHeight = n => n * STEP - SEP_H;
export const maxCells = bed => Math.max(0, Math.floor((bed - 2 * BED_MARGIN + 2 * INSET) / PITCH));
// A 5 mm brim needs room on both sides; otherwise it is switched off.
export const brimFits = ({ nx, ny, bedX, bedY }) =>
  tileSize(nx) + 12 <= bedX && tileSize(ny) + 12 <= bedY;

// Centre of the cell nearest the middle of the grid, relative to the grid centre.
export const towerCell = n => (n % 2 ? 0 : PITCH / 2);

// Most peanuts any rectangular-ish layout of the tiles can use, plus about 10 % spare.
export function peanutCount({ nx, ny, stack }) {
  let most = 0;
  for (let cols = 1; cols <= stack; cols++) {
    const rows = Math.ceil(stack / cols);
    most = Math.max(most, (stack - rows) * (ny - 1) + (stack - cols) * (nx - 1));
  }
  if (nx * ny === 1) return 0;
  most = Math.max(most, Math.max(nx, ny) - 1);
  return Math.ceil(most * 1.1);
}

export function check({ nx, ny, stack, bedX, bedY }) {
  for (const v of [nx, ny, stack]) if (!Number.isInteger(v) || v < 1) throw new Error('Grid and stack must be whole numbers of 1 or more.');
  if (nx > maxCells(bedX) || ny > maxCells(bedY)) throw new Error('That grid does not fit the bed.');
  if (stack > MAX_STACK) throw new Error(`Stacks go up to ${MAX_STACK} plates.`);
}

function roundedRect(w, d, r) {
  const pts = [], q = SEG / 4;
  [[1, 1], [-1, 1], [-1, -1], [1, -1]].forEach(([sx, sy], c) => {
    for (let i = 0; i <= q; i++) {
      const a = ((c + i / q) * Math.PI) / 2;
      pts.push([sx * (w / 2 - r) + r * Math.cos(a), sy * (d / 2 - r) + r * Math.sin(a)]);
    }
  });
  return pts;
}

// One watertight prism with the whole Gridfinity profile, used to cut a socket.
function socketCutter({ Manifold, Mesh }) {
  const zs = [-0.5, 0.7, 2.5, PLATE_H + 0.5];
  const offs = [wallOffset(0) + 0.5, wallOffset(0.7), wallOffset(0.7), wallOffset(PLATE_H) - 0.5];
  // below the bed the wall simply continues at 45 degrees
  const rings = zs.map((z, i) => roundedRect(PITCH - 2 * offs[i], PITCH - 2 * offs[i], R - offs[i]).map(p => [...p, z]));
  const n = rings[0].length, v = rings.flat(2), t = [];
  for (let k = 0; k < rings.length - 1; k++)
    for (let i = 0; i < n; i++) {
      const a = k * n + i, b = k * n + ((i + 1) % n);
      t.push(a, b, b + n, a, b + n, a + n);
    }
  const top = (rings.length - 1) * n;
  for (let i = 1; i < n - 1; i++) t.push(0, i + 1, i, top, top + i, top + i + 1);
  return new Manifold(new Mesh({ numProp: 3, vertProperties: new Float32Array(v), triVerts: new Uint32Array(t) }));
}

const peanut2d = ({ CrossSection }, grow = 0) => {
  const s = CrossSection.union([
    CrossSection.circle(LOBE_R, SEG).translate([0, LOBE_Y]),
    CrossSection.circle(LOBE_R, SEG).translate([0, -LOBE_Y]),
    CrossSection.square([NECK, 2 * LOBE_Y], true),
  ]);
  return grow ? s.offset(grow, 'Miter', 2) : s;
};

function pocketPlaces(nx, ny) {
  const out = [];
  for (let i = 1; i < nx; i++) for (const s of [-1, 1]) out.push([i * PITCH - (nx * PITCH) / 2, (s * ny * PITCH) / 2, 0]);
  for (let j = 1; j < ny; j++) for (const s of [-1, 1]) out.push([(s * nx * PITCH) / 2, j * PITCH - (ny * PITCH) / 2, 90]);
  return out;
}
function cellCentres(nx, ny) {
  const out = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) out.push([(i - (nx - 1) / 2) * PITCH, (j - (ny - 1) / 2) * PITCH]);
  return out;
}

// Ear outlines, also used by the on-page preview. Centre sits on the rounded corner.
export function earCentres(nx, ny) {
  const back = R - INSET - (R - INSET) / Math.SQRT2;
  const x = tileSize(nx) / 2 - back, y = tileSize(ny) / 2 - back;
  return [[x, y], [-x, y], [-x, -y], [x, -y]];
}

function parts(wasm, o) {
  const { Manifold, CrossSection } = wasm;
  const { nx, ny, bedX, bedY } = o;
  const poly = pts => new CrossSection([pts]);
  const outline = poly(roundedRect(tileSize(nx), tileSize(ny), R - INSET));
  const centres = cellCentres(nx, ny), places = pocketPlaces(nx, ny);
  const at = (shape, list) => list.map(([x, y, a]) => (a ? shape.rotate(a) : shape).translate([x, y]));

  const cutter = socketCutter(wasm);
  const pocket = Manifold.union([
    peanut2d(wasm, CLEARANCE).extrude(POCKET_H + 0.5).translate([0, 0, -0.5]),
    peanut2d(wasm, CLEARANCE + 0.2).extrude(0.7).translate([0, 0, -0.5]),   // lead-in
  ]);
  const cuts = centres.map(([x, y]) => cutter.translate([x, y, 0]))
    .concat(places.map(([x, y, a]) => pocket.rotate([0, 0, a]).translate([x, y, 0])));
  const plate = Manifold.difference([outline.extrude(PLATE_H), ...cuts]);

  const openings = z => {
    const off = wallOffset(z);
    return at(poly(roundedRect(PITCH - 2 * off, PITCH - 2 * off, R - off)), centres);
  };
  const pockets2d = at(peanut2d(wasm, CLEARANCE + 0.2), places);
  const film = (z, holes) => {
    const face = CrossSection.difference([outline, ...openings(z), ...holes]);
    let f = face.offset(SEP_GROW, 'Miter', 2).intersect(outline);
    if (holes.length) f = CrossSection.difference([f, ...holes]);
    return f.extrude(SEP_H);
  };

  let first = plate;
  if (o.ears) {
    const bed = CrossSection.square([bedX - 2 * BED_MARGIN, bedY - 2 * BED_MARGIN], true);
    // overlap 1 mm into the solid wall so the ear is fused to the plate, and stay out of the cell
    const inner = outline.offset(-1, 'Round', 2, SEG);
    const discs = CrossSection.union(at(CrossSection.circle(EAR_R, 64), earCentres(nx, ny)));
    first = plate.add(discs.intersect(bed).subtract(inner).extrude(EAR_H));
  }
  return { plate, first, top: film(PLATE_H, []), bottom: film(0, pockets2d) };
}

const raw = m => {
  const mesh = m.getMesh();
  return { v: mesh.vertProperties, p: mesh.numProp, t: mesh.triVerts };
};

// Copies are placed by coordinates: upright, or turned over about X so matching faces meet.
export function buildStack(wasm, o) {
  check(o);
  const s = parts(wasm, o);
  for (const m of Object.values(s)) if (m.status() !== 'NoError' || m.isEmpty()) throw new Error('Geometry failed: ' + m.status());
  const first = raw(s.first), plate = raw(s.plate), top = raw(s.top), bottom = raw(s.bottom);
  const plates = [], separators = [];
  for (let i = 0; i < o.stack; i++) {
    plates.push({ mesh: i ? plate : first, z: i * STEP, flip: i % 2 === 1 });
    if (i) separators.push({ mesh: i % 2 ? top : bottom, z: i * STEP - SEP_H, flip: false });
  }
  const volume = { plates: s.first.volume() + (o.stack - 1) * s.plate.volume(), separators: 0 };
  for (let i = 1; i < o.stack; i++) volume.separators += (i % 2 ? s.top : s.bottom).volume();
  return { plates, separators, volume };
}

export function buildPeanuts(wasm, { count, bedX, bedY }) {
  const mesh = raw(peanut2d(wasm).extrude(PEANUT_H));
  const cols = Math.min(Math.ceil(Math.sqrt(count * 13 / 7)), Math.floor((bedX - 20) / 7));
  const rows = Math.ceil(count / cols);
  if (rows * 13 > bedY - 20) throw new Error('Too many peanuts for one plate.');
  return Array.from({ length: count }, (_, n) => ({
    mesh, z: 0, flip: false,
    x: ((n % cols) - (cols - 1) / 2) * 7, y: (Math.floor(n / cols) - (rows - 1) / 2) * 13,
  }));
}

/* ---------- 3MF ---------- */

const num = x => { const s = x.toFixed(5).replace(/\.?0+$/, ''); return s === '-0' ? '0' : s; };

function* meshXml(items, zc) {
  yield '<mesh><vertices>\n';
  let buf = '';
  for (const { mesh, z, flip, x = 0, y = 0 } of items) {
    const { v, p } = mesh;
    for (let i = 0; i < v.length; i += p) {
      const vy = flip ? -v[i + 1] : v[i + 1], vz = flip ? PLATE_H - v[i + 2] : v[i + 2];
      buf += `<vertex x="${num(v[i] + x)}" y="${num(vy + y)}" z="${num(vz + z - zc)}"/>\n`;
      if (buf.length > 65536) { yield buf; buf = ''; }
    }
  }
  yield buf + '</vertices><triangles>\n';
  buf = '';
  let base = 0;
  for (const { mesh } of items) {
    const { t } = mesh;
    for (let i = 0; i < t.length; i += 3) {
      buf += `<triangle v1="${t[i] + base}" v2="${t[i + 1] + base}" v3="${t[i + 2] + base}"/>\n`;
      if (buf.length > 65536) { yield buf; buf = ''; }
    }
    base += mesh.v.length / mesh.p;
  }
  yield buf + '</triangles></mesh>';
}
const faces = items => items.reduce((n, i) => n + i.mesh.t.length / 3, 0);

const CORE = 'xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"';
const BBS = 'xmlns:BambuStudio="http://schemas.bambulab.com/package/2021"';
const PROD = 'xmlns:p="http://schemas.microsoft.com/3dmanufacturing/production/2015/06" requiredextensions="p"';
const XML = '<?xml version="1.0" encoding="UTF-8"?>\n';
const TYPES = XML + '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/><Default Extension="config" ContentType="text/xml"/></Types>';
const rels = target => XML + `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="${target}" Id="rel-1" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>`;
const meta = o => Object.entries(o).map(([k, v]) => `<metadata key="${k}" value="${v}"/>`).join('\n      ');

const PLATE_SETTINGS = { extruder: 1, wall_loops: 2, sparse_infill_density: '100%', sparse_infill_pattern: 'concentric' };
const SEP_SETTINGS = {
  extruder: 2, wall_loops: 1, top_shell_layers: 0, bottom_shell_layers: 0,
  sparse_infill_density: '100%', sparse_infill_pattern: 'zig-zag',
  skin_infill_density: '100%', skeleton_infill_density: '100%',
  top_surface_pattern: 'zig-zag', bottom_surface_pattern: 'zig-zag', bridge_angle: 45,
};

export const stackName = o => `gridfinity_${o.nx}x${o.ny}_stack_of_${o.stack}${o.ears ? '_ears' : ''}`;

// template: the tuned P2S project settings, or null for a file any slicer profile can use.
export function stackFiles(built, o, template) {
  const name = stackName(o), H = stackHeight(o.stack), zc = H / 2;
  const list = [{ id: 1, label: 'Plates', items: built.plates, set: PLATE_SETTINGS }];
  if (built.separators.length) list.push({ id: 2, label: 'Separator', items: built.separators, set: SEP_SETTINGS });
  const move = `1 0 0 0 1 0 0 0 1 0 0 ${num(zc)}`;
  const place = `1 0 0 0 1 0 0 0 1 ${num(o.bedX / 2)} ${num(o.bedY / 2)} 0`;
  const uuid = (a, b) => `${a.toString(16).padStart(8, '0')}-${b}`;
  const PART = 'b206-40ff-9872-83e8017abed1', OBJ = '81cb-4c03-9d28-80fed5dfa1dc';

  function* objects() {
    yield XML + `<model unit="millimeter" xml:lang="en-US" ${CORE} ${BBS} ${PROD}>\n<metadata name="BambuStudio:3mfVersion">1</metadata>\n<resources>\n`;
    for (const p of list) {
      yield `<object id="${p.id}" p:UUID="${uuid(0x10000 + p.id, OBJ)}" type="model">`;
      yield* meshXml(p.items, zc);
      yield '</object>\n';
    }
    yield '</resources><build/></model>';
  }
  const model = XML + `<model unit="millimeter" xml:lang="en-US" ${CORE} ${BBS} ${PROD}>
${template ? '<metadata name="Application">BambuStudio-02.09.02.65</metadata>\n' : ''}<metadata name="BambuStudio:3mfVersion">1</metadata>
<metadata name="Title">${name}</metadata>
<resources><object id="3" p:UUID="00000001-61cb-4c03-9d28-80fed5dfa1dc" type="model"><components>
${list.map(p => `<component p:path="/3D/Objects/stack.model" objectid="${p.id}" p:UUID="${uuid(0x10000 + p.id, PART)}" transform="${move}"/>`).join('\n')}
</components></object></resources>
<build p:UUID="2c7c17d8-22b5-4d84-8835-1976022ea369"><item objectid="3" p:UUID="00000003-b1ec-4553-aec9-835e5b724bb4" transform="${place}" printable="1"/></build>
</model>`;

  const objectSet = { name, extruder: 1 };
  if (o.ears || !brimFits(o)) objectSet.brim_type = 'no_brim';
  const settings = XML + `<config>
  <object id="3">
    ${meta(objectSet)}
    <metadata face_count="${list.reduce((n, p) => n + faces(p.items), 0)}"/>
${list.map((p, i) => `    <part id="${p.id}" subtype="normal_part">
      ${meta({ name: p.label, matrix: `1 0 0 0 0 1 0 0 0 0 1 ${num(zc)} 0 0 0 1`, source_object_id: 0, source_volume_id: i, source_offset_x: 0, source_offset_y: 0, source_offset_z: num(zc), ...p.set })}
      <mesh_stat face_count="${faces(p.items)}" edges_fixed="0" degenerate_facets="0" facets_removed="0" facets_reversed="0" backwards_edges="0"/>
    </part>`).join('\n')}
  </object>
  <plate>
    ${meta({ plater_id: 1, plater_name: '', locked: 'false', filament_map_mode: 'Auto For Flush' })}
    <model_instance>
      ${meta({ object_id: 3, instance_id: 0, identify_id: 1 })}
    </model_instance>
  </plate>
  <assemble>
    <assemble_item object_id="3" instance_id="0" transform="${place}" offset="0 0 0"/>
  </assemble>
</config>`;

  const files = [
    ['[Content_Types].xml', TYPES],
    ['_rels/.rels', rels('/3D/3dmodel.model')],
    ['3D/3dmodel.model', model],
    ['3D/_rels/3dmodel.model.rels', rels('/3D/Objects/stack.model')],
    ['3D/Objects/stack.model', objects()],
    ['Metadata/model_settings.config', settings],
  ];
  if (template) {
    const t = towerPosition(o);
    files.push(['Metadata/project_settings.config', JSON.stringify({ ...template, wipe_tower_x: [num(t.x)], wipe_tower_y: [num(t.y)] }, null, 4)]);
  }
  return files;
}

// Corner of the prime tower that centres it in its cell.
export function towerPosition({ nx, ny, bedX, bedY }) {
  return { x: bedX / 2 + towerCell(nx) - TOWER / 2, y: bedY / 2 + towerCell(ny) - TOWER / 2 };
}

export function peanutFiles(items, { bedX, bedY }) {
  function* model() {
    yield XML + `<model unit="millimeter" xml:lang="en-US" ${CORE}>\n<metadata name="Title">gridfinity_peanuts_x${items.length}</metadata>\n<resources><object id="1" name="Peanuts" type="model">`;
    yield* meshXml(items, 0);
    yield `</object></resources><build><item objectid="1" transform="1 0 0 0 1 0 0 0 1 ${num(bedX / 2)} ${num(bedY / 2)} 0"/></build></model>`;
  }
  return [['[Content_Types].xml', TYPES], ['_rels/.rels', rels('/3D/3dmodel.model')], ['3D/3dmodel.model', model()]];
}

/* ---------- zip, using the browser's own deflate ---------- */

const CRC = new Uint32Array(256).map((_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n; });

export async function zip(files) {
  const enc = new TextEncoder(), out = [], dir = [];
  let at = 0;
  const now = new Date();
  const time = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  const date = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  for (const [name, body] of files) {
    let crc = -1, size = 0;
    const chunks = typeof body === 'string' ? [body] : body;
    const it = chunks[Symbol.iterator]();
    const src = new ReadableStream({
      pull(c) {
        const n = it.next();
        if (n.done) return c.close();
        const b = enc.encode(n.value);
        for (let i = 0; i < b.length; i++) crc = CRC[(crc ^ b[i]) & 255] ^ (crc >>> 8);
        size += b.length;
        c.enqueue(b);
      },
    });
    const packed = new Uint8Array(await new Response(src.pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer());
    const nm = enc.encode(name);
    const fields = [20, 0x800, 8, time, date];
    const local = new DataView(new ArrayBuffer(30)), cen = new DataView(new ArrayBuffer(46));
    local.setUint32(0, 0x04034b50, true); cen.setUint32(0, 0x02014b50, true); cen.setUint16(4, 20, true);
    fields.forEach((f, i) => { local.setUint16(4 + 2 * i, f, true); cen.setUint16(6 + 2 * i, f, true); });
    [(crc ^ -1) >>> 0, packed.length, size].forEach((f, i) => { local.setUint32(14 + 4 * i, f, true); cen.setUint32(16 + 4 * i, f, true); });
    local.setUint16(26, nm.length, true); cen.setUint16(28, nm.length, true); cen.setUint32(42, at, true);
    out.push(local, nm, packed); dir.push(cen, nm);
    at += 30 + nm.length + packed.length;
  }
  const dirSize = dir.reduce((n, d) => n + d.byteLength, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true);
  end.setUint32(12, dirSize, true); end.setUint32(16, at, true);
  return new Blob([...out, ...dir, end], { type: 'model/3mf' });
}
