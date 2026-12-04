// Exercise each version of the native 13-object room through actual canvas hit testing.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const game = () => GloableData.getInstance(), ui = () => UIManager.getInstance();
const line = () => game().currentLine;
const address = () => line()?.storyId + ':' + line()?.pos;
const picks = [], menus = [], tested = [];
const panel = () => ui().textDif;
function check(ok, message) { if (!ok) throw Error(message + ' @' + address() + ' / ' + picks.slice(-3)); }
async function wait(test, name, advance = false) {
  const until = Date.now() + 30000;
  while (!test()) {
    if (Date.now() > until) check(false, name);
    if (advance && line()?.currentEvent?.Code === 100 && !line().isPause && !ui().hasViewShow()) {
      const talk = ui().currentTalkUI;
      if (talk.visible && talk.eventData === line().currentShowEvent) talk.clickUI();
    }
    await sleep(15);
  }
}
async function prompt(sid, pos) {
  await wait(() => address() === sid + ':' + pos && panel()?.visible &&
             panel().eventData === line().currentShowEvent && panel().buttons.length && panel().buttons.every(b => b.width > 0), '等待原版选项', true);
  await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
}
async function hotspot(x, y, index) {
  // Coordinates are pixels inside the original 960x540 picture masks, including transparency.
  const canvas = document.querySelector('canvas'), rect = canvas.getBoundingClientRect();
  const hit = { clientX: rect.left + x * rect.width / 960, clientY: rect.top + y * rect.height / 540,
                bubbles: true, cancelable: true, button: 0 };
  const count = picks.length;
  for (const name of ['mousemove','mousedown','mouseup','click']) {
    canvas.dispatchEvent(new MouseEvent(name, {...hit, buttons: name === 'mousedown' ? 1 : 0}));
  }
  await wait(() => picks.length > count, '原版图像热区点击');
  check(picks.at(-1) === index, '命中不同物件：' + picks.at(-1) + ' / ' + index);
}
async function returnToRoom(sid, pos) {
  await FlowUI.open();
  await mapTest.click("62:187");
  const snapshots = menus.length;
  document.querySelector('#flow-go').click();
  await wait(() => menus.length > snapshots && !FlowUI.isOpen, '回跳后重新展示调查菜单');
  await prompt(sid, pos);
}
await wait(() => window.FlowApp && Main.LOADCOMPLETE && UIManager._instance?.parent, '启动');
await FlowState.ready;
const oldChoice = FlowApp.choice, oldInput = FlowApp.input;
FlowApp.choice = function(s, p, index) { picks.push(index); return oldChoice.apply(this, arguments); };
FlowApp.input = function(s, p, labels) {
  if (line()?.currentEvent.Code === 204) menus.push({ address: s + ':' + p, labels: labels.slice() });
  return oldInput.apply(this, arguments);
};
for (const [sid, pos, deduction] of [[62,187,253],[67,49,115]]) {
  FlowApp.reset();
  game().gameMainData.System.StartStoryId = sid;
  check(FlowEngine.restart(), '进入原剧本');
  game().quickRun = true;
  if (sid === 67) {
    await wait(() => address() === "67:2", "重返安宅的入口", true);
    check(![...FlowState.points.values()].some(p => p.sid === 67 && p.node === "62:187"), "新版入口还没有自己的调查存档");
    const entered = [], prior = FlowApp.event;
    await FlowUI.open();
    await mapTest.full();
    await mapTest.click("62:187");
    FlowApp.event = function(s, p) { entered.push(s + ":" + p); return prior.apply(this, arguments); };
    document.querySelector("#flow-go").click();
    await wait(() => !FlowUI.isOpen, "从共用节点直接进入重返版本");
    FlowApp.event = prior;
    check(entered[0] === "67:49" && address() === "67:49", "跳过初访旧档和中间对白，落到本次的真实入口");
  }
  if (sid === 62) for (const [p,index] of [[32,1],[102,0],[109,1]]) {
    await prompt(sid,p); check(FlowEngine.choose(index), '取得白纸的路线');
  }
  await prompt(sid,pos);
  await wait(() => menus.at(-1)?.address === sid + ':' + pos, '原生标签');
  const element = name => document.getElementById("flow-" + name);
  await FlowUI.open();
  element("back").click();
  const entrance = mapTest.selected;
  check(entrance !== "62:187", "调查之前的地图节点");
  if (sid === 67) check(entrance === "67:2", "直达调查的本次来路应是重返安宅");
  FlowUI.close();
  const labels = menus.at(-1).labels;
  check(labels.length === 13 && labels[1] === '香皂' && labels[6] === '箱子' && labels[12] === '推理', '13 个原版标签');
  check(panel().buttons.every(b => b.pixelHitTest && b.mouseEnabled), '图像透明区域检测');
  const snapshot = FlowEngine.snapshot();
  check(snapshot.Logic.Pos === pos && snapshot.Logic.StoryId === sid &&
        Array.from(snapshot.Logic.IndentStack).some(frame => frame.startsWith('1|' + (sid === 62 ? 183 : 45) + '|')), '选择前应含原生调查循环');
  await hotspot(744,492,1);
  await wait(() => FlowEngine.vars()[59] === 1, '识别香皂');
  await returnToRoom(sid,pos);
  check(JSON.stringify(FlowEngine.snapshot().Logic.IndentStack) === JSON.stringify(snapshot.Logic.IndentStack), '恢复原生调查循环与外层分支');
  check((FlowEngine.vars()[59] || 0) === 0 && (FlowEngine.vars()[30] || 0) === 0, '恢复到点击前的线索和调查时间');
  await hotspot(232,301,6);
  await wait(() => FlowEngine.vars()[60] === 1, '调查暖炉，结合白纸', true);
  await prompt(sid,pos);
  await hotspot(744,492,1);
  await wait(() => FlowEngine.vars()[59] === 1, '恢复后再次识别香皂');
  await prompt(sid,pos);
  const priorMenu = panel().eventData;
  check(FlowEngine.choose(5), '第三件物品：桌子');
  await wait(() => panel().eventData !== priorMenu, '离开该次菜单', true);
  await prompt(sid,pos);
  await hotspot(865,35,12);
  await prompt(sid,deduction);
  check(FlowEngine.vars()[59] === 1 && FlowEngine.vars()[60] === 1, '带入两条已查到的线索');
  const progress = JSON.stringify([FlowState.data.trail, FlowState.data.seen]);
  await FlowUI.open();
  check(element("back").textContent.includes("安四贤家的调查") && element("back").textContent.includes("推理"), "推理来自调查节点");
  element("decision").click();
  check(mapTest.selected === "62:187" && element("answer").textContent.includes("推理"), "上个抉择回到地图上的 B");
  element("back").click();
  check(mapTest.selected === entrance, "C → B → A，中间无需翻调查点击");
  window.dispatchEvent(new KeyboardEvent("keydown", {key:"Escape",bubbles:true}));
  check(address() === sid + ":" + deduction && progress === JSON.stringify([FlowState.data.trail, FlowState.data.seen]), "回看不改变现场");
  tested.push({sid, hotspot:pos, buttons:labels.length, restored:true, deduction, steps:FlowState.data.trail.slice(-3)});
  await FlowUI.open();
  element("back").click();
  const original = await FlowState.checkout(FlowCatalog.nodes.find(n => n.id === "62:187"));
  check(original.type === "direct" && element("go").textContent.includes("从这里继续"), "B 使用原来的节点入口");
  const menuCount = menus.length;
  element("go").click();
  await wait(() => !FlowUI.isOpen && menus.length > menuCount, "从地图上的 B 继续");
  await prompt(sid,pos);
  check(JSON.stringify(FlowState.data.trail) === JSON.stringify(original.record.trail) &&
    [30,59,60].every(k => (FlowEngine.vars()[k] || 0) === (original.record.vars[k] || 0)), "继续结果须与原版按节点回跳一致");
}
return tested;
