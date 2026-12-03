# -*- coding: utf-8 -*-
"""Build the desktop map from the original engine's event positions."""
import json
from pathlib import Path
from flow_edges import build_edges


ROOT = Path(__file__).resolve().parents[1]
SOURCE = ROOT / "public/data/game.json"
OUTPUT = ROOT / "public/flow/catalog.js"
VISUAL_HELPERS = {3, 4, 5, 6, 16, 47, 48, 51, 63}

# Address | kind | display title | guide. Multiple addresses represent the same outcome.
SCENES = """
1:3|场景|归沪航船|从头开始，随方别返回上海。
2:26|场景|拜访薛老师|抵沪后回到老师家中。
2:51|选择|老师的质问|沉默才能继续留在上海；为自己辩解会被送往延安。
2:105|场景|薛梅追来|在薛老师面前保持沉默，离开他家。
2:112|选择|如何回答薛梅|要求她相信自己会与她同赴延安；回避旧事才能在上海继续行动。
2:134|选择|上海的夜晚|旅馆、学校图书馆和酒馆通向三段不同剧情。
2:137,2:178|场景|回旅馆休息|在上海街头或离开图书馆时选择回旅馆，两处通向同一结局。
2:149|场景|重访学校图书馆|在上海街头选择到以前学校的图书馆看书。
2:166,2:187|结局|醉酒车祸|从上海街头或图书馆去酒馆，方别在回程遭遇车祸。
2:175|选择|图书馆的去留|继续留下会等到薛老师；回旅馆或去酒馆也各有去向。
2:194|场景|等到接头人|到了图书馆以后，再选一次留下。
2:235|场景|图书馆密室|听完薛老师和馆长的解释，跟他们进入密室。
2:262|选择|密室里的提问|问完前五个问题，再选「我没有问题了」。薛梅的问题可以自由询问。
2:336|场景|海蛇接受任务|问完五个必要问题，结束密谈，准备进入东荣通讯社。
7:3|结局|独赴延安|向薛老师辩解，或在街头、图书馆选择回旅馆，方别独自去了延安。
8:3|结局|与薛梅同赴延安|师生见面时沉默，再对薛梅说「不是我干的！请你相信我！」。
9:15|场景|初访大使馆|完成序章密谈，以东荣通讯社记者的身份采访冈山雄二。
9:25|选择|冈山谈时局|主张和平谈判，冈山雄二友好度增加 1；主张继续战争则不增加。
9:41|场景|和谈社论|完成初访，把冈山的和谈主张发表在报纸上。
9:54|选择|领事索要名单|爽快答应，冈山雄二友好度增加 1；说尽力而为则不增加。
9:72|选择|交出哪份名单|完整名单增加 5 点友好度，只有国民党人的名单增加 3 点。假名单和拒交各有结局。
9:80|场景|完整名单的代价|交出真实完整的名单，大批地下工作者被捕。
9:91|场景|一份缩水的名单|只交国民党地下分子的名字，部分地下工作者被捕。
9:102|场景|假名单被识破|交一份完全虚假的名单。
9:116|结局|郊外活埋|冈山识破假名单，把方别押往郊外。
9:136|场景|使馆大门紧闭|拒绝交出任何名单，冈山断绝往来。
9:141|场景|使馆的晚餐|交完整或只有国民党人的名单，接受冈山的晚餐邀请。
9:159|选择|陪小爱游上海|答应邀请增加 2 点冈山雄二友好度，可以陪小爱上街；推脱会跳过这趟行程。
9:177|场景|陪小爱逛上海|在使馆晚餐时答应带小爱上街。
9:185|选择|小爱问起战争|两种说法会改变小爱对战争真相的认识。
9:189|场景|把真相告诉小爱|告诉小爱日军犯下的罪行，说出历史的真相。
9:197|场景|对小爱隐瞒真相|说中国人感激日本人，小爱相信了你的回答。
9:207|场景|街头重遇薛梅|陪小爱逛完上海，送她回使馆。
9:213|选择|薛梅拦路|斥责她会发生冲突；说自己只做该做的事，她会默默离开。
9:218|场景|当街掌掴|面对薛梅的指责，选「我的事情和你有什么关系？别挡道！」。
9:231|场景|薛梅独自离去|面对薛梅的指责，选「……我只是做自己该做的事情罢了。」。
9:255|选择|每月的交际费|拒收不加友好度，收下增加 1 点，要求加价增加 2 点。算入此次回答后需要至少 8 点。
9:272|场景|一个月的情报往来|与冈山结识后的累积友好度将决定他是否真正信任你。
9:278|场景|得到冈山的信任|冈山雄二友好度达到 8 点或以上。名单、回答、陪小爱逛街与交际费都可能改变结果。
10:3|结局|记者生涯止于延安|拒交名单，或在谈完交际费后冈山友好度仍低于 8 点。
9:293|场景|宪兵包围薛家|通过冈山的信任考验，跟他一起出门办事。
9:335|选择|掉落的手枪|挟持冈山、射杀薛老师、呆坐不动，会走向三种结果。
9:341|场景|挟持冈山|在薛家捡起手枪，以冈山作为人质。
9:370|结局|枪雨中的薛梅|挟持冈山并试图掩护薛老师逃走，薛梅扑来挡枪。
9:385|场景|向老师举枪|在薛家选择射杀薛老师。
9:421|场景|加入冈山公馆|亲手枪杀薛老师，随后接受冈山的新工作。
9:431|场景|师生被捕|枪掉在身边时，选择吓呆了、坐在地上。
9:460|结局|冈山的武士刀|没有采取行动，薛老师在酷刑下招供，方别也被捕。
9:475|场景|葬礼之后|加入冈山公馆后，得知学生获释，与刘先生密谈。
9:495|选择|谁出卖了薛老师|怀疑学生可继续寻找证据；另两项会分别通往郊外绞杀和毒茶结局。
9:499|选择|怀疑学生的根据|选「薛老师死后，学生们很快被放了出来」才能说服刘先生。
9:531|结局|刘先生的毒茶|当面指责刘先生出卖了薛老师。
9:550|选择|查问四名嫌疑人|依次问过四个人，再选「我都了解了」。提问顺序任意。
9:611|选择|找出奸细的办法|邀请四人加入地下党可以用密信查人；去公馆打听、暗中观察各有后果。
9:619|场景|冈山公馆探听消息|选择从冈山公馆入手，尝试搜集情报。
9:629|场景|暗中跟踪薛梅|选「暗中观察四人的表现」，被薛梅发现。
9:635|选择|面对薛梅的刀|选拥抱或后退，能看到两种不同的结局。
9:639|结局|拥抱中的一刀|暗中观察被发现后，把薛梅拥入怀中。
9:647|结局|割喉|暗中观察被发现后，后退一步。
9:656|场景|四封密信|选择邀请四人成为地下党，以开会为由分别写信。
9:658|选择|密信里的机关|四封信使用四组不同的会议时间、地点才能锁定奸细。
11:3|结局|郊外的绳索|没有向组织提供充分证据。怀疑老师太高调、用在场举证、从公馆探听或写错密信均会通向这里。
9:692|场景|锁定叛徒|分别写下四个不同的会议时间和地点，观察冈山公馆的行动。
9:713|场景|小巷中的李忠国|锁定奸细后，跟踪从医院出来的李忠国。
9:728|选择|李忠国的请求|决定是否答应为李忠国保守秘密。
9:730|场景|答应保守秘密|在小巷里答应李忠国的最后请求。
9:746|场景|拒绝为他隐瞒|在小巷里拒绝李忠国，连开数枪。
9:757|场景|一九三九年纪事|处置李忠国后，回顾这一年的事件。之后进入第二章。
"""


