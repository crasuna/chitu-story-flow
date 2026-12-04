(() => {
  "use strict";
  const store = window.FlowState, engine = window.FlowEngine, ui = window.FlowUI;
  const routes = window.FlowRoutes, catalog = window.FlowCatalog;
  const nodes = new Map(catalog.nodes.map(n => [n.id, n]));
  const at = new Map();
  for (const n of catalog.nodes) for (const a of n.anchors) at.set(a.sid + ":" + a.pos, n);
  let destination = null, active = false, initialized = false;
  let currentPoint = null, pendingLoad = false, operation = 0;
  const supported = new Set(Object.keys(catalog.program).map(Number));
  const data = () => store.data;
  store.ready.then(() => {
    initialized = true;
    ui.resumeButton(!active && !!data().resume);
  });
  function halt() {
    destination = null;
    engine.fastForward(false);
  }
  function reset() {
    if (!initialized) return;
    ++operation;
    halt();
    data().head = []; data().trail = []; data().current = null;
    data().via = "";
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
      data().via = context.via || "";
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
        data().current = matches[0].node || matches[0].current || null;
        data().via = matches[0].via || "";
      }
    }
    if (destination && node?.id === destination.id) {
      const arrived = destination;
      halt();
      if (arrived.type === "historical") ui.notice(arrived.message);
      if (arrived.type === "direct") ui.notice("");
      if (arrived.type === "guide") ui.notice("已抵达「" + node.name + "」");
      else engine.whenPresented(sid, pos, code, () => ui.close(false));
    }
    currentPoint = {sid, pos, vars, input, node: node?.id || null, trail: data().trail, base: data().base};
    data().read[addr] = true;
    if (node) {
      const from = data().current;
      if (from && from !== node.id && data().seen[from]) {
        const labels = data().links[from + ">" + node.id] ??= [];
        if (!labels.includes(data().via)) labels.push(data().via);
      }
      data().via = "";
      data().current = node.id;
      data().seen[node.id] = true;
    }
    const snap = engine.snapshot();
    const record = (node || input) ? store.point(sid, pos, vars, node?.id || null, input) : null;
    const resume = record || { ...currentPoint, current: data().current, via: data().via, key: "@resume", trail: data().trail.slice(), base: data().base };
    store.write(record, snap, resume);
    if (destination?.type === "guide" && node?.kind === "ending" && !routes.plan(currentPoint, destination.id)) {
      halt(); ui.notice("这次选择抵达了另一个结局。可从流程图再次前往目标。");
    }
  }
  function choice(sid, pos, index) {
    if (!initialized || !supported.has(sid)) return;
    if (destination?.type === "guide" && destination.steps) {
      const next = destination.steps[destination.step];
      if (next?.sid === sid && next.pos === pos && next.index === index) destination.step++;
      else destination.steps = null;
    }
    const token = store.token(sid, pos, index);
    const menu = data().menus[data().current];
    const option = menu?.[token];
    if (option) option.tried = true;
    if (data().current) data().via = token;
    const key = sid + ":" + pos + ":";
    const occurrence = data().trail.filter(t => t.startsWith(key)).length;
    data().trail = data().trail.concat(token);
    const address = key + occurrence;
    data().answers[address] = [index, ...(data().answers[address] || []).filter(i => i !== index)];
    data().head = data().trail.slice();
    data().headBase = data().base;
    store.write();
  }
  function input(sid, pos, choices, captions = []) {
    if (data().current && currentPoint?.sid === sid && currentPoint.pos === pos && captions.length) {
      const menu = data().menus[data().current] ??= {};
      let changed = false;
      captions.forEach((label, index) => {
        const token = store.token(sid, pos, index);
        if (!label || menu[token]?.label === label) return;
        // An older profile already remembers submitted answers, including loop visits.
        const prefix = sid + ":" + pos + ":";
        const tried = Object.entries(data().answers).some(([key, indexes]) => key.startsWith(prefix) && indexes.includes(index));
        menu[token] = {label, tried};
        changed = true;
      });
      if (changed) store.write();
    }
    if (destination?.type !== "guide" || !currentPoint || currentPoint.sid !== sid || currentPoint.pos !== pos) return;
    const goal = destination;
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
  }
  async function activate(record, goal, snap) {
    const serial = ++operation;
    try { if (record && !snap) snap = await store.snapshot(record.key); }
    catch (err) { ui.notice("无法读取这个检查点：" + err.message); return false; }
    if (serial !== operation) return false;
    if (record && !snap) { ui.notice("这个检查点的存档未能读取。"); return false; }
    const previousTrail = data().trail, previousNode = data().current, previousBase = data().base, previousVia = data().via;
    halt(); destination = goal; pendingLoad = false;
    data().trail = record ? record.trail.slice() : [];
    data().base = record?.base || 0;
    data().current = record?.node || record?.current || null;
    data().via = record?.via || "";
    const landing = goal && goal.type !== "guide";
    if (landing) ui.landing(true);
    else ui.close(false);
    const ok = snap ? engine.restore(snap) : engine.restart();
    if (!ok) {
      halt(); ui.landing(false);
      data().trail = previousTrail; data().current = previousNode; data().base = previousBase;
      data().via = previousVia;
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
    const goal = {id, type: job.type, steps: job.route?.steps, step: 0};
    if (job.type === "historical") goal.message = job.reason + "，已采用最近到达此处的旧路线。";
    if (job.type === "guide") ui.notice("从可改线的位置出发，亲自解锁「" + node.name + "」。");
    return activate(job.record, goal, job.snap);
  }
  async function continueGame() {
    await store.ready;
    if (data().resume) return activate(data().resume, null);
    return false;
  }
  window.FlowApp = { event, choice, input, jump, reset, loaded, continueGame,
    cancelJump() { ++operation; ui.planning(false); },
    stopGuide() { if (destination?.type === "guide") halt(); },
    saveContext: () => ({trail: data().trail.slice(), current: data().current, via: data().via, base: data().base}),
    get position() { return active ? currentPoint : data().resume; },
    get active() { return active; },
    get target() { return destination?.id || null; } };
})();
