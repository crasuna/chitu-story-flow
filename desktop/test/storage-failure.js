// Four launches share one isolated profile. The host accepts and verifies both native close warnings.
const check = (value, message) => { if (!value) throw Error(message); };
const step = localStorage.getItem("qa-save-step");
const store = FlowState;
async function until(test, message) {
  const end = Date.now() + 20000;
  while (!test()) {
    check(Date.now() < end, message);
    await new Promise(resolve => setTimeout(resolve, 25));
  }
}
await store.ready;
await until(() => Main.LOADCOMPLETE && UIManager._instance?.parent && document.querySelector("#flow-open"), "等待游戏启动");
const opening = () => GloableData.getInstance().currentLine?.storyId === 1 &&
  GloableData.getInstance().currentLine?.pos === 3 && UIManager.getInstance().currentTalkUI?.visible;
if (!step) {
  check(!store.error && !store.data.resume && !store.points.size, "全新存档应可写入");
  check(FlowEngine.restart(), "启动原版游戏");
  await until(opening, "到达归沪航船");
  await store.flush();
  check(store.data.resume.node === "1:3" && store.points.has(store.data.resume.key), "事务成功后公布检查点");
  localStorage.setItem("qa-good-progress", JSON.stringify(store.data));
  localStorage.setItem("qa-save-step", "read");
  return {phase:"正常保存", node:store.data.resume.node};
}
if (step === "read") {
  check(store.error.includes("无法读取") && !document.querySelector("#flow-notice").hidden, "读取中断须提示重新打开");
  await FlowUI.open();
  await mapTest.full();
  check(store.data.view === "full", "操作真实地图视图");
  check(await store.flush().then(() => false, () => true) && window.qaProfileWrites === 0, "读取异常后禁止写入并拒绝关窗确认");
  check(document.querySelector("#flow-notice").textContent.includes("重新打开"), "保留存档错误提示");
  localStorage.setItem("qa-save-step", "write");
  return {phase:"读取中断", attemptedWrites:window.qaProfileWrites, expectCloseWarning:true};
}
const good = JSON.parse(localStorage.getItem("qa-good-progress"));
check(JSON.stringify(store.data) === JSON.stringify(good), "重开后上一次成功保存的全部进度应相同");
const last = store.data.resume, snap = await store.snapshot(last.key);
check(snap?.Logic.StoryId === 1 && snap.Logic.Pos === 3 && store.points.has(last.key), "上一个检查点和快照完整");
if (step === "write") {
  const transaction = IDBDatabase.prototype.transaction;
  let count = 0;
  IDBDatabase.prototype.transaction = function (stores, mode) {
    const tx = transaction.apply(this, arguments);
    if (this.name === "chitu-desktop-story-flow" && mode === "readwrite") {
      count++;
      queueMicrotask(() => tx.abort());
    }
    return tx;
  };
  const next = store.point(2, 26, {}, "2:26", false);
  store.data.seen[next.node] = true;
  store.write(next, snap, next);
  store.write();
  check(store.data.resume.key === last.key && !store.points.has(next.key), "提交前不公布检查点");
  check(await store.flush().then(() => false, () => true), "关窗检查应报告写入中断");
  check(count === 1 && store.data.resume.key === last.key && !store.points.has(next.key) &&
    !await store.snapshot(next.key), "失败的写入不能替换续玩点，后续元数据不能覆盖好档");
  localStorage.setItem("qa-save-step", "resume");
  return {phase:"写入中断", attemptedWrites:count, expectCloseWarning:true};
}
check(step === "resume" && await FlowApp.continueGame(), "实际恢复最后一个成功的检查点");
await until(opening, "故障后续玩归沪航船");
return {phase:"故障后续玩", node:last.node};
