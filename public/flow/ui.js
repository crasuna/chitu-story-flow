window.FlowUI = (() => {
  const chapters = ["序章", "第一章", "第二章", "第三章", "第四章", "第五章", "第六章", "终章"];
  const nodes = window.FlowCatalog.nodes;
  const listedChapters = [...new Set(nodes.map(n => n.chapter))].sort((a, b) => a - b);
  const byId = new Map(nodes.map(n => [n.id, n]));
  let root, dialog, graph, chapter = 0, picked, returnFocus, toastTimer;
  let route;
  const get = id => root.querySelector("#flow-" + id);
  const data = () => window.FlowState.data;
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
        <header class="flow-head"><div class="flow-cover"></div><div class="flow-titles"><span>潜伏之赤途</span><h1 id="flow-heading">剧情流程图</h1></div><button id="flow-close">返回游戏 <kbd>Esc</kbd></button></header>
        <div class="flow-toolbar"><nav aria-label="章节">${listedChapters.map(i => '<button data-ch="' + i + '">' + chapters[i] + '</button>').join("")}</nav><div id="flow-counts"></div></div>
        <div class="flow-body"><div class="flow-work"><div id="flow-canvas" aria-label="剧情路线图"></div><div class="flow-tools"><button id="flow-minus" aria-label="缩小">−</button><button id="flow-plus" aria-label="放大">＋</button><button id="flow-fit">全章总览</button><button id="flow-locate">定位当前</button></div></div>
        <aside><div class="flow-picker-head"><label for="flow-picker">定位剧情</label><button id="flow-missing">下一处未收集</button></div><select id="flow-picker"></select><div class="flow-detail"><div id="flow-status"></div><h2 id="flow-name"></h2><div id="flow-trace"><p id="flow-visit"></p><button id="flow-back"></button><p id="flow-answer"></p><button id="flow-decision">上个抉择</button></div><p id="flow-hint"></p><button id="flow-go"></button></div><details class="flow-links" id="flow-from"><summary>所有来路</summary><div id="flow-prev"></div></details><div class="flow-links"><h3>后续路线</h3><div id="flow-next"></div></div></aside></div>
        <footer><span id="flow-total"></span><span><i class="is-route"></i>本次路线</span><span><i class="is-current"></i>当前位置</span><span><i class="is-seen"></i>已看</span><span><i></i>未看</span><small>拖动平移 · 滚轮缩放</small></footer>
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
    root.querySelectorAll("[data-ch]").forEach(b => b.onclick = () => showChapter(Number(b.dataset.ch)));
    get("picker").onchange = e => select(e.target.value, true);
    get("missing").onclick = () => {
      const missing = nodes.filter(n => n.chapter === chapter && n.collect && !collected(n));
      const next = missing.find(n => n.order > byId.get(picked).order) || missing[0];
      if (next) select(next.id, true);
    };
    get("fit").onclick = () => graph?.fitView(24);
    get("go").onclick = () => window.FlowApp.jump(picked);
    get("locate").onclick = () => {
      const current = byId.get(data().current) || nodes[0];
      showChapter(current.chapter, current.id);
    };
    for (const [id, ratio] of [["minus", 0.8], ["plus", 1.25]]) {
      get(id).onclick = () => graph?.zoom(ratio, { x: get("canvas").clientWidth / 2, y: get("canvas").clientHeight / 2 });
    }
    new ResizeObserver(() => {
      if (!dialog.hidden && graph) graph.changeSize(get("canvas").clientWidth, get("canvas").clientHeight);
    }).observe(get("canvas"));
    window.addEventListener("keydown", e => {
      if (e.ctrlKey || e.altKey || e.metaKey || e.isComposing) return;
      if (e.code === "KeyM" && e.target.tagName !== "SELECT") {
        e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) dialog.hidden ? open() : close();
      } else if (!dialog.hidden) {
        if (e.key === "Escape") { e.preventDefault(); close(); }
        if (e.key === "Tab") {
          const buttons = [...dialog.querySelectorAll("button:not(:disabled),select,summary")].filter(el => el.getClientRects().length);
          if (e.shiftKey && document.activeElement === buttons[0]) { e.preventDefault(); buttons.at(-1).focus(); }
          if (!e.shiftKey && document.activeElement === buttons.at(-1)) { e.preventDefault(); buttons[0].focus(); }
        }
        if (![" ", "Enter", "Tab", "ArrowDown", "ArrowUp"].includes(e.key)) e.stopImmediatePropagation();
      }
    }, true);
  }
  async function open() {
    if (!dialog.hidden) return;
    window.FlowEngine.pause();
    returnFocus = document.activeElement;
    dialog.hidden = false;
    await window.FlowState.ready;
    if (dialog.hidden) return;
    route = FlowRoutes.mapHistory(window.FlowApp.position, window.FlowState.points, data().read);
    const node = byId.get(data().current) || nodes[0];
    showChapter(node.chapter, node.id);
    get("close").focus();
  }
  function close(resume = true) {
    if (!dialog || dialog.hidden) return;
    dialog.hidden = true;
    graph?.destroy(); graph = null;
    if (resume !== false) { window.FlowApp.cancelJump(); window.FlowEngine.resume(); }
    if (returnFocus && returnFocus !== document.body) returnFocus.focus();
  }
  const label = n => n.name.length > 13 ? n.name.slice(0, 12) + "…" : n.name;
  function showChapter(index, focus, step) {
    chapter = index;
    const list = nodes.filter(n => n.chapter === index);
    if (!list.length) return;
    const counts = ["branch", "ending"].map(c => {
      const group = list.filter(n => n.collect === c);
      return (c === "branch" ? "剧情分支 " : "结局 ") + group.filter(collected).length + " / " + group.length;
    });
    const collectibles = list.filter(n => n.collect);
    const pct = Math.floor(100 * collectibles.filter(collected).length / collectibles.length);
    get("counts").textContent = counts.join("　　 ") + "　　 " + pct + "%";
    get("missing").disabled = collectibles.every(collected);
    const whole = nodes.filter(n => n.collect);
    get("total").textContent = "全剧收集　" + whole.filter(collected).length + " / " + whole.length;
    root.querySelectorAll("[data-ch]").forEach(b => b.setAttribute("aria-pressed", String(Number(b.dataset.ch) === index)));
    root.querySelector('[data-ch="' + index + '"]').scrollIntoView({block:"nearest", inline:"nearest"});
    const picker = get("picker");
    picker.replaceChildren(...list.map(n => new Option(n.name + "　· " + status(n), n.id)));
    graph?.destroy();
    const el = get("canvas");
    const ids = new Set(list.map(n => n.id));
    const edges = window.FlowCatalog.edges.filter(e => ids.has(e.from) && byId.has(e.to));
    const exits = [...new Set(edges.filter(e => !ids.has(e.to)).map(e => e.to))].map(id => byId.get(id));
    graph = new G6.Graph({
      container: el, width: Math.max(100, el.clientWidth), height: Math.max(120, el.clientHeight),
      minZoom: 0.015, maxZoom: 2.5, animate: false, modes: { default: ["drag-canvas", "zoom-canvas"] },
      layout: { type: "dagre", rankdir: "LR", nodesep: 26, ranksep: 24, controlPoints: true },
      defaultNode: { type: "rect", size: [180, 62], style: { radius: 5 }, labelCfg: { style: { fontFamily: "Microsoft YaHei UI", fontSize: 13, lineHeight: 19 } } },
      defaultEdge: { type: "polyline", style: { stroke: "#73796f", lineWidth: 1.5, radius: 5, endArrow: { path: "M 0,0 L 8,4 L 8,-4 Z", fill: "#73796f" } } },
      nodeStateStyles: { inspected: { stroke: "#ab522f", lineWidth: 3 } }
    });
    graph.data({ nodes: list.map(n => {
      const current = n.id === data().current, seen = !!data().seen[n.id];
      return { id: n.id, label: label(n) + "\n" + kind(n) + " · " + status(n),
        style: { fill: current ? "#823e2d" : seen ? "#dbe7db" : "#f7f2e6",
          stroke: current ? "#823e2d" : seen ? "#638272" : "#96988b", lineDash: seen || current ? [] : [4, 3] },
        labelCfg: { style: { fill: current ? "#fff9e8" : "#242f29" } } };
    }).concat(exits.map(n => ({
      id: n.id, label: "前往" + chapters[n.chapter] + "　→\n" + label(n),
      style: { fill: "#e2e6df", stroke: "#658276" }, labelCfg: { style: { fill: "#314f40" } }
    }))), edges: edges.map(e => ({
      source: e.from, target: e.to,
      style: route.edges.has(e.from + ">" + e.to) ? { stroke:"#a14729", lineWidth:3.5,
        endArrow:{path:"M 0,0 L 10,5 L 10,-5 Z",fill:"#a14729",stroke:"#a14729"} } : {}
    })) });
    graph.on("node:click", e => select(e.item.getID(), false));
    const first = focus && ids.has(focus) ? focus : list[0].id;
    const drawing = graph;
    graph.on("afterlayout", () => {
      if (graph !== drawing || dialog.hidden) return;
      graph.focusItem(ids.has(picked) ? picked : first, false);
      graph.paint();
    });
    graph.render();
    select(first, true, step);
  }
  function select(id, center, step = route.nodes.get(id)) {
    const node = byId.get(id);
    if (!node) return;
    if (node.chapter !== chapter) { showChapter(node.chapter, id, step); return; }
    if (picked !== id) window.FlowApp?.cancelJump();
    const old = picked && graph.findById(picked);
    if (old) graph.clearItemStates(old, ["inspected"]);
    picked = id;
    const item = graph.findById(id);
    if (item) {
      graph.setItemState(item, "inspected", true);
      if (center) {
        if (graph.getZoom() < 0.65) graph.zoomTo(1);
        graph.focusItem(item, false);
      }
    }
    get("picker").value = id;
    get("status").textContent = chapters[chapter] + "　/　" + kind(node) + "　·　" + status(node);
    get("name").textContent = node.name;
    showTrace(node, step);
    get("hint").textContent = (node.hint || "") + (node.verdicts && !collected(node) ? "　看到这条路线的收尾画面时计入结局收集。" : "");
    get("go").textContent = data().seen[id] ? "从这里继续　→" : "去解锁　→";
    for (const forward of [true, false]) {
      const box = get(forward ? "next" : "prev");
      box.replaceChildren();
      for (const edge of window.FlowCatalog.edges) {
        if ((forward ? edge.from : edge.to) !== id) continue;
        const dest = byId.get(forward ? edge.to : edge.from);
        if (!dest) continue;
        const title = (dest.chapter !== chapter ? chapters[dest.chapter] + " · " : "") + dest.name;
        const button = document.createElement("button");
        button.textContent = forward ? (edge.label ? edge.label + "　→　" : "→　") + title :
          title + (edge.label ? "　·　" + edge.label : "");
        button.onclick = () => select(dest.id, true); box.append(button);
      }
      if (forward && !box.childElementCount) box.textContent = "这条路线在此结束。";
      if (!forward) get("from").hidden = !box.childElementCount;
    }
  }
  function showTrace(node, step) {
    const prev = byId.get(step?.parent?.id);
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
    let choice = step?.parent;
    while (choice && byId.get(choice.id).kind !== "choice") choice = choice.parent;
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
  return { open, close, notice, resumeButton, planning, get isOpen() { return !!dialog && !dialog.hidden; } };
})();
