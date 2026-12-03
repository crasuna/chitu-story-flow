// Run with node task_plan/flow_ending_audit.cjs. Compare the shipped catalog to native game.json.
const assert = require("node:assert/strict");
const game = require("../public/data/game.json");
require("../public/flow/catalog.js");

const events = new Map();
const next = new Map();
const previous = new Map();
const branches = [];
const nativeChoices = new Set();
const endings = new Set();
const stops = new Set();
function connect(key, destinations) {
  next.set(key, destinations);
  for (const dest of destinations) {
    if (!previous.has(dest)) previous.set(dest, []);
    previous.get(dest).push(key);
  }
}
// Read the original indentation directly. At a selected label execution starts *after*
// that label. A label encountered during normal execution skips to the block's end.
for (const [sid, story] of Object.entries(game.stories)) {
  const list = Object.values(story._events);
  const address = pos => sid + ":" + pos;
  const pendingLoops = [];
  for (const [pos, e] of list.entries()) {
    const key = address(pos);
    assert.equal(e.tpos, pos);
    events.set(key, e);
    const {Code: code, Indent: indent, Argv: args} = e;
    if (code === 100 && /剧终|Happy\s*End/i.test(args[2])) endings.add(key);
    let destinations = [address(pos + 1)];
    function following(accept) {
      const offset = list.findIndex((entry, i) => i > pos && accept(entry));
      assert.notEqual(offset, -1, "unclosed block at " + key);
      return offset;
    }
    if (code === 101 || code === 204) {
      nativeChoices.add(key);
      const end = following(x => x.Indent === indent && x.Code === (code === 101 ? 102 : 205));
      destinations = list.slice(pos + 1, end)
        .filter(x => x.Indent === indent + 1 && x.Code === (code === 101 ? 108 : 212))
        .map(x => address(x.tpos + 1));
      assert.ok(destinations.length);
    } else if (code === 108 || code === 212) {
      destinations = [address(following(x => x.Indent === indent - 1 && x.Code === (code === 108 ? 102 : 205)) + 1)];
    } else if (code === 200) {
      branches.push(key);
      destinations.push(address(following(x => x.Indent === indent && (x.Code === 201 || x.Code === 211)) + 1));
    } else if (code === 211) {
      destinations = [address(following(x => x.Indent === indent && x.Code === 201) + 1)];
    } else if (code === 202) {
      pendingLoops.push(pos);
    } else if (code === 203) {
      destinations = [address(pendingLoops.pop() + 1)];
    } else if (code === 209) {
      assert.equal(args[0], "1");
      const start = list[pendingLoops.at(-1)];
      destinations = [address(following(x => x.Indent === start.Indent && x.Code === 203) + 1)];
    } else if (code === 206 || code === 251) {
      const sub = Object.values(game.stories[args[0]]._events);
      // Calls containing only picture, screen, time and audio events return normally.
      if (code === 206 || sub.some(x => [100, 101, 204, 206, 208].includes(x.Code))) {
        destinations = [args[0] + ":0"];
      }
    } else if (code === 208) {
      stops.add(key);
      destinations = [];
    }
    connect(key, destinations);
  }
  assert.equal(pendingLoops.length, 0);
}

// Fold only tests whose input is explicitly assigned a constant along a single predecessor
// chain. An unknown condition retains both branches. This proves the unreachable else in 65.
for (const key of branches) {
  const a = events.get(key).Argv;
  if (a[2] !== "0") continue;
  let cursor = key;
  const scanned = new Set();
  while (previous.get(cursor)?.length === 1 && !scanned.has(cursor)) {
    scanned.add(cursor);
    cursor = previous.get(cursor)[0];
    const e = events.get(cursor);
    if (e.Code !== 207 || e.Argv[0] !== a[0]) continue;
    if (e.Argv[1] === "0" && e.Argv[2] === "0") {
      const left = Number(e.Argv[3]), right = Number(a[3]);
      const yes = [left === right, left >= right, left <= right, left > right, left < right, left !== right][Number(a[1])];
      next.set(key, [next.get(key)[yes ? 0 : 1]]);
    }
    break;
  }
}

