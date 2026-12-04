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
    lines().map(e => [e.id, e.controlPoints])]);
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
  check(shown.length === 2 && shown.every(e => e.target === dest) &&
    shown[0].controlPoints[0].y !== shown[1].controlPoints[0].y, "两种回答应有各自的出线");
  mapTest.checkOutlets(fork);
  const opts = FlowCatalog.program[sid][pos][2];
  for (const [i,caption] of opts.entries()) {
    const row = [...get("next").children].find(r => r.firstChild.textContent === caption);
    const line = row && shown.find(e => e.id === row.dataset.edge);
    check(line?.id.endsWith("/" + fork + ":" + i) && line.state === (choice === i ? "current" : choice ? "taken" : "untraveled"),
      "选项状态错误 " + i + "/" + choice);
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
mapTest.checkOutlets(fork);
const source = mapTest.graph.findById(fork), current = mapTest.graph.findById(dest);
check(current.getModel().x - source.getModel().x - FlowChart.width < FlowChart.width &&
  !current.hasState("inspected") && source.hasState("inspected") &&
  current.getContainer().find(s => s.get("name") === "current-position"), "短分叉、实心当前位置和查看描边");
if (fifth) {
  const dense = "60:168";
  await mapTest.click(dense);
  const outlets = mapTest.graph.findById(dense).getOutEdges();
  check(outlets.length === 7, "第五章七出口");
  for (const edge of outlets) {
    const otherCards = mapTest.graph.getNodes().filter(n => n !== edge.getSource() && n !== edge.getTarget())
      .map(n => n.getBBox());
    const path = edge.getKeyShape(), samples = Math.ceil(path.getTotalLength() / 4);
    for (let i = 1; i < samples; i++) {
      const {x,y} = path.getPoint(i / samples);
      check(!otherCards.some(b => x > b.minX && x < b.maxX && y > b.minY && y < b.maxY),
        "密集出线穿过其他剧情卡 " + edge.getID());
    }
  }
  mapTest.checkOutlets(dense);
  await mapTest.click(fork);
}
await new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
return {chapter:fifth ? 5 : 1, localCount, fork, dest, states:lines().map(e=>e.state), stableCamera:true};
