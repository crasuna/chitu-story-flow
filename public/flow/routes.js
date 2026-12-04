/* Route search over the actual branches, jumps and variable operations in the game. */
(() => {
  "use strict";
  const {nodes, program} = globalThis.FlowCatalog;
  const byId = new Map(nodes.map(n => [n.id, n]));
  const lookup = new Map(), events = [];
  for (const [story, ops] of Object.entries(program)) {
    const sid = Number(story), table = [];
    let start = 0;
    for (const [p, op] of Object.entries(ops)) {
      const pos = Number(p), id = events.length;
      while (start <= pos) table[start++] = id;
      events.push({id, sid, pos, op, next: [], prev: []});
    }
    lookup.set(sid, table);
  }
  function location(sid, pos) { return lookup.get(sid)?.[Math.max(0, pos)] ?? -1; }
  const variableCount = 68;
  const variableBits = Array.from({length:variableCount}, (_, i) => 1n << BigInt(i));
  for (const e of events) {
    const [kind, a, , , d] = e.op;
    const local = p => location(e.sid, p);
    if (kind === "choose") e.next = a.map(local);
    else if (kind === "if") e.next = [local(e.pos + 1), local(d)];
    else if (kind === "story") e.next = [location(a, 0)];
    else if (kind !== "end") e.next = [local(kind === "goto" ? a : e.pos + 1)];
    for (const to of e.next) if (to !== -1) events[to].prev.push(e.id);
  }

  const conditions = {
    "==": (a,b) => a === b, "!=": (a,b) => a !== b, "<": (a,b) => a < b,
    ">": (a,b) => a > b, "<=": (a,b) => a <= b, ">=": (a,b) => a >= b
  };

  // The three timed investigations cannot leave through their timeout branches until
  // the native clock expires. Keep the clock (and the notebook in story 32) in the
  // backwards distance estimate; ignoring it makes A* revisit thousands of doomed interviews.
  const timers = new Map([[32,20],[62,12],[67,12]]);
  const abstractOffset = [], abstractWidth = [], physical = [];
  let abstractCount = 0;
  for (const e of events) {
    abstractOffset[e.id] = abstractCount;
    const span = timers.has(e.sid) ? (timers.get(e.sid)+1) * (e.sid === 32 ? 2 : 1) : 1;
    abstractWidth[e.id] = span;
    abstractCount += span;
    for (let i=0;i<span;i++) physical.push(e.id);
  }
  const predecessors = Array.from({length:abstractCount}, () => []);
  for (const e of events) {
    const [kind,a,b,c] = e.op, limit=timers.get(e.sid), offset=abstractOffset[e.id];
    for (let state=0; state<abstractWidth[e.id]; state++) {
      let time = limit ? state % (limit+1) : 0;
      let book = limit && state > limit ? 1 : 0;
      let exits=e.next;
      if (limit && kind === "if") {
        if (a === 30 && e.op[6] && c === 31) exits=[e.next[conditions[b](time,limit)?0:1]];
        else if (e.sid === 32 && a === 52 && !e.op[6]) exits=[e.next[conditions[b](book,c)?0:1]];
      } else if (limit && (kind === "set" || kind === "add")) {
        if (a===30) time=Math.min(limit,kind==="set"?b:time+b);
        if (a===52 && e.sid===32) book=b;
      }
      for (const to of exits) {
        if (to<0) continue;
        const context = e.sid===events[to].sid && limit ? time + book*(limit+1) : 0;
        predecessors[abstractOffset[to]+context].push(offset+state);
      }
    }
  }

  function estimate(goals) {
    const dist = new Uint16Array(abstractCount).fill(65535), buckets=[[]];
    for (const goal of goals) for (let i=0;i<abstractWidth[goal];i++) {
      const item=abstractOffset[goal]+i;
      dist[item]=0; buckets[0].push(item);
    }
    for (let level=0; level<buckets.length; level++) {
      const bucket=buckets[level];
      while (bucket.length) {
        const item=bucket.pop();
        if (dist[item] !== level) continue;
        for (const prev of predecessors[item]) {
          const cost=level+Number(events[physical[prev]].op[0]==="choose");
          if (dist[prev]<=cost) continue;
          dist[prev]=cost;
          (buckets[cost] ??= []).push(prev);
        }
      }
    }
    return dist;
  }
  function lowerBound(target,pos,vars) {
    const e=events[pos], limit=timers.get(e.sid);
    if (limit && vars?.[31] !== limit) return target.distance[pos];
    const time=limit ? Math.min(limit,Math.max(0,vars[30]||0)) : 0;
    const book=limit && e.sid===32 && vars[52]===1 ? limit+1 : 0;
    const cost=target.estimate[abstractOffset[pos]+time+book];
    return cost===65535 ? Infinity : cost;
  }

  // A target's backwards slice excludes stories that cannot lead to it and variable values
  // that are overwritten before they can affect any remaining decision.
  const recentTargets = new Map();
  function prepare(id) {
    if (recentTargets.has(id)) return recentTargets.get(id);
    const node = byId.get(id);
    if (!node) return null;
    const goals = new Set(node.verifyRoute ? node.verdicts.map(key => location(...key.split(":").map(Number))) :
      node.anchors.map(a => location(a.sid, a.pos)));
    const distance = new Float64Array(events.length).fill(Infinity);
    const live = Array(events.length).fill(0n);
    const work = [...goals];
    for (const g of goals) distance[g] = 0;
    // Work backwards until distances and the least set of observable variables stabilize.
    const queued = new Uint8Array(events.length);
    for (let i = 0; i < work.length; i++) {
      const to = work[i]; queued[to] = 0;
      for (const from of events[to].prev) {
        if (goals.has(from)) continue;
        const e = events[from], [kind,a,b,c,,,varRhs] = e.op;
        const candidate = distance[to] + Number(kind === "choose");
        let mask = live[to];
        if (kind === "if") {
          mask |= variableBits[a];
          if (varRhs) mask |= variableBits[c];
        } else if (kind === "set" || kind === "add" || kind === "sub") {
          if (mask & variableBits[a]) {
            if (kind === "set") mask &= ~variableBits[a];
            if (c) mask |= variableBits[b];
          }
        }
        mask |= live[from];
        if (candidate >= distance[from] && mask === live[from]) continue;
        live[from] = mask; distance[from] = Math.min(distance[from], candidate);
        if (!queued[from]) { work.push(from); queued[from] = 1; }
      }
    }
    const idsFor = new Map();
    const relevant = live.map(mask => {
      if (!idsFor.has(mask)) idsFor.set(mask, variableBits.flatMap((bit,i) => mask & bit ? [i] : []));
      return idsFor.get(mask);
    });
    const target = {goals, distance, relevant, estimate:estimate(goals), results: new Map(), suffixes:new Map()};
    if (globalThis.FlowOpenings?.[id]) {
      const indices = Array.from(globalThis.FlowOpenings[id], char => Number.parseInt(char,36));
      remember(target,location(1,0),new Int32Array(variableCount),indices);
    }
    if (recentTargets.size >= 12) recentTargets.delete(recentTargets.keys().next().value);
    recentTargets.set(id, target);
    return target;
  }

  function identity(target, pos, vars) {
    let key = String(pos);
    for (const id of target.relevant[pos]) {
      let value = vars[id] || 0;
      // These two counters can cycle indefinitely. No script reads them except for these upper thresholds.
      if (id === 67) value = Math.min(value, 3);
      if (id === 30) value = Math.min(value, Math.max(20, vars[31] || 0));
      key += "," + value;
    }
    return key;
  }
  function result(item) {
    const steps = [];
    for (; item?.step; item = item.previous) steps.push(item.step);
    steps.reverse();
    return {steps, distance:steps.length};
  }
  const stepFor = (e, index) => ({sid:e.sid, pos:e.pos, index, label:e.op[2][index]});
  function trace(pos, vars, target, sameScene=false) {
    while (pos >= 0 && Number.isFinite(target.distance[pos]) && !target.goals.has(pos)) {
      const e = events[pos], [kind,a,b,c,,,varRhs] = e.op;
      if (kind === "choose") break;
      if (sameScene && kind === "story") return -1;
      if (kind === "if") {
        pos = e.next[conditions[b](vars[a] || 0, varRhs ? vars[c] || 0 : c) ? 0 : 1];
      } else {
        if (kind === "add" || kind === "sub" || kind === "set") {
          const rhs = c ? vars[b] || 0 : b;
          vars[a] = kind === "set" ? rhs : (vars[a] || 0) + (kind === "add" ? rhs : -rhs);
        }
        pos = e.next[0] ?? -1;
      }
    }
    return pos;
  }
  // A verified optimal path also proves the optimal distance from each prompt on that path.
  // Store the suffix by live variables so alternate histories can reuse it after a genuine merge.
  function remember(target,start,initial,indices) {
    const vars=initial.slice(), keys=[], steps=[];
    let pos=start;
    for (const index of indices) {
      pos=trace(pos,vars,target);
      const e=events[pos];
      if (!e || target.goals.has(pos) || e.op[0]!=="choose" || e.next[index]==null) return false;
      keys.push(identity(target,pos,vars)); steps.push(stepFor(e,index));
      pos=e.next[index];
    }
    if (!target.goals.has(trace(pos,vars,target))) return false;
    keys.forEach((key,i) => target.suffixes.set(key,{steps,i}));
    return true;
  }

  function values(state) {
    const variables = new Int32Array(variableCount);
    if (state.vars) for (const key in state.vars) variables[key] = state.vars[key];
    return variables;
  }

  function nextPosition(e, vars, index) {
    const [kind, a, b, c, d, , variableRhs] = e.op;
    if (kind === "choose") return a[index];
    if (kind === "if") {
      const left = vars[a] ??= 0, right = variableRhs ? (vars[c] ??= 0) : c;
      if (!conditions[b](left, right)) return d;
    }
    if (kind === "set" || kind === "add" || kind === "sub") {
      const rhs = c ? (vars[b] ??= 0) : b;
      vars[a] = kind === "set" ? rhs : (vars[a] || 0) + (kind === "add" ? rhs : -rhs);
    }
    return kind === "goto" ? a : kind === "story" ? 0 : e.pos + 1;
  }

  // The existing journal supplies the answers. Never pick an alternative to complete a map trace.
  function appendSpan(spans, sid, start, end) {
    if (start > end) return;
    const last = spans.at(-1);
    if (last && last.sid === sid && last.end + 1 === start) last.end = end;
    else spans.push({sid, start, end});
  }
  // These three unmapped menus contain only dialogue or empty option bodies.
  const optionalMenus = new Set(["15:252", "24:201", "26:11"]);
  function afterOptional(e) { return program[e.sid][e.pos + 1][1]; }
  function walkHistory(start, end, onEvent, spans) {
    const vars = values(start), goal = values(end);
    let {sid, pos} = start, i = start.trail.length;
    for (let budget = (end.trail.length - i + 1) * (events.length + 1); budget > 0; budget--) {
      const e = events[location(sid, pos)];
      if (!e) return false;
      const arrived = sid === end.sid && pos <= end.pos && end.pos <= e.pos && i === end.trail.length;
      if (arrived && (!end.vars || goal.every((v, k) => v === vars[k]))) {
        if (end.pos === e.pos && !onEvent(e, i, vars)) return false;
        if (spans) appendSpan(spans, sid, pos, end.pos - 1);
        return true;
      }
      if (!onEvent(e, i, vars)) return false;
      if (spans) appendSpan(spans, sid, pos, e.pos);
      const [kind, a] = e.op;
      let index;
      if (kind === "choose") {
        const [story, prompt, answer] = (end.trail[i] || "").split(":").map(Number);
        if ((story !== sid || prompt !== e.pos) && optionalMenus.has(sid + ":" + e.pos)) {
          pos = afterOptional(e);
          continue;
        }
        i++;
        index = answer;
        if (story !== sid || prompt !== e.pos || !Number.isInteger(index) || a[index] == null) return false;
      }
      if (kind === "end") return false;
      pos = nextPosition(e, vars, index);
      if (kind === "story") sid = a;
    }
    return false;
  }
  const anchors = new Map(nodes.flatMap(n => n.anchors.map(a => [a.sid + ":" + a.pos, n])));
  function knownRoute(start, id, seen, answers, history, force) {
    const vars = {...start.vars}, trail = start.trail.slice(), spans = [];
    const occurrences = new Map(), previous = new Map();
    for (const t of trail) {
      const key = t.slice(0, t.lastIndexOf(":"));
      occurrences.set(key, (occurrences.get(key) || 0) + 1);
    }
    for (const t of history) {
      const sep = t.lastIndexOf(":"), key = t.slice(0, sep);
      if (!previous.has(key)) previous.set(key, []);
      previous.get(key).push(Number(t.slice(sep + 1)));
    }
    let {sid, pos} = start;
    for (let budget = (Object.keys(answers).length + history.length + 2) * (events.length + 1); budget--; ) {
      const e = events[location(sid, pos)];
      if (!e) break;
      const key = sid + ":" + e.pos, node = anchors.get(key);
      const at = {sid, pos:e.pos, vars};
      const entered = node && (!node.verifyRoute || isEndingEntry(at, node.id));
      const reached = entered && node.id === id;
      appendSpan(spans, sid, pos, e.pos - Number(!!reached));
      if (reached) return {...at, trail, spans};
      if (entered && !seen[node.id]) return {reason:"途中有未看的剧情"};
      const [kind, a] = e.op;
      let index;
      if (kind === "choose") {
        const n = occurrences.get(key) || 0;
        const candidates = force != null ? [force] : [...(answers[key + ":" + n] || []), previous.get(key)?.[n]];
        const known = candidates.filter(i => Number.isInteger(i) && a[i] != null);
        if (!known.length && optionalMenus.has(key)) { pos = afterOptional(e); continue; }
        if (!known.length) return {reason:"途中有尚未回答的选择"};
        index = known.find(i => search(at, id, i));
        if (index == null) break;
        force = null;
        occurrences.set(key, n + 1);
        trail.push(key + ":" + index);
      }
      if (kind === "end") break;
      pos = nextPosition(e, vars, index);
      if (kind === "story") sid = a;
    }
    return {reason:"当前选择无法到达这里"};
  }

  function historySpans(start, end) {
    const spans = [];
    return walkHistory(start, end, () => true, spans) ? spans : null;
  }

  // Old profiles have checkpoints but no edge journal. Both ends must agree on the
  // recorded answers and variables, and no other map node may lie between them.
  function recoverLinks(points) {
    const visits = new Map(), links = {};
    for (const p of points.values()) {
      if (!p.node || !Array.isArray(p.trail)) continue;
      if (!visits.has(p.node)) visits.set(p.node, []);
      visits.get(p.node).push(p);
    }
    for (const {from, to} of FlowCatalog.edges) {
      if (from === to || !visits.has(from) || !visits.has(to)) continue;
      for (const start of visits.get(from)) for (const end of visits.get(to)) {
        if ((start.base || 0) !== (end.base || 0) || start.trail.length > end.trail.length ||
            !start.trail.every((answer, i) => answer === end.trail[i])) continue;
        const address = start.sid + ":" + start.pos;
        const token = end.trail[start.trail.length];
        const op = program[start.sid]?.[start.pos];
        const label = op?.[0] === "choose" && token?.startsWith(address + ":")
          ? op[2][Number(token.split(":")[2])] || "" : "";
        const key = from + ">" + to;
        if (links[key]?.includes(label)) continue;
        const matched = walkHistory(start, end, (event, i, vars) => {
          const n = anchors.get(event.sid + ":" + event.pos);
          if (!n || (n.verifyRoute && !isEndingEntry({sid:event.sid,pos:event.pos,vars}, n.id))) return true;
          if (n.id === from) return event.sid === start.sid && event.pos === start.pos && i === start.trail.length;
          return n.id === to && event.sid === end.sid && event.pos === end.pos && i === end.trail.length;
        });
        if (matched) (links[key] ??= []).push(label);
      }
    }
    return links;
  }

  function mapHistory(end, points, read, seen = {}) {
    const empty = () => ({nodes:new Map(), edges:new Set(), answers:new Set()});
    if (!end || !Array.isArray(end.trail)) return empty();
    const candidates = [...points.values()].filter(p => p.node && (p.base || 0) === (end.base || 0) &&
      p.trail.length <= end.trail.length && p.trail.every((t,i) => t === end.trail[i]));
    candidates.sort((a,b) => a.trail.length - b.trail.length ||
      Number(b.node === nodes[0].id) - Number(a.node === nodes[0].id) || a.time - b.time);
    const witnesses = new Map(candidates.map(p => [p.sid + ":" + p.pos + "/" + p.trail.length, p]));
    for (const start of candidates) {
      const route = empty(), menus = [];
      let last = null, via = null;
      const reached = walkHistory(start, end, (e, i, vars) => {
        if (e.op[0] === "story") menus.length = 0;
        const address = e.sid + ":" + e.pos, n = anchors.get(address);
        const token = end.trail[i];
        const answer = e.op[0] === "choose" && token?.startsWith(address + ":") ? token : null;
        if (!n || (n.verifyRoute && !isEndingEntry({sid:e.sid,pos:e.pos,vars}, n.id))) {
          if (answer) via = answer;
          return true;
        }
        const witness = witnesses.get(address + "/" + i);
        if ((!read[address] && !seen[n.id]) || (witness && !vars.every((v,k) => v === (witness.vars[k] || 0)))) return false;
        const menu = n.kind === "choice" && e.op[0] === "choose";
        if (last?.id !== n.id) {
          if (last) {
            const pair = last.id + ">" + n.id;
            route.edges.add(pair);
            if (via) route.answers.add(pair + "/" + via);
          }
          // A menu loop keeps the room's entrance. A later story can enter the same map node anew.
          const back = menu ? menus.findIndex(m => m.event === e.id) : -1;
          if (back >= 0) {
            menus.length = back + 1;
            last = {...menus[back].step};
          } else {
            last = {id:n.id, parent:last, via:last?.answer};
            if (menu) menus.push({event:e.id, step:last});
          }
          route.nodes.set(n.id, last);
        }
        via = answer;
        last.answer = menu && token?.startsWith(address + ":") ? e.op[2][Number(token.split(":")[2])] : null;
        return true;
      });
      if (reached && (!end.node || last?.id === end.node)) return route;
    }
    const partial = empty(), current = end.node || end.current;
    if (byId.has(current)) partial.nodes.set(current, {id:current, parent:null});
    return partial;
  }

  function findPath(target, starts) {
    const buckets = [], shortest = new Map();
    const latest = starts.length > 1 ? new Map() : null;
    let lowest = Infinity;
    let best = null;
    let newest = -Infinity;
    function enqueue(item) {
      const p = item.pos = trace(item.pos, item.vars, target);
      if (p < 0 || !Number.isFinite(target.distance[p])) return;
      const key = identity(target,p,item.vars), prior = shortest.get(key);
      if (prior != null && (prior < item.depth || (prior === item.depth && (!latest || latest.get(key)>=item.time)))) return;
      shortest.set(key,item.depth);
      if (latest) latest.set(key,item.time);
      item.suffix=target.suffixes.get(key);
      const priority = item.depth + (item.suffix ? item.suffix.steps.length-item.suffix.i : lowerBound(target,p,item.vars));
      if (!Number.isFinite(priority)) return;
      (buckets[priority] ??= []).push(item);
      lowest = Math.min(lowest,priority);
    }
    for (const start of starts) {
      newest=Math.max(newest,start.time);
      enqueue(start);
    }
    while (lowest < buckets.length && (!best || lowest <= best.route.distance)) {
      const bucket = buckets[lowest];
      if (!bucket?.length) { lowest++; continue; }
      const item = bucket.pop();
      if (best && lowest===best.route.distance && item.time<=best.time) continue;
      if (target.goals.has(item.pos) || item.suffix) {
        const route=result(item);
        if (item.suffix) route.steps.push(...item.suffix.steps.slice(item.suffix.i));
        route.distance=route.steps.length;
        best={record:item.record,time:item.time,route};
        if (best.time===newest) break;
        continue;
      }
      const e = events[item.pos];
      for (let i = e.next.length - 1; i >= 0; i--)
        enqueue({pos:e.next[i], vars:item.vars.slice(), depth:item.depth+1, step:stepFor(e,i),
          record:item.record,time:item.time,previous:item});
    }
    return best;
  }
  function search(state, targetId, forced) {
    const target = prepare(targetId);
    if (!state || !target || !Number.isInteger(state.pos) || !Number.isInteger(state.sid)) return null;
    const pos = location(state.sid, state.pos);
    if (pos < 0 || !Number.isFinite(target.distance[pos])) return null;
    if (forced != null) {
      const e = events[pos];
      if (e.pos !== state.pos || e.op[0] !== "choose" ||
          !Number.isInteger(forced) || e.next[forced] == null) return null;
    }
    const variables=values(state);
    const cacheKey = identity(target, pos, variables) + "/" + (forced ?? "");
    if (target.results.has(cacheKey)) return target.results.get(cacheKey);
    const start = {pos, vars:variables.slice(), depth:0, time:0, previous:null};
    if (forced != null) {
      const e = events[pos];
      start.pos = e.next[forced]; start.depth = 1; start.step = stepFor(e, forced);
    }
    const found=findPath(target,[start])?.route ?? null;
    if (found && forced==null) remember(target,pos,variables,found.steps.map(s=>s.index));
    target.results.set(cacheKey,found);
    return found;
  }

  function closest(records, id) {
    const target = prepare(id);
    if (!target) return null;
    const candidates = [];
    for (const record of records) {
      if (!record.input) continue;
      const pos = location(record.sid,record.pos), bound = pos < 0 ? Infinity : lowerBound(target,pos,record.vars);
      if (Number.isFinite(bound)) candidates.push({pos,record,vars:values(record),time:record.time||0,depth:0});
    }
    const best=findPath(target,candidates);
    if (best) {
      const {record,route}=best;
      remember(target,location(record.sid,record.pos),values(record),route.steps.map(s=>s.index));
    }
    return best;
  }
  function isEndingEntry(state,id) {
    const node=byId.get(id);
    if (!node?.verifyRoute) return true;
    if (!node.anchors.some(a=>a.sid===state.sid && a.pos===state.pos)) return false;
    const target=prepare(id);
    return target.goals.has(trace(location(state.sid,state.pos),values(state),target,true));
  }
  function checkOpening(id, digits) {
    const target=prepare(id);
    return !!target && remember(target,location(1,0),new Int32Array(variableCount),
      Array.from(digits,ch=>Number.parseInt(ch,36)));
  }
  globalThis.FlowRoutes = {
    plan: (state,id) => search(state,id,null), afterChoice: (state,index,id) => search(state,id,index),
    closest, isEndingEntry, checkOpening, mapHistory, knownRoute, historySpans, recoverLinks
  };
})();
