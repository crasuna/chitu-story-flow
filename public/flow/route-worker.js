/* All imports resolve beside this file on the desktop player's local virtual host. */
"use strict";
importScripts("catalog.js", "openings.js", "routes.js");

self.onmessage = ({data}) => {
  const {id, method, args} = data;
  try {
    let result;
    if (method === "closest") {
      const best = FlowRoutes.closest(...args);
      result = best ? {record: {key: best.record.key}, route: best.route} : null;
    } else if (method === "plan" || method === "afterChoice" || method === "knownRoute") {
      result = FlowRoutes[method](...args);
    } else {
      throw new Error("Unknown route operation: " + method);
    }
    self.postMessage({id, result});
  } catch (error) {
    self.postMessage({id, error: String(error.message || error)});
  }
};
