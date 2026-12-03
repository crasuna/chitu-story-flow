// Concrete adjacency checks against complete histories and playable alternatives.
// Run with node task_plan/flow_edges_test.cjs.
const assert = require("node:assert/strict");
require("../public/flow/catalog.js");
require("../public/flow/openings.js");
require("../public/flow/routes.js");

const {edges, nodes, program} = FlowCatalog;
const expected = new Set(edges.map(e => e.from + ">" + e.to));
const concrete = new Set();
const markers = new Map();
const tables = new Map();
const checkpoints = new Map();
const deadlines = new Map();
for (const n of nodes) {
  const addresses = n.verifyRoute ? n.verdicts : n.anchors.map(a => a.sid + ":" + a.pos);
  for (const address of addresses) markers.set(address, n.id);
}
for (const [sid, script] of Object.entries(program)) {
  const table = [];
  for (const [pos, op] of Object.entries(script)) {
    const event = {sid: Number(sid), pos: Number(pos), op, node: markers.get(sid + ":" + pos)};
    while (table.length <= event.pos) table.push(event);
  }
  tables.set(Number(sid), table);
}
const compare = {
  "==": (x,y) => x === y, "!=": (x,y) => x !== y, "<": (x,y) => x < y,
  "<=": (x,y) => x <= y, ">": (x,y) => x > y, ">=": (x,y) => x >= y
};
let seed = 7;
function random(n) {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return Math.floor(seed * n / 4294967296);
}
function walk(start, answers, save) {
  let {sid, pos, previous} = start;
  const vars = start.vars.slice();
  for (let guard = 0; guard < 50000; guard++) {
    const event = tables.get(sid)?.[pos];
    if (!event) return;
    pos = event.pos;
    const [op,a,b,c,d,,rhsVar] = event.op;
    if (event.node && event.node !== previous) {
      if (previous) {
        const edge = previous + ">" + event.node;
        assert.ok(expected.has(edge), "missing playable map connection " + edge);
        concrete.add(edge);
      }
      previous = event.node;
    }
    if (op === "choose") {
      if (save === "opening" || (save === "deadline" && vars[30] >= vars[31] - 4 &&
          (sid === 32 || sid === 62 || sid === 67))) {
        const late = save === "deadline";
        const cache = late ? deadlines : checkpoints;
        const address = sid + ":" + pos + (late ? ":" + vars[30] + ":" + vars[52] : "");
        const samples = cache.get(address) || [];
        cache.set(address, samples);
        const same = s => vars.every((v,i) => s.vars[i] === v);
        if (samples.length < (late ? 12 : 48) && !samples.some(same)) samples.push({sid,pos,previous,vars:vars.slice()});
      }
      const index = answers(a.length, sid, pos, vars, previous);
      if (index == null) return;
      pos = a[index];
    } else if (op === "if") {
      pos = compare[b](vars[a], rhsVar ? vars[c] : c) ? pos + 1 : d;
    } else if (op === "story") {
      sid = a;
      pos = 0;
    } else if (op === "goto") {
      pos = a;
    } else if (op === "end") {
      return;
    } else {
      if (op === "set" || op === "add" || op === "sub") {
        const rhs = c ? vars[b] : b;
        vars[a] = op === "set" ? rhs : vars[a] + (op === "add" ? rhs : -rhs);
      }
      pos++;
    }
  }
  assert.fail("Unexpected noninteractive native loop");
}
const opening = {sid:1, pos:0, previous:null, vars:new Int32Array(68)};
for (const digits of Object.values(FlowOpenings)) {
  let i = 0;
  const inputs = [], investigations = [];
  walk(opening, (size, sid, pos, vars, previous) => {
    if ((sid === 32 && pos === 389 || sid === 62 && pos === 187 || sid === 67 && pos === 49)
        && !investigations.some(record => record.sid === sid)) {
      investigations.push({sid,pos,previous,vars:vars.slice(),index:i});
    }
    if (i >= digits.length) return null;
    inputs.push([sid, pos, parseInt(digits[i++],36)]);
    return inputs.at(-1)[2];
  }, "opening");
  for (const record of investigations) {
    for (let turns = 1; turns <= record.vars[31]; turns++) {
      let skip = turns, body = record.index;
      walk(record, (size,sid,pos) => {
        if (skip && sid === record.sid) {
          // Wasting an interview attempt or clicking the empty table spends native time.
          if (sid === 32 && pos === 389) return 1;
          if (sid === 32 && pos === 407) { skip--; return 0; }
          if ((sid === 62 || sid === 67) && pos === record.pos) { skip--; return 2; }
        }
        const step = inputs[body++];
        return step && step[0] === sid && step[1] === pos ? step[2] : null;
      }, "deadline");
    }
  }
}
const fromOpenings = concrete.size;
for (const samples of [...checkpoints.values(), ...deadlines.values()]) {
  for (const record of samples) {
    const count = tables.get(record.sid)[record.pos].op[1].length;
    for (let first = 0; first < count; first++) {
      let n = 0;
      walk(record, size => n++ === 0 ? first : n <= 32 ? random(size) : null, false);
    }
  }
}
// Some outcomes require an unusual combination of witnesses and a nearly expired
// clock. Direct genuine histories to the desired last choice, then try each answer.
const snapshots = [...checkpoints.values(), ...deadlines.values()].flat();
for (const pos of [557,598,1604,1731]) {
  const goal = "32:" + pos;
  const records = snapshots.filter(s => s.sid === 32 && s.vars[52] === 1);
  for (const record of records) {
    if (concrete.has(goal + ">29:5")) break;
    const route = FlowRoutes.plan(record, goal);
    if (!route) continue;
    const choices = program[32][pos][1];
    for (let first = 0; first < choices.length; first++) {
      let i = 0;
      walk(record, (size,sid,p) => {
        if (i < route.steps.length) return route.steps[i++].index;
        if (i++ === route.steps.length && sid === 32 && p === pos) return first;
        return null;
      });
    }
  }
}
// Lu Mengyin's two alternate interviews depend on choices from before chapter five.
// Start with the corresponding real history, burn the notebook, then question her
// until the native clock expires without leaving the interview.
for (const pos of [557, 598]) {
  const target = "32:" + pos;
  const record = checkpoints.get(target)[0];
  const burn = FlowRoutes.plan(record, "32:953");
  assert.ok(burn);
  let index = 0, returning;
  walk(record, (size,sid,p,vars) => {
    if (index < burn.steps.length) return burn.steps[index++].index;
    if (!returning) {
      returning = FlowRoutes.plan({sid: sid, pos:p, vars}, target);
      assert.ok(returning);
      index = burn.steps.length;
    }
    if (index - burn.steps.length < returning.steps.length)
      return returning.steps[index++ - burn.steps.length].index;
    return p === pos && sid === 32 ? 0 : null;
  });
}
// The second visit to the house can fail its reasoning after the player already has
// the paper. Use the alias-specific saved history and spend nine native room actions.
const revisit = checkpoints.get("67:49")[0];
for (const answers of [[1,6,...Array(9).fill(2),12,1,0], [1,6,...Array(9).fill(2),12,1,1,1]]) {
  let i = 0;
  walk(revisit, () => answers[i++]);
}
const unwitnessed = [...expected].filter(edge => !concrete.has(edge));
console.log(`Observed ${fromOpenings} distinct edges on opening and deadline routes, ${concrete.size}/${expected.size} with alternate native choices.`);
assert.deepEqual(unwitnessed, [], "Map edges without a playable native history");
