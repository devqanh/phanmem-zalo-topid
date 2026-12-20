"use strict";

const { app } = require("electron");
const { autoUpdater } = require("electron-updater");

const { logger } = require("./logger");
const pkg = require("../../package.json");

/**
 * Trang thai cap nhat duoc chia se voi giao dien.
 * stage: idle | checking | available | downloading | ready | none | error | unsupported
 */
const state = {
  stage: "idle",
  currentVersion: pkg.version,
  newVersion: null,
  percent: 0,
  notes: null,
  error: null,
  checkedAt: null,
};

let broadcast = () => {};

function setBroadcast(fn) {
  broadcast = fn;
}

function emit(patch) {
  Object.assign(state, patch);
  broadcast("update:status", { ...state });
}

function getState() {
  return { ...state };
}

/**
 * electron-updater nem ra nguyen khoi HTTP header dai hang nghin ky tu.
 * Doi thanh mot cau nguoi dung doc duoc, giu lai dong dau de con doi chieu.
 */
function friendlyError(err) {
  const raw = String((err && err.message) || err || "");
  const first = raw.split("\n")[0].trim();

  if (/cannot find latest\.yml|latest\.yml.*404/i.test(raw)) {
    return "Bản phát hành mới nhất trên GitHub chưa có đủ tệp cập nhật. Hãy thử lại sau ít phút, hoặc tải bản mới thủ công từ trang phát hành.";
  }
  if (/ENOTFOUND|ECONNREFUSED|ETIMEDOUT|net::|getaddrinfo|socket hang up/i.test(raw)) {
    return "Không kết nối được tới GitHub để kiểm tra bản mới. Hãy kiểm tra mạng rồi thử lại.";
  }
  if (/404/.test(first)) {
    return "Chưa tìm thấy bản phát hành nào trên GitHub.";
  }
  return first.length > 220 ? first.slice(0, 220) + "…" : first || "Lỗi không xác định.";
}

function wire() {
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = {
    info: (m) => logger.info("update", String(m)),
    warn: (m) => logger.warn("update", String(m)),
    error: (m) => logger.error("update", String(m)),
    debug: () => {},
  };

  autoUpdater.on("checking-for-update", () => emit({ stage: "checking", error: null }));

  autoUpdater.on("update-available", (info) => {
    emit({
      stage: "available",
      newVersion: info.version,
      notes: typeof info.releaseNotes === "string" ? info.releaseNotes : null,
      checkedAt: Date.now(),
      error: null,
    });
    logger.info("update", `Co ban moi ${info.version}`);
  });

  autoUpdater.on("update-not-available", () => {
    emit({ stage: "none", newVersion: null, checkedAt: Date.now(), error: null });
  });

  autoUpdater.on("download-progress", (p) => {
    emit({ stage: "downloading", percent: Math.round(p.percent || 0) });
  });

  autoUpdater.on("update-downloaded", (info) => {
    emit({ stage: "ready", newVersion: info.version, percent: 100, error: null });
    logger.info("update", `Da tai xong ban ${info.version}, san sang cai dat`);
  });

  autoUpdater.on("error", (err) => {
    emit({ stage: "error", error: friendlyError(err) });
    logger.error("update", `Loi kiem tra cap nhat: ${String((err && err.message) || err).split("\n")[0]}`);
  });
}

/** Kiem tra ban moi. silent = true thi khong bao loi ra man hinh. */
async function check(silent) {
  if (!app.isPackaged) {
    emit({ stage: "unsupported", error: "Chỉ kiểm tra được cập nhật ở bản đã cài đặt." });
    return getState();
  }
  try {
    await autoUpdater.checkForUpdates();
  } catch (err) {
    emit({ stage: "error", error: friendlyError(err) });
    if (!silent) logger.error("update", friendlyError(err));
  }
  return getState();
}

async function download() {
  if (state.stage !== "available") return getState();
  emit({ stage: "downloading", percent: 0 });
  try {
    await autoUpdater.downloadUpdate();
  } catch (err) {
    emit({ stage: "error", error: friendlyError(err) });
  }
  return getState();
}

function install() {
  if (state.stage !== "ready") return false;
  setImmediate(() => autoUpdater.quitAndInstall(false, true));
  return true;
}

/** Kiem tra luc khoi dong roi lap lai moi 6 gio. */
function startAutoCheck() {
  if (!app.isPackaged) {
    emit({ stage: "unsupported" });
    return;
  }
  setTimeout(() => check(true), 8000);
  setInterval(() => check(true), 6 * 60 * 60 * 1000);
}

module.exports = { wire, check, download, install, getState, setBroadcast, startAutoCheck };
