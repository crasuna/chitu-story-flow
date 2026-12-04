// Desktop progress is independent of the original player's save slots.
window.FlowState = (() => {
  let data = {
    seen: {}, read: {}, answers: {}, head: [], trail: [], current: null, resume: null, clock: 0,
    view: "explore", fullAccepted: false, links: {}, menus: {}, via: ""
  };
  const points = new Map();
  let db, errorMessage = "";
  let writes = Promise.resolve();
  function fail(message, error) {
    errorMessage = message;
    console.error(message, error);
    window.FlowUI?.notice(message, true);
  }
  function complete(tx) {
    return new Promise((resolve, reject) => {
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error("存档事务已中断"));
    });
  }
  function value(request) {
    return new Promise((resolve, reject) => {
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }
  const ready = (async () => {
    const request = indexedDB.open("chitu-desktop-story-flow", 1);
    request.onupgradeneeded = () => {
      for (const name of ["state", "points", "snapshots"]) request.result.createObjectStore(name);
    };
    const opened = await value(request);
    try {
      const tx = opened.transaction(["state", "points"]);
      const [saved, records] = await Promise.all([
        value(tx.objectStore("state").get("profile")), value(tx.objectStore("points").getAll()), complete(tx)
      ]);
      if (!saved && records.length) throw new Error("已有检查点，但缺少对应的进度记录");
      if (saved) data = saved;
      for (const record of records) points.set(record.key, record);
      db = opened;
    } catch (error) {
      opened.close();
      throw error;
    }
  })().catch(error => fail("无法读取本机流程图进度，已停止写入。请关闭并重新打开游戏。", error));

  function point(sid, pos, vars, node, input) {
    const trail = data.trail.slice();
    const key = JSON.stringify([sid, pos, trail]);
    return { key, sid, pos, vars, node, input, trail, current: data.current, via: data.via,
      time: ++data.clock };
  }
  function write(record, snapshot, resume) {
    if (!db || errorMessage) return;
    const failed = error => fail("最新流程图进度保存失败。请检查磁盘空间，再重新打开游戏。", error);
    let saved;
    try {
      saved = structuredClone({profile:{...data, resume:null}, record, snapshot, resume});
    } catch (error) { failed(error); return; }
    writes = writes.then(async () => {
      if (errorMessage) return;
      const tx = db.transaction(["state", "points", "snapshots"], "readwrite");
      const done = complete(tx);
      const next = saved.snapshot && saved.resume;
      try {
        if (saved.record && saved.snapshot) {
          tx.objectStore("points").put(saved.record, saved.record.key);
          tx.objectStore("snapshots").put(saved.snapshot, saved.record.key);
        }
        if (next?.key === "@resume") tx.objectStore("snapshots").put(saved.snapshot, next.key);
        saved.profile.resume = next || data.resume;
        tx.objectStore("state").put(saved.profile, "profile");
      } catch (error) {
        tx.abort();
        await done.catch(() => {});
        throw error;
      }
      await done;
      if (saved.record && saved.snapshot) points.set(saved.record.key, saved.record);
      if (next) data.resume = next;
    }).catch(failed);
  }
  async function snapshot(key) {
    if (!db) return null;
    return value(db.transaction("snapshots").objectStore("snapshots").get(key));
  }
  const token = (sid, pos, index) => sid + ":" + pos + ":" + index;
  const prefix = (left, right) => left.length <= right.length &&
    left.every((step, index) => step === right[index]);
  const same = (a, b) => a.length === b.length && prefix(a, b);
  let worker, nextRequest = 0;
  const pending = new Map();
  async function query(method, args) {
    if (worker !== null) {
      try {
        if (!worker) {
          worker = new Worker("flow/route-worker.js");
          worker.onmessage = ({data: reply}) => {
            const task = pending.get(reply.id);
            if (!task) return;
            pending.delete(reply.id);
            if (reply.error) task.reject(new Error(reply.error));
            else task.resolve(reply.result);
          };
          worker.onerror = event => {
            event.preventDefault();
            worker.terminate(); worker = null;
            for (const task of pending.values()) task.reject(new Error(event.message));
            pending.clear();
          };
        }
        const id = ++nextRequest;
        return await new Promise((resolve, reject) => {
          worker.postMessage({ id, method, args });
          pending.set(id, {resolve, reject});
        });
      } catch (error) {
        console.warn("后台路线计算不可用，使用本地路线计算", error);
        if (!worker) worker = null;
      }
    }
    return window.FlowRoutes[method](...args);
  }
  const light = (r, key) => ({sid:r.sid, pos:r.pos, vars:r.vars, input:r.input, time:r.time, key});
  async function readable(records) {
    for (const record of records) {
      const snap = await snapshot(record.key);
      if (window.FlowProject.matches(snap, record)) return {record, snap};
    }
    return null;
  }
  async function checkout(node) {
    await flush();
    const records = [...points.values()].sort((a, b) => b.time - a.time);
    const head = data.head;
    const arrivals = records.filter(r => r.node === node.id);
    if (data.seen[node.id]) {
      const here = data.resume;
      const localEntrance = here && prefix(here.trail, head) &&
        node.anchors.some(a => a.sid === here.sid && a.pos >= here.pos);
      const matching = arrivals.filter(r => prefix(r.trail, head) && (!localEntrance || r.sid === here.sid));
      const direct = await readable(matching.sort((a,b) => b.trail.length - a.trail.length));
      if (direct) return {...direct, type:"direct"};
      const old = await readable(arrivals);
      if (!old) throw new Error("这里的目标存档无法读取。");
      const atHead = records.filter(r => same(r.trail, head));
      if (here && same(here.trail, head) && here.key !== atHead[0]?.key) atHead.unshift(here);
      if (head.length) {
        const [sid, pos] = head.at(-1).split(":").map(Number);
        const before = records.find(r => r.sid === sid && r.pos === pos && same(r.trail, head.slice(0, -1)));
        if (before) atHead.push(before);
      }
      let reason = "当前选择无法到达这里";
      for (const start of atHead) {
        const force = start.trail.length < head.length ? Number(head.at(-1).split(":")[2]) : null;
        const arrival = await query("knownRoute", [start, node.id, data.seen, data.answers, old.record.trail, force]);
        if (arrival.reason) {
          if (arrival.reason !== "当前选择无法到达这里") reason = arrival.reason;
          continue;
        }
        const source = await readable([start]);
        if (!source) continue;
        const frame = await readable(arrivals.filter(r => r.sid === arrival.sid && r.pos === arrival.pos)) || old;
        let past = [];
        const starts = records.filter(r => prefix(r.trail, frame.record.trail))
          .sort((a, b) => a.trail.length - b.trail.length || a.time - b.time);
        for (const seed of starts) {
          const spans = window.FlowRoutes.historySpans(seed, frame.record);
          if (spans) { past = spans; break; }
        }
        const snap = await window.FlowProject.prepare(source.snap, arrival, frame.snap, past);
        return {type:"direct", snap, record:{sid:arrival.sid, pos:arrival.pos, node:node.id,
          trail:arrival.trail, vars:arrival.vars}};
      }
      return {...old, type:"historical", reason};
    }
    const inputs = records.filter(r => r.input);
    const best = inputs.length && await query("closest", [inputs.map(light), node.id]);
    if (best) return { record: inputs[best.record.key], route: best.route, type: "guide" };
    const opening = records.find(r => r.node === window.FlowCatalog.nodes[0].id);
    return { record: opening, type: "guide" };
  }
  async function flush() {
    await ready;
    let batch;
    do {
      batch = writes;
      await batch;
    } while (writes !== batch);
    if (errorMessage) throw new Error(errorMessage);
  }
  return { ready, points, get data() { return data; }, get error() { return errorMessage; },
    point, write, flush, snapshot, checkout, token, prefix, same };
})();
