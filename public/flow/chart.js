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
  const width = 180, height = 62;
  function layout(chapter) {
    if (chapterLayouts.has(chapter)) return chapterLayouts.get(chapter);
    const local = nodes.filter(n => n.chapter === chapter);
    const paths = local.flatMap(n => outgoing.get(n.id) || []);
    const ids = new Set(local.map(n => n.id));
    const cards = new Map(), trunks = new Map(), lanes = new Map();
    for (const id of new Set([...ids, ...paths.map(e => e.to)])) {
      const count = ids.has(id) ? outgoing.get(id)?.length || 0 : 0;
      const room = count > 1 || (count && outgoing.get(id)[0].label) ? 184 : 0;
      cards.set(id, {id, room, size:[width + room, Math.max(height, count * 38)]});
    }
    for (const edge of paths) {
      const key = edge.from + ">" + edge.to;
      trunks.set(key, {source:edge.from, target:edge.to});
    }
    const dagre = new G6.Layout.dagre({rankdir:"LR", nodesep:19, ranksep:32, controlPoints:true});
    dagre.layout({nodes:[...cards.values()], edges:[...trunks.values()]});
    for (const card of cards.values()) card.x -= card.room / 2;

    for (const node of local) {
      const card = cards.get(node.id), right = card.x + width / 2;
      // Keep exits in the vertical order of their destinations to limit line crossings.
      const branches = [...(outgoing.get(node.id) || [])].sort((a,b) =>
        cards.get(a.to).y - cards.get(b.to).y || cards.get(a.to).x - cards.get(b.to).x);
      branches.forEach((edge,i) => {
        const key = edge.from + ">" + edge.to, dest = cards.get(edge.to);
        const y = card.y + (i - (branches.length - 1) / 2) * 38;
        const end = right + (card.room || 60);
        const lead = [{x:right + 26,y}, {x:end - 16,y}];
        const bends = (trunks.get(key).controlPoints || []).map(p => ({x:p.x, y:p.y}));
        // Dagre routes around the reserved label area. Start its trunk after the local exit.
        const tail = bends.filter(p => p.x > end || p.x < card.x - width / 2);
        if (dest.x <= card.x && !tail.length)
          tail.push({x:end + 16,y}, {x:end + 16,y:Math.min(card.y,dest.y) - card.size[1]/2 - 28},
            {x:dest.x - width/2 - 24,y:Math.min(card.y,dest.y) - card.size[1]/2 - 28});
        lanes.set(edge, {id:key + "/" + (edge.tokens?.[0] || edge.label), key, lead,
          bends:[...lead, ...tail], stub:{x:end,y}, caption:{x:(right + 26 + end - 16)/2,y:y - 4}});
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
  G6.registerEdge("story-route", {
    getLabelStyleByPosition(cfg) {
      return {...cfg.caption, text:cfg.label, textAlign:"center", textBaseline:"bottom"};
    }
  }, "polyline");
  return {layout, describe};
})();
