// Run probe.ps1 twice with the same fresh -Profile. The first call returns (and closes
// the actual game window) while the opening scene's IndexedDB write is still queued.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(condition, message) {
  const until = Date.now() + 15000;
  while (!condition()) {
    if (Date.now() > until) throw Error(message);
    await sleep(10);
  }
}
await FlowState.ready;
await until(() => Main.LOADCOMPLETE && UIManager._instance?.parent, "游戏尚未就绪");
const key = "1:3", flag = "qa-close-checkpoint";
const g = GloableData.getInstance(), ui = () => UIManager.getInstance();
const shown = () => g.currentLine?.storyId === 1 && g.currentLine.pos === 3 &&
  ui().currentTalkUI?.visible && ui().currentTalkUI.eventData === g.currentLine.currentShowEvent;
if (localStorage.getItem(flag)) {
  const data = FlowState.data;
  if (!data.seen[key] || !data.read[key] || !data.resume || data.resume.node !== key ||
      !FlowState.points.has(data.resume.key)) throw Error("窗口已关闭，但最后一个检查点没有保存");
  const saved = await FlowState.snapshot(data.resume.key);
  if (saved?.Logic.StoryId !== 1 || saved.Logic.Pos !== 3) throw Error("缺少最后的原生快照");
  if (!await FlowApp.continueGame()) throw Error("无法读取续玩进度");
  await until(shown, "续玩画面不符");
  return {launch: 2, collected: key, resumed: key};
}
localStorage.setItem(flag, "1");
const db = await new Promise((resolve, reject) => {
  const req = indexedDB.open("chitu-desktop-story-flow");
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
let busy = false;
const original = FlowApp.event;
FlowApp.event = function(sid, pos) {
  if (sid === 1 && pos === 3) {
    // Delay the native checkpoint behind a genuine overlapping transaction, without
    // adding or altering any player data. Small fresh profiles otherwise commit too fast.
    busy = true;
    const tx = db.transaction("state", "readwrite");
    tx.oncomplete = () => { busy = false; };
    const deadline = performance.now() + 800;
    const store = tx.objectStore("state");
    function read() {
      store.getKey("profile").onsuccess = () => { if (performance.now() < deadline) read(); };
    }
    read();
  }
  return original.apply(this, arguments);
};
if (!FlowEngine.restart()) throw Error("无法开始游戏");
await until(shown, "未能显示归沪航船");
if (!busy || !FlowState.data.seen[key]) throw Error("未复现关窗时最新记录还在排队");
return {launch: 1, shown: key, checkpointStillQueued: true};
