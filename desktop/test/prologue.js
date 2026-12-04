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
await FlowUI.open();
const visited = () => drawing.getNodes().map(n => n.getID());
const routeKey = "qa-explored-night";
if (localStorage.getItem(routeKey)) {
  if (localStorage.getItem(routeKey) === "full") {
    check(FlowState.data.view === "full" && document.querySelectorAll("[data-ch]").length === 8, "下次启动沿用完整图偏好");
    return {launch:3, persistedView:"full"};
  }
  check(FlowState.data.view === "explore" && mapTest.selected === "2:149", "重开后回到探索图当前位置");
  check($("counts").innerText === localStorage.getItem("qa-night-counts") &&
    $("total").innerText === localStorage.getItem("qa-night-total"), "重开后本章与全剧收集数一致");
  await mapTest.click("2:134");
  check($("answer").innerText.includes(FlowCatalog.program[2][134][2][1]) &&
    FlowState.data.links["2:134>2:137"]?.includes("2:134:0") &&
    FlowState.data.links["2:134>2:149"]?.includes("2:134:1"), "两个实选分支与本次回答持久化");
  check(visited().includes("2:137") && visited().includes("2:149") &&
    $("next").querySelectorAll("p").length === 1, "两次到访和剩余一条未探索选项均已保存");
  const bold = drawing.getEdges().filter(e => e.getModel().source === "2:134" && e.getKeyShape().attr("lineWidth") > 2);
  check(bold.length === 1 && bold[0].getModel().target === "2:149", "重开后的本次路线指向图书馆");
  FlowUI.close();
  check(await FlowApp.continueGame(), "继续图书馆路线");
  FlowEngine.fastForward(true);
  await until(() => here(2,175), "图书馆里的下一个抉择");
  FlowEngine.fastForward(false);
  await FlowUI.open();
  check(visited().includes("2:137") && visited().includes("2:175"), "旅馆与新岔口都在探索图中");
  check(drawing.getEdges().some(e => e.getModel().source === "2:175" && e.getModel().target === "2:137" &&
    e.getModel().state === "untraveled") && $("next").querySelector('[data-route="untraveled"]'), "已知旅馆直接连接，未走的去向保留淡线");
  $("full").click();
  check(!$("warning").open && FlowState.data.view === "full", "重开时记住剧透确认");
  localStorage.setItem(routeKey, "full");
  return {launch:2, persistedBranches:2, unexplored:1};
}
check(!$("empty").hidden && !document.querySelector("[data-ch]") && !document.querySelector("#flow-canvas canvas"), "初次打开应为空地图");
check($("total").textContent.includes("0 / 317") && $("counts").textContent.includes("0%"), "空地图也应显示全剧进度");
check(!$("picker") && !$("missing") && !$("from") && !$("prev"), "已移除旧定位控件和所有来路面板");
$("full").click();
check($("warning").open && $("warning").innerText.includes("完整图会显示未玩剧情、结局和触发条件"), "首次确认剧透");
const dismissed = new Promise(done => $("warning").addEventListener("close", done, {once:true}));
$("warning").querySelector('[value="cancel"]').click();
await dismissed;
check(!$("empty").hidden && FlowState.data.view === "explore" && !FlowState.data.fullAccepted, "取消后仍是空白探索图");
await mapTest.full();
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
  check(local.every(n => visited().includes(n.id)), "章节节点数 " + tab.textContent);
  for (const item of drawing.getNodes()) {
    const title = item.getContainer().find(s => s.get("type") === "text");
    check(title.attr("fontSize") === 16 && title.attr("text").split("\n").length <= 2 &&
      title.getBBox().width < FlowChart.width - 8 && title.getBBox().height < FlowChart.height &&
      !/· (已看|未看|当前位置)/.test(title.attr("text")), "标题尺寸或状态文字 " + item.getID());
  }
}
const cross = FlowCatalog.edges.find(e => byId.get(e.from).chapter === 3 && byId.get(e.to).chapter === 4);
document.querySelector("[data-ch='3']").click();
await mapTest.click(cross.from);
const exit = [...$("next").querySelectorAll("button")].find(b => b.textContent.includes("第四章"));
check(!!exit, "第三章末尾的跨章路线");
exit.click();
check(mapTest.selected === cross.to && $("status").textContent.includes("第四章"), "点跨章路线进入下一章");
$("explore").click();
check(!$("empty").hidden && !Object.keys(FlowState.data.seen).length, "只浏览完整图不会收集剧情");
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
await until(() => mapTest.selected === "2:134", "打开地图时应定位当前选择");
check(document.querySelectorAll("[data-ch]").length === 1 && $("hint").hidden &&
  $("counts").textContent.includes("结局 0 / 3") && $("counts").textContent.includes("%"), "探索图只展示已到章节并保留计数");
