// Desktop progress is independent of the original player's save slots.
window.FlowState = (() => {
  const fresh = () => ({
    seen: {}, read: {}, answers: {}, head: [], trail: [], current: null, resume: null, clock: 0,
    base: 0, headBase: 0
  });
  const points = new Map();
  let data = fresh();
  let db;
  function fail(error) {
    console.error("流程图进度保存失败", error);
    window.FlowUI?.notice("流程图进度未能保存到本机，请检查磁盘空间。", true);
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
    db = await value(request);
    const tx = db.transaction(["state", "points"]);
    const [saved, records] = await Promise.all([
      value(tx.objectStore("state").get("profile")), value(tx.objectStore("points").getAll())
    ]);
    if (saved) data = { ...fresh(), ...saved };
    for (const record of records) points.set(record.key, record);
  })().catch(fail);

  function point(sid, pos, vars, node, input) {
    const trail = data.trail.slice();
    const key = JSON.stringify(data.base ? [sid, pos, trail, data.base] : [sid, pos, trail]);
    return { key, sid, pos, vars, node, input, trail, base: data.base, time: ++data.clock };
  }
  function write(record, snapshot, resume) {
    if (!db) return;
    try {
      const tx = db.transaction(["state", "points", "snapshots"], "readwrite");
      tx.onabort = () => fail(tx.error);
      if (record && snapshot) {
        points.set(record.key, record);
        tx.objectStore("points").put(record, record.key);
        tx.objectStore("snapshots").put(snapshot, record.key);
      }
      if (resume && snapshot) {
        data.resume = resume;
        // A checkpoint already has a durable snapshot; ordinary dialogue uses one rolling slot.
        if (resume.key === "@resume") tx.objectStore("snapshots").put(snapshot, resume.key);
      }
      tx.objectStore("state").put(data, "profile");
    } catch (error) { fail(error); }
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
  async function checkout(node) {
    const records = [...points.values()].sort((a, b) => b.time - a.time);
    const head = data.head;
    const onHead = r => (r.base || 0) === data.headBase;
    const arrivals = records.filter(r => r.node === node.id);
    if (data.seen[node.id] && arrivals.length) {
      const direct = arrivals.find(r => onHead(r) && prefix(r.trail, head));
      if (direct) return { record: direct, type: "direct" };
      // Only the state AFTER the last explicit choice may stand in for the current route.
      // Looking further back would silently undo the very answer the player just changed.
      const atHead = records.filter(r => onHead(r) && same(r.trail, head));
      for (const record of atHead) {
        if (await query("plan", [light(record), node.id])) return { record, type: "replay", history: arrivals[0].trail };
      }
      if (head.length) {
        const [sid, pos, index] = head[head.length - 1].split(":").map(Number);
        const before = records.find(r => onHead(r) && r.sid === sid && r.pos === pos && same(r.trail, head.slice(0, -1)));
        if (before && await query("afterChoice", [light(before), index, node.id])) {
          return { record: before, type: "replay", force: index, history: arrivals[0].trail };
        }
      }
      return { record: arrivals[0], type: "historical" };
    }
    const inputs = records.filter(r => r.input);
    const best = inputs.length && await query("closest", [inputs.map(light), node.id]);
    if (best) return { record: inputs[best.record.key], route: best.route, type: "guide" };
    const opening = records.find(r => r.node === window.FlowCatalog.nodes[0].id);
    return { record: opening, type: "guide" };
  }
  async function flush() {
    await ready;
    if (!db) throw new Error("流程图存档数据库未打开");
    // An overlapping read transaction starts only after all earlier writes have finished.
    // Wait while the WebView is still alive; its shutdown can abort an in-flight checkpoint.
    await new Promise((resolve, reject) => {
      const tx = db.transaction(["state", "points", "snapshots"]);
      tx.oncomplete = resolve;
      tx.onabort = () => reject(tx.error || new Error("无法确认流程图存档"));
      tx.objectStore("state").getKey("profile");
    });
  }
  return { ready, points, get data() { return data; }, point, write, flush, snapshot, checkout, token, prefix, same };
})();
