// Run twice with the same fresh -Profile to exercise two independent game launches.
const g = GloableData.getInstance(), ui = () => UIManager.getInstance();
const mediator = name => AppFacade.getInstance().getMediatorByName(name);
async function waitFor(test, label) {
    const until = Date.now() + 35000;
    while (!test()) {
        if (Date.now() > until) throw Error(label + ' 超时');
        await new Promise(resolve => setTimeout(resolve, 60));
    }
}
function check(value, label) { if (!value) throw Error(label); }
const position = () => [g.currentLine?.storyId, g.currentLine?.pos];
const same = (a,b) => JSON.stringify(a) === JSON.stringify(b);
const stage = () => g.currentLine?.currentEvent?.Code;
async function checkMap() {
    await FlowUI.open();
    const get = name => document.getElementById("flow-" + name);
    check(mapTest.selected === "2:51" && !get("back").hidden, "存档应有老师提问的实际来路");
    check(get("answer").textContent.includes(FlowCatalog.program[2][51][2][0]), "从存档核对原版答复");
    get("back").click();
    check(mapTest.selected === "2:26", "上一幕应是同一路线的 2:26");
    FlowUI.close();
}
const guardKey = 'chitu-test:two-launches';
await FlowState.ready;
const previous = JSON.parse(localStorage.getItem(guardKey));
if (!previous) {
    await waitFor(() => mediator('TitleUIMediator'), '标题菜单');
    mediator('TitleUIMediator').clickButton({ index: GloableStaticData.TITLE_BUTTON_TYPE_1 });
    await waitFor(() => stage() === 100 && ui().currentTalkUI.visible, '开场对白');
    ui().showView(new view.SaveFileUI(false, true), view.SaveFileUIMediator.NAME);
    await waitFor(() => mediator('SaveFileUIMediator'), '原版存档界面');
    mediator('SaveFileUIMediator').onSelect(0);
    const slotKey = g.savekey + 1, slot = localStorage.getItem(slotKey);
    check(JSON.parse(slot).Logic.StoryId === 1, '第一格手动存档');
    ui().closeAllView(true);
    FlowEngine.fastForward(true);
    await waitFor(() => g.currentLine?.storyId === 2 && g.currentLine.pos === 51 && ui().textDif.visible, '老师的抉择');
    FlowEngine.fastForward(false);
    check(FlowEngine.choose(0), '提交原版选项');
    await waitFor(() => FlowState.data.trail.length && stage() === 100 && ui().currentTalkUI.visible && FlowState.data.resume, '人物答复');
    const state = FlowState.data, snapshot = await FlowState.snapshot(state.resume.key);
    const saved = { slotKey, slot, seen: Object.keys(state.seen), trail: state.trail, resume: [snapshot.Logic.StoryId, snapshot.Logic.Pos] };
    check(saved.seen.length && same(position(), saved.resume), '流程图续玩点匹配');
    ui().showView(new view.SaveFileUI(false, true), view.SaveFileUIMediator.NAME);
    await waitFor(() => mediator('SaveFileUIMediator'), '保存已答过的岔口');
    mediator('SaveFileUIMediator').onSelect(1);
    ui().closeAllView(true);
    localStorage.setItem(guardKey, JSON.stringify(saved));
    // Reopen a pre-exploration profile on launch two. Keep its real native slots,
    // seen flags, variable snapshots and trail, exactly as the old player did.
    for (const field of ["links","menus","view","fullAccepted","via"]) delete state[field];
    FlowState.write();
    await FlowState.flush();
    return { launch: 1, manual: JSON.parse(slot).Logic.Pos, resume: saved.resume, trail: saved.trail, seen: saved.seen };
}
await waitFor(() => Main.LOADCOMPLETE && g.iMain && (mediator('TitleUIMediator') || ui().popMessageLayer?.numChildren) &&
    !document.querySelector('#flow-continue').hidden, '继续上次入口');
document.querySelector('#flow-continue').click();
await waitFor(() => same(position(), previous.resume) && stage() === 100 && ui().currentTalkUI.visible, '精确续玩');
check(same(FlowState.data.trail, previous.trail), '选择记录持久化');
check(previous.seen.every(key => FlowState.data.seen[key]), '收集记录持久化');
check(FlowState.data.view === "explore" && FlowState.data.links["2:26>2:51"], "旧检查点恢复已走过的连线");
check(localStorage.getItem(previous.slotKey) === previous.slot, '原版存档数据有变化');
await checkMap();
ui().showView(new view.SaveFileUI(false, false), view.SaveFileUIMediator.NAME);
await waitFor(() => mediator('SaveFileUIMediator'), '原版读档界面');
mediator('SaveFileUIMediator').onSelect(0);
const manual = JSON.parse(previous.slot);
await waitFor(() => same(position(), [manual.Logic.StoryId, manual.Logic.Pos]) && stage() === 100 && ui().currentTalkUI.visible, '读回第一格手动存档');
ui().showView(new view.SaveFileUI(false, false), view.SaveFileUIMediator.NAME);
await waitFor(() => mediator('SaveFileUIMediator'), '第二格读档界面');
mediator('SaveFileUIMediator').onSelect(1);
await waitFor(() => same(position(), previous.resume) && ui().currentTalkUI.visible, '读回答过岔口的第二格');
await checkMap();
const foreign = performance.getEntriesByType('resource').filter(e => new URL(e.name).protocol.startsWith('http') && new URL(e.name).origin !== location.origin);
check(!foreign.length, '启动依赖了外部资源');
return { launch: 2, resumed: previous.resume, manualRestored: [manual.Logic.StoryId, manual.Logic.Pos], manualRoute: position(), oldSlotUnchanged: true, seenRetained: previous.seen, remoteResources: foreign.length };