check($("next").querySelectorAll("p").length === 3 && $("next").querySelectorAll("button").length === 0, "初遇时只显示三个原版选项");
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
await until(() => mapTest.selected === "2:137" && !$("map").hidden, "重开地图");
await mapTest.click("2:134");
const prompts = FlowCatalog.program[2][134][2];
const remaining = [...$("next").querySelectorAll("p")];
check(remaining.length === 2 && prompts.slice(1).every(text => remaining.some(p =>
  p.firstChild.textContent === text && p.textContent.includes("未探索"))), "两个未选的原文");
check($("next").querySelectorAll("button").length === 1 && $("next").innerText.includes(byId.get("2:137").name), "只显示亲自抵达的目的地");
check(!visited().includes("2:149") && !visited().includes("2:166") && !$("hint").textContent, "画布和右栏隐藏未走路线");
mapTest.checkOutlets("2:134");
const nightGeometry = () => {
  const fork = drawing.findById("2:134"), {x,y} = fork.getModel();
  return JSON.stringify([drawing.getZoom(), drawing.getClientByPoint(x,y),
    fork.getOutEdges().map(e => [e.getID(), e.getModel().controlPoints[0]]).sort()]);
};
const beforeView = nightGeometry();
await mapTest.full();
check(nightGeometry() === beforeView, "揭开完整图后岔口、三个出口和镜头应留在原位");
mapTest.checkOutlets("2:134");
await mapTest.click("2:149");
check($("go").innerText.includes("去解锁"), "未收场景动作");
$("go").click();
await Promise.resolve();
$("close").click();
await until(() => workerReplies.length, "独立窗口加载本地路线计算线程");
check(FlowState.data.seen["2:137"] && !FlowState.data.seen["2:149"] && !FlowApp.target, "关闭流程图应取消进行中的路线查找");
$("open").click();
await until(() => mapTest.selected === "2:137", "取消后应能在旅馆再次打开地图");
await mapTest.click("2:149");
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
await until(() => mapTest.selected === "2:149" && !$("map").hidden, "最终地图");
await until(() => {
  const canvas = $("canvas").querySelector("canvas");
  if (!canvas) return false;
  const item = drawing.findById("2:149"), mark = item.getContainer().find(s => s.get("name") === "current-position");
  if (!mark || !item.hasState("inspected")) return false;
  const {x,y} = item.getModel(), center = drawing.getCanvasByPoint(x,y);
  if (Math.abs(center.x - canvas.clientWidth/2) > 1 || Math.abs(center.y - canvas.clientHeight/2) > 1) return false;
  const dot = drawing.getCanvasByPoint(x + mark.attr("x"), y + mark.attr("y"));
  const color = canvas.getContext("2d").getImageData(dot.x*canvas.width/canvas.clientWidth, dot.y*canvas.height/canvas.clientHeight, 1, 1).data;
  return color[0] === 161 && color[1] === 71 && color[2] === 41 && color[3] === 255;
}, "图书馆的当前位置卡片应渲染在地图中央");
const dest = drawing.findById("2:175").getModel();
const xy = drawing.getClientByPoint(dest.x, dest.y);
const canvas = $("canvas").querySelector("canvas");
for (const name of ["mousemove", "mousedown", "mouseup", "click"]) {
  canvas.dispatchEvent(new MouseEvent(name, {bubbles:true, clientX:xy.x, clientY:xy.y}));
}
check(mapTest.selected === "2:175", "单击连线另一端的节点应显示该节点详情");
$("fit").click();
check(drawing.getZoom() < 1, "全章总览应显示整章");
$("locate").click();
await until(() => mapTest.selected === "2:149" && drawing.getZoom() >= 0.65, "返回当前剧情");
$("explore").click();
check(mapTest.selected === "2:149" && !visited().includes("2:175") && !$("hint").textContent, "从完整图切回立即隐藏未看内容");
$("back").click();
check(mapTest.selected === "2:134" && $("answer").innerText.includes(prompts[1]) &&
  $("next").querySelectorAll("p").length === 1 && $("next").querySelectorAll("button").length === 2, "改选后的实际来路与累积探索");
localStorage.setItem(routeKey, "1");
localStorage.setItem("qa-night-counts", $("counts").innerText);
localStorage.setItem("qa-night-total", $("total").innerText);
await until(() => $("notice").hidden, "等待提示自动收起");
return {current:FlowState.data.current, head:FlowState.data.head, counts:$("counts").innerText,
  window:location.href, layout:[$("map").clientWidth,$("map").clientHeight], discovered:visited().length};
