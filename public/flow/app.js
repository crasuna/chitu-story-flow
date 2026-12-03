(() => {
  "use strict";
  const store = window.FlowState, engine = window.FlowEngine, ui = window.FlowUI;
  const routes = window.FlowRoutes, catalog = window.FlowCatalog;
  const nodes = new Map(catalog.nodes.map(n => [n.id, n]));
  const at = new Map();
  for (const n of catalog.nodes) for (const a of n.anchors) at.set(a.sid + ":" + a.pos, n);
  let destination = null, automatic = false, active = false, initialized = false;
  let currentPoint = null, pendingLoad = false, operation = 0, waitingToPick = false;
  const supported = new Set(Object.keys(catalog.program).map(Number));
  const data = () => store.data;
  store.ready.then(() => {
    initialized = true;
    ui.resumeButton(!active && !!data().resume);
  });
  function halt() {
    destination = null;
    waitingToPick = false;
    engine.fastForward(false);
  }
  function reset() {
    if (!initialized) return;
    ++operation;
    halt();
    data().head = []; data().trail = []; data().current = null;
    data().base = 0; data().headBase = 0;
    currentPoint = null; pendingLoad = false; active = true;
    ui.resumeButton(false);
  }
  function loaded(logic, context) {
    reset();
    if (context && Array.isArray(context.trail) && context.trail.every(t => /^\d+:\d+:\d+$/.test(t)) &&
        (Number.isSafeInteger(context.base) || Number(logic?.StoryId) < 12)) {
      data().head = context.trail.slice(); data().trail = context.trail.slice();
      data().headBase = data().base = context.base || 0;
      data().current = nodes.has(context.current) ? context.current : null;
    } else {
      // Old native saves after chapter one have variables but no trustworthy history for those chapters.
      // Keep distinct imported runs apart even if the player later reaches the same choice in both.
      data().headBase = data().base = ++data().clock;
      pendingLoad = true;
    }
  }
  function event(sid, pos, code) {
    if (!initialized) return;
    const addr = sid + ":" + pos;
    let node = at.get(addr);
    const input = code === 101 || code === 204 || code === 1010 || code === 1011;
    const line = code === 100;
    if (!supported.has(sid)) return; // Visual-only sub-stories return to their caller.
    if (!line && !input && !node) return;
    active = true; ui.resumeButton(false);
    const vars = engine.vars();
    if (node?.verifyRoute && !routes.isEndingEntry({sid, pos, vars}, node.id)) node = null;
    if (pendingLoad) {
      pendingLoad = false;
      const matches = [...store.points.values()].filter(p => p.sid === sid && p.pos === pos &&
        Object.keys({...p.vars, ...vars}).every(k => (p.vars[k] || 0) === (vars[k] || 0)));
      // Old native slots have no route journal. Only adopt unambiguous, witnessed history.
      if (matches.length === 1) {
        data().trail = matches[0].trail.slice(); data().head = data().trail.slice();
        data().headBase = data().base = matches[0].base || 0;
        data().current = matches[0].node || null;
      }
    }
    let silent = false;
    if (destination) {
      if (node?.id === destination.id) {
        const arrived = destination;
        halt();
        if (arrived.type === "historical") ui.notice(arrived.message);
        else if (arrived.type !== "direct") ui.notice("已抵达「" + node.name + "」");
      } else if (destination.type === "replay") {
        silent = !!data().read[addr] && (!node || !!data().seen[node.id]);
        engine.fastForward(silent);
        if (line && !silent && !destination.unread) ui.notice("途中出现了新的剧情，点击读完后将继续前往目标。");
        if (line) destination.unread = !silent;
      }
    }
    currentPoint = {sid, pos, vars, input, node: node?.id || null, trail: data().trail, base: data().base};
    if (silent) return;
    data().read[addr] = true;
    if (node) { data().current = node.id; data().seen[node.id] = true; }
    const snap = engine.snapshot();
    const record = (node || input) ? store.point(sid, pos, vars, node?.id || null, input) : null;
    const resume = record || { ...currentPoint, current: data().current, key: "@resume", trail: data().trail.slice(), base: data().base };
    store.write(record, snap, resume);
    if (destination?.type === "guide" && node?.kind === "ending" && !routes.plan(currentPoint, destination.id)) {
      halt(); ui.notice("这次选择抵达了另一个结局。可从流程图再次前往目标。");
    }
  }
  function saveInputPoint() {
    // A background replay may meet a question under a new history; record it before manual input.
    if (!currentPoint) return;
    const {sid, pos, vars, node} = currentPoint;
    const point = store.point(sid, pos, vars, node, true);
    if (node) { data().current = node; data().seen[node] = true; }
    data().read[sid + ":" + pos] = true;
    store.write(point, engine.snapshot(), point);
  }
  function choice(sid, pos, index) {
    if (!initialized || !supported.has(sid)) return;
    if (destination?.type === "guide" && destination.steps) {
      const next = destination.steps[destination.step];
      if (next?.sid === sid && next.pos === pos && next.index === index) destination.step++;
      else destination.steps = null;
    }
    const token = store.token(sid, pos, index);
    const key = sid + ":" + pos + ":";
    const occurrence = data().trail.filter(t => t.startsWith(key)).length;
    data().trail = data().trail.concat(token);
    if (!automatic) {
      const address = key + occurrence;
      data().answers[address] = [index, ...(data().answers[address] || []).filter(i => i !== index)];
      data().head = data().trail.slice();
      data().headBase = data().base;
      if (waitingToPick) {
        waitingToPick = false;
        if (destination?.type === "replay" && !routes.afterChoice(currentPoint, index, destination.id)) {
          const target = destination.id;
          const version = operation;
          halt();
          setTimeout(() => { if (version === operation) jump(target); }, 0);
        }
      }
    }
    store.write();
  }
  function input(sid, pos, choices) {
    if (!destination || !currentPoint || currentPoint.sid !== sid || currentPoint.pos !== pos) return;
    const goal = destination;
    if (goal.type === "guide") {
      let next = goal.steps?.[goal.step];
      if (next?.sid !== sid || next.pos !== pos || choices[next.index] == null) {
        goal.steps = routes.plan(currentPoint, goal.id)?.steps;
        goal.step = 0;
        next = goal.steps?.[0];
      }
      if (!next || next.sid !== sid || next.pos !== pos) {
        halt(); ui.notice("这次选择已经偏离目标。可从流程图重新定位。"); return;
      }
      ui.notice("前往「" + nodes.get(goal.id).name + "」　选择「" + (next.label || choices[next.index]) + "」", true);
      return;
    }
    if (goal.type !== "replay") return;
    const key = sid + ":" + pos + ":";
    const taken = data().trail.filter(t => t.startsWith(key)).length;
    const history = goal.history || [];
    const lastAnswers = history.filter(t => t.startsWith(key));
    // The same investigation menu is asked several times, so replay the matching occurrence.
    const prior = lastAnswers[taken];
    const candidates = goal.force != null ? [goal.force] : [...(data().answers[key + taken] || [])];
    if (goal.force == null && prior) candidates.push(Number(prior.slice(key.length)));
    delete goal.force;
    const index = candidates.find(i => choices[i] != null && routes.afterChoice(currentPoint, i, goal.id));
    if (index != null) {
      automatic = true;
      try { if (engine.choose(index)) return; } finally { automatic = false; }
    }
    engine.fastForward(false);
    saveInputPoint();
    waitingToPick = true;
    ui.notice("前往「" + nodes.get(goal.id).name + "」途中需要你决定。作出选择后继续。", true);
  }
  async function activate(record, goal) {
    const serial = ++operation;
    let snap;
    try { if (record) snap = await store.snapshot(record.key); }
    catch (err) { ui.notice("无法读取这个检查点：" + err.message); return false; }
    if (serial !== operation) return false;
    if (record && !snap) { ui.notice("这个检查点的存档未能读取。"); return false; }
    const previousTrail = data().trail, previousNode = data().current, previousBase = data().base;
    halt(); destination = goal; pendingLoad = false;
    data().trail = record ? record.trail.slice() : [];
    data().base = record?.base || 0;
    data().current = record?.node || record?.current || null;
    ui.close(false);
    const ok = snap ? engine.restore(snap) : engine.restart();
    if (!ok) {
      halt(); engine.resume();
      data().trail = previousTrail; data().current = previousNode; data().base = previousBase;
      ui.notice("原版游戏还在载入，进入标题画面后再试。");
    } else { active = true; ui.resumeButton(false); }
    return ok;
  }
  async function jump(id) {
    const serial = ++operation;
    await store.ready;
    const node = nodes.get(id);
    if (!node || serial !== operation) return false;
    ui.planning(true);
    let job;
    try { job = await store.checkout(node); }
    catch (error) {
      if (serial === operation) ui.notice("无法定位这条路线：" + error.message);
      return false;
    } finally { if (serial === operation) ui.planning(false); }
    if (serial !== operation) return false;
    const goal = {id, type: job.type, history: job.history, force: job.force, steps: job.route?.steps, step: 0};
    if (job.type === "historical") {
      const old = job.record.trail;
      let i = 0;
      while (i < old.length && old[i] === data().head[i]) i++;
      const [sid, pos, answer] = (old[i] || old.at(-1) || "").split(":").map(Number);
      const label = catalog.program[sid]?.[pos]?.[2]?.[answer];
      goal.message = "已采用最近能到此处的旧路线" + (label ? "：「" + label + "」。" : "。");
    }
    if (job.type === "guide") ui.notice("从可改线的位置出发，亲自解锁「" + node.name + "」。");
    if (job.type === "replay") ui.notice("正在沿最近的选择前往「" + node.name + "」…");
    return activate(job.record, goal);
  }
  async function continueGame() {
    await store.ready;
    if (data().resume) return activate(data().resume, null);
    return false;
  }
  window.FlowApp = { event, choice, input, jump, reset, loaded, continueGame,
    cancelJump() { ++operation; ui.planning(false); },
    saveContext: () => ({trail: data().trail.slice(), current: data().current, base: data().base}),
    get position() { return active ? currentPoint : data().resume; },
    get active() { return active; },
    get target() { return destination?.id || null; } };
})();
