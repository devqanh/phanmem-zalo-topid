"use strict";

const ExcelJS = require("exceljs");

/** Chuan hoa so dien thoai Viet Nam ve dang 0xxxxxxxxx. */
function normalizePhone(raw) {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  // Excel hay doc so dien thoai thanh dang so khoa hoc hoac mat so 0 dau.
  if (/e\+/i.test(s)) s = Number(s).toFixed(0);
  s = s.replace(/[\s.\-()]/g, "");
  if (s.startsWith("+84")) s = "0" + s.slice(3);
  else if (s.startsWith("84") && s.length >= 11) s = "0" + s.slice(2);
  else if (!s.startsWith("0") && s.length === 9) s = "0" + s;
  if (!/^0\d{8,10}$/.test(s)) return null;
  return s;
}

function cellText(cell) {
  if (!cell) return "";
  const v = cell.value;
  if (v === null || v === undefined) return "";
  if (typeof v === "object") {
    if (v.text) return String(v.text);
    if (v.result !== undefined) return String(v.result);
    if (v.richText) return v.richText.map((r) => r.text).join("");
    return "";
  }
  return String(v);
}

const PHONE_HEADERS = ["sdt", "sodienthoai", "phone", "dienthoai", "mobile", "so", "zalo", "number"];
const NAME_HEADERS = ["ten", "hoten", "name", "khachhang", "fullname", "hovaten"];
const NOTE_HEADERS = ["ghichu", "note", "ghi chu", "mota", "remark"];

function slugHeader(text) {
  return String(text)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

/** Doc file .xlsx va tra ve danh sach {phone, name, note}. */
async function readExcel(filePath) {
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.readFile(filePath);
  const sheet = wb.worksheets[0];
  if (!sheet) return { rows: [], invalid: 0, sheetName: null };

  let phoneCol = null;
  let nameCol = null;
  let noteCol = null;
  let headerRow = 0;

  const first = sheet.getRow(1);
  first.eachCell((cell, col) => {
    const slug = slugHeader(cellText(cell));
    if (!slug) return;
    if (phoneCol === null && PHONE_HEADERS.some((h) => slug.includes(h))) phoneCol = col;
    else if (nameCol === null && NAME_HEADERS.some((h) => slug.includes(h))) nameCol = col;
    else if (noteCol === null && NOTE_HEADERS.some((h) => slug.includes(h))) noteCol = col;
  });

  if (phoneCol !== null) headerRow = 1;
  else phoneCol = 1; // khong co tieu de thi lay cot dau lam so dien thoai

  const rows = [];
  const seen = new Set();
  let invalid = 0;

  sheet.eachRow((row, rowNumber) => {
    if (rowNumber <= headerRow) return;
    const phone = normalizePhone(cellText(row.getCell(phoneCol)));
    if (!phone) {
      if (cellText(row.getCell(phoneCol)).trim()) invalid += 1;
      return;
    }
    if (seen.has(phone)) return;
    seen.add(phone);
    rows.push({
      phone,
      name: nameCol ? cellText(row.getCell(nameCol)).trim() : "",
      note: noteCol ? cellText(row.getCell(noteCol)).trim() : "",
    });
  });

  return { rows, invalid, sheetName: sheet.name };
}

/** Tach danh sach so dien thoai dan truc tiep tu textarea. */
function parsePasted(text) {
  const rows = [];
  const seen = new Set();
  let invalid = 0;
  for (const line of String(text || "").split(/[\n,;]+/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const parts = trimmed.split(/[\t|]/);
    const phone = normalizePhone(parts[0]);
    if (!phone) {
      invalid += 1;
      continue;
    }
    if (seen.has(phone)) continue;
    seen.add(phone);
    rows.push({ phone, name: (parts[1] || "").trim(), note: (parts[2] || "").trim() });
  }
  return { rows, invalid };
}

module.exports = { readExcel, parsePasted, normalizePhone };
