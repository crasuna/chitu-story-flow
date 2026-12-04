// Run in the packaged desktop window. The driver uses the map and the original player's
// dialogue/choice controls; no progress, checkpoint, or story variable is injected.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const game = () => GloableData.getInstance();
const controls = () => UIManager.getInstance();
const $ = key => document.getElementById("flow-" + key);
const started = Date.now();
const playerData = () => FlowState.data;
const chapters = qaChapters.length ? qaChapters : [...new Set(FlowCatalog.nodes.map(n => n.chapter))];
const wanted = FlowCatalog.nodes.filter(n => chapters.includes(n.chapter));
const finished = node => playerData().seen[node.id] && (!node.verdicts || node.verdicts.some(key => playerData().read[key]));
const progress = () => wanted.filter(finished).length + "/" + wanted.length;
const position = () => {
  const line = game().currentLine;
  return line?.storyId + ":" + line?.pos;
};
async function wait(test, reason) {
  const deadline = Date.now() + 45000;
  while (!test()) {
    if (Date.now() > deadline) throw Error(reason + " at " + position() + " / " + $("notice")?.textContent);
    await sleep(15);
  }
}
await wait(() => Main.LOADCOMPLETE && UIManager._instance?.parent && window.FlowApp && $("open"), "game startup");
await FlowState.ready;
const errors = [];
window.addEventListener("error", e => { if (e.message) errors.push(e.message); });
window.addEventListener("unhandledrejection", e => errors.push(String(e.reason)));
let firstEvent = false, targetEnd = null;
const nativeEvent = FlowApp.event;
FlowApp.event = function(sid, pos) {
  firstEvent = true;
  if (targetEnd?.includes(sid + ":" + pos)) game().quickRun = false;
  return nativeEvent.apply(this, arguments);
};
async function pickTarget(node) {
  game().quickRun = false;
  await FlowUI.open();
  await mapTest.full();
  await mapTest.click(node.id);
  firstEvent = false;
  $("go").click();
  await wait(() => firstEvent, "Restoring " + node.id);
}

async function playTo(node) {
  targetEnd = node.verdicts;
  await pickTarget(node);
  let address, deadline = Date.now() + 45000;
  let planned = [], step = 0, lastInput;
  while (Date.now() < deadline) {
    const line = game().currentLine, ui = controls(), here = position();
    if (address !== here) { address = here; deadline = Date.now() + 45000; }
    const talk = ui.currentTalkUI;
    if (targetEnd?.includes(here) && talk?.visible && talk.eventData === line.currentShowEvent) {
      if (!line.currentEvent.Argv[2]?.trim()) throw Error("Empty ending at " + here);
      await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
      if (!finished(node)) throw Error("Ending displayed but missing from progress: " + node.name);
      return;
    }
    if (!targetEnd && finished(node) && !FlowApp.target) return;
    if (errors.length) throw Error(errors.join(" | "));
    if (line?.story && !line.isPause && !ui.hasViewShow()) {
      const input = ui.textDif?.eventData;
      if ([101,204].includes(line.currentEvent?.Code) && ui.textDif?.visible &&
          input?.mainLine === line && input !== lastInput) {
        if (planned[step]?.sid !== line.storyId || planned[step]?.pos !== line.pos) {
          planned = FlowRoutes.plan({sid:line.storyId, pos:line.pos, vars:FlowEngine.vars()}, node.id)?.steps || [];
          step = 0;
        }
        const next = planned[step];
        if (next?.sid === line.storyId && next.pos === line.pos) {
          if (FlowEngine.choose(next.index)) { lastInput = input; step++; }
        } else throw Error("No choice at " + here + " for " + node.name);
      } else if (!targetEnd?.includes(here)) {
        game().quickRun = true;
        if (line.currentEvent?.Code === 100 && talk?.visible && talk.eventData === line.currentShowEvent) talk.clickUI();
      }
    }
    await sleep(8);
  }
  throw Error("Stalled at " + address + " for " + node.name + " / " + $("notice").textContent);
}
if (!wanted.length) throw Error("No map nodes for requested chapters: " + chapters);
let lastReport = 0;
for (const chapter of chapters) {
  const list = wanted.filter(n => n.chapter === chapter);
  const lastScene = list.filter(n => n.kind === "scene").at(-1);
  const order = new Set([lastScene, ...list.filter(n => n.verdicts), ...list].filter(Boolean));
  for (const node of order) {
    if (finished(node)) continue;
    if (Date.now() - lastReport > 20000) {
      reportProgress(progress() + " · " + node.id + " " + node.name);
      lastReport = Date.now();
    }
    try { await playTo(node); }
    catch (error) { throw Error(progress() + " · " + node.id + " " + node.name + " · " + error.message); }
  }
}
game().quickRun = false;
await FlowUI.open();
const counts = [];
for (const chapter of chapters) {
  document.querySelector('[data-ch="' + chapter + '"]').click();
  counts.push($("counts").innerText);
}
if (!wanted.every(finished) || !counts.every(c => c.endsWith("100%"))) throw Error("Incomplete: " + progress() + " " + counts);
const whole = $("total").textContent;
$("explore").click();
for (const [i, chapter] of chapters.entries()) {
  document.querySelector('[data-ch="' + chapter + '"]').click();
  if ($("counts").innerText !== counts[i] || $("total").textContent !== whole)
    throw Error("两种地图的收集进度不同：" + chapter);
}
if (errors.length) throw Error(errors.join(" | "));
return {chapters, nodes:wanted.length, endings:wanted.filter(n => n.verdicts).length,
  counts, whole:$("total").textContent, seconds:Math.round((Date.now()-started)/1000)};
