window.FlowUI = (() => {
  const chapters = ["序章", "第一章", "第二章", "第三章", "第四章", "第五章", "第六章", "终章"];
  const nodes = window.FlowCatalog.nodes;
  const listedChapters = [...new Set(nodes.map(n => n.chapter))].sort((a, b) => a - b);
  const byId = new Map(nodes.map(n => [n.id, n]));
  let root, dialog, graph, chapter = 0, picked, returnFocus, toastTimer;
  let route, visibleEdges = [], unknown = new Map();
  const get = id => root.querySelector("#flow-" + id);
  const data = () => window.FlowState.data;
  const full = () => data().view === "full";
  const kind = n => n.kind === "ending" ? "结局" : n.kind === "choice" ? "抉择" : "剧情";
  const collected = n => !!data().seen[n.id] && (!n.verdicts || n.verdicts.some(addr => data().read[addr]));
  const status = n => n.id === data().current ? "当前位置" :
    n.verdicts && data().seen[n.id] && !collected(n) ? "结局待看完" : data().seen[n.id] ? "已看" : "未看";

  function mount() {
    if (root) return;
    root = document.createElement("div");
    root.id = "flow-desktop";
    root.innerHTML = `
      <div class="flow-controls"><button id="flow-continue" hidden>继续上次</button><button id="flow-open" aria-keyshortcuts="M" title="剧情流程图 (M)">剧情流程图 <kbd>M</kbd></button></div>
      <div id="flow-notice" role="status" hidden></div>
      <section id="flow-map" role="dialog" aria-modal="true" aria-labelledby="flow-heading" hidden>
        <header class="flow-head"><div class="flow-cover"></div><div class="flow-titles"><span>潜伏之赤途</span><h1 id="flow-heading">剧情流程图</h1></div><div class="flow-modes" role="group" aria-label="地图视图"><button id="flow-explore">探索图</button><button id="flow-full">完整图</button></div><button id="flow-close">返回游戏 <kbd>Esc</kbd></button></header>
        <dialog id="flow-warning" aria-labelledby="flow-warning-text"><p id="flow-warning-text">完整图会显示未玩剧情、结局和触发条件</p><form method="dialog"><button value="cancel" autofocus>取消</button><button value="full">查看完整图</button></form></dialog>
        <div class="flow-toolbar"><nav aria-label="章节"></nav><div id="flow-counts"></div></div>
        <div class="flow-body"><div class="flow-work"><div id="flow-canvas" role="group" tabindex="0" aria-label="剧情路线图，按左右方向键浏览本章节点"></div><p id="flow-empty" hidden>开始游戏后，这里会记录你走过的路线</p><div class="flow-tools"><button id="flow-minus" aria-label="缩小">−</button><button id="flow-plus" aria-label="放大">＋</button><button id="flow-fit">全章总览</button><button id="flow-locate">定位当前</button></div></div>
        <aside><div class="flow-detail"><div id="flow-status"></div><h2 id="flow-name"></h2><div id="flow-trace"><p id="flow-visit"></p><button id="flow-back"></button><p id="flow-answer"></p><button id="flow-decision">上个抉择</button></div><p id="flow-hint"></p><button id="flow-go"></button></div><details class="flow-links" id="flow-from"><summary>所有来路</summary><div id="flow-prev"></div></details><div class="flow-links"><h3>后续路线</h3><div id="flow-next"></div></div></aside></div>
        <footer><span id="flow-total"></span><span><i class="is-route"></i>本次路线</span><span><i class="is-taken"></i>走过</span><span><i class="is-untraveled"></i>未走</span><span><i class="is-current"></i>当前位置</span><span><i></i><span id="flow-legend"></span></span><small>拖动平移 · 滚轮缩放</small></footer>
      </section>`;
    document.body.append(root);
    dialog = get("map");
    // Game listens at document level; clicks on the map must never advance a line.
    for (const event of ["pointerdown", "pointerup", "mousedown", "mouseup", "click", "touchstart", "touchend", "wheel"]) {
      root.addEventListener(event, e => e.stopPropagation());
    }
    get("open").onclick = open;
    get("close").onclick = close;
    get("continue").onclick = () => window.FlowApp.continueGame();
    window.FlowState.ready.then(() => resumeButton(!window.FlowApp?.active && !!data().resume));
    get("explore").onclick = () => changeView("explore");
    const warning = get("warning");
    get("full").onclick = () => {
      if (full()) return;
      if (data().fullAccepted) changeView("full");
      else { warning.returnValue = ""; warning.showModal(); }
    };
    warning.onclose = () => { if (warning.returnValue === "full") changeView("full"); };
    get("fit").onclick = () => graph?.fitView(24);
    get("go").onclick = () => window.FlowApp.jump(picked);
    get("locate").onclick = () => {
      renderMap(data().current);
    };
    for (const [id, ratio] of [["minus", 0.8], ["plus", 1.25]]) {
      get(id).onclick = () => graph?.zoom(ratio, { x: get("canvas").clientWidth / 2, y: get("canvas").clientHeight / 2 });
    }
    new ResizeObserver(() => {
      if (!dialog.hidden && graph) graph.changeSize(get("canvas").clientWidth, get("canvas").clientHeight);
    }).observe(get("canvas"));
    window.addEventListener("keydown", e => {
      if (warning.open) { e.stopImmediatePropagation(); return; }
      if (!dialog.hidden && dialog.getAttribute("aria-busy") === "true") { e.preventDefault(); e.stopImmediatePropagation(); return; }
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      if (e.code === "KeyM") {
        e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) dialog.hidden ? open() : close();
      } else if (!dialog.hidden) {
        if (e.target === get("canvas") && ["ArrowLeft", "ArrowRight"].includes(e.key)) {
          const list = nodes.filter(n => n.chapter === chapter && (full() || data().seen[n.id]));
          const i = list.findIndex(n => n.id === picked) + (e.key === "ArrowLeft" ? -1 : 1);
          if (list[i]) select(list[i].id, true);
          e.preventDefault(); e.stopImmediatePropagation(); return;
        }
        if (e.key === "Escape") { e.preventDefault(); close(); }
        if (e.key === "Tab") {
          const buttons = [...dialog.querySelectorAll("button:not(:disabled),summary,[tabindex='0']")].filter(el => el.getClientRects().length);
          if (e.shiftKey && document.activeElement === buttons[0]) { e.preventDefault(); buttons.at(-1).focus(); }
          if (!e.shiftKey && document.activeElement === buttons.at(-1)) { e.preventDefault(); buttons[0].focus(); }
        }
        if (![" ", "Enter", "Tab", "ArrowDown", "ArrowUp"].includes(e.key)) e.stopImmediatePropagation();
      }
    }, true);
  }
  function changeView(view) {
    if (data().view === view) return;
    window.FlowApp.cancelJump();
    if (view === "full") data().fullAccepted = true;
    else { window.FlowApp.stopGuide(); notice(""); }
    data().view = view;
    window.FlowState.write();
    renderMap(picked, true);
    get(view).focus();
  }
  function renderMap(focus, preserveCamera = false) {
    const available = nodes.filter(n => full() || data().seen[n.id]);
    const availableChapters = new Set(available.map(n => n.chapter));
    root.querySelector("nav").replaceChildren(...listedChapters.filter(i => availableChapters.has(i)).map(i => {
      const button = document.createElement("button");
      button.dataset.ch = i; button.textContent = chapters[i];
      button.onclick = () => showChapter(i);
      return button;
    }));
    get("full").setAttribute("aria-pressed", String(full()));
    get("explore").setAttribute("aria-pressed", String(!full()));
    get("legend").textContent = full() ? "未看" : "未探索";
    visibleEdges = FlowCatalog.edges.filter(e => full() || data().seen[e.from])
      .map(edge => ({...FlowChart.describe(edge, data(), route, full()), edge}));
    const target = available.find(n => n.id === focus) || (preserveCamera && available.find(n => n.chapter === chapter)) ||
      available.find(n => n.id === data().current) || available[0];
    const matrix = preserveCamera && graph && chapter === target?.chapter ?
      graph.get("group").getMatrix()?.slice() || [1,0,0,0,1,0,0,0,1] : null;
    showChapter(target?.chapter, target?.id, undefined, matrix);
  }
  async function open() {
    if (!dialog.hidden) return;
    window.FlowEngine.pause();
    returnFocus = document.activeElement;
    dialog.hidden = false;
    await window.FlowState.ready;
    if (dialog.hidden) return;
    route = FlowRoutes.mapHistory(window.FlowApp.position, window.FlowState.points, data().read, data().seen);
    renderMap(data().current);
    get("close").focus();
  }
  function close(resume = true) {
    if (!dialog || dialog.hidden) return;
    if (dialog.getAttribute("aria-busy") === "true" && resume !== false) return;
    dialog.removeAttribute("aria-busy");
    dialog.hidden = true;
    graph?.destroy(); graph = null;
    if (resume !== false) { window.FlowApp.cancelJump(); window.FlowEngine.resume(); }
    if (returnFocus && returnFocus !== document.body) returnFocus.focus();
  }
  const label = n => n.name.length > 13 ? n.name.slice(0, 12) + "…" : n.name;
  function showChapter(index, focus, step, matrix) {
    chapter = index;
    const all = index == null ? nodes : nodes.filter(n => n.chapter === index);
    const list = all.filter(n => full() || data().seen[n.id]);
    const counts = ["branch", "ending"].map(c => {
      const group = all.filter(n => n.collect === c), done = group.filter(collected).length;
      return (c === "branch" ? "剧情分支 " : "结局 ") + done + " / " + group.length +
        (c === "ending" ? "（未收集 " + (group.length - done) + "）" : "");
    });
    const collectibles = all.filter(n => n.collect);
    const pct = Math.floor(100 * collectibles.filter(collected).length / collectibles.length);
    get("counts").textContent = (index == null ? "全剧　" : "") + counts.join("　　 ") + "　　 " + pct + "%";
    const whole = nodes.filter(n => n.collect);
    const done = whole.filter(collected).length;
    get("total").textContent = "全剧收集　" + done + " / " + whole.length + "　" + Math.floor(100 * done / whole.length) + "%";
    root.querySelectorAll("[data-ch]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.ch) === index)));
    root.querySelector('[data-ch="' + index + '"]')?.scrollIntoView({block:"nearest", inline:"nearest"});
    graph?.destroy(); graph = null;
    get("empty").hidden = !!list.length;
    get("canvas").hidden = !list.length;
    get("locate").disabled = !byId.has(data().current);
    root.querySelector(".flow-tools").hidden = !list.length;
    root.querySelector("aside").hidden = !list.length;
    if (!list.length) {
      picked = null;
      for (const id of ["name","status","hint","visit","answer","back","next","prev"]) get(id).replaceChildren();
      delete get("name").dataset.node;
      return;
    }
    const el = get("canvas");
    const ids = new Set(list.map(n => n.id));
    const edges = visibleEdges.filter(e => ids.has(e.from));
    const {cards, lanes} = FlowChart.layout(index);
    const exits = [...new Set(edges.filter(e => e.known && !ids.has(e.to)).map(e => e.to))].map(id => byId.get(id));
    const stubs = [];
    unknown = new Map();
    const lines = edges.map(e => {
      const lane = lanes.get(e.edge), target = e.known ? e.to : "?" + lane.id;
      if (!e.known) {
        unknown.set(target, e);
        stubs.push({id:target, ...lane.stub, type:"circle", size:22, label:"?", anchorPoints:[[1,.5],[0,.5]],
          style:{fill:"#f7f2e6", stroke:"#8a8d7f", lineDash:[3,2]}});
      }
      const current = e.state === "current", taken = e.state === "taken";
      const color = current ? "#a14729" : taken ? "#467560" : "#929689";
      return {id:lane.id, source:e.from, target, sourceAnchor:0, targetAnchor:1, state:e.state,
        caption:lane.caption, captionText:e.label, controlPoints:e.known ? lane.bends : lane.lead,
        style:{stroke:color, lineWidth:current ? 3.5 : taken ? 2 : 1.3, lineDash:!current && !taken ? [5,3] : [],
          endArrow:{path:"M 0,0 L 8,4 L 8,-4 Z", fill:color, stroke:color}}};
    });
    graph = new G6.Graph({
      container: el, width: Math.max(100, el.clientWidth), height: Math.max(120, el.clientHeight),
      minZoom: 0.015, maxZoom: 2.5, animate: false, modes: { default: ["drag-canvas", "zoom-canvas"] },
      defaultNode: { type: "rect", size: [180, 62], anchorPoints:[[1,.5],[0,.5]], style: { radius: 5 }, labelCfg: { style: { fontFamily: "Microsoft YaHei UI", fontSize: 13, lineHeight: 19 } } },
      defaultEdge: { type:"story-route", style:{radius:5}, labelCfg:{style:{fontSize:12,fill:"#303e32",
        fontFamily:"Microsoft YaHei UI",background:{fill:"#f4efe3",padding:[1,3,1,3],radius:2}}} },
      nodeStateStyles: { inspected: { stroke: "#ab522f", lineWidth: 3 } }
    });
    graph.data({ nodes: list.map(n => {
      const current = n.id === data().current, seen = !!data().seen[n.id];
      const {x,y} = cards.get(n.id);
      return { id: n.id, x,y, label: label(n) + "\n" + kind(n) + " · " + status(n),
        style: { fill: current ? "#823e2d" : seen ? "#dbe7db" : "#f7f2e6",
          stroke: current ? "#823e2d" : seen ? "#638272" : "#96988b", lineDash: seen || current ? [] : [4, 3] },
        labelCfg: { style: { fill: current ? "#fff9e8" : "#242f29" } } };
    }).concat(exits.map(n => ({
      id: n.id, x:cards.get(n.id).x, y:cards.get(n.id).y, label: "前往" + chapters[n.chapter] + "　→\n" + label(n),
      style: { fill: "#e2e6df", stroke: "#658276" }, labelCfg: { style: { fill: "#314f40" } }
    })), stubs), edges:lines });
    graph.on("node:click", e => select(unknown.get(e.item.getID())?.from || e.item.getID(), false));
    const first = focus && ids.has(focus) ? focus : list[0].id;
    graph.render();
    if (matrix) graph.get("group").setMatrix(matrix);
    select(first, !matrix, step);
    graph.paint();
  }
  function select(id, center, step = route.nodes.get(id)) {
    const node = byId.get(id);
    if (!node || (!full() && !data().seen[id])) return;
    if (node.chapter !== chapter) { showChapter(node.chapter, id, step); return; }
    if (picked !== id) window.FlowApp?.cancelJump();
    const old = picked && graph.findById(picked);
    if (old) graph.clearItemStates(old, ["inspected"]);
    if (old && picked !== id) for (const line of old.getOutEdges()) {
      if (line.getModel().label) graph.updateItem(line, {label:""});
    }
    picked = id;
    const item = graph.findById(id);
    if (item) {
      graph.setItemState(item, "inspected", true);
      for (const line of item.getOutEdges()) {
        const text = line.getModel().captionText;
        if (text) graph.updateItem(line, {label:text.length > 13 ? text.slice(0,12) + "…" : text});
      }
      if (center) {
        if (graph.getZoom() < 0.65) graph.zoomTo(1);
        graph.focusItem(item, false);
      }
    }
    get("name").dataset.node = id;
    get("canvas").setAttribute("aria-label", "剧情路线图，已选中" + node.name + "。按左右方向键浏览本章节点。");
    get("status").textContent = chapters[chapter] + "　/　" + kind(node) + "　·　" + status(node);
    get("name").textContent = node.name;
    showTrace(node, step);
    get("hint").hidden = !full();
    get("hint").textContent = full() ? (node.hint || "") + (node.verdicts && !collected(node) ? "　看到这条路线的收尾画面时计入结局收集。" : "") : "";
    get("go").textContent = data().seen[id] ? "从这里继续　→" : "去解锁　→";
    for (const forward of [true, false]) {
      const box = get(forward ? "next" : "prev");
      box.replaceChildren();
      for (const edge of visibleEdges) {
        if ((forward ? edge.from : edge.to) !== id) continue;
        const dest = byId.get(forward ? edge.to : edge.from);
        if (forward && !edge.known) {
          const option = document.createElement("p");
          option.textContent = edge.label ? edge.label + "　·　未探索" : "？　未探索";
          box.append(option); continue;
        }
        if (!dest) continue;
        const title = (dest.chapter !== chapter ? chapters[dest.chapter] + " · " : "") + dest.name;
        const button = document.createElement("button");
        button.dataset.route = edge.state;
        button.title = {current:"本次路线", taken:"曾经走过", untraveled:"尚未走过"}[edge.state];
        button.textContent = forward ? (edge.label ? edge.label + "　→　" : "→　") + title :
          title + (edge.label ? "　·　" + edge.label : "");
        button.onclick = () => select(dest.id, true); box.append(button);
      }
      if (forward && !full()) {
        for (const option of Object.values(data().menus[id] || {})) {
          if (!option.tried || visibleEdges.some(e => e.from === id && e.label === option.label)) continue;
          const chosen = document.createElement("p");
          chosen.textContent = option.label + "　·　已选";
          box.append(chosen);
        }
      }
      if (forward && !box.childElementCount) box.textContent = full() ? "这条路线在此结束。" : "尚无已探索的后续路线。";
      if (!forward) get("from").hidden = !box.childElementCount;
    }
  }
  function showTrace(node, step) {
    const parentOf = child => child?.parent && (full() || data().links[child.parent.id + ">" + child.id]) ? child.parent : null;
    const prev = byId.get(parentOf(step)?.id);
    const back = get("back"), info = get("visit"), decision = get("decision"), answer = get("answer");
    info.textContent = step && !prev ? (node.id === nodes[0].id ? "本次路线起点" : "此前来路未记录") :
      !step && data().current === node.id ? "此前来路未记录" :
      !step && data().seen[node.id] ? "本次无经过记录" : "";
    info.hidden = !info.textContent;
    back.hidden = !prev;
    if (prev) {
      back.textContent = "← 本次来自「" + (prev.chapter !== chapter ? chapters[prev.chapter] + " · " : "") +
        prev.name + "」" + (step.via ? "\n选了「" + step.via + "」" : "");
      back.onclick = () => select(prev.id, true, step.parent);
    }
    answer.hidden = !step?.answer;
    answer.textContent = step?.answer ? "当时选了「" + step.answer + "」" : "";
    let choice = parentOf(step);
    while (choice && byId.get(choice.id).kind !== "choice") choice = parentOf(choice);
    decision.hidden = !choice;
    if (choice) decision.onclick = () => select(choice.id, true, choice);
    get("trace").hidden = info.hidden && back.hidden && answer.hidden && decision.hidden;
  }
  function notice(text, persistent = false) {
    if (!root) mount();
    const el = get("notice");
    clearTimeout(toastTimer);
    el.textContent = text; el.hidden = !text;
    if (!persistent && text) toastTimer = setTimeout(() => el.hidden = true, 5600);
  }
  function resumeButton(show) { if (root) get("continue").hidden = !show; }
  function planning(busy) {
    if (!root) return;
    const button = get("go");
    button.disabled = busy;
    if (busy) button.textContent = "正在查找可达路线…";
    else if (picked) button.textContent = data().seen[picked] ? "从这里继续　→" : "去解锁　→";
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", mount, { once: true });
  else mount();
  return { open, close, notice, resumeButton, planning, landing(on) { if (dialog && !dialog.hidden) dialog.setAttribute("aria-busy", String(on)); },
    get isOpen() { return !!dialog && !dialog.hidden; } };
})();
