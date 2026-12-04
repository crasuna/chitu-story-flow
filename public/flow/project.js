// Prepare an ordinary Orange Engine save in memory. No player, timer or audio channel runs here.
(() => {
  "use strict";
  let source;
  function original() {
    if (!source) source = fetch("/data/game.json").then(response => {
      if (!response.ok) throw new Error("无法读取本地剧本");
      return response.json();
    }).catch(error => { source = null; throw error; });
    return source;
  }
  const blockEnd = {101:102, 204:205, 200:201, 202:203};
  // The save is taken before the destination event pushes its own choice/loop frame.
  function stackAt(story, pos) {
    const stack = [];
    for (let p = 0; p < pos; p++) {
      const event = story._events[p], endCode = blockEnd[event.Code];
      if (!endCode) continue;
      const options = [];
      let end = p + 1;
      for (;;end++) {
        const child = story._events[end];
        if (child.Code === endCode && child.Indent === event.Indent) break;
        if (child.Indent === event.Indent + 1 && (child.Code === 108 || child.Code === 212)) options.push(end + 1);
      }
      if (end < pos) { p = end; continue; }
      if (event.Code === 202) stack.push("1|" + (p + 1) + "|" + (end + 1) + "|");
      else if (event.Code === 200) stack.push("0|" + (end + 1) + "|");
      else stack.push([2, options.length, ...options, end + 1, ""].join("|"));
    }
    return Object.assign({length:stack.length}, stack);
  }
  function activeLine(save) {
    let line = save?.Logic;
    const visited = new Set();
    while (line && !visited.has(line)) {
      const stack = line.IndentStack;
      if (!Number.isInteger(line.Pos) || !Number.isSafeInteger(stack?.length) ||
          stack.length < 0 || stack.length > Object.keys(stack).length ||
          !Array.from(stack).every(frame => typeof frame === "string" && /^[012]\|(?:\d+\|)+$/.test(frame))) return null;
      if (!line.IsHaveSub) return line;
      visited.add(line);
      line = line.SubStory;
    }
    return null;
  }
  function matches(save, record) {
    const line = activeLine(save);
    return line?.StoryId === record.sid && line.Pos === record.pos &&
      typeof save.SystemDefine?.Vars === "string" && /^(?:\d+)\|(?:\d+\|-?\d+\|)*$/.test(save.SystemDefine.Vars) &&
      Number.parseInt(save.SystemDefine.Vars, 10) * 2 + 2 === save.SystemDefine.Vars.split("|").length &&
      typeof save.SystemDefine.String === "string" &&
      typeof save.Canvas?.Layers === "string" && save.Canvas.Layers.split("|").length === 351 &&
      save.Header && save.Music;
  }
  function* backwards(spans, stories) {
    for (let i = spans.length - 1; i >= 0; i--) {
      const {sid, start, end} = spans[i];
      for (let pos = end; pos >= start; pos--) yield stories[sid]._events[pos];
    }
  }
  async function prepare(save, arrival, reference, past = []) {
    const {stories, System} = await original();
    const {Canvas, Music} = save, layers = Canvas.Layers.split("|");
    Canvas.LayerMirrorInfo ??= {};
    let remaining = arrival.spans.reduce((n, s) => n + s.end - s.start + 1, 0);
    const previous = backwards(past, stories);
    for (const command of backwards(arrival.spans, stories)) {
      const old = previous.next().value;
      if (old !== command && (old?.Code !== command.Code || JSON.stringify(old.Argv) !== JSON.stringify(command.Argv))) break;
      remaining--;
    }
    // A native snapshot captures fades between frames. Reuse that sample only after
    // both histories have converged on the same commands and affected resource.
    const samples = reference?.Canvas.Layers.split("|"), moving = new Map();
    let shared = false;
    let line = activeLine(save);
    function locate(sid, pos) {
      line.StoryId = sid;
      line.Pos = pos;
      line.IndentStack = stackAt(stories[sid], pos);
    }
    function apply(sid, pos, event) {
      const a = event.Argv, code = event.Code;
      if (code === 400 || code === 401 || code === 402) {
        const layer = Number(a[0]), offset = layer * 7;
        moving.delete(layer);
        if (code === 401) {
          layers.splice(offset, 7, "null", 0, 0, 0, 0, 0, 0);
          delete Canvas.LayerMirrorInfo[layer];
        } else if (code === 400 || layers[offset] !== "null") {
          if (code === 400) layers[offset] = ("graphics/" + a[1]).replaceAll("\\", "/").toLowerCase();
          if (shared && code === 402) moving.set(layer, layers.slice(offset, offset + 7));
          layers.splice(offset + 1, 6, a[3], a[4], a[7], 1, a[5] / 100 * 100, a[6] / 100 * 100);
          if (a[8] === "1") Canvas.LayerMirrorInfo[layer] = true;
          else delete Canvas.LayerMirrorInfo[layer];
        }
      } else if (code === 100) {
        save.FlowTalk = {argv:Object.values(a), appearance:{finished:true, msgIndex:0, diyPos:false,
          talkPerson:false, diyText:false, isClickHide:false, messagePos:Number(a[5]), textNameP:null, code,
          taklBgPath:("graphics/ui/" + System.MessageBox.Talk.backimage.name).toLowerCase()}};
      } else if (code === 109) delete save.FlowTalk;
      else if (code === 301) Canvas.WeatherType = Number(a[0]);
      else if (code === 501 || code === 504) {
        const channel = code === 501 ? "BGM" : "BGS";
        Music[channel] = "audio/" + a[0];
        Music[channel + "V"] = Number(a[1]);
      } else if (code === 505 || code === 508) {
        const channel = code === 505 ? "BGM" : "BGS";
        if (!shared || reference.Music[channel] !== Music[channel]) Music[channel] = "";
      } else if (code === 502) Music.SEV = Number(a[1]);
      else if (code === 206) {
        if (a[1] === "1") for (let i = 3; i < layers.length; i += 7) layers[i] = 0;
      } else if (code === 251) {
        const child = Number(a[0]);
        if (FlowCatalog.program[child]) {
          locate(sid, pos);
          line.IsHaveSub = 1;
          line = line.SubStory = {Depth:line.Depth + 1, IsHaveSub:0, SubStory:null};
        } else for (const visual of Object.values(stories[child]._events)) apply(child, visual.tpos, visual);
      }
    }
    for (const {sid, start, end} of arrival.spans) {
      for (let pos = start; pos <= end; pos++) {
        shared = !!reference && remaining-- <= 0;
        apply(sid, pos, stories[sid]._events[pos]);
      }
    }
    for (const [layer, before] of moving) {
      const offset = layer * 7;
      if (samples[offset] !== layers[offset]) continue;
      for (const k of [1, 2, 3, 5, 6]) {
        const value = Number(samples[offset + k]), from = Number(before[k]), to = Number(layers[offset + k]);
        if (value >= Math.min(from, to) && value <= Math.max(from, to)) layers[offset + k] = samples[offset + k];
      }
    }
    locate(arrival.sid, arrival.pos);
    save.Header.StoryID = save.Logic.StoryId;
    save.Header.StoryName = stories[save.Logic.StoryId].Name;
    Canvas.Layers = layers.join("|");
    const entries = Object.entries(arrival.vars);
    save.SystemDefine.Vars = [entries.length, ...entries.flatMap(([id, v]) => [Number(id) - 1, v]), ""].join("|");
    return save;
  }
  globalThis.FlowProject = {matches, prepare};
})();
