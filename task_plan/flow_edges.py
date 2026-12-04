"""Map adjacency under native guards, including values inherited from earlier chapters."""
from bisect import bisect_left
from collections import defaultdict, deque
from math import inf


ZERO = (0, 0)
OPPOSITE = {"==": "!=", "!=": "==", "<": ">=", ">=": "<", ">": "<=", "<=": ">"}


def write(state, index, bounds):
    if bounds == state[index]:
        return state
    return state[:index] + (bounds,) + state[index + 1:]


def join(left, right):
    if left == right:
        return left
    return tuple(a if a == b else (min(a[0], b[0]), max(a[1], b[1])) for a, b in zip(left, right))


def exclude(bounds, value):
    low, high = bounds
    return (low + (low == value), high - (high == value))


def restrict(left, operator, right):
    """A superset of every integer pair for which this comparison succeeds."""
    lo, hi = left
    low, high = right
    if operator == "==":
        left = right = (max(lo, low), min(hi, high))
    elif operator == "!=":
        if low == high:
            left = exclude(left, low)
        if lo == hi:
            right = exclude(right, lo)
    elif operator in ("<", "<="):
        strict = int(operator == "<")
        left, right = (lo, min(hi, high - strict)), (max(low, lo + strict), high)
    else:
        result = restrict(right, "<" if operator == ">" else "<=", left)
        return result[::-1] if result else None
    if left[0] <= left[1] and right[0] <= right[1]:
        return left, right
    return None


def widen(low, high):
    # Beyond the finite window use a containing half-line, never truncate a value.
    # This terminates even for the replayable native counter that keeps increasing.
    return (-inf if low < -64 else min(low, 64), inf if high > 64 else max(high, -64))


def build_edges(nodes, programs):
    positions = {sid: sorted(ops) for sid, ops in programs.items()}

    def location(sid, pos=0):
        story = positions.get(sid, [])
        index = bisect_left(story, pos)
        return (sid, story[index]) if index < len(story) else None

    exits = {}
    for sid, ops in programs.items():
        for pos, (op, *args) in ops.items():
            if op == "choose":
                targets = [(location(sid, p), (sid, pos, i)) for i, p in enumerate(args[0])]
            elif op == "if":
                targets = [(location(sid, pos + 1), True), (location(sid, args[3]), False)]
            elif op == "story":
                targets = [(location(args[0]), None)]
            elif op == "end":
                targets = []
            else:
                targets = [(location(sid, args[0] if op == "goto" else pos + 1), None)]
            exits[sid, pos] = [(dest, branch) for dest, branch in targets if dest is not None]

    def successors(pc, state, label, labeled):
        sid, pos = pc
        op, *args = programs[sid][pos]
        if op in ("set", "add", "sub"):
            var, value, variable_rhs = args
            low, high = state[value] if variable_rhs else (value, value)
            if op != "set":
                if op == "sub":
                    low, high = -high, -low
                low += state[var][0]
                high += state[var][1]
            state = write(state, var, widen(low, high))
        for dest, branch in exits[pc]:
            result = state
            text = label
            if op == "if":
                var, operator, value, _, _, variable_rhs = args
                rhs = state[value] if variable_rhs else (value, value)
                bounds = restrict(state[var], operator if branch else OPPOSITE[operator], rhs)
                if bounds is None:
                    continue
                result = write(state, var, bounds[0])
                if variable_rhs:
                    result = write(result, value, bounds[1])
                if labeled and pc == (9, 273):
                    text = "友好度不足 8" if branch else "友好度至少 8"
            elif labeled and op == "choose":
                text = branch
            yield dest, result, text

    def walk(starts, stop=None):
        states = {}
        work = deque()
        queued = set()

        def offer(pc, label, state):
            # Preserve the notebook, clock and prerequisites across the long
            # investigation loops. Merging their different values would create
            # ways to discover evidence after the deadline or after destroying it.
            if pc[0] == 32:
                context = (state[30], state[52])
            elif pc[0] in (62, 67):
                context = (state[28], state[30], state[59], state[60], state[61])
            else:
                context = ()
            key = (pc, label, context)
            previous = states.get(key)
            current = join(previous, state) if previous else state
            if previous == current:
                return
            states[key] = current
            if key not in queued:
                work.append(key)
                queued.add(key)

        for pc, state in starts:
            offer(pc, "", state)
        while work:
            pc, label, _ = key = work.popleft()
            queued.remove(key)
            for dest, state, text in successors(pc, states[key], label, stop is not None):
                if stop is None or not stop(dest, text):
                    offer(dest, text, state)
        return states

    # First pass encloses every history that can arrive at each native event. A second
    # pass from each map anchor tracks its own history until the next map anchor.
    # Joining intervals can retain inconclusive edges, but cannot remove a playable one.
    initial = (ZERO,) * 68
    reachable = walk([(location(1), initial)])
    histories = defaultdict(list)
    for (pc, _, _), state in reachable.items():
        histories[pc].append(state)
    markers = {}
    starts_by_node = {}
    for node in nodes:
        starts = [(a["sid"], a["pos"]) for a in node["anchors"]]
        for pc in starts:
            assert pc in histories, ("Unreachable native anchor", pc, node["id"])
        starts_by_node[node["id"]] = starts
        # At the shared gunshot the branches separate only on the later native test.
        if node.get("verifyRoute"):
            starts = [tuple(map(int, address.split(":"))) for address in node["verdicts"]]
        for pc in starts:
            markers[pc] = node["id"]

    labels = defaultdict(set)
    for node in nodes:
        if node.get("verifyRoute"):
            continue
        source = node["id"]

        def stop(pc, text):
            target = markers.get(pc)
            if target and target != source:
                labels[source, target].add(text)
            return target is not None

        walk([(pc, state) for pc in starts_by_node[source] for state in histories[pc]], stop)
    result = []
    for (src, dst), texts in labels.items():
        guide = ""
        if dst == "62:364":
            guide = "调查超时，未触发回溯"
        elif dst == "65:1":
            guide = "调查超时，持白纸触发回溯"
        elif src.startswith("32:") and dst in ("29:5", "33:5"):
            guide = "调查超时，已烧掉记事本" if dst == "29:5" else "调查超时，未烧掉记事本"
        if guide:
            result.append({"from": src, "to": dst, "label": guide})
            continue
        choices = defaultdict(list)
        for token in sorted(t for t in texts if isinstance(t, tuple)):
            sid, pos, index = token
            caption = programs[sid][pos][2][index]
            # Two native copies of the same map question share the same physical outlet.
            prompt = src if (sid, pos) in starts_by_node[src] else f"{sid}:{pos}"
            choices[prompt, index, caption].append(f"{sid}:{pos}:{index}")
        for (_, _, caption), tokens in choices.items():
            result.append({"from": src, "to": dst, "label": caption, "tokens": tokens})
        for condition in sorted(t for t in texts if isinstance(t, str)):
            result.append({"from": src, "to": dst, "label": condition})
    return result
