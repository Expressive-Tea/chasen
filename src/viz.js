// Graph diagrams and a live inspector. Dev tooling: the runtime never imports this file.
//   toMermaid(g.view()) / toDOT(g.view())   static diagrams (server and client coloured, boundary marked)
//   inspect(g)                              a floating SVG panel that lights up what each update touched and says why
const SERVER = '#4f7d3a', CLIENT = '#2f6db5';
const nid = (name) => 'n' + [...name].map((c) => (/[\w]/.test(c) ? c : '_' + c.charCodeAt(0))).join('');
const label = (name, max = 28) => (name.length > max ? name.slice(0, max - 1) + '…' : name);
const q = (s) => s.replace(/"/g, '#quot;');

export function toMermaid(view) {
  const out = ['flowchart LR', `  classDef server fill:${SERVER},color:#fff`, `  classDef client fill:${CLIENT},color:#fff`, '  classDef boundary stroke:#e0a100,stroke-width:3px'];
  const b = new Set(view.boundary);
  for (const n of view.nodes) {
    out.push(n.kind === 'source' ? `  ${nid(n.name)}(["${q(n.name)}"])` : `  ${nid(n.name)}["${q(n.name)}"]`);
    out.push(`  class ${nid(n.name)} ${n.where}${b.has(n.name) ? ',boundary' : ''}`);
  }
  for (const n of view.nodes) for (const d of n.needs) out.push(`  ${nid(d)} --> ${nid(n.name)}`);
  return out.join('\n');
}

export function toDOT(view) {
  const b = new Set(view.boundary);
  const out = ['digraph chasen {', '  rankdir=LR;', '  node [style=filled, fontcolor=white, fontname="Helvetica"];'];
  for (const n of view.nodes) {
    const style = ['filled', n.internal && 'dashed'].filter(Boolean).join(',');
    out.push(`  "${n.name}" [shape=${n.kind === 'source' ? 'ellipse' : 'box'}, style="${style}", fillcolor="${n.where === 'server' ? SERVER : CLIENT}"${b.has(n.name) ? ', color="#e0a100", penwidth=3' : ''}];`);
  }
  for (const n of view.nodes) for (const d of n.needs) out.push(`  "${d}" -> "${n.name}";`);
  out.push('}');
  return out.join('\n');
}

// Columns by depth (a node sits right of everything it needs), rows by graph order.
export function layout(view) {
  const depth = {}, pos = {};
  for (const n of view.nodes) depth[n.name] = n.needs.length ? 1 + Math.max(...n.needs.map((d) => depth[d] ?? 0)) : 0;
  const rows = [];
  for (const n of view.nodes) { const c = depth[n.name]; rows[c] = (rows[c] ?? 0) + 1; pos[n.name] = { col: c, row: rows[c] - 1 }; }
  return { pos, cols: rows.length, rows: Math.max(0, ...rows) };
}

const SVG = 'http://www.w3.org/2000/svg';
const W = 190, H = 26, GX = 40, GY = 10;
export function inspect(g, { root = document.body, internal = true } = {}) {
  const box = document.createElement('div');
  box.setAttribute('style', 'position:fixed;right:12px;bottom:12px;z-index:99999;max-width:70vw;max-height:60vh;overflow:auto;background:#fff;border:1px solid #ccc;border-radius:8px;box-shadow:0 4px 18px #0003;font:12px/1.4 ui-monospace,monospace;color:#222');
  box.innerHTML = `<div style="display:flex;gap:10px;align-items:center;padding:6px 10px;border-bottom:1px solid #eee;position:sticky;top:0;background:#fff">
    <b>chasen graph</b><span style="color:${SERVER}">■ server</span><span style="color:${CLIENT}">■ client</span><span style="color:#e0a100">▢ boundary</span>
    <span data-n style="color:#888"></span><button data-x style="margin-left:auto">–</button></div>
    <div data-why style="padding:4px 10px;color:#555;white-space:pre-wrap">Click something in the page: the nodes it touched light up here.</div><div data-svg></div>`;
  root.append(box);
  const $ = (s) => box.querySelector(s);
  $('[data-x]').onclick = () => { const s = $('[data-svg]').style; s.display = s.display ? '' : 'none'; };
  let shapes = {}, key = '';
  const draw = () => {
    const view = g.view();
    if (!internal) { const keep = new Set(view.nodes.filter((n) => !n.internal).map((n) => n.name)); view.nodes = view.nodes.filter((n) => keep.has(n.name)).map((n) => ({ ...n, needs: n.needs.filter((d) => keep.has(d)) })); }
    const k = view.nodes.map((n) => n.name).join('|');
    if (k === key) return;
    key = k;
    const { pos, cols, rows } = layout(view), b = new Set(view.boundary);
    const svg = document.createElementNS(SVG, 'svg');
    svg.setAttribute('width', cols * (W + GX)); svg.setAttribute('height', rows * (H + GY) + GY);
    const xy = (n) => ({ x: pos[n].col * (W + GX) + 8, y: pos[n].row * (H + GY) + GY });
    const el = (tag, attrs, parent = svg) => { const e = document.createElementNS(SVG, tag); for (const a in attrs) e.setAttribute(a, attrs[a]); parent.append(e); return e; };
    for (const n of view.nodes) for (const d of n.needs) {
      const a = xy(d), z = xy(n.name);
      el('path', { d: `M${a.x + W},${a.y + H / 2} C${a.x + W + GX / 2},${a.y + H / 2} ${z.x - GX / 2},${z.y + H / 2} ${z.x},${z.y + H / 2}`, fill: 'none', stroke: '#bbb' });
    }
    shapes = {};
    for (const n of view.nodes) {
      const p = xy(n.name), grp = el('g', { style: 'cursor:pointer' });
      const r = el('rect', { x: p.x, y: p.y, width: W, height: H, rx: n.kind === 'source' ? 13 : 4, fill: n.where === 'server' ? SERVER : CLIENT,
        stroke: b.has(n.name) ? '#e0a100' : 'none', 'stroke-width': 3, 'stroke-dasharray': n.internal ? '4 3' : '', opacity: n.internal ? 0.75 : 1 }, grp);
      el('text', { x: p.x + 8, y: p.y + 17, fill: '#fff' }, grp).textContent = label(n.name);
      el('title', {}, grp).textContent = n.name;
      grp.onclick = () => { $('[data-why]').textContent = `${n.name} (${n.kind}, ${n.where})\nvalue: ${preview(g.values[n.name])}\nwhy: ${g.explain(n.name)}`; };
      shapes[n.name] = r;
    }
    $('[data-svg]').replaceChildren(svg);
    $('[data-n]').textContent = `${view.nodes.length} nodes`;
  };
  draw();
  g.watch((changed) => {
    draw();
    for (const n of changed) { const r = shapes[n]; if (!r) continue; r.setAttribute('fill', '#e0a100'); setTimeout(() => r.setAttribute('fill', g.where(n) === 'server' ? SERVER : CLIENT), 700); }
    const last = changed.filter((n) => !g.view().nodes.some((m) => m.needs.includes(n) && changed.includes(m.name)));
    $('[data-why]').textContent = changed.length ? last.map((n) => g.explain(n)).join('\n') : 'nothing changed (equal values stop propagation)';
  });
  return box;
}

function preview(v) {
  try { const s = JSON.stringify(v); return s === undefined ? String(v) : s.length > 120 ? s.slice(0, 119) + '…' : s; } catch { return String(v); }
}
