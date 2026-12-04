// Run with -Chapters 1 or 5. Play both answers to a native question with one shared destination.
const fifth = qaChapters[0] === 5;
const sid = fifth ? 53 : 9, pos = fifth ? 170 : 25, dest = fifth ? "53:230" : "9:41";
const fork = sid + ":" + pos, get = key => document.getElementById("flow-" + key);
const game = GloableData.getInstance();
const lines = () => mapTest.graph.getEdges().map(e => e.getModel()).filter(e => e.source === fork);
const check = (ok, msg) => { if (!ok) throw Error(msg); };
async function wait(test, message) {
  const deadline = Date.now() + 30000;
  while (!test()) {
    check(Date.now() < deadline, message + " @" + FlowState.data.current);
    await new Promise(done => setTimeout(done, 20));
  }
}
async function answer(at, index) {
  await wait(() => game.currentLine?.storyId === sid && game.currentLine.pos === at &&
    UIManager.getInstance().textDif?.visible && UIManager.getInstance().textDif.eventData === game.currentLine.currentShowEvent,
    "等待选项 " + at);
  check(FlowEngine.choose(index), "原版选择 " + index);
}
function geometry() {
  const graph = mapTest.graph, node = graph.findById(fork).getModel();
  return JSON.stringify([node.x, node.y, graph.getClientByPoint(node.x,node.y), graph.getZoom(),
    lines().map(e => [e.id, e.controlPoints, e.caption])]);
}
await FlowState.ready;
await wait(() => Main.LOADCOMPLETE && UIManager._instance?.parent, "启动");
game.gameMainData.System.StartStoryId = sid;
check(FlowEngine.restart(), "开始本章");
FlowEngine.fastForward(true);
// The native menu accepts “我明白了。” after the three questions have been heard.
if (fifth) for (const index of [0,1,2,3]) await answer(86,index);
for (const choice of [0,1]) {
  await answer(pos,choice);
  await wait(() => FlowState.data.current === dest, "汇入同一幕");
  FlowEngine.fastForward(false);
  await FlowUI.open();
  await mapTest.click(fork);
  const shown = lines();
  check(shown.length === 2 && shown.every(e => e.target === dest) && shown[0].caption.y !== shown[1].caption.y,
    "两种回答应有各自的出线和标签位置");
  const opts = FlowCatalog.program[sid][pos][2];
  for (const [i,caption] of opts.entries()) {
    const line = shown.find(e => e.captionText === caption);
    check(line?.label && line.state === (choice === i ? "current" : choice ? "taken" : "untraveled"),
      "选项状态错误 " + i + "/" + choice);
    check(get("next").textContent.includes(caption), "右栏原文缺失");
  }
  if (!choice) {
    get("go").click();
    await wait(() => !FlowUI.isOpen, "从抉择继续");
    FlowEngine.fastForward(true);
  }
}
mapTest.graph.zoomTo(.9);
mapTest.graph.focusItem(fork, false);
mapTest.graph.translate(-145,22);
const before = geometry();
await mapTest.full();
check(geometry() === before, "切换完整图后镜头或出线移动");
const localCount = FlowCatalog.nodes.filter(n => n.chapter === (fifth ? 5 : 1)).length;
check(mapTest.graph.getNodes().length >= localCount, "缺少完整图节点");
get("explore").click();
check(geometry() === before, "切回探索图后镜头或出线移动");
await mapTest.full();
await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
return {chapter:fifth ? 5 : 1, localCount, fork, dest, states:lines().map(e=>e.state), stableCamera:true};
