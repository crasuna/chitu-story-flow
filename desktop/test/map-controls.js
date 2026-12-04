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
  function checkOutlets(source) {
    const check = (value, message) => { if (!value) throw Error(source + " " + message); };
    const rows = [...get("next").querySelectorAll("[data-edge]")];
    const items = graph.findById(source).getOutEdges().sort((a,b) =>
      a.getModel().controlPoints[0].y - b.getModel().controlPoints[0].y);
    check(items.length && items.length === rows.length, "出口数量");
    check(graph.getEdges().every(e => !e.getModel().label &&
      !e.getContainer().find(s => s.get("type") === "text")), "画布出现路线文字");
    for (const [i,row] of rows.entries()) {
      const item = items[i], shape = item.getKeyShape();
      check(row.dataset.edge === item.getID() && row.tabIndex === 0, "右栏与出线次序不一致");
      const width = shape.attr("lineWidth"), color = shape.attr("stroke");
      const active = () => shape.attr("lineWidth") > width && shape.attr("stroke") !== color &&
        items.every(e => e.hasState("preview") === (e === item));
      const cleared = () => shape.attr("lineWidth") === width && shape.attr("stroke") === color &&
        items.every(e => !e.hasState("preview"));
      row.focus();
      check(document.activeElement === row && active(), "聚焦未单独点亮第 " + (i+1) + " 条线");
      row.blur();
      check(cleared(), "失焦后未恢复");
      row.dispatchEvent(new PointerEvent("pointerenter"));
      check(active(), "鼠标移入未单独点亮第 " + (i+1) + " 条线");
      row.dispatchEvent(new PointerEvent("pointerleave"));
      check(cleared(), "鼠标移开后未恢复");
    }
    check(get("name").dataset.node === source, "查看路线改变了选中节点");
  }
  return {full, click, checkOutlets, get selected() { return get("name").dataset.node; }, get graph() { return graph; }};
})();
