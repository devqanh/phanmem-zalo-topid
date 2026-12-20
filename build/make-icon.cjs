/* Ve icon.svg mot lan o 512px roi thu nho thanh cac kich thuoc chuan,
   sau do dong goi thanh icon.ico. Chay bang: npm run icon */
const path = require("path");
const fs = require("fs");
const os = require("os");
const { app, BrowserWindow } = require("electron");

const SIZES = [16, 24, 32, 48, 64, 128, 256];
const DIR = __dirname;
const BASE = 512;

/** Gop nhieu PNG thanh mot tep .ico (Windows Vista tro len doc duoc PNG trong ico). */
function buildIco(pngs) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(pngs.length, 4);

  const entries = Buffer.alloc(16 * pngs.length);
  let offset = 6 + 16 * pngs.length;
  pngs.forEach((p, i) => {
    const b = i * 16;
    entries.writeUInt8(p.size >= 256 ? 0 : p.size, b + 0);
    entries.writeUInt8(p.size >= 256 ? 0 : p.size, b + 1);
    entries.writeUInt8(0, b + 2);
    entries.writeUInt8(0, b + 3);
    entries.writeUInt16LE(1, b + 4);
    entries.writeUInt16LE(32, b + 6);
    entries.writeUInt32LE(p.data.length, b + 8);
    entries.writeUInt32LE(offset, b + 12);
    offset += p.data.length;
  });

  return Buffer.concat([header, entries, ...pngs.map((p) => p.data)]);
}

app.disableHardwareAcceleration();

app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(DIR, "icon.svg"), "utf8");
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "zk-icon-"));
  const page = path.join(tmp, "icon.html");
  fs.writeFileSync(
    page,
    `<!DOCTYPE html><html style="margin:0;padding:0;overflow:hidden;background:transparent">
     <head><meta charset="utf-8"><style>
       html,body{margin:0;padding:0;overflow:hidden;background:transparent;width:${BASE}px;height:${BASE}px}
       svg{display:block}
       ::-webkit-scrollbar{width:0;height:0;display:none}
     </style></head>
     <body>${svg.replace('width="256" height="256"', `width="${BASE}" height="${BASE}"`)}</body></html>`
  );

  const win = new BrowserWindow({
    width: BASE,
    height: BASE,
    show: false,
    frame: false,
    transparent: true,
    useContentSize: true,
    webPreferences: { offscreen: true },
  });
  await win.loadFile(page);
  await new Promise((r) => setTimeout(r, 600));

  const full = await win.webContents.capturePage();
  if (full.isEmpty()) throw new Error("Khong chup duoc anh icon");

  const pngs = SIZES.map((size) => ({
    size,
    data: full.resize({ width: size, height: size, quality: "best" }).toPNG(),
  }));

  fs.writeFileSync(path.join(DIR, "icon.ico"), buildIco(pngs));
  fs.writeFileSync(path.join(DIR, "icon.png"), pngs[pngs.length - 1].data);

  console.log("Da tao icon.ico, cac kich thuoc:", SIZES.join(", "));
  console.log("icon.ico:", fs.statSync(path.join(DIR, "icon.ico")).size, "byte");
  console.log("icon.png 256:", pngs[pngs.length - 1].data.length, "byte");

  win.destroy();
  fs.rmSync(tmp, { recursive: true, force: true });
  app.exit(0);
});