def locate(address):
    sid, pos = map(int, address.split(":"))
    return {"sid": sid, "pos": pos}


def build_nodes(stories):
    nodes = []
    rows = [str(int(locate(row.split("|")[0].split(",")[0])["sid"] >= 9)) + "|" + row
            for row in SCENES.strip().splitlines()]
    for path in sorted(Path(__file__).parent.glob("flow_chapters_*.txt")):
        rows.extend(line.strip() for line in path.read_text(encoding="utf-8-sig").splitlines()
                    if line.strip() and not line.lstrip().startswith("#"))
    rows.sort(key=lambda row: int(row.split("|",1)[0]))
    claimed = set()
    for row in rows:
        chapter, addresses, category, title, hint, *verdicts = row.split("|")
        key = addresses.split(",")[0]
        anchors = [locate(a) for a in addresses.split(",")]
        kind = {"场景": "scene", "选择": "choice", "结局": "ending"}[category]
        for a in anchors:
            events = stories[a["sid"]]
            assert events[a["pos"]]["Code"] in ((101,204) if kind == "choice" else (100,)), row
            physical = (a["sid"], a["pos"])
            assert physical not in claimed, row
            claimed.add(physical)
        nodes.append(dict(id=key, **anchors[0], anchors=anchors,
                          chapter=int(chapter), order=len(nodes) + 1,
                          name=title, kind=kind, collect={"scene":"branch", "choice":None, "ending":"ending"}[kind], hint=hint))
        if verdicts:
            assert len(verdicts) == 1 and kind == "ending", row
            nodes[-1]["verdicts"] = verdicts[0].split(",")
    return nodes


