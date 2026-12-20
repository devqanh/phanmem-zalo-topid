"use strict";

const db = require("./db");

let broadcast = () => {};

function setBroadcast(fn) {
  broadcast = fn;
}

function write(level, scope, message) {
  const text = typeof message === "string" ? message : String(message);
  try {
    db.insert("logs", {
      level,
      scope,
      message: text.slice(0, 2000),
      created_at: Date.now(),
    });
  } catch (_) {
    /* ghi log that bai khong duoc lam sap ung dung */
  }
  try {
    // eslint-disable-next-line no-console
    console.log(`[${level}] ${scope}: ${text}`);
  } catch (_) {
    /* stdout co the da dong khi chay dong goi, khong de no lam sap ung dung */
  }
}

const logger = {
  setBroadcast,
  info: (scope, msg) => write("info", scope, msg),
  warn: (scope, msg) => write("warn", scope, msg),
  error: (scope, msg) => write("error", scope, msg),
};

function alert(level, title, detail, extra = {}) {
  const id = db.insert("alerts", {
    level,
    title,
    detail: detail ? String(detail).slice(0, 1000) : "",
    account_id: extra.accountId || null,
    campaign_id: extra.campaignId || null,
    target_id: extra.targetId || null,
    read_at: null,
    created_at: Date.now(),
  });
  write(level === "error" ? "error" : "warn", "alert", `${title} - ${detail || ""}`);
  broadcast("alert:new", { id, level, title, detail });
  return id;
}

module.exports = { logger, alert, setBroadcast };
