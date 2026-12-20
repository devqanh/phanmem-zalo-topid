/* Kiem tra tin nhan den va vong lap lap lich chay xen giua lúc dang import. */
const path=require("path"), fs=require("fs"), os=require("os");
const {app,BrowserWindow}=require("electron");
const OUT = process.env.AUDIT_OUT || null;
const LOG = OUT ? path.join(OUT, "concurrency.log") : null;
if (LOG) fs.writeFileSync(LOG, "");
const say = (...a) => {
  const line = a.join(" ");
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, line + String.fromCharCode(10));
};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"zk-con-"));
app.setPath("userData",tmp);

const db=require("../src/main/db");
const {setBroadcast}=require("../src/main/logger");
const zalo=require("../src/main/zalo/client");
const scheduler=require("../src/main/engine/scheduler");
const testRun=require("../src/main/engine/test-run");
const updater=require("../src/main/updater");
const ipc=require("../src/main/ipc");
const {seed}=require("./seed.cjs");

const errors=[];
process.on("unhandledRejection",e=>errors.push("rejection: "+((e&&e.message)||e)));
process.on("uncaughtException",e=>errors.push("exception: "+((e&&e.message)||e)));

// Huy cua so cuoi cung lam Electron tu thoat voi ma 0 truoc khi kip dat ma
// loi. Giu ung dung song de cac buoc don dep va app.exit() chay den noi.
app.on("window-all-closed", () => {});

app.whenReady().then(async()=>{
  db.init(app.getPath("userData"));
  const bc=(ch,p)=>{for(const w of BrowserWindow.getAllWindows()) if(!w.isDestroyed()) w.webContents.send(ch,p);};
  setBroadcast(bc); zalo.setBroadcast(bc); scheduler.setBroadcast(bc); testRun.setBroadcast(bc); updater.setBroadcast(bc);
  updater.wire(); ipc.register();
  const info=seed({campaigns:1,targetsPerCampaign:200,threads:20,alerts:20,logs:50});
  const cid=info.campaigns[0], aid=info.accounts[0];

  const win=new BrowserWindow({show:false,width:1200,height:800,
    webPreferences:{preload:path.join(__dirname,"..","src","main","preload.js"),contextIsolation:true,nodeIntegration:false,sandbox:false}});
  await win.loadFile(path.join(__dirname,"..","src","renderer","index.html"));
  await new Promise(r=>setTimeout(r,1000));

  // 3000 so moi de import mat du lau cho cac viec khac chay xen
  const rows=[];
  for(let i=0;i<3000;i++) rows.push({phone:"0977"+String(1000000+i), name:"Khach xen "+i, note:""});

  let incoming=0, ticks=0, assigns=0;
  const timer=setInterval(()=>{
    try{
      zalo.saveIncomingMessage(aid, "777"+incoming, "Khach "+incoming, "Tin nhan den giua luc import "+incoming, "m"+incoming);
      incoming++;
    }catch(e){ errors.push("saveIncomingMessage: "+e.message); }
    try{ scheduler.assignTargets(cid); assigns++; }catch(e){ errors.push("assignTargets: "+e.message); }
    scheduler.tick().then(()=>ticks++).catch(e=>errors.push("tick: "+e.message));
  }, 12);

  const t0=Date.now();
  const res=await win.webContents.executeJavaScript(`(async()=>{
    const rows=${JSON.stringify(rows)};
    const r=await window.api.campaigns.addTargets(${cid}, rows);
    return JSON.stringify(r);
  })()`);
  const ms=Date.now()-t0;
  clearInterval(timer);
  await new Promise(r=>setTimeout(r,500));

  const parsed=JSON.parse(res);
  say("=== IMPORT 3000 SO TRONG KHI CO VIEC KHAC CHAY XEN ===");
  say("  Import:", JSON.stringify(parsed.data||parsed), "|", ms+"ms");
  say("  Tin nhan den xu ly xen :", incoming);
  say("  Lan phan bo chay xen   :", assigns);
  say("  Lan tick chay xen      :", ticks);
  say("");
  say("  Muc tieu trong CSDL    :", Number(db.get("SELECT COUNT(*) c FROM targets WHERE campaign_id=:c",{':c':cid}).c));
  say("  Tin nhan trong CSDL    :", Number(db.get("SELECT COUNT(*) c FROM messages WHERE kind='incoming'").c));
  say("  Hoi thoai trong CSDL   :", Number(db.get("SELECT COUNT(*) c FROM threads").c));
  say("  Muc tieu chua phan bo  :", Number(db.get("SELECT COUNT(*) c FROM targets WHERE account_id IS NULL").c));
  say("");
  const ok = parsed.ok !== false && errors.length===0 && incoming>0;
  if(errors.length){ say("LOI PHAT SINH:"); for(const e of [...new Set(errors)]) say("   - "+e); }
  else say("Khong co loi nao phat sinh.");
  say("");
  say(ok ? "KET LUAN: chay xen an toan." : "KET LUAN: CO VAN DE.");

  win.destroy();
  setTimeout(()=>{ try{db.close();}catch(_){}; try{fs.rmSync(tmp,{recursive:true,force:true});}catch(_){}; app.exit(ok?0:1); },300);
});
