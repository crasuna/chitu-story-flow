// Lay out the actual chapter once. Both views use its cards, exit lanes and bends.
window.FlowChart = (() => {
  const {nodes, edges} = FlowCatalog;
  const chapterLayouts = new Map(), outgoing = new Map(), pairs = new Map();
  for (const edge of edges) {
    const key = edge.from + ">" + edge.to;
    if (!outgoing.has(edge.from)) outgoing.set(edge.from, []);
    if (!pairs.has(key)) pairs.set(key, []);
    outgoing.get(edge.from).push(edge);
    pairs.get(key).push(edge);
  }
  const width = 168, height = 54, laneGap = 24;
  function layout(chapter) {
    if (chapterLayouts.has(chapter)) return chapterLayouts.get(chapter);
    const local = nodes.filter(n => n.chapter === chapter);
    const paths = local.flatMap(n => outgoing.get(n.id) || []);
    const ids = new Set(local.map(n => n.id));
    const cards = new Map(), trunks = new Map(), lanes = new Map();
    for (const id of new Set([...ids, ...paths.map(e => e.to)])) {
      const count = ids.has(id) ? outgoing.get(id)?.length || 0 : 0;
      cards.set(id, {id, count, size:[width, Math.max(height, count * laneGap)]});
    }
    for (const edge of paths) {
      const key = edge.from + ">" + edge.to;
      trunks.set(key, {source:edge.from, target:edge.to});
    }
    const dagre = new G6.Layout.dagre({rankdir:"LR", nodesep:16, ranksep:20,
      ranksepFunc:card => 20 + Math.min(card.count, 8) * 2, controlPoints:true});
    dagre.layout({nodes:[...cards.values()], edges:[...trunks.values()]});
    for (const node of local) {
      const card = cards.get(node.id);
      const branches = (outgoing.get(node.id) || []).map(edge => {
        const key = edge.from + ">" + edge.to, dest = cards.get(edge.to);
        const points = trunks.get(key).controlPoints;
        return {edge, key, dest, points};
      }).sort((a,b) => (a.points[0]?.y ?? a.dest.y) - (b.points[0]?.y ?? b.dest.y) ||
        a.dest.y - b.dest.y || a.dest.x - b.dest.x);
      branches.forEach(({edge,key,dest,points},i) => {
        const direction = dest.x > card.x ? 1 : -1;
        const start = card.x + direction * width / 2, end = dest.x - direction * width / 2;
        const y = card.y + (i - (branches.length - 1) / 2) * laneGap;
        const siblings = pairs.get(key);
        const offset = siblings.length > 1 ? (siblings.indexOf(edge) / (siblings.length - 1) - .5) * laneGap : 0;
        // Fan steep parallel lines apart horizontally as well, so they stay distinct beside the card.
        const slope = Math.max(-1, Math.min(1, (dest.y - card.y) / Math.abs(dest.x - card.x)));
        const spread = direction * slope * offset;
        const lead = [{x:start + direction * 20 - spread,y}];
        const bends = [...lead];
        // Dagre alternates gaps and intermediate ranks. Cross each rank in its free horizontal lane.
        for (let j = 1; j < points.length; j += 2) {
          const p = points[j], half = direction * (width / 2 + 5);
          bends.push({x:p.x-half, y:p.y+offset}, {x:p.x+half, y:p.y+offset});
        }
        bends.push({x:end - direction * 22 - spread, y:dest.y + offset}, {x:end - direction * 8, y:dest.y});
        lanes.set(edge, {id:key + "/" + (edge.tokens?.[0] || edge.label), order:i, direction, lead, bends,
          stub:{x:start + direction * 42,y}});
      });
    }
    const result = {cards, lanes};
    chapterLayouts.set(chapter, result);
    return result;
  }

  function describe(edge, data, route, full) {
    const key = edge.from + ">" + edge.to, alternatives = pairs.get(key);
    const history = data.links[key] || [], tokens = edge.tokens || [];
    const unique = alternatives.length === 1;
    const current = route.edges.has(key) && (unique || tokens.some(t => route.answers.has(key + "/" + t)));
    // Older versions saved captions. Reuse one only when it identifies a single outlet.
    const legacy = !!edge.label && history.includes(edge.label) &&
      alternatives.filter(other => other.label === edge.label).length === 1;
    const taken = current || (unique && history.length > 0) || tokens.some(t => history.includes(t)) || legacy;
    const shown = tokens.map(t => data.menus[edge.from]?.[t]?.label).find(Boolean);
    const label = full ? edge.label : shown || (taken && tokens.length ? edge.label : "");
    return {from:edge.from, to:edge.to, label, known:full || !!data.seen[edge.to],
      state:current ? "current" : taken ? "taken" : "untraveled"};
  }
  return {layout, describe, width, height};
})();