def compile_story(events, anchors):
    """Compile native control events and anchor stops. All other opcodes are presentation."""
    program = {pos: ["show"] for pos in anchors}
    choices = []
    tests = []
    loops = []
    for pos, e in enumerate(events):
        code, args = e["Code"], e["Argv"]
        assert pos == e["tpos"]
        if code in (101,204):
            choices.append((pos, []))
        elif code in (108,212):
            choices[-1][1].append(pos)
        elif code in (102,205):
            prompt, labels = choices.pop()
            captions = ([events[p]["Argv"]["1"] for p in labels] if code == 205
                        else list(events[prompt]["Argv"].values()))
            assert len(captions) == len(labels)
            program[prompt] = ["choose", [p + 1 for p in labels], captions]
            for label in labels:
                program[label] = ["goto", pos + 1]
        elif code == 202:
            loops.append((pos, []))
        elif code == 209:
            assert args["0"] == "1"
            loops[-1][1].append(pos)
        elif code == 203:
            start, breaks = loops.pop()
            program[pos] = ["goto", start + 1]
            for b in breaks:
                program[b] = ["goto", pos + 1]
        elif code == 200:
            tests.append([pos, None])
        elif code == 211:
            tests[-1][1] = pos
        elif code == 201:
            start, otherwise = tests.pop()
            a = events[start]["Argv"]
            assert a["2"] in ("0", "1")
            variable_rhs = a["2"] == "1"
            program[start] = ["if", int(a["0"]) + 1, ["==",">=","<=",">","<","!="][int(a["1"])],
                              int(a["3"]) + int(variable_rhs), (otherwise if otherwise is not None else pos) + 1,
                              a["5"].removeprefix("数值："), variable_rhs]
            if otherwise is not None:
                program[otherwise] = ["goto", pos + 1]
        elif code == 207:
            assert args["1"] in ("0","1","2") and args["2"] in ("0","1")
            variable_rhs = args["2"] == "1"
            program[pos] = [["set","add","sub"][int(args["1"])], int(args["0"]) + 1,
                            int(args["3"]) + int(variable_rhs), variable_rhs]
        elif code == 206 or (code == 251 and int(args["0"]) not in VISUAL_HELPERS):
            # These two called stories either end the game or jump out; neither returns.
            if code == 251:
                assert int(args["0"]) in (10,65)
            program[pos] = ["story", int(args["0"])]
        elif code == 208:
            program[pos] = ["end"]
        else:
            assert code in {100,107,109,210,251,301,302,303,400,401,402,501,502,504,505,506,508}, (pos,code)
    assert not choices and not loops and not tests
    return program


def main():
    raw = json.loads(SOURCE.read_text(encoding="utf-8"))["stories"]
    stories = {int(sid): list(story["_events"].values()) for sid,story in raw.items() if int(sid) not in VISUAL_HELPERS}
    nodes = build_nodes(stories)
    for node in nodes:
        if node["kind"] != "ending":
            continue
        if node["id"] == "62:364":
            node["verifyRoute"] = True  # The same shot can instead open the playable memory sequence.
        if "verdicts" in node:
            visible = []
            for address in node["verdicts"]:
                a = locate(address)
                sid, pos = a["sid"], a["pos"]
                events = stories[sid]
                if events[pos]["Code"] == 208:
                    pos = next(i for i in range(pos-1,-1,-1)
                               if events[i]["Code"] == 100 and events[i]["Argv"].get("2","").strip())
                assert events[pos]["Code"] == 100 and events[pos]["Argv"].get("2","").strip(), address
                visible.append(f"{sid}:{pos}")
            node["verdicts"] = list(dict.fromkeys(visible))
            continue
        node["verdicts"] = []
        for anchor in node["anchors"]:
            sid = anchor["sid"]
            last_line = None
            for pos, event in enumerate(stories[sid][anchor["pos"]:], anchor["pos"]):
                if event["Code"] == 100:
                    last_line = f"{sid}:{pos}"
                    if "剧终" in event["Argv"].get("2", ""):
                        node["verdicts"].append(last_line)
                        break
                if event["Code"] == 208:
                    assert last_line, (sid,pos)
                    node["verdicts"].append(last_line)
                    break
            else:
                raise ValueError(f"No ending for {node['id']}")
    programs = {}
    for sid, events in stories.items():
        anchors = {a["pos"] for n in nodes for a in n["anchors"] if a["sid"] == sid}
        anchors.update(int(a.split(":")[1]) for n in nodes for a in n.get("verdicts",[])
                       if int(a.split(":")[0]) == sid)
        programs[sid] = compile_story(events, anchors)
    edges = build_edges(nodes, programs)
    # Generated file is shipped alongside the game; it requires no runtime HTTP fetch.
    def dump(x):
        return json.dumps(x, ensure_ascii=False, separators=(",", ":"))
    chunks = ["// Generated by task_plan/flow_catalog.py from public/data/game.json.\n",
              "globalThis.FlowCatalog = {\n  nodes: [\n    ", ",\n    ".join(map(dump, nodes)),
              "\n  ],\n  edges: [\n    ", ",\n    ".join(map(dump, edges)), "\n  ],\n  program: {\n    ",
              ",\n    ".join(f'"{sid}":{dump(dict(sorted(program.items())))}' for sid, program in programs.items()),
              "\n  }\n};\n"]
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text("".join(chunks), encoding="utf-8")
    print(f"{len(nodes)} map nodes, {len(edges)} connections, {sum(map(len, programs.values()))} script positions")


if __name__ == "__main__":
    main()
