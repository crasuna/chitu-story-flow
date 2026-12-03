// Exercise the release window with a fresh profile. Drive only the original player's controls.
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
async function until(test, description, timeout = 35000) {
  const end = Date.now() + timeout;
  while (!test()) {
    if (Date.now() > end) throw Error(description + " (当前 " + FlowState.data.current +
      " / 目标 " + FlowApp.target + " / " + document.querySelector("#flow-notice")?.textContent + ")");
    await sleep(25);
  }
}
const check = (value, message) => { if (!value) throw Error(message); };
const $ = id => document.getElementById("flow-" + id);
const workerReplies = [];
const NativeWorker = window.Worker;
window.Worker = class extends NativeWorker {
  constructor(url, ...options) {
    super(url, ...options);
    if (String(url).endsWith("/route-worker.js"))
      this.addEventListener("message", e => workerReplies.push(e.data));
  }
};
let drawing;
const nativeRender = G6.Graph.prototype.render;
G6.Graph.prototype.render = function () {
  drawing = this;
  return nativeRender.apply(this, arguments);
};
const offered = () => UIManager._instance?.textDif;
const here = (sid, pos) => {
  const ui = offered();
  return ui?.visible && ui.eventData?.mainLine?.storyId === sid &&
    ui.eventData.mainLine.pos === pos && ui.buttons.length;
};
await until(() => window.Main?.LOADCOMPLETE && window.FlowApp && $("open"), "等待标题画面");
await FlowState.ready;
$("open").click();
await until(() => $("picker").options.length, "打开流程图");
check($("counts").innerText.includes("0 / 8"), "新档的序章分支应为零");
check($("counts").innerText.includes("0 / 3"), "新档的序章结局应为零");
document.querySelector("[data-ch='1']").click();
check($("counts").innerText.includes("0 / 29"), "第一章统计");
const tabs = [...document.querySelectorAll("[data-ch]")];
check(tabs.length === 8 && tabs.at(-1).textContent === "终章", "全剧八个章节入口");
const byId = new Map(FlowCatalog.nodes.map(n => [n.id, n]));
for (const tab of tabs) {
  tab.click();
  const local = FlowCatalog.nodes.filter(n => n.chapter === Number(tab.dataset.ch));
  check($("picker").options.length === local.length, "章节节点数 " + tab.textContent);
  $("missing").click();
  check(!!byId.get($("picker").value).collect, "应定位到未收集的剧情或结局");
}
const cross = FlowCatalog.edges.find(e => byId.get(e.from).chapter === 3 && byId.get(e.to).chapter === 4);
document.querySelector("[data-ch='3']").click();
$("picker").value = cross.from;
$("picker").dispatchEvent(new Event("change"));
const exit = [...$("next").querySelectorAll("button")].find(b => b.textContent.includes("第四章"));
check(!!exit, "第三章末尾的跨章路线");
exit.click();
check($("picker").value === cross.to && $("status").textContent.includes("第四章"), "点跨章路线进入下一章");
$("close").click();
FlowEngine.restart();
FlowEngine.fastForward(true);
await until(() => here(2, 51), "老师的质问");
check(FlowEngine.choose(0), "回答老师");
await until(() => here(2, 112), "薛梅的提问");
check(FlowEngine.choose(1), "回答薛梅");
await until(() => here(2, 134), "上海的夜晚");
FlowEngine.fastForward(false);
$("open").click();
await until(() => $("picker").value === "2:134", "打开地图时应定位当前选择");
const buttons = offered().buttons.length;
await sleep(180);
$("close").click();
check(here(2, 134) && buttons === 3, "关闭地图必须仍有三个原版选项");
FlowEngine.fastForward(true);
check(FlowEngine.choose(0), "选旅馆");
await until(() => FlowState.data.seen["2:137"], "已看旅馆");
FlowEngine.fastForward(false);
check(!FlowState.data.seen["2:149"], "图书馆仍未收集");
$("open").click();
await until(() => $("picker").options.length && !$("map").hidden, "重开地图");
function pick(id) {
  $("picker").value = id;
  $("picker").dispatchEvent(new Event("change", {bubbles:true}));
}
pick("2:149");
check($("go").innerText.includes("去解锁"), "未收场景动作");
$("go").click();
await Promise.resolve();
$("close").click();
await until(() => workerReplies.length, "独立窗口加载本地路线计算线程");
check(FlowState.data.seen["2:137"] && !FlowState.data.seen["2:149"] && !FlowApp.target, "关闭流程图应取消进行中的路线查找");
$("open").click();
await until(() => $("picker").value === "2:137", "取消后应能在旅馆再次打开地图");
pick("2:149");
$("go").click();
await until(() => here(2, 134) && document.querySelector("#flow-notice").textContent.includes("图书馆"), "回到可以改线的岔口");
check(!FlowState.data.seen["2:149"], "打开攻略不能增加收集");
check(workerReplies.some(r => r.result?.route?.steps.some(s => s.pos === 134 && s.index === 1)), "后台应返回原生图书馆路线");
check(FlowEngine.choose(1), "改选学校图书馆");
FlowEngine.fastForward(true);
await until(() => !!FlowState.data.seen["2:149"], "已实际走进图书馆");
FlowEngine.fastForward(false);
check(FlowState.data.seen["2:137"] && FlowState.data.head.at(-1) === "2:134:1", "两条分支都收集，本路线为图书馆");
$("open").click();
await until(() => $("picker").value === "2:149" && !$("map").hidden, "最终地图");
await until(() => {
  const canvas = $("canvas").querySelector("canvas");
  if (!canvas) return false;
  const colors = canvas.getContext("2d").getImageData(canvas.width / 2 - 45, canvas.height / 2 - 15, 90, 30).data;
  for (let i = 0; i < colors.length; i += 4) {
    if (colors[i] === 130 && colors[i+1] === 62 && colors[i+2] === 45 && colors[i+3] === 255) return true;
  }
  return false;
}, "图书馆的当前位置卡片应渲染在地图中央");
const dest = drawing.findById("2:175").getModel();
const xy = drawing.getClientByPoint(dest.x, dest.y);
const canvas = $("canvas").querySelector("canvas");
for (const name of ["mousemove", "mousedown", "mouseup", "click"]) {
  canvas.dispatchEvent(new MouseEvent(name, {bubbles:true, clientX:xy.x, clientY:xy.y}));
}
check($("picker").value === "2:175", "单击连线另一端的节点应显示该节点详情");
$("fit").click();
check(drawing.getZoom() < 1, "全章总览应显示整章");
$("locate").click();
await until(() => $("picker").value === "2:149" && drawing.getZoom() >= 0.65, "返回当前剧情");
await until(() => $("notice").hidden, "等待提示自动收起");
return {current:FlowState.data.current, head:FlowState.data.head, counts:$("counts").innerText,
  window:location.href, layout:[$("map").clientWidth,$("map").clientHeight], options:$("picker").options.length};
