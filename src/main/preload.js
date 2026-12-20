"use strict";

const { contextBridge, ipcRenderer } = require("electron");

const EVENTS = [
  "qr:event",
  "alert:new",
  "accounts:changed",
  "campaigns:changed",
  "campaign:progress",
  "messages:new",
  "update:status",
  "test:progress",
  "import:progress",
];

const invoke = (channel, payload) => ipcRenderer.invoke(channel, payload);

contextBridge.exposeInMainWorld("api", {
  stats: () => invoke("app:stats"),
  appInfo: () => invoke("app:info"),

  accounts: {
    list: () => invoke("accounts:list"),
    loginQR: () => invoke("accounts:loginQR"),
    logout: (id) => invoke("accounts:logout", { id }),
    reconnect: (id) => invoke("accounts:reconnect", { id }),
    remove: (id) => invoke("accounts:remove", { id }),
    update: (id, patch) => invoke("accounts:update", { id, patch }),
  },

  campaigns: {
    list: () => invoke("campaigns:list"),
    get: (id) => invoke("campaigns:get", { id }),
    create: (name) => invoke("campaigns:create", { name }),
    update: (id, patch) => invoke("campaigns:update", { id, patch }),
    setStatus: (id, status) => invoke("campaigns:setStatus", { id, status }),
    setAccounts: (id, accountIds) => invoke("campaigns:setAccounts", { id, accountIds }),
    remove: (id) => invoke("campaigns:delete", { id }),
    targets: (opts) => invoke("campaigns:targets", opts),
    addTargets: (id, rows) => invoke("campaigns:addTargets", { id, rows }),
    removeTarget: (targetId) => invoke("campaigns:removeTarget", { targetId }),
    retryTarget: (targetId) => invoke("campaigns:retryTarget", { targetId }),
  },

  queue: { list: (opts) => invoke("queue:list", opts || {}) },

  messages: {
    threads: (opts) => invoke("messages:threads", opts || {}),
    list: (accountId, threadId) => invoke("messages:list", { accountId, threadId }),
    markRead: (accountId, threadId) => invoke("messages:markRead", { accountId, threadId }),
    send: (accountId, threadId, text, media) =>
      invoke("messages:send", { accountId, threadId, text, media }),
    sendScript: (accountId, threadId, campaignId, kind) =>
      invoke("messages:sendScript", { accountId, threadId, campaignId, kind }),
  },

  alerts: {
    list: (limit) => invoke("alerts:list", { limit }),
    markAllRead: () => invoke("alerts:markAllRead"),
    clear: () => invoke("alerts:clear"),
  },

  logs: { list: (limit) => invoke("logs:list", { limit }) },

  importExcel: () => invoke("import:excel"),
  importPaste: (text) => invoke("import:paste", { text }),
  pickMedia: () => invoke("dialog:pickMedia"),
  openPath: (target) => invoke("shell:openPath", { target }),

  testRun: (opts) => invoke("test:run", opts),

  update: {
    status: () => invoke("update:status"),
    check: () => invoke("update:check"),
    download: () => invoke("update:download"),
    install: () => invoke("update:install"),
  },

  settings: {
    get: (key) => invoke("settings:get", { key }),
    set: (key, value) => invoke("settings:set", { key, value }),
  },

  on(channel, handler) {
    if (!EVENTS.includes(channel)) return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
