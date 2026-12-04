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
    const preview = graph.get("edgeStateStyles").preview;
    function checkPreview(id, action) {
      for (const item of items) {
        const active = item.getID() === id, model = item.getModel(), shape = item.getKeyShape();
        check(item.hasState("preview") === active &&
          shape.attr("lineWidth") === (active ? preview.lineWidth : model.size) &&
          shape.attr("stroke") === (active ? preview.stroke : model.style.stroke), action + " " + item.getID());
      }
    }
    for (const [i,row] of rows.entries()) {
      const id = items[i].getID();
      check(row.dataset.edge === id && row.tabIndex === 0, "右栏与出线次序不一致");
      row.dispatchEvent(new PointerEvent("pointerleave"));
      row.focus();
      check(document.activeElement === row, "键盘聚焦路线");
      checkPreview(id, "单独聚焦");
      row.blur();
      checkPreview(get("next").querySelector("[data-edge]:hover")?.dataset.edge, "失焦");
      row.dispatchEvent(new PointerEvent("pointerenter"));
      checkPreview(id, "单独悬停");
      row.dispatchEvent(new PointerEvent("pointerleave"));
      checkPreview(null, "移开");
      row.dispatchEvent(new PointerEvent("pointerenter"));
      row.focus();
      checkPreview(id, "悬停并聚焦");
      row.dispatchEvent(new PointerEvent("pointerleave"));
      checkPreview(id, "移开时仍聚焦");
      row.blur();
      checkPreview(get("next").querySelector("[data-edge]:hover")?.dataset.edge, "取消聚焦");
    }
    check(get("name").dataset.node === source, "查看路线改变了选中节点");
  }
  return {full, click, checkOutlets, get selected() { return get("name").dataset.node; }, get graph() { return graph; }};
})();
