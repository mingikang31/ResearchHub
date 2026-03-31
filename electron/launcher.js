// Electron's built-in 'electron' module gets shadowed by node_modules/electron
// (which only exports the binary path). Patch _resolveFilename so the built-in wins.
const Module = require("module");
const orig = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === "electron") return request;
  return orig.call(this, request, parent, isMain, options);
};

require("../dist-electron/main.js");
