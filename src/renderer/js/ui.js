/* Tien ich dung chung cho toan bo giao dien. */
(function () {
  "use strict";

  const PATHS = {
    dashboard: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
    users: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
    userPlus: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/>',
    megaphone: '<path d="m3 11 18-5v12L3 14v-3z"/><path d="M11.6 16.8a3 3 0 1 1-5.8-1.6"/>',
    listChecks: '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><line x1="13" y1="6" x2="21" y2="6"/><line x1="13" y1="12" x2="21" y2="12"/><line x1="13" y1="18" x2="21" y2="18"/>',
    message: '<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>',
    bell: '<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0"/>',
    scroll: '<path d="M8 21h12a2 2 0 0 0 2-2v-2H10v2a2 2 0 1 1-4 0V5a2 2 0 1 0-4 0v3h4"/><path d="M19 17V5a2 2 0 0 0-2-2H4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.6 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6 1.65 1.65 0 0 0 10 3.09V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>',
    plus: '<line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/>',
    check: '<path d="M20 6 9 17l-5-5"/>',
    checkCircle: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><path d="m9 11 3 3L22 4"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/>',
    login: '<path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><polyline points="10 17 15 12 10 7"/><line x1="15" y1="12" x2="3" y2="12"/>',
    refresh: '<path d="M3 12a9 9 0 0 1 15-6.7L21 8"/><path d="M21 3v5h-5"/><path d="M21 12a9 9 0 0 1-15 6.7L3 16"/><path d="M3 21v-5h5"/>',
    trash: '<polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>',
    play: '<polygon points="6 3 20 12 6 21 6 3"/>',
    pause: '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>',
    x: '<line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>',
    search: '<circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
    send: '<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>',
    clock: '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
    alert: '<path d="M10.3 3.9 1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
    inbox: '<polyline points="22 12 16 12 14 15 10 15 8 12 2 12"/><path d="M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"/>',
    sheet: '<path d="M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7z"/><polyline points="14 2 14 8 20 8"/><line x1="8" y1="13" x2="16" y2="13"/><line x1="8" y1="17" x2="16" y2="17"/>',
    phone: '<path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6A19.79 19.79 0 0 1 2.12 4.18 2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.13.96.36 1.9.7 2.81a2 2 0 0 1-.45 2.11L8.1 9.9a16 16 0 0 0 6 6l1.26-1.26a2 2 0 0 1 2.11-.45c.9.34 1.85.57 2.81.7A2 2 0 0 1 22 16.92z"/>',
    chevron: '<polyline points="9 18 15 12 9 6"/>',
    arrowLeft: '<line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/>',
    zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
    shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
    folder: '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.69-.9L9.6 3.9A2 2 0 0 0 7.93 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>',
    info: '<circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/>',
  };

  function icon(name, size) {
    const d = PATHS[name] || PATHS.info;
    const s = size || 20;
    return `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;
  }

  function esc(value) {
    if (value === null || value === undefined) return "";
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toast(title, text, tone) {
    let wrap = document.querySelector(".toast-wrap");
    if (!wrap) {
      wrap = document.createElement("div");
      wrap.className = "toast-wrap";
      document.body.appendChild(wrap);
    }
    const node = document.createElement("div");
    node.className = "toast " + (tone || "");
    node.innerHTML = `<div class="toast-title">${esc(title)}</div>${text ? `<div class="toast-text">${esc(text)}</div>` : ""}`;
    wrap.appendChild(node);
    setTimeout(() => {
      node.style.opacity = "0";
      node.style.transform = "translateX(20px)";
      node.style.transition = "all .25s";
      setTimeout(() => node.remove(), 260);
    }, tone === "red" ? 7000 : 4200);
  }

  /** Mo modal. opts: {title, subtitle, body, footer, wide, onMount} */
  function modal(opts) {
    const backdrop = document.createElement("div");
    backdrop.className = "modal-backdrop";
    backdrop.innerHTML = `
      <div class="modal ${opts.wide ? "wide" : ""}">
        <div class="modal-head">
          <h3>${esc(opts.title)}</h3>
          ${opts.subtitle ? `<p>${esc(opts.subtitle)}</p>` : ""}
        </div>
        <div class="modal-body"></div>
        <div class="modal-foot"></div>
      </div>`;
    const body = backdrop.querySelector(".modal-body");
    const foot = backdrop.querySelector(".modal-foot");
    body.innerHTML = opts.body || "";
    foot.innerHTML = opts.footer || "";

    const close = () => {
      document.removeEventListener("keydown", onKey);
      backdrop.remove();
    };
    const onKey = (e) => {
      if (e.key === "Escape") close();
    };
    backdrop.addEventListener("click", (e) => {
      if (e.target === backdrop && opts.dismissable !== false) close();
    });
    document.addEventListener("keydown", onKey);
    document.body.appendChild(backdrop);
    if (opts.onMount) opts.onMount({ root: backdrop, body, foot, close });
    return { root: backdrop, body, foot, close };
  }

  function confirmDialog(title, text, confirmLabel) {
    return new Promise((resolve) => {
      const m = modal({
        title,
        subtitle: text,
        body: "",
        footer: `<button class="btn" data-x="no">Huỷ</button><button class="btn danger" data-x="yes">${esc(confirmLabel || "Xoá")}</button>`,
        onMount: ({ root, close }) => {
          root.querySelector('[data-x="no"]').onclick = () => {
            close();
            resolve(false);
          };
          root.querySelector('[data-x="yes"]').onclick = () => {
            close();
            resolve(true);
          };
        },
      });
      void m;
    });
  }

  const pad = (n) => String(n).padStart(2, "0");

  function fmtTime(ts) {
    if (!ts) return "";
    const d = new Date(Number(ts));
    return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function fmtDate(ts) {
    if (!ts) return "—";
    const d = new Date(Number(ts));
    return `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
  }

  function fmtDateTime(ts) {
    if (!ts) return "—";
    return `${fmtDate(ts)} ${fmtTime(ts)}`;
  }

  function fmtRelative(ts) {
    if (!ts) return "";
    const diff = Date.now() - Number(ts);
    if (diff < 60000) return "vừa xong";
    if (diff < 3600000) return `${Math.floor(diff / 60000)} phút trước`;
    if (diff < 86400000) return `${Math.floor(diff / 3600000)} giờ trước`;
    if (diff < 7 * 86400000) return `${Math.floor(diff / 86400000)} ngày trước`;
    return fmtDate(ts);
  }

  function fmtRelativeFuture(ts) {
    if (!ts) return "";
    const diff = Number(ts) - Date.now();
    if (diff <= 0) return "ngay bây giờ";
    if (diff < 60000) return "sau ít giây";
    if (diff < 3600000) return `sau ${Math.ceil(diff / 60000)} phút`;
    if (diff < 86400000) return `sau ${Math.round(diff / 3600000)} giờ`;
    return `sau ${Math.round(diff / 86400000)} ngày`;
  }

  function initials(name) {
    const parts = String(name || "?").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return (parts[parts.length - 2][0] + parts[parts.length - 1][0]).toUpperCase();
  }

  function avatar(url, name, small) {
    const cls = "avatar" + (small ? " sm" : "");
    if (url) return `<div class="${cls}"><img src="${esc(url)}" alt="" style="width:100%;height:100%;object-fit:cover" onerror="this.replaceWith(document.createTextNode('${esc(initials(name))}'))"></div>`;
    return `<div class="${cls}">${esc(initials(name))}</div>`;
  }

  function fileName(p) {
    return String(p || "").split(/[\\/]/).pop();
  }

  /**
   * Ve thanh phan trang. opts: {page, pageSize, total, onChange(page), onSize(size)}
   * Tra ve HTML; goi bindPager(root, opts) de gan su kien.
   */
  function pager(opts) {
    const pages = Math.max(1, Math.ceil(opts.total / opts.pageSize));
    const page = Math.min(Math.max(1, opts.page), pages);
    const from = opts.total ? (page - 1) * opts.pageSize + 1 : 0;
    const to = Math.min(page * opts.pageSize, opts.total);

    const nums = [];
    const add = (n) => nums.push(n);
    if (pages <= 7) {
      for (let i = 1; i <= pages; i++) add(i);
    } else {
      add(1);
      if (page > 3) add("gap");
      for (let i = Math.max(2, page - 1); i <= Math.min(pages - 1, page + 1); i++) add(i);
      if (page < pages - 2) add("gap");
      add(pages);
    }

    return `<div class="pager">
      <span class="pager-info">Hiển thị <b>${from}–${to}</b> trong <b>${opts.total}</b> dòng</span>
      <span class="spacer"></span>
      <select class="input" data-pg="size">
        ${[25, 50, 100, 200].map((n) => `<option value="${n}" ${n === opts.pageSize ? "selected" : ""}>${n} dòng/trang</option>`).join("")}
      </select>
      <div class="pager-pages">
        <button data-pg="prev" ${page <= 1 ? "disabled" : ""}>‹</button>
        ${nums.map((n) => (n === "gap" ? '<span class="gap">…</span>' : `<button data-pg="go" data-page="${n}" class="${n === page ? "active" : ""}">${n}</button>`)).join("")}
        <button data-pg="next" ${page >= pages ? "disabled" : ""}>›</button>
      </div>
    </div>`;
  }

  function bindPager(root, opts) {
    const pages = Math.max(1, Math.ceil(opts.total / opts.pageSize));
    const page = Math.min(Math.max(1, opts.page), pages);
    root.querySelectorAll('[data-pg="go"]').forEach((b) => {
      b.onclick = () => opts.onChange(Number(b.dataset.page));
    });
    const prev = root.querySelector('[data-pg="prev"]');
    if (prev) prev.onclick = () => opts.onChange(page - 1);
    const next = root.querySelector('[data-pg="next"]');
    if (next) next.onclick = () => opts.onChange(page + 1);
    const size = root.querySelector('[data-pg="size"]');
    if (size) size.onchange = (e) => opts.onSize(Number(e.target.value));
  }

  function empty(iconName, title, text, actionHtml) {
    return `<div class="empty">${icon(iconName, 46)}<h4>${esc(title)}</h4><p>${esc(text)}</p>${actionHtml ? `<div class="mt-16">${actionHtml}</div>` : ""}</div>`;
  }

  /** Goi API va tu hien toast khi loi. Tra ve data hoac null. */
  async function call(promise, errorTitle) {
    const res = await promise;
    if (!res || !res.ok) {
      toast(errorTitle || "Không thực hiện được", res ? res.error : "Lỗi không xác định", "red");
      return null;
    }
    return res.data;
  }

  window.UI = {
    icon,
    esc,
    toast,
    modal,
    confirmDialog,
    fmtTime,
    fmtDate,
    fmtDateTime,
    fmtRelative,
    fmtRelativeFuture,
    initials,
    avatar,
    fileName,
    empty,
    pager,
    bindPager,
    call,
  };
})();
