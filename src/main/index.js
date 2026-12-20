"use strict";

const path = require("path");
const fs = require("fs");
const { app, BrowserWindow, shell } = require("electron");

const db = require("./db");
const { logger, setBroadcast } = require("./logger");
const zalo = require("./zalo/client");
const scheduler = require("./engine/scheduler");
const ipc = require("./ipc");
const updater = require("./updater");
const testRun = require("./engine/test-run");

let mainWindow = null;

function broadcast(channel, payload) {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload);
  }
}

/** Duong dan icon khi chay tu ma nguon. Ban dong goi lay icon tu chinh tep exe. */
function devIcon() {
  const p = path.join(__dirname, "..", "..", "build", "icon.ico");
  return fs.existsSync(p) ? p : undefined;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1100,
    minHeight: 700,
    backgroundColor: "#f4f6fb",
    title: "Zalo Kết Bạn",
    icon: devIcon(),
    show: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.setMenuBarVisibility(false);
  mainWindow.loadFile(path.join(__dirname, "..", "renderer", "index.html"));
  mainWindow.once("ready-to-show", () => mainWindow.show());

  if (process.argv.includes("--dev")) mainWindow.webContents.openDevTools({ mode: "detach" });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
}

// Windows chi gan dung icon va cho ghim len thanh tac vu khi ung dung khai bao
// App User Model ID, neu khong no coi day la mot tien trinh Electron chung chung.
app.setAppUserModelId("vn.ctdo.zaloketban");

app.whenReady().then(async () => {
  db.init(app.getPath("userData"));
  setBroadcast(broadcast);
  zalo.setBroadcast(broadcast);
  scheduler.setBroadcast(broadcast);
  zalo.setFriendAcceptedHandler((accountId, uid) => scheduler.markAccepted(accountId, uid));
  zalo.setIncomingHandler((accountId, uid) => scheduler.handleIncomingFromPeer(accountId, uid));

  updater.setBroadcast(broadcast);
  testRun.setBroadcast(broadcast);
  updater.wire();

  ipc.register();
  createWindow();
  updater.startAutoCheck();

  logger.info("app", "Ung dung khoi dong.");

  // Khoi phuc phien dang nhap roi moi bat bo lap lich.
  zalo
    .restoreAll()
    .catch((err) => logger.error("app", `Khoi phuc phien that bai: ${err.message}`))
    .finally(() => scheduler.start());

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("before-quit", () => {
  scheduler.stop();
  zalo.stopAll();
  db.close();
});

process.on("uncaughtException", (err) => {
  logger.error("app", `Loi khong bat duoc: ${err.stack || err.message}`);
});
