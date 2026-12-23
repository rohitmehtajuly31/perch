// Arranges linked boxes in tidy rows (or columns). Shared by the Tidy button and AI diagrams.
(function (root) {
  function layout(nodes, links, opt) {
    const { gapX = 60, gapY = 80, across = false } = opt || {}, by = {}, out = {}, inn = {};
    nodes.forEach(n => { by[n.id] = n; out[n.id] = []; inn[n.id] = []; });
    const state = {}, edges = [];
    links.forEach(([a, b]) => { if (by[a] && by[b] && a !== b) out[a].push(b); });
    const visit = a => { state[a] = 1; for (const b of out[a]) { if (state[b] === 1) continue; edges.push([a, b]); if (!state[b]) visit(b); } state[a] = 2; };
    const targets = new Set(links.map(l => l[1]));
    nodes.filter(n => !targets.has(n.id)).concat(nodes).forEach(n => { if (!state[n.id]) visit(n.id); });
    edges.forEach(([a, b]) => inn[b].push(a));
    const rank = {}, r = id => rank[id] !== undefined ? rank[id] : (rank[id] = inn[id].length ? Math.max(...inn[id].map(r)) + 1 : 0);
    nodes.forEach(n => r(n.id));
    const rows = []; nodes.forEach(n => (rows[rank[n.id]] = rows[rank[n.id]] || []).push(n.id));
    const kids = {}; nodes.forEach(n => kids[n.id] = []); edges.forEach(([a, b]) => kids[a].push(b));
    const place = {}; rows.forEach(row => row.forEach((id, i) => place[id] = i / row.length));
    for (let pass = 0; pass < 6; pass++) {
      const order = pass % 2 ? rows.slice().reverse() : rows, near = pass % 2 ? kids : inn;
      order.forEach(row => {
        const v = {}; row.forEach(id => { const l = near[id]; v[id] = l.length ? l.reduce((s, x) => s + place[x], 0) / l.length : place[id]; });
        row.sort((a, b) => v[a] - v[b]); row.forEach((id, i) => place[id] = (i + .5) / row.length);
      });
    }
    const size = id => across ? [by[id].h, by[id].w] : [by[id].w, by[id].h], pos = {}; let y = 0;
    const width = Math.max(0, ...rows.map(row => row.reduce((s, id) => s + size(id)[0] + gapX, -gapX)));
    rows.forEach(row => {
      const w = row.reduce((s, id) => s + size(id)[0] + gapX, -gapX), h = Math.max(...row.map(id => size(id)[1])); let x = (width - w) / 2;
      row.forEach(id => { const [a, b] = size(id), yy = y + (h - b) / 2; pos[id] = across ? { x: yy, y: x } : { x, y: yy }; x += a + gapX; });
      y += h + gapY;
    });
    return pos;
  }
  if (typeof module !== 'undefined') module.exports = layout; else root.tidyLayout = layout;
})(this);
