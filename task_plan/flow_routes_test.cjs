// Run with: node task_plan/flow_routes_test.cjs
const assert = require("node:assert/strict");
require("../public/flow/catalog.js");
require("../public/flow/openings.js");
require("../public/flow/routes.js");

const original = require("../public/data/game.json").stories;
const {nodes, edges} = FlowCatalog;
const opening = {sid: 1, pos: 0, vars: {}};
const ids = new Set(nodes.map(n => n.id));
assert.equal(ids.size, nodes.length);
for (const edge of edges) assert.ok(ids.has(edge.from) && ids.has(edge.to));
for (const node of nodes) {
  assert.equal(typeof FlowOpenings[node.id], "string", "missing opening for " + node.id);
  assert.ok(FlowRoutes.checkOpening(node.id, FlowOpenings[node.id]), "bad opening for " + node.id);
  assert.ok(FlowRoutes.plan(opening, node.id), "unreachable from opening: " + node.id);
  if (node.kind === "ending") {
    assert.ok(node.verdicts.length, node.id);
    for (const address of node.verdicts) {
      const [sid,pos] = address.split(":");
      const event = original[sid]._events[pos];
      assert.equal(event.Code, 100, address);
      assert.ok(event.Argv[2].trim(), address);
    }
  }
  for (const anchor of node.anchors) {
    assert.deepEqual(FlowRoutes.plan(anchor, node.id).steps, []);
  }
  if (node.id !== "1:3") assert.ok(edges.some(edge => edge.to === node.id));
}

const options = (state, id) => FlowRoutes.plan(state, id)?.steps.map(s => s.index);
const menu = (sid, pos, vars = {}) => ({sid, pos, vars});
for (const [sid,pos,target] of [[15,252,"15:265"],[26,11,"26:33"],[24,201,"25:5"]]) {
  const join = FlowCatalog.program[sid][pos + 1][1];
  for (let p = pos + 1; p < join; p++) assert.ok([100,108,102].includes(original[sid]._events[p].Code));
  const start = {...menu(sid,pos), trail:[]};
  const arrival = FlowRoutes.knownRoute(start, target, Object.fromEntries(nodes.map(n => [n.id,true])), {}, []);
  assert.equal(arrival.sid + ":" + arrival.pos, target);
  assert.deepEqual(arrival.trail, []);
  assert.deepEqual(FlowRoutes.historySpans(start, arrival), arrival.spans);
}
const outgoing = (sid, pos, index, id, vars = {}) => FlowRoutes.afterChoice(menu(sid, pos, vars), index, id);
// Two alternatives reach the exact same ending, including its alternate event location.
assert.ok(outgoing(2, 134, 2, "2:166"));
assert.ok(outgoing(2, 175, 1, "2:166"));
assert.equal(outgoing(2, 134, 2, "2:149"), null);
assert.ok(outgoing(2, 175, 0, "7:3"));
assert.equal(outgoing(2, 112, 0, "7:3"), null);
assert.ok(outgoing(2, 112, 0, "8:3"));

// The five- and four-question gates are real native variable evaluations.
const questions = options(menu(2, 262), "2:336");
assert.equal(questions.at(-1), 6);
assert.deepEqual(questions.slice(0,-1).sort(), [0, 1, 2, 3, 4]);
assert.deepEqual(options(menu(2, 262, {2: 1, 3: 1, 4: 1, 5: 1, 6: 1}), "2:336"), [6]);
const suspects = options(menu(9, 550, {2: 1, 4: 1}), "9:611");
assert.equal(suspects.at(-1), 4);
assert.deepEqual(suspects.slice(0,-1).sort(), [1, 3]);

// Read from the same decision with different earlier choices. The threshold is exactly 8.
assert.equal(outgoing(9, 255, 1, "9:278", {9: 6}), null);
assert.ok(outgoing(9, 255, 2, "9:278", {9: 6}));
assert.ok(outgoing(9, 255, 1, "9:278", {9: 7}));
assert.equal(outgoing(9, 255, 1, "10:3", {9: 7}), null);
assert.ok(outgoing(9, 255, 0, "10:3", {9: 7}));
assert.equal(FlowRoutes.plan(menu(9, 273, {9: 7}), "9:278"), null);
assert.deepEqual(options(menu(9, 273, {9: 8}), "9:278"), []);

// Refusing the list calls the ending as a substory. It never rejoins the dinner scene.
assert.ok(outgoing(9, 72, 3, "10:3"));
assert.equal(outgoing(9, 72, 3, "9:141"), null);
assert.equal(outgoing(9, 72, 2, "9:141"), null);
assert.ok(outgoing(9, 72, 2, "9:116"));
assert.ok(outgoing(9, 611, 0, "9:658")); // The first option has an empty body.
assert.equal(outgoing(9, 611, 1, "9:658"), null);
assert.ok(outgoing(9, 635, 0, "9:639"));
assert.equal(outgoing(9, 635, 0, "9:647"), null);

assert.equal(FlowRoutes.plan(menu(12, 0), "9:15"), null);
assert.equal(FlowRoutes.afterChoice(menu(9, 611), 4, "9:658"), null);
assert.equal(FlowRoutes.afterChoice(menu(9, 610), 0, "9:658"), null);

