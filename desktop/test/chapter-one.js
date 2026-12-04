// Focus the scenario on chapter one; all choices, variable updates and snapshots below
// are produced by the original engine. The probe supplies a separate empty profile.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const game = () => GloableData.getInstance();
const ui = () => UIManager.getInstance();
const trace = [];
const checks = [];
function verify(ok, message) {
  if (!ok) throw Error(message + " | " + JSON.stringify(trace.slice(-12)));
}
window.addEventListener("error", e => trace.push("ERROR " + e.message));
function where() {
  const line = game().currentLine;
  return [line?.storyId, line?.pos, line?.currentEvent?.Code, FlowState.data.current, FlowApp.target];
}
async function waitFor(test, label, advance = false) {
  const end = Date.now() + 35000;
  while (!test()) {
    if (Date.now() > end) throw Error(label + ": " + JSON.stringify([where(), ui().textDif?.visible,
      document.querySelector("#flow-notice")?.textContent, trace.slice(-12)]));
    if (advance) {
      const line = game().currentLine, talk = ui().currentTalkUI;
      game().quickRun = true;
      if (line?.story && !line.isPause && !ui().hasViewShow() && line.currentEvent?.Code === 100 &&
          line.currentShowEvent === talk?.eventData && talk.visible)
        talk.clickUI();
    }
    await sleep(15);
  }
}
function atPrompt(pos) {
  return game().currentLine?.storyId === 9 && game().currentLine.pos === pos &&
    ui().textDif?.visible && ui().textDif?.eventData?.mainLine?.pos === pos;
}
async function pick(pos, index) {
  await waitFor(() => atPrompt(pos), "waiting for choice " + pos, true);
  verify(FlowEngine.choose(index), "choice " + pos + "/" + index);
  trace.push([pos,index]);
}
async function jump(id) {
  game().quickRun = false;
  await FlowUI.open();
  await mapTest.click(id);
  const index = nativeEvents.length, calls = restores;
  document.getElementById("flow-go").click();
  await waitFor(() => !FlowUI.isOpen, "map did not return to the game");
  verify(!FlowApp.target && FlowState.data.current === id, "native restore " + id);
  verify(restores === calls + 1 && nativeEvents[index] === id, "first native event must be the destination");
}
await waitFor(() => window.FlowApp && window.Main?.LOADCOMPLETE && UIManager._instance?.parent &&
  game().gameMainData?.System, "ready");
await FlowState.ready;
const event = FlowApp.event, restore = FlowEngine.restore, nativeEvents = [];
let restores = 0;
FlowEngine.restore = function() { restores++; return restore.apply(this, arguments); };
FlowApp.event = function(sid,pos,code) {
  nativeEvents.push(sid + ":" + pos);
  if ((code === 101 || code === 100) && ![4,5].includes(sid)) trace.push([sid,pos,code]);
  return event.apply(this, arguments);
};
game().gameMainData.System.StartStoryId = 9;
verify(FlowEngine.restart(), "new native run");
for (const [pos,index] of [[25,1],[54,0],[72,0],[159,1],[255,1]]) await pick(pos,index);
await waitFor(() => FlowState.data.current === "9:278", "8-point trust route", true);
verify(FlowEngine.vars()[9] === 8, "expected trust 8");
checks.push("正常游玩得到 8 点，进入冈山信任剧情");
await FlowUI.open();
await mapTest.click("9:272");
const exits = () => mapTest.graph.getEdges().map(line => line.getModel()).filter(line => line.source === "9:272");
verify(exits().length === 2 && exits().some(line => line.target.startsWith("?")) &&
  exits().every(line => !line.label) && !document.getElementById("flow-next").textContent.includes("友好度"), "探索图保留两个数值出口并遮住门槛");
await mapTest.full();
const conditions = FlowCatalog.edges.filter(e => e.from === "9:272").map(e => e.label);
verify(exits().length === 2 && exits().every(line => !line.label) &&
  conditions.every(text => text.includes("8") && document.getElementById("flow-next").textContent.includes(text)),
  "完整图的两个真实条件只出现在右栏");
