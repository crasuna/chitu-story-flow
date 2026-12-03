// Run with probe.ps1 in its default isolated profile.
const sleep = ms => new Promise(done => setTimeout(done, ms));
const game = () => GloableData.getInstance();
const ui = () => UIManager.getInstance();
function check(value, message) { if (!value) throw Error(message); }
async function until(checkState, message) {
  const timeout = Date.now() + 30000;
  while (!checkState()) {
    check(Date.now() < timeout, message);
    await sleep(20);
  }
}
async function prompt(pos) {
  await until(() => game().currentLine?.storyId === 2 && game().currentLine.pos === pos &&
    ui().textDif?.visible && ui().textDif.eventData === game().currentLine.currentShowEvent,
    "没有回到原版选项 " + pos);
}
function presentation() {
  const save = FlowEngine.snapshot();
  return JSON.stringify({
    scene: save.Canvas.Layers, music: save.Music.BGM, vars: save.SystemDefine.Vars,
    indent: save.Logic.IndentStack, message: ui().currentTalkUI.msg,
    textVisible: ui().currentTalkUI.isShow(),
    buttons: ui().textDif.buttons.map(b => [b.index, b.x, b.y]),
  });
}
await FlowState.ready;
await until(() => AppFacade.getInstance().getMediatorByName("TitleUIMediator"), "未进入标题");
check(FlowEngine.restart(), "未能从头开始");
FlowEngine.fastForward(true);
for (const [pos, index] of [[51, 0], [112, 1]]) {
  await prompt(pos);
  check(FlowEngine.choose(index), "未提交序章选择 " + pos);
}
await prompt(134);
FlowEngine.fastForward(false);
await sleep(170);
const fork = presentation();
check(ui().currentTalkUI.isShow() && ui().textDif.buttons.length === 3, "缺少夜景原文或选项");
await FlowUI.open(); FlowUI.close();
check(presentation() === fork, "仅查看地图改变了场景");
check(FlowEngine.choose(0), "未能选择旅馆");
await until(() => FlowState.data.seen["2:137"], "未收集旅馆剧情");
check(await FlowApp.jump("2:134"), "地图回跳未启动");
await prompt(134);
await sleep(170);
check(presentation() === fork, "回跳后画面、选项布局、数值或音乐变化");
check(FlowEngine.choose(1), "回跳后无法改去图书馆");
FlowEngine.fastForward(true);
await prompt(175);
check(FlowEngine.choose(2), "不能留在图书馆");
await prompt(262);
FlowEngine.fastForward(false);
const original = structuredClone(FlowEngine.snapshot());
check(original.Logic.IndentStack.length > 0, "未进入调查循环");
check(FlowEngine.choose(0), "无法询问第一项");
await until(() => FlowEngine.vars()[2] === 1, "调查未记入状态");
check(FlowEngine.restore(original), "调查恢复失败");
await prompt(262);
check(ui().textDif.buttons.length === 7, "调查问题数量变化");
check((FlowEngine.vars()[2] || 0) === 0, "保留了被撤回的问题状态");
check(JSON.stringify(FlowEngine.snapshot().Logic.IndentStack) === JSON.stringify(original.Logic.IndentStack),
  "调查循环或选择栈被重复压入");
check(FlowEngine.choose(1), "恢复后无法选择不同问题");
return { fork: "2:134", choices: 3, identicalPresentation: true,
  investigation: "2:262", questions: 7, hotelRetained: !!FlowState.data.seen["2:137"] };