// The picture menu uses native captions and both stories share one collectible.
const truth = {28:0, 31:12};
const soap = FlowCatalog.program[62][187][2].indexOf("香皂");
assert.ok(soap >= 0);
assert.equal(FlowCatalog.program[67][49][2][soap], "香皂");
assert.ok(outgoing(62, 187, soap, "62:198", truth));
assert.ok(outgoing(67, 49, soap, "62:198", truth));
assert.equal(FlowRoutes.plan(menu(62, 183, {30:12,31:12}), "62:187"), null);
assert.deepEqual(options(menu(62, 183, {30:11,31:12}), "62:187"), []);

// This route enters the shared room in story 62 and later returns through story 67.
const toReturn = FlowRoutes.plan(opening, "67:2").steps.map(s => [s.sid, s.pos, s.index].join(":"));
assert.ok(toReturn.some(token => token.startsWith("62:187:")));
const start = {...menu(1, 3), node:"1:3", trail:[]};
const points = new Map([[start.node, start]]);
// A hotel visit and a library fork may coexist without taking the library-to-hotel option.
const checkpoint = (pos, trail, base = 0) => ({...menu(2,pos), node:"2:" + pos, trail, base});
const night = checkpoint(134, []);
const hotel = checkpoint(137, ["2:134:0"]);
const library = checkpoint(149, ["2:134:1"]);
const libraryFork = checkpoint(175, library.trail);
const migrated = FlowRoutes.recoverLinks([night, hotel, library, libraryFork]);
assert.deepEqual(migrated["2:134>2:137"], [FlowCatalog.program[2][134][2][0]]);
assert.deepEqual(migrated["2:134>2:149"], [FlowCatalog.program[2][134][2][1]]);
assert.deepEqual(migrated["2:149>2:175"], [""]);
assert.equal(migrated["2:175>2:137"], undefined);
assert.deepEqual(FlowRoutes.recoverLinks([night, {...hotel, base:1}]), {});
assert.deepEqual(FlowRoutes.recoverLinks([night, {...hotel, vars:{9:5}}]), {});
const read = Object.fromEntries(nodes.flatMap(n => n.anchors.map(a => [a.sid + ":" + a.pos, true])));
const room = {sid:67, pos:49, node:"62:187", trail:toReturn.concat("67:49:1", "67:49:5", "67:49:0")};
const map = FlowRoutes.mapHistory(room, points, read);
assert.equal(map.nodes.get(room.node).parent.id, "67:2");
assert.ok(map.edges.has("62:123>62:187") && map.edges.has("67:2>62:187"));
const foundSoap = map.nodes.get("62:198");
assert.equal(foundSoap.parent.id, room.node);
assert.equal(foundSoap.via, "香皂");
assert.equal(foundSoap.parent.answer, foundSoap.via);

// The same visible gunshot becomes either an actual ending or a playable memory.
const ending = "62:364";
for (const [sid,pos,vars,expected] of [
  [62,364,{61:0},true], [62,364,{61:1},false],
  [67,227,{61:1,67:2},true], [67,227,{61:1,67:3},false], [67,227,{61:0,67:3},true]
]) assert.equal(FlowRoutes.isEndingEntry(menu(sid,pos,vars), ending), expected);
assert.deepEqual(options(menu(62,364,{61:1}), "65:1"), []);
assert.equal(FlowRoutes.plan(menu(62,364,{61:0}), "65:1"), null);
assert.equal(edges.some(e => e.from === ending), false);
assert.ok(edges.some(e => e.to === "65:1" && e.from === "62:187"));

// Fewer remaining native inputs win. For equal distances use the newest checkpoint.
const at = (pos, time) => ({...menu(2,pos),input:true,time});
const early = at(112, 300), first = at(134, 100), latest = at(134, 200);
assert.equal(FlowRoutes.closest([early, first, latest, at(175,400)], "2:149").record, latest);
assert.equal(FlowRoutes.closest([latest, first], "2:149").record, latest);
assert.equal(FlowRoutes.closest([at(175,400)], "2:149"), null);
assert.ok(FlowRoutes.checkOpening("1:3", ""));
assert.equal(FlowRoutes.checkOpening("2:149", "zz"), false);
// Run the same classic worker entry and imported files as the WebView. The caller
// retains its full original checkpoints; only its transient key crosses back.
const {readFileSync} = require("node:fs");
const {join} = require("node:path");
const vm = require("node:vm");
const sent = [];
const context = vm.createContext({postMessage: message => sent.push(structuredClone(message))});
context.self = context;
context.importScripts = (...files) => {
  for (const filename of files) {
    const script = readFileSync(join(__dirname, "../public/flow", filename), "utf8");
    vm.runInContext(script, context, {filename});
  }
};
context.importScripts("route-worker.js");
function reply(id, method, ...args) {
  context.onmessage({data: {id, method, args: structuredClone(args)}});
  const response = sent.pop();
  assert.equal(response.id, id);
  return response;
}
assert.deepEqual(reply(1,"plan",opening,"50:365").result, FlowRoutes.plan(opening, "50:365"));
assert.deepEqual(reply(2,"afterChoice",menu(9,255,{9:7}),1,"9:278").result,
                 outgoing(9,255,1,"9:278",{9:7}));
assert.deepEqual(reply(3,"closest",[{...early,key:0},{...latest,key:1}],"2:149").result,
                 {record:{key:1},route:FlowRoutes.plan(latest,"2:149")});
assert.equal(reply(4,"closest",[],"2:149").result, null);
assert.ok(reply(5,"unknown").error);
console.log(`Verified ${nodes.length} native opening routes, ${edges.length} map edges, original verdicts, multi-history rewind and timed investigations.`);