document.getElementById("flow-explore").click();
FlowUI.close();
await jump("9:255");
await pick(255,0);
await waitFor(() => FlowState.data.current === "10:3", "7-point exile route", true);
verify(FlowEngine.vars()[9] === 7, "expected trust 7");
await FlowUI.open();
verify(document.getElementById("flow-counts").textContent.includes("结局 0 / 8"), "进入结局开头不能提前获得结局收集");
FlowUI.close();
checks.push("地图改选后得到 7 点，进入延安结局");
await jump("9:278");
await waitFor(() => !FlowApp.target && FlowState.data.current === "9:278", "old compatible history");
verify(FlowEngine.vars()[9] === 8, "old route should restore 8");
verify(document.getElementById("flow-notice").textContent.includes("旧路线"), "no old route notice");
checks.push("新路线不可达时恢复最近的 8 点旧路线并提示");
await jump("9:159");
await pick(159,0);
await waitFor(() => atPrompt(185), "亲自走到小爱提出的新问题", true);
await jump("9:278");
verify(FlowEngine.vars()[9] === 8 && document.getElementById("flow-notice").textContent.includes("尚未回答"), "缺答案直接用旧档");
await jump("9:185");
await pick(185,0); await pick(213,1);
await waitFor(() => atPrompt(255), "正常游玩建立途中选择记录", true);
await jump("9:278");
verify(FlowEngine.vars()[9] === 9 && FlowState.data.trail.at(-1) === "9:255:0",
  "new escort history and latest applicable pay answer should yield 9");
const atArrival = async () => {
  await FlowState.flush();
  const s = await FlowState.snapshot(FlowState.data.resume.key);
  return {vars:FlowEngine.vars(), layers:s.Canvas.Layers, music:s.Music.BGM, indent:s.Logic.IndentStack,
    trail:FlowState.data.trail.slice(), pos:s.Logic.Pos};
};
const projected = await atArrival();
await FlowUI.open();
const get = key => document.getElementById("flow-" + key);
get("back").click();
verify(mapTest.selected === "9:272", "直达后的地图应显示新路线的上一幕");
get("decision").click();
verify(mapTest.selected === "9:255" && get("answer").textContent.includes(FlowCatalog.program[9][255][2][0]),
  "地图应显示新路线实际沿用的回答");
FlowUI.close();
await jump("9:255"); await pick(255,0);
await waitFor(() => FlowState.data.current === "9:278", "正常游玩对照", true);
const played = await atArrival();
for (const key of Object.keys(projected)) {
  verify(JSON.stringify(projected[key]) === JSON.stringify(played[key]),
    "直达与正常游玩不同 " + key + ": " + JSON.stringify([projected[key], played[key]]));
}
await jump("9:185"); await pick(185,1);
verify(!FlowState.data.seen["9:197"], "改选后的中间剧情尚未观看");
await jump("9:213");
verify(document.getElementById("flow-notice").textContent.includes("未看的剧情") &&
  !FlowState.data.seen["9:197"] && FlowState.data.trail.includes("9:185:0"), "无需再作答也应回退到真实旧路线");
await jump("9:278");
verify(!!FlowState.data.seen["10:3"] && !!FlowState.data.seen["9:278"], "both outcomes should stay collected");
checks.push("缺答案与途中未看节点均直接采用旧档；已知路线 9 点直达与正常游玩一致");
await FlowUI.open();
const histories = [...FlowState.points.values()].filter(p => p.node === "9:255").sort((a,b) => b.time - a.time);
verify(histories.length >= 2, "交际费抉择应有多份存档");
const db = await new Promise((resolve, reject) => {
  const request = indexedDB.open("chitu-desktop-story-flow", 1);
  request.onsuccess = () => resolve(request.result);
  request.onerror = () => reject(request.error);
});
async function damage(records) {
  const tx = db.transaction("snapshots", "readwrite");
  for (const r of records) tx.objectStore("snapshots").put({Logic:{}}, r.key);
  return new Promise((resolve,reject) => { tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
}
await damage([histories[0]]);
const target = FlowCatalog.nodes.find(n => n.id === "9:255");
verify((await FlowState.checkout(target)).snap.Canvas.Layers, "最新存档损坏时仍能读取其他有效记录");
await damage(histories.slice(1)); db.close();
const before = JSON.stringify([where(), FlowState.data.current, FlowState.data.trail, FlowState.data.seen]);
verify(!await FlowApp.jump(target.id) && FlowUI.isOpen && !FlowApp.target, "目标存档均无法读取时留在地图");
FlowUI.close();
verify(JSON.stringify([where(), FlowState.data.current, FlowState.data.trail, FlowState.data.seen]) === before,
  "读档失败不改变原画面与进度");
return {checks, finalScore: FlowEngine.vars()[9], finalHistory: FlowState.data.trail};
