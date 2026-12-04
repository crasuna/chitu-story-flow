/* Bridge for the original player. This file is loaded only by the desktop flowchart. */
(() => {
  "use strict";
  const game = () => GloableData.getInstance();
  const inputCodes = new Set([101, 1010, 1011, 204]);
  let input = null;
  let beforeInput = null;
  let mapPause = null;
  let speedTimer = 0;
  let savedQuick = false;
  let routeGeneration = 0;
  let internalRestore = false;
  let internalRestart = false;
  let pendingTalk = null;
  const notify = (method, ...args) => window.FlowApp?.[method]?.(...args);
  const ready = () => !!(Main.LOADCOMPLETE && UIManager._instance?.parent && game().iMain);

  // This desktop edition keeps cross-run variables in the original local profile.
  const readExtendedVars = org_data.DGameVariables.prototype.loadExData;
  org_data.DGameVariables.prototype.loadExData = function () {
    return readExtendedVars.call(this, false);
  };

  function nativeSnapshot() {
    const g = game();
    if (!g.iMain?.story || g.iMain.pos < 0) return null;
    // Native snap returns a save object when its third argument is true. -101 omits the thumbnail.
    const depth = g.allDepth;
    try {
      const save = g.snap(-101, false, true);
      const talk = UIManager.getInstance().currentTalkUI;
      if (talk?.visible && talk.eventData && talk.eventData.data?.Code === 100) {
        // The native save includes pictures but omits the dialogue still visible behind a choice.
        const { mainLine, uiData, data, finish, ...appearance } = talk.eventData;
        save.FlowTalk = { appearance, argv: Array.from(data.Argv) };
      }
      return save;
    } finally {
      g.allDepth = depth;
    }
  }

  const makeEvent = MainEventLine.prototype.makeEvent;
  MainEventLine.prototype.makeEvent = function (explicit) {
    const event = explicit || this.story?.events[this.pos];
    // Native title/menu scripts have their own event lines and no story location.
    const line = game().iMain;
    let active = line;
    while (active && active !== this) active = active.subStory;
    if (!event || !active || this.isCui) return makeEvent.apply(this, arguments);
    const generation = routeGeneration;
    if (pendingTalk) {
      const saved = pendingTalk;
      pendingTalk = null;
      if (inputCodes.has(event.Code)) {
        // Do not let a queued "next line" tick run through the question while its UI loads.
        this.eventRunFinish = false;
        this.isPause = true;
        const ui = UIManager.getInstance();
        const painted = { ...saved.appearance, mainLine: this, data: { Code: 100, Argv: saved.argv },
          finish() {} };
        ui.msgIndex = painted.msgIndex;
        ui.textLifeLineLayer.visible = true;
        const message = ui.currentTalkUI;
        message.loadTextResource(painted);
        const presentChoice = () => {
          if (generation !== routeGeneration || message.eventData !== painted) return;
          if (!message.isTextComplete || !message.isEventDataComplete ||
              (!message.talkText.showingText && saved.argv[2])) {
            requestAnimationFrame(presentChoice);
            return;
          }
          if (message.talkText.showingText) message.talkText.showContinueAllText();
          this.isPause = false;
          this.makeEvent(explicit);
        };
        requestAnimationFrame(presentChoice);
        return;
      }
    }
    beforeInput = null;
    input = null;
    if (inputCodes.has(event.Code)) beforeInput = nativeSnapshot();
    notify("event", this.storyId, this.pos, event.Code);
    // The map can restore another route synchronously in response to an ending.
    if (generation !== routeGeneration) return;
    if (speedTimer) game().quickRun = true;
    return makeEvent.apply(this, arguments);
  };

  for (const method of ["update", "updateEx", "updateEx2", "updatePicChoice"]) {
    const show = textChoice.TextDifUI.prototype[method];
    textChoice.TextDifUI.prototype[method] = function () {
      const result = show.apply(this, arguments);
      const event = this.eventData;
      if (!event || !this.visible || !this.buttons.length) return result;
      const labels = [], captions = [];
      const spots = event.code === 204 ? event.jumList.map(target =>
        event.mainLine.story.events[target - 1].Argv[1]) : null;
      for (const button of this.buttons) {
        const index = button.index;
        labels[index] = spots ? spots[index]
          : String(event.choiceArray?.[index] ?? event.data.Argv[index]);
        // Picture hotspots have internal names but no caption on screen.
        if (button.text) captions[index] = button.text;
      }
      input = event;
      // Some native presentations load their button images asynchronously.
      queueMicrotask(() => {
        if (input === event) notify("input", event.mainLine.storyId, event.mainLine.pos, labels, captions);
      });
      return result;
    };
  }

  for (const EventType of [org_event.TextDifEvent, org_event.TextDifEXEvent,
    org_event.TextDifEX2Event, org_event.ButtonDifEvent]) {
    const finish = EventType.prototype.finish;
    EventType.prototype.finish = function (index) {
      if (this === input && Number.isInteger(index) && index >= 0) {
        notify("choice", this.mainLine.storyId, this.mainLine.pos, index);
      }
      input = null;
      return finish.apply(this, arguments);
    };
  }

  const start = MainEventLine.prototype.jumpStoryCallBack;
  MainEventLine.prototype.jumpStoryCallBack = function (id, callback) {
    if (this === game().iMain && !callback && id === game().gameMainData.System.StartStoryId &&
        !internalRestart) notify("reset");
    return start.apply(this, arguments);
  };

  const loadSave = GloableData.prototype.restore2;
  GloableData.prototype.restore2 = function (serialized, collection) {
    if (!internalRestore && !collection && serialized) {
      const saved = JSON.parse(serialized);
      notify("loaded", saved.Logic, saved.FlowRoute);
    }
    return loadSave.apply(this, arguments);
  };

  const endLine = MainEventLine.prototype.storyEnd;
  MainEventLine.prototype.storyEnd = function (loading) {
    const retired = internalRestore && loading && this === game().iMain;
    const result = endLine.apply(this, arguments);
    // The normal loader reuses iMain. Late clicks or timers from a discarded scene must finish
    // on its retired line rather than advancing the newly restored question.
    if (retired) game().currentLine = game().iMain = new MainEventLine();
    return result;
  };

  const continueNative = view.AutoSaveView.prototype.startLastShow;
  view.AutoSaveView.prototype.startLastShow = async function (...args) {
    if (this.flowContinuing) return;
    this.flowContinuing = true;
    try {
      await window.FlowState?.ready;
      if (window.FlowState?.data.resume && await window.FlowApp?.continueGame()) return;
      return continueNative.apply(this, args);
    } finally {
      this.flowContinuing = false;
    }
  };

  function fastForward(on) {
    if (Boolean(on) === Boolean(speedTimer)) return;
    if (!on) {
      clearInterval(speedTimer);
      speedTimer = 0;
      game().quickRun = savedQuick;
      return;
    }
    savedQuick = game().quickRun;
    game().quickRun = true;
    speedTimer = setInterval(() => {
      if (mapPause || !game().currentLine?.story) return;
      const ui = UIManager.getInstance();
      const line = game().currentLine;
      if (ui.hasViewShow() || line.currentEvent?.Code !== 100) return;
      const talk = ui.currentTalkUI;
      if (talk?.visible && talk.eventData === line.currentShowEvent && !line.eventRunFinish)
        talk.clickUI();
    }, 30);
  }

  function pause() {
    if (mapPause || !UIManager._instance || !Main.LOADCOMPLETE) return;
    const timer = TimeManager.getInstance();
    const lines = [];
    for (let line = game().iMain; line; line = line.subStory) {
      lines.push([line, line.isPause]);
      line.isPause = true;
    }
    mapPause = { lines, timeWasPaused: timer.isPause };
    timer.pauseTime();
    UIManager.getInstance().pauseTween();
  }

  function resume() {
    if (!mapPause) return;
    const pauseState = mapPause;
    mapPause = null;
    UIManager.getInstance().resumeTween();
    if (!pauseState.timeWasPaused) TimeManager.getInstance().resumeTime();
    for (const [line, wasPaused] of pauseState.lines) {
      line.isPause = wasPaused;
      // resume() itself advances non-dialogue events, which would skip an interrupted transition.
      if (!wasPaused && line.story) line.remuseRunKey();
    }
  }

  window.FlowEngine = {
    whenPresented(sid, pos, code, reveal) {
      const generation = routeGeneration;
      const check = () => {
        if (generation !== routeGeneration) return;
        const line = game().currentLine, ui = UIManager.getInstance();
        const panel = code === 100 ? ui.currentTalkUI : ui.textDif;
        if (line?.storyId !== sid || line.pos !== pos ||
            (panel?.visible && panel.eventData === line.currentShowEvent)) reveal();
        else requestAnimationFrame(check);
      };
      requestAnimationFrame(check);
    },
    snapshot: () => beforeInput || nativeSnapshot(),
    vars() {
      const values = {};
      game().dGameSystem?.vars?.data.forEach((n, i) => {
        if (n != null) values[i + 1] = n;
      });
      return values;
    },
    choose(index) {
      const ui = UIManager._instance?.textDif;
      const button = ui?.buttons.find(item => item.index === index);
      if (mapPause || !input || ui?.eventData !== input || !ui?.visible || !button) return false;
      ui.clickBtn({ target: button, oevent: { stopPropagation() {} } });
      return input == null;
    },
    restore(snapshot) {
      if (!snapshot?.Logic || !snapshot?.SystemDefine || !ready()) return false;
      resume();
      ++routeGeneration;
      input = beforeInput = null;
      const ui = UIManager.getInstance();
      ui.closeAllView(false);
      ui.hideAllTextMessage();
      pendingTalk = snapshot.FlowTalk;
      internalRestore = true;
      try {
        return Boolean(game().restore2(JSON.stringify(snapshot)));
      } finally {
        internalRestore = false;
      }
    },
    restart() {
      if (!ready()) return false;
      resume();
      ++routeGeneration;
      input = beforeInput = null;
      internalRestart = true;
      try {
        game().iMain.gameOver(false);
        Main.startStory();
        return true;
      } finally {
        internalRestart = false;
      }
    },
    pause, resume, fastForward
  };
})();
