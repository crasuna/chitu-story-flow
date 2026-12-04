// Installed before the test page initializes its real IndexedDB connection.
if (location.origin === "https://chitu.local" && window === top && localStorage.getItem("qa-save-step") === "read") {
  const transaction = IDBDatabase.prototype.transaction;
  window.qaProfileWrites = 0;
  IDBDatabase.prototype.transaction = function (stores, mode) {
    const tx = transaction.apply(this, arguments);
    if (this.name === "chitu-desktop-story-flow") {
      if (mode === "readwrite") window.qaProfileWrites++;
      else if (Array.from(stores).includes("points")) queueMicrotask(() => tx.abort());
    }
    return tx;
  };
}
