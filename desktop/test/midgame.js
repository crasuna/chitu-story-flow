// A new QA profile starts from chapter two; every variable below comes from original game choices.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const g = () => GloableData.getInstance(), ui = () => UIManager.getInstance();
const loc = () => g().currentLine?.storyId + ':' + g().currentLine?.pos;
const score = id => FlowEngine.vars()[id] || 0;
const pending = () => ui().textDif?.visible && ui().textDif.eventData?.mainLine === g().currentLine;
const choices = [], arrivals = new Set();
const check = (ok, label) => { if (!ok) throw Error(label + ' @' + loc() + ' / ' + document.querySelector('#flow-notice')?.textContent); };
async function wait(condition, label, advance = false) {
  const deadline = Date.now() + 45000;
  while (!condition()) {
    if (Date.now() > deadline) check(false, label);
    const line = g().currentLine;
    if (advance && line?.story && !line.isPause && !ui().hasViewShow() && line.currentEvent?.Code === 100) {
      const talk = ui().currentTalkUI;
      if (talk?.visible && talk.eventData === line.currentShowEvent) talk.clickUI();
    }
    await sleep(12);
  }
}
async function pick(address, answer) {
  await wait(() => loc() === address && pending(), '等待选择 ' + address, true);
  check(FlowEngine.choose(answer), '选择 ' + address + '/' + answer);
  choices.push(address + '/' + answer);
}
async function visit(id) {
  const n = FlowCatalog.nodes.find(item => item.id === id);
  check(n, '缺少地图节点 ' + id);
  await FlowUI.open();
  const picker = document.querySelector('#flow-picker');
  if (!Array.from(picker.options).some(item => item.value === id)) document.querySelector('[data-ch="' + n.chapter + '"]').click();
  picker.value = id; picker.dispatchEvent(new Event('change'));
  check(picker.value === id, '定位 ' + id);
  document.querySelector('#flow-go').click();
  await wait(() => !FlowUI.isOpen, '回到原版画面');
  await wait(() => FlowState.data.current === id && !FlowApp.target && loc() === id, '抵达 ' + id, true);
}
await wait(() => window.FlowApp && window.Main?.LOADCOMPLETE && UIManager._instance?.parent, '启动');
await FlowState.ready;
const observe = FlowApp.event;
let endingStarted, endingCollected;
FlowApp.event = function(sid, pos, code) {
  const answer = observe.apply(this, arguments);
  const at = sid + ':' + pos;
  arrivals.add(at);
  if (at === '18:155') endingStarted = !!FlowState.data.read['18:157'];
  if (at === '18:157') endingCollected = !!FlowState.data.read['18:157'];
  return answer;
};
g().gameMainData.System.StartStoryId = 12;
check(FlowEngine.restart(), '启动第二章');
g().quickRun = true;
const chain = [
  [12, [[72,1],[101,0],[117,1],[193,0]]],
  [14, [[11,0],[58,1],[103,0]]],
  [15, [[14,1],[76,1],[96,1],[131,2],[165,1],[210,0],[225,2],[252,0],[265,2]]],
  [18, [[34,0],[91,1],[108,1]]],
  [19, [[58,1],[70,0],[81,0],[172,0],[172,1],[172,2],[172,3],[226,1]]],
  [21, [[73,1]]],
  [24, [[20,0],[20,1],[20,2],[57,2],[146,2],[156,1],[194,1],[229,0],[246,1],[267,3]]]
];
for (const [sid, answers] of chain) for (const [pos, index] of answers) await pick(sid + ':' + pos, index);
await wait(() => arrivals.has('24:366'), '晓梦采纳第三种方案', true);
check(score(15) === 1 && score(10) === 12 && ['15:33','18:171','24:330'].every(id => arrivals.has(id)), '两章实际分支状态');
await visit('15:165'); await pick('15:165',0);
await wait(() => arrivals.has('15:168') && score(15) === 0, '改为建立共荣圈', true);
await visit('24:267');
check(score(15) === 0, '跳至共同的后续选择时应带入新的回答');
await pick('24:267',3);
await wait(() => arrivals.has('24:313'), '毛戴因早前理想而拒绝', true);
await visit('24:330');
check(score(15) === 1 && document.querySelector('#flow-notice').textContent.includes('旧路线'), '旧路线应恢复自保回答');
await visit('18:108'); await pick('18:108',0);
await wait(() => endingStarted !== undefined, '进入结局段落', true);
await FlowUI.open();
check(document.querySelector('#flow-counts').textContent.includes('结局 0 / 7'), '进入结局开头时不得提前累计');
FlowUI.close();
await wait(() => endingCollected !== undefined, '第二章低好感的剧终画面', true);
check(endingStarted === false && endingCollected === true && score(10) === 6, '六点分支在剧终对白计入');
check(FlowState.data.seen['18:171'] && FlowState.data.seen['18:155'], '两个分支都应保留');
await FlowUI.open();
check(document.querySelector('#flow-counts').textContent.includes('结局 1 / 7'), '剧终画面点亮地图统计');
return {inputs: choices.length, nativeTrust: 12, mergedWithLatestChoice: true, historicalRoute: true,
        bothQuestionLoops: true, terminalGuard: [endingStarted, endingCollected], alternateEndingScore: score(10)};
