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
  const picker = document.getElementById("flow-picker");
  if (!Array.from(picker.options).some(o => o.value === id)) document.querySelector('[data-ch="1"]').click();
  picker.value = id;
  picker.dispatchEvent(new Event("change"));
  verify(picker.value === id, "map node " + id);
  const job = await FlowState.checkout(FlowCatalog.nodes.find(n => n.id === id));
  document.getElementById("flow-go").click();
  await waitFor(() => !FlowUI.isOpen, "map did not return to the game");
  if (job.type === "direct" || job.type === "historical")
    await waitFor(() => !FlowApp.target && FlowState.data.current === id, "native restore " + id);
}
await waitFor(() => window.FlowApp && window.Main?.LOADCOMPLETE && UIManager._instance?.parent &&
  game().gameMainData?.System, "ready");
await FlowState.ready;
const event = FlowApp.event;
FlowApp.event = function(sid,pos,code) {
  if ((code === 101 || code === 100) && ![4,5].includes(sid)) trace.push([sid,pos,code]);
  return event.apply(this, arguments);
};
game().gameMainData.System.StartStoryId = 9;
verify(FlowEngine.restart(), "new native run");
for (const [pos,index] of [[25,1],[54,0],[72,0],[159,1],[255,1]]) await pick(pos,index);
await waitFor(() => FlowState.data.current === "9:278", "8-point trust route", true);
verify(FlowEngine.vars()[9] === 8, "expected trust 8");
checks.push("正常游玩得到 8 点，进入冈山信任剧情");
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
await jump("9:278");
for (const [pos,index] of [[185,0],[213,1]]) {
  await waitFor(() => atPrompt(pos), "unknown choice " + pos, true);
  await sleep(220);
  verify(atPrompt(pos) && FlowApp.target === "9:278", "new question should wait for player");
  await pick(pos,index);
}
await waitFor(() => !FlowApp.target && FlowState.data.current === "9:278", "recalculated trust", true);
verify(FlowEngine.vars()[9] === 9 && FlowState.data.trail.at(-1) === "9:255:0",
  "new escort history and latest applicable pay answer should yield 9");
verify(!!FlowState.data.seen["10:3"] && !!FlowState.data.seen["9:278"], "both outcomes should stay collected");
checks.push("改选陪小爱后两次遇新选项均停下，带入新数值进入同一剧情");
return {checks, finalScore: FlowEngine.vars()[9], finalHistory: FlowState.data.trail};
