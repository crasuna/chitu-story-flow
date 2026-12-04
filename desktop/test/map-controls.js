// Shared by the WebView2 probes. Hit-test the same canvas and buttons used by players.
const mapTest = (() => {
  const get = id => document.getElementById("flow-" + id);
  let graph;
  const render = G6.Graph.prototype.render;
  G6.Graph.prototype.render = function () {
    graph = this;
    return render.apply(this, arguments);
  };
  async function full() {
    get("full").click();
    const warning = get("warning");
    if (warning.open) {
      const closed = new Promise(done => warning.addEventListener("close", done, {once:true}));
      warning.querySelector('[value="full"]').click();
      await closed;
    }
  }
  const painted = () => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done)));
  async function click(id) {
    const chapter = FlowCatalog.nodes.find(n => n.id === id)?.chapter;
    const tab = document.querySelector('[data-ch="' + chapter + '"]');
    if (tab && tab.getAttribute("aria-pressed") !== "true") tab.click();
    await painted();
    const item = graph?.findById(id);
    if (!item) throw Error("地图没有绘出节点 " + id);
    graph.zoomTo(1); graph.focusItem(item, false);
    await painted();
    const {x,y} = item.getModel();
    const spot = graph.getClientByPoint(x, y), canvas = get("canvas").querySelector("canvas");
    for (const type of ["mousemove", "mousedown", "mouseup", "click"])
      canvas.dispatchEvent(new MouseEvent(type, {bubbles:true, clientX:spot.x, clientY:spot.y}));
    if (get("name").dataset.node !== id) throw Error("画布点击未选中 " + id + "，当前 " + get("name").dataset.node + "，坐标 " + JSON.stringify(spot));
  }
  return {full, click, get selected() { return get("name").dataset.node; }, get graph() { return graph; }};
})();
