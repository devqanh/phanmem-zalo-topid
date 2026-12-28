"use strict";

const path = require("path");
const fs = require("fs");
const { Database } = require("node-sqlite3-wasm");

let db = null;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS accounts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT UNIQUE,
  display_name TEXT,
  phone TEXT,
  avatar TEXT,
  credentials TEXT,
  status TEXT DEFAULT 'offline',
  status_detail TEXT,
  daily_quota INTEGER DEFAULT 80,
  sent_today INTEGER DEFAULT 0,
  quota_date TEXT,
  cooldown_until INTEGER DEFAULT 0,
  invite_block_until INTEGER DEFAULT 0,
  next_action_at INTEGER DEFAULT 0,
  error_count INTEGER DEFAULT 0,
  enabled INTEGER DEFAULT 1,
  created_at INTEGER,
  last_active_at INTEGER
);

CREATE TABLE IF NOT EXISTS contacts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  phone TEXT UNIQUE,
  name TEXT,
  note TEXT,
  source TEXT,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS campaigns (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  status TEXT DEFAULT 'draft',
  friend_msg TEXT DEFAULT '',
  followup_msg TEXT DEFAULT '',
  followup_media TEXT DEFAULT '[]',
  direct_msg TEXT DEFAULT '',
  direct_media TEXT DEFAULT '[]',
  wait_days REAL DEFAULT 3,
  recall_days REAL DEFAULT 2,
  accept_delay_min INTEGER DEFAULT 5,
  min_delay INTEGER DEFAULT 30,
  max_delay INTEGER DEFAULT 90,
  daily_quota INTEGER DEFAULT 80,
  work_start INTEGER DEFAULT 8,
  work_end INTEGER DEFAULT 21,
  recall_before_direct INTEGER DEFAULT 1,
  reply_trigger INTEGER DEFAULT 1,
  reply_trigger_kind TEXT DEFAULT 'followup',
  max_attempts INTEGER DEFAULT 3,
  retry_base_min INTEGER DEFAULT 10,
  created_at INTEGER,
  updated_at INTEGER
);

CREATE TABLE IF NOT EXISTS campaign_accounts (
  campaign_id INTEGER NOT NULL,
  account_id INTEGER NOT NULL,
  PRIMARY KEY (campaign_id, account_id)
);

CREATE TABLE IF NOT EXISTS targets (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  campaign_id INTEGER NOT NULL,
  phone TEXT NOT NULL,
  name TEXT,
  note TEXT,
  account_id INTEGER,
  uid TEXT,
  display_name TEXT,
  avatar TEXT,
  state TEXT DEFAULT 'pending',
  invited_at INTEGER,
  recalled_at INTEGER,
  accepted_at INTEGER,
  messaged_at INTEGER,
  direct_sent_at INTEGER,
  attempts INTEGER DEFAULT 0,
  next_attempt_at INTEGER DEFAULT 0,
  last_error TEXT,
  created_at INTEGER,
  updated_at INTEGER,
  UNIQUE(campaign_id, phone)
);

CREATE TABLE IF NOT EXISTS threads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER,
  thread_id TEXT,
  peer_name TEXT,
  phone TEXT,
  avatar TEXT,
  last_message TEXT,
  last_at INTEGER,
  unread INTEGER DEFAULT 0,
  campaign_id INTEGER,
  UNIQUE(account_id, thread_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id INTEGER,
  thread_id TEXT,
  phone TEXT,
  peer_name TEXT,
  direction TEXT,
  content TEXT,
  attachments TEXT DEFAULT '[]',
  msg_id TEXT,
  campaign_id INTEGER,
  kind TEXT,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS alerts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level TEXT DEFAULT 'warn',
  title TEXT,
  detail TEXT,
  account_id INTEGER,
  campaign_id INTEGER,
  target_id INTEGER,
  read_at INTEGER,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  level TEXT,
  scope TEXT,
  message TEXT,
  created_at INTEGER
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);