function walk(start, stopAt = new Set()) {
  const seen = new Set(), work = [start];
  while (work.length) {
    const key = work.pop();
    if (seen.has(key)) continue;
    seen.add(key);
    if (!stopAt.has(key)) work.push(...(next.get(key) || []));
  }
  return seen;
}
const opening = game.System.StartStoryId + ":0";
const reachable = walk(opening);
assert.deepEqual([...reachable].filter(key => !events.has(key)), [], "untested implicit story ending or returning substory");
const unreachableMarkers = [...endings].filter(key => !reachable.has(key)).sort();
assert.deepEqual(unreachableMarkers, ["21:214", "65:221"]);
const witnesses = new Set([...endings].filter(key => reachable.has(key)));
// Xu shoots Fang off-screen after this last line; no ending title is displayed.
assert.equal(events.get("31:267").Argv[2], "好久没有亲自动手了……");
witnesses.add("31:267");
const bareStops = [...walk(opening, witnesses)].filter(key => stops.has(key));
assert.deepEqual(bareStops, [], "native termination before any visible ending");

const nodes = FlowCatalog.nodes.filter(n => n.kind === "ending");
const owner = new Map();
for (const node of nodes) {
  for (const verdict of node.verdicts) {
    assert.ok(!owner.has(verdict), "two endings credited on the same line " + verdict);
    owner.set(verdict, node.id);
  }
  // A shared opening shot may also continue the story; ensure each individual witness has
  // a path from at least one of this ending's own anchors without first passing any verdict.
  const accessible = new Set();
  for (const {sid, pos} of node.anchors) {
    for (const key of walk(sid + ":" + pos, witnesses)) {
      if (witnesses.has(key)) accessible.add(key);
    }
  }
  for (const key of node.verdicts) assert.ok(accessible.has(key), "verdict not witnessed by own ending: " + key);
  if (accessible.size > node.verdicts.length) {
    assert.ok(node.verifyRoute, "ambiguous ending entrance also credits another route: " + node.id);
  }
}
assert.deepEqual([...owner.keys()].sort(), [...witnesses].sort(), "catalog must credit each visible ending on its own frame");

const mapChoices = new Set(FlowCatalog.nodes.filter(n => n.kind === "choice")
  .flatMap(n => n.anchors.map(a => a.sid + ":" + a.pos)));
assert.deepEqual([...nativeChoices].filter(key => !mapChoices.has(key)).sort(), [
  "15:252", "18:158", "24:201", "26:11", "31:442",
]); // One-line reactions at 15/26, empty option bodies at 24, post-ending hints at 18/31.
const reachedStops = [...stops].filter(key => reachable.has(key));
const unreachableStops = [...stops].filter(key => !reachable.has(key));
console.log(JSON.stringify({endings: nodes.length, visibleVerdicts: witnesses.size,
  explicitEndingLines: endings.size, unreachableMarkers, nativeStops: stops.size,
  reachableStops: reachedStops.length, unreachableStops, nativeChoices: nativeChoices.size, chartedChoices: mapChoices.size}));

// Optional stronger check: reach every physical copy (including alternate endings) from
// zero variables, using source instructions to replay the proposed path independently.
if (process.argv.includes("--routes")) {
  require("../public/flow/openings.js");
  for (const key of witnesses) {
    const [sid, pos] = key.split(":").map(Number);
    FlowCatalog.nodes.push({id: "verdict-" + key, anchors: [{sid, pos}]});
  }
  require("../public/flow/routes.js");
  function replay(target, choices) {
    const vars = new Map(), get = id => vars.get(id) || 0;
    let key = opening, i = 0;
    for (let ticks = 0; key && ticks < events.size * 10; ticks++) {
      if (key === target) return true;
      const {Code: code, Argv: a} = events.get(key);
      const dest = next.get(key);
      let branch = 0;
      if (code === 101 || code === 204) {
        if (i >= choices.length) return false;
        branch = choices[i++];
      } else if (code === 200 && dest.length > 1) {
        const left = get(a[0]), right = a[2] === "0" ? Number(a[3]) : get(a[3]);
        branch = Number(![left === right, left >= right, left <= right, left > right,
          left < right, left !== right][Number(a[1])]);
      } else if (code === 207) {
        const old = get(a[0]), rhs = a[2] === "0" ? Number(a[3]) : get(a[3]);
        vars.set(a[0], [rhs, old + rhs, old - rhs][Number(a[1])]);
      }
      key = dest[branch];
    }
    return false;
  }
  let confirmed = 0;
  for (const key of witnesses) {
    const cached = Array.from(FlowOpenings[owner.get(key)] || "", c => parseInt(c, 36));
    if (!replay(key, cached)) {
      const planned = FlowRoutes.plan({sid: 1, pos: 0}, "verdict-" + key);
      assert.ok(planned && replay(key, planned.steps.map(s => s.index)), "no native route from opening to " + key);
    }
    confirmed++;
  }
  console.log("Independently replayed exact opening-to-verdict choices for " + confirmed + " native locations.");
}
