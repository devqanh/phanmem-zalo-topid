/* Do cac tac vu chay nen: vong lap lap lich, phan bo, xu ly tin nhan den. */
const path=require("path"), fs=require("fs"), os=require("os");
const {app}=require("electron");
const OUT = process.env.AUDIT_OUT || null;
const LOG = OUT ? path.join(OUT, "engine.log") : null;
if (LOG) fs.writeFileSync(LOG, "");
const say = (...a) => {
  const line = a.join(" ");
  console.log(line);
  if (LOG) fs.appendFileSync(LOG, line + String.fromCharCode(10));
};
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"zk-eng-"));
app.setPath("userData",tmp);

const db=require("../src/main/db");
const {setBroadcast}=require("../src/main/logger");
const zalo=require("../src/main/zalo/client");
const scheduler=require("../src/main/engine/scheduler");
const {seed}=require("./seed.cjs");

process.on("unhandledRejection",e=>{say("LOI: "+((e&&e.stack)||e)); app.exit(2);});

app.whenReady().then(async()=>{
  db.init(app.getPath("userData"));
  setBroadcast(()=>{}); zalo.setBroadcast(()=>{}); scheduler.setBroadcast(()=>{});
  const info=seed({});
  say("Du lieu:", JSON.stringify(info.counts));
  say("");

  const time=async(label,fn,warn)=>{
    await fn();
    const runs=[];
    for(let i=0;i<5;i++){ const t=Date.now(); await fn(); runs.push(Date.now()-t); }
    runs.sort((a,b)=>a-b);
    const med=runs[2], max=runs[4];
    const flag=med>(warn||100)?"  <<< CHAM":"";
    say(`  ${label.padEnd(46)} trung vi ${String(med).padStart(5)}ms  cao nhat ${String(max).padStart(5)}ms${flag}`);
    return med;
  };

  say("=== TAC VU CHAY NEN DUOI TAI 10.220 MUC TIEU ===");
  const slow=[];

  // 1) Vong lap chinh khi chien dich dang chay (khong co nick that nen khong goi mang)
  if(await time("scheduler.tick() moi 10 giay", ()=>scheduler.tick())>100) slow.push("tick");

  // 2) Phan bo khi khong con gi de phan bo (truong hop chay moi tick)
  if(await time("assignTargets() khi da phan bo het", async()=>scheduler.assignTargets(info.campaigns[0]))>100) slow.push("assign-noop");

  // 3) Phan bo 5000 muc tieu moi
  const cid=info.campaigns[1];
  db.run("BEGIN");
  const now=Date.now();
  for(let i=0;i<5000;i++) db.run("INSERT OR IGNORE INTO targets (campaign_id,phone,name,state,attempts,next_attempt_at,created_at,updated_at) VALUES (:c,:p,:n,'pending',0,0,:t,:t)",{':c':cid,':p':'0988'+String(1000000+i),':n':'moi '+i,':t':now});
  db.run("COMMIT");
  const a=Date.now(); scheduler.assignTargets(cid);
  say(`  ${"assignTargets() cho 5000 muc tieu moi".padEnd(46)} ${String(Date.now()-a).padStart(5)}ms`);
  if(Date.now()-a>1500) slow.push("assign-5000");

  // 4) Danh dau da ket ban (tra cuu theo uid)
  const t4=db.get("SELECT account_id, uid FROM targets WHERE state='invited' AND uid IS NOT NULL LIMIT 1");
  if(await time("markAccepted() tra cuu theo uid", async()=>{
    scheduler.markAccepted(t4.account_id, t4.uid);
    db.run("UPDATE targets SET state='invited' WHERE uid=:u AND account_id=:a",{':u':t4.uid,':a':t4.account_id});
  },60)>60) slow.push("markAccepted");

  // 5) Luu tin nhan den (chay moi khi khach nhan tin)
  const t5=db.get("SELECT account_id, uid FROM targets WHERE uid IS NOT NULL LIMIT 1");
  if(await time("saveIncomingMessage() moi tin khach gui", async()=>{
    zalo.saveIncomingMessage(t5.account_id, t5.uid, "Khach", "Cho minh hoi hoc phi bao nhieu", String(Math.random()));
  },60)>60) slow.push("saveIncoming");

  say("");
  say(slow.length?("KET LUAN: cham o "+slow.join(", ")):"KET LUAN: tat ca tac vu nen deu nhanh.");
  try{db.close();}catch(_){}
  try{fs.rmSync(tmp,{recursive:true,force:true});}catch(_){}
  app.exit(slow.length?1:0);
});