CREATE INDEX IF NOT EXISTS idx_targets_campaign ON targets(campaign_id, state);
CREATE INDEX IF NOT EXISTS idx_targets_account ON targets(account_id, state);
CREATE INDEX IF NOT EXISTS idx_targets_uid ON targets(uid, account_id);
CREATE INDEX IF NOT EXISTS idx_targets_assign ON targets(campaign_id, account_id);
CREATE INDEX IF NOT EXISTS idx_messages_thread ON messages(account_id, thread_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_created ON messages(created_at);
CREATE INDEX IF NOT EXISTS idx_threads_last ON threads(last_at);
CREATE INDEX IF NOT EXISTS idx_alerts_created ON alerts(created_at);
CREATE INDEX IF NOT EXISTS idx_campaign_accounts ON campaign_accounts(account_id);
`;

function init(userDataDir) {
  const dir = path.join(userDataDir, "data");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "zalo-ketban.db");

  // Giu mot ban sao truoc khi cham vao luoc do, de con duong lui neu hong.
  if (fs.existsSync(file)) {
    try {
      fs.copyFileSync(file, path.join(dir, "zalo-ketban.backup.db"));
    } catch (_) {
      /* khong sao luu duoc thi van chay tiep, khong chan nguoi dung */
    }
  }

  db = new Database(file);

  // Khong dat journal_mode = WAL: thu vien SQLite ban WebAssembly khong co
  // bo nho chia se nen bo qua lenh nay, CSDL van chay o che do rollback.
  // Cung vi the khong ha synchronous xuong NORMAL: o che do rollback, NORMAL
  // co the lam hong CSDL khi mat dien, trong khi do nhanh hon chi khoang 30%.
  // Toc do ghi lay tu viec gom nhieu lenh vao mot giao dich, xem txSync().
  db.exec(SCHEMA);
  migrate();
  return db;
}

/**
 * Cac chien dich tao truoc khi co tinh nang chon nick thi mac dinh dung moi nick.
 * Chi chay mot lan, danh dau bang mot khoa trong bang settings, de nguoi dung
 * bo chon het nick cua mot chien dich thi lan sau khong bi them lai.
 */
/** Them mot cot neu bang chua co. CREATE TABLE IF NOT EXISTS khong lam viec nay. */
function ensureColumn(table, column, ddl) {
  const cols = db.all(`PRAGMA table_info(${table})`).map((c) => c.name);
  if (!cols.includes(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
}

/**
 * Ma 223 "Danh sach yeu cau ket ban da day" khong phai loi cua so dien thoai:
 * no chi bao rang nick dang het cho. Nhung so bi danh dau that bai vi ly do do
 * van dung, nen tra chung ve hang doi de gui lai khi co cho trong.
 */
function reviveListFullTargets() {
  const done = db.get("SELECT value FROM settings WHERE key = 'list_full_targets_revived'");
  if (done) return;

  const n = db.get(
    "SELECT COUNT(*) AS n FROM targets WHERE state = 'failed' AND last_error LIKE '%223%'"
  );
  const count = n ? Number(n.n) : 0;
  if (count) {
    db.run(
      `UPDATE targets SET state = 'pending', attempts = 0, next_attempt_at = 0,
         last_error = NULL, updated_at = :t
       WHERE state = 'failed' AND last_error LIKE '%223%'`,
      { ":t": Date.now() }
    );
  }
  db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('list_full_targets_revived', :v)", {
    ":v": String(count),
  });
  if (count) {
    // Chien dich da dung vi het viec nay lai co viec, dua ve tam dung de nguoi dung bam chay.
    db.run("UPDATE campaigns SET status = 'paused' WHERE status = 'done'");
  }
  return count;
}

function migrate() {
  ensureColumn("campaigns", "reply_trigger", "reply_trigger INTEGER DEFAULT 1");
  ensureColumn("campaigns", "reply_trigger_kind", "reply_trigger_kind TEXT DEFAULT 'followup'");
  ensureColumn("campaigns", "recall_days", "recall_days REAL DEFAULT 2");
  ensureColumn("accounts", "invite_block_until", "invite_block_until INTEGER DEFAULT 0");
  ensureColumn("targets", "recalled_at", "recalled_at INTEGER");
  reviveListFullTargets();

  const done = db.get("SELECT value FROM settings WHERE key = 'campaign_accounts_backfilled'");
  if (done) return;

  const campaigns = db.all("SELECT id FROM campaigns");
  const accounts = db.all("SELECT id FROM accounts");
  if (campaigns.length && accounts.length) {
    db.exec("BEGIN");
    try {
      for (const c of campaigns) {
        const has = db.get(
          "SELECT 1 AS x FROM campaign_accounts WHERE campaign_id = :cid LIMIT 1",
          { ":cid": c.id }
        );
        if (has) continue;
        for (const a of accounts) {
          db.run(
            "INSERT OR IGNORE INTO campaign_accounts (campaign_id, account_id) VALUES (:c, :a)",
            { ":c": c.id, ":a": a.id }
          );
        }
      }
      db.exec("COMMIT");
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch (_) {
        /* giao dich co the da dong */
      }
      throw err;
    }
  }

  db.run("INSERT OR REPLACE INTO settings (key, value) VALUES ('campaign_accounts_backfilled', 'true')");
}

function close() {
  if (db) {
    db.close();
    db = null;
  }
}

function run(sql, params = {}) {
  return db.run(sql, params);
}

function all(sql, params = {}) {
  return db.all(sql, params);
}

function get(sql, params = {}) {
  return db.get(sql, params);
}

function insert(table, data) {
  const keys = Object.keys(data);
  const sql =
    "INSERT INTO " +
    table +
    " (" +
    keys.join(", ") +
    ") VALUES (" +
    keys.map((k) => ":" + k).join(", ") +
    ")";
  const params = {};
  for (const k of keys) params[":" + k] = data[k];
  db.run(sql, params);
  const row = db.get("SELECT last_insert_rowid() AS id");
  return row ? Number(row.id) : null;
}

function update(table, id, data) {
  const keys = Object.keys(data);
  if (!keys.length) return;
  const sql =
    "UPDATE " +
    table +
    " SET " +
    keys.map((k) => k + " = :" + k).join(", ") +
    " WHERE id = :__id";
  const params = { ":__id": id };
  for (const k of keys) params[":" + k] = data[k];
  db.run(sql, params);
}

let txDepth = 0;

/**
 * Chay nhieu lenh ghi trong mot giao dich: SQLite chi ghi dia mot lan thay vi
 * mot lan moi dong, nhanh hon hang chuc lan.
 *
 * Ham truyen vao phai dong bo. Giu mot giao dich mo qua ranh gioi await la
 * nguy hiem, vi tin nhan Zalo den giua chung se ghi lan vao giao dich do.
 * Lenh goi long nhau duoc gop vao giao dich ngoai cung.
 */
function txSync(fn) {
  if (txDepth > 0) return fn();
  txDepth += 1;
  db.exec("BEGIN");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    try {
      db.exec("ROLLBACK");
    } catch (_) {
      /* giao dich co the da dong */
    }
    throw err;
  } finally {
    txDepth -= 1;
  }
}

function params(obj) {
  const out = {};
  for (const k of Object.keys(obj)) out[":" + k] = obj[k];
  return out;
}

module.exports = { init, close, run, all, get, insert, update, params, txSync };
