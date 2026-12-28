/* Trang Chien dich: danh sach va man hinh cau hinh chi tiet. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const STATUS_META = {
    draft: { tone: "", label: "Nháp" },
    running: { tone: "green", label: "Đang chạy" },
    paused: { tone: "amber", label: "Tạm dừng" },
    done: { tone: "blue", label: "Hoàn tất" },
  };

  const STATE_META = {
    pending: { tone: "", label: "Chờ gửi lời mời" },
    invited: { tone: "amber", label: "Đã mời, chờ đồng ý" },
    reply_due: { tone: "indigo", label: "Khách nhắn trước, chờ gửi" },
    accepted: { tone: "indigo", label: "Đã kết bạn" },
    messaged: { tone: "green", label: "Đã gửi tin" },
    direct_sent: { tone: "blue", label: "Đã nhắn thẳng" },
    failed: { tone: "red", label: "Lỗi" },
    no_zalo: { tone: "red", label: "Không có Zalo" },
  };

  function parseList(json) {
    try {
      const v = JSON.parse(json || "[]");
      return Array.isArray(v) ? v : [];
    } catch (_) {
      return [];
    }
  }

  /* ---------------- Danh sach chien dich ---------------- */
  function listCard(c) {
    const s = c.stats;
    const meta = STATUS_META[c.status] || STATUS_META.draft;
    const done = s.messaged + s.direct_sent;
    const pct = (n) => (s.total ? (n / s.total) * 100 : 0);
    return `<div class="card" style="cursor:pointer" data-open="${c.id}">
      <div class="card-head">
        <div class="card-icon indigo">${U.icon("megaphone", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">${U.esc(c.name)}</h3>
          <p class="card-sub">${s.total} số điện thoại · ${c.accountCount || 0} nick phụ trách · chờ ${c.wait_days} ngày rồi nhắn thẳng nếu không kết bạn</p>
        </div>
        <span class="pill ${meta.tone}"><span class="dot"></span>${meta.label}</span>
      </div>
      <div class="progress">
        <i class="done" style="width:${pct(done)}%"></i>
        <i class="active" style="width:${pct(s.accepted)}%"></i>
        <i class="wait" style="width:${pct(s.invited)}%"></i>
        <i class="bad" style="width:${pct(s.failed + s.no_zalo)}%"></i>
      </div>
      <div class="row small muted mt-16" style="gap:18px;flex-wrap:wrap">
        <span>Chờ gửi: <b>${s.pending}</b></span>
        <span>Đã mời: <b>${s.invited}</b></span>
        <span>Đã kết bạn: <b>${s.accepted}</b></span>
        <span>Đã nhắn: <b>${done}</b></span>
        <span>Lỗi: <b>${s.failed + s.no_zalo}</b></span>
      </div>
    </div>`;
  }

  async function renderList(root, ctx) {
    const campaigns = await U.call(window.api.campaigns.list());
    if (!campaigns) return;

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <h1>Chiến dịch <span class="accent">kết bạn</span></h1>
          <p>Mỗi chiến dịch gồm một danh sách số điện thoại, kịch bản tin nhắn và quy tắc giãn cách riêng.</p>
        </div>
        <div class="spacer"></div>
        <div class="page-head-actions">
          <button class="btn primary" data-act="new">${U.icon("plus", 17)} Tạo chiến dịch</button>
        </div>
      </div>
      ${campaigns.length
        ? campaigns.map(listCard).join("")
        : `<div class="card">${U.empty("megaphone", "Chưa có chiến dịch nào", "Tạo chiến dịch đầu tiên, nhập file Excel danh sách số điện thoại rồi bấm chạy.")}</div>`}
    </div>`;

    root.querySelector('[data-act="new"]').onclick = () => {
      U.modal({
        title: "Tạo chiến dịch mới",
        subtitle: "Đặt tên để dễ phân biệt, ví dụ theo nguồn khách hoặc theo tháng.",
        body: `<div class="field"><label>Tên chiến dịch</label>
          <input class="input" id="nm" placeholder="Khách hàng tháng 12" autofocus></div>`,
        footer: `<button class="btn" data-x="no">Huỷ</button><button class="btn primary" data-x="yes">Tạo</button>`,
        onMount: ({ root: r, close }) => {
          const input = r.querySelector("#nm");
          const submit = async () => {
            const name = input.value.trim();
            if (!name) return input.focus();
            const res = await U.call(window.api.campaigns.create(name), "Không tạo được");
            close();
            if (res) ctx.go("campaigns", { id: res.id });
          };
          r.querySelector('[data-x="no"]').onclick = close;
          r.querySelector('[data-x="yes"]').onclick = submit;
          input.onkeydown = (e) => {
            if (e.key === "Enter") submit();
          };
          setTimeout(() => input.focus(), 50);
        },
      });
    };

    root.querySelectorAll("[data-open]").forEach((el) => {
      el.onclick = () => ctx.go("campaigns", { id: Number(el.dataset.open) });
    });
  }

  /* ---------------- Chi tiet chien dich ---------------- */
  function mediaChips(list, key) {
    if (!list.length) return "";
    return `<div class="media-chips">${list.map((p, i) => `<div class="chip">${U.icon("image", 14)}<span title="${U.esc(p)}">${U.esc(U.fileName(p))}</span>
      <button data-rm="${key}" data-i="${i}" title="Bỏ tệp này">${U.icon("x", 14)}</button></div>`).join("")}</div>`;
  }

  function accountsCard(c) {
    const list = c.accounts || [];
    const chosen = list.filter((a) => a.selected);
    const usable = chosen.filter((a) => a.enabled && a.status === "online");
    const orphan = list.filter((a) => !a.selected && a.inflight > 0);

    const row = (a) => {
      const tone = a.status === "online" ? "green" : a.status === "error" ? "red" : "";
      const label = a.status === "online" ? "Đã kết nối" : a.status === "error" ? "Lỗi phiên" : "Ngoại tuyến";
      return `<div class="account-box">
        <label class="switch" style="gap:14px;flex:1;min-width:0">
          <input type="checkbox" data-acc="${a.id}" ${a.selected ? "checked" : ""} ${a.enabled ? "" : "disabled"}>
          <span class="track"></span>
          <span style="display:flex;align-items:center;gap:12px;min-width:0">
            ${U.avatar(a.avatar, a.display_name, true)}
            <span class="col" style="min-width:0">
              <span class="account-name">${U.esc(a.display_name || "Tài khoản Zalo")}</span>
              <span class="account-sub">Giữ ${a.assigned} số${a.inflight ? ` · ${a.inflight} đang chờ phản hồi` : ""} · hạn mức ${a.daily_quota}/ngày, đã gửi ${a.sent_today || 0}</span>
            </span>
          </span>
        </label>
        <span class="pill ${tone} sm"><span class="dot"></span>${label}</span>
      </div>`;
    };

    let notice;
    if (!chosen.length) {
      notice = `<div class="notice red">${U.icon("alert", 19)}<div>Chưa chọn nick nào, chiến dịch sẽ không chạy được. Hãy bật ít nhất một nick.</div></div>`;
    } else if (!usable.length) {
      notice = `<div class="notice amber">${U.icon("alert", 19)}<div>Đã chọn ${chosen.length} nick nhưng không nick nào đang kết nối. Vào trang Tài khoản Zalo để kết nối lại.</div></div>`;
    } else {
      notice = `<div class="notice">${U.icon("checkCircle", 19)}<div>Số điện thoại được chia đều cho <b>${usable.length}</b> nick đang kết nối, mỗi nick tối đa <b>${Math.min(c.daily_quota, Math.min(...usable.map((a) => a.daily_quota)))}</b> lời mời mỗi ngày.</div></div>`;
    }

    return `<div class="card">
      <div class="card-head">
        <div class="card-icon blue">${U.icon("users", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">Nick chạy chiến dịch này</h3>
          <p class="card-sub">Chỉ những nick được bật ở đây mới gửi lời mời và nhắn tin cho danh sách của chiến dịch.</p>
        </div>
        <button class="btn sm" data-acc-all="1">Chọn tất cả</button>
        <button class="btn sm" data-acc-none="1">Bỏ chọn hết</button>
      </div>
      ${list.length ? list.map(row).join("") : `<div class="notice amber">${U.icon("alert", 19)}<div>Chưa có tài khoản Zalo nào. Hãy thêm nick ở trang Tài khoản Zalo.</div></div>`}
      ${orphan.length ? `<div class="notice blue mt-16">${U.icon("info", 19)}<div>
        ${orphan.length} nick đã bỏ chọn nhưng vẫn còn ${orphan.reduce((n, a) => n + a.inflight, 0)} số đang chờ phản hồi.
        Những số đó vẫn do chính nick đã gửi lời mời chăm tiếp, vì lời mời thuộc về nick đó.
      </div></div>` : ""}
      <div class="mt-16">${notice}</div>
    </div>`;
  }

  function configCard(c, media) {
    return `<div class="card">
      <div class="card-head">
        <div class="card-icon indigo">${U.icon("send", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">Kịch bản tin nhắn</h3>
          <p class="card-sub">Nội dung gửi kèm lời mời, tin nhắn sau khi khách đồng ý, và tin nhắn thẳng khi khách không đồng ý.</p>
        </div>
      </div>

      <div class="field">
        <label>1. Lời nhắn gửi kèm lời mời kết bạn</label>
        <textarea class="textarea" id="friend_msg" placeholder="Xin chào, mình là… rất mong được kết nối với anh/chị.">${U.esc(c.friend_msg)}</textarea>
        <div class="hint">Zalo hiển thị nội dung này ngay trong lời mời. Viết ngắn gọn, tự nhiên để tăng tỉ lệ được chấp nhận.</div>
      </div>

      <div class="field">
        <label>2. Tin nhắn gửi sau khi khách đồng ý kết bạn</label>
        <textarea class="textarea" id="followup_msg" placeholder="Cảm ơn anh/chị đã kết bạn. Em xin gửi thông tin…">${U.esc(c.followup_msg)}</textarea>
        <div class="row mt-16">
          <button class="btn sm" data-pick="followup">${U.icon("image", 15)} Thêm ảnh / video</button>
          <span class="small muted">${media.followup.length} tệp đính kèm</span>
        </div>
        ${mediaChips(media.followup, "followup")}
      </div>

      <div class="field">
        <label>3. Tin nhắn thẳng khi khách không đồng ý kết bạn</label>
        <textarea class="textarea" id="direct_msg" placeholder="Để trống nếu muốn dùng lại nội dung ở mục 2.">${U.esc(c.direct_msg)}</textarea>
        <div class="row mt-16">
          <button class="btn sm" data-pick="direct">${U.icon("image", 15)} Thêm ảnh / video</button>
          <span class="small muted">${media.direct.length} tệp đính kèm</span>
        </div>
        ${mediaChips(media.direct, "direct")}
        <div class="hint">Áp dụng khi đã quá số ngày chờ mà khách vẫn chưa bấm đồng ý. Bỏ trống thì hệ thống dùng nội dung ở mục 2.</div>
      </div>
    </div>`;
  }

  function rulesCard(c) {
    return `<div class="card">
      <div class="card-head">
        <div class="card-icon amber">${U.icon("clock", 23)}</div>
        <div class="spacer">
          <h3 class="card-title">Quy tắc gửi &amp; giãn cách</h3>
          <p class="card-sub">Giãn cách ngẫu nhiên giữa hai thao tác giúp giảm nguy cơ bị Zalo chặn.</p>
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label>Chờ bao nhiêu ngày rồi nhắn thẳng</label>
          <input class="input" type="number" step="0.5" min="0" id="wait_days" value="${c.wait_days}">
          <div class="hint">Tính từ lúc gửi lời mời.</div>
        </div>
        <div class="field">
          <label>Thu hồi lời mời sau (ngày)</label>
          <input class="input" type="number" step="0.5" min="0" id="recall_days" value="${c.recall_days}">
          <div class="hint">Zalo giới hạn số lời mời đang chờ. Huỷ lời mời khách không đồng ý để
            nhường chỗ cho số khác. Đặt 0 để tắt.</div>
        </div>
        <div class="field">
          <label>Chờ sau khi kết bạn (phút)</label>
          <input class="input" type="number" min="0" id="accept_delay_min" value="${c.accept_delay_min}">
          <div class="hint">Nhắn ngay lập tức dễ bị coi là tin rác.</div>
        </div>
        <div class="field">
          <label>Lời mời tối đa mỗi nick/ngày</label>
          <input class="input" type="number" min="1" id="daily_quota" value="${c.daily_quota}">
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label>Giãn cách tối thiểu (giây)</label>
          <input class="input" type="number" min="5" id="min_delay" value="${c.min_delay}">
        </div>
        <div class="field">
          <label>Giãn cách tối đa (giây)</label>
          <input class="input" type="number" min="5" id="max_delay" value="${c.max_delay}">
        </div>
        <div class="field">
          <label>Giờ bắt đầu chạy</label>
          <input class="input" type="number" min="0" max="23" id="work_start" value="${c.work_start}">
        </div>
        <div class="field">
          <label>Giờ dừng chạy</label>
          <input class="input" type="number" min="0" max="24" id="work_end" value="${c.work_end}">
        </div>
      </div>

      <div class="field-row">
        <div class="field">
          <label>Số lần thử lại khi gửi lỗi</label>
          <input class="input" type="number" min="1" max="10" id="max_attempts" value="${c.max_attempts}">
          <div class="hint">Hết số lần này mới báo cảnh báo.</div>
        </div>
        <div class="field">
          <label>Khoảng chờ trước khi thử lại (phút)</label>
          <input class="input" type="number" min="1" id="retry_base_min" value="${c.retry_base_min}">
          <div class="hint">Mỗi lần lỗi tiếp theo sẽ chờ gấp đôi lần trước.</div>
        </div>
      </div>

      <div class="field">
        <label class="switch">
          <input type="checkbox" id="recall_before_direct" ${c.recall_before_direct ? "checked" : ""}>
          <span class="track"></span>
          <span>Thu hồi lời mời cũ trước khi nhắn thẳng</span>
        </label>
        <div class="hint">Huỷ lời mời đang treo rồi mới gửi tin nhắn, giúp hồ sơ nick sạch hơn.</div>
      </div>

      <div class="field">
        <label class="switch">
          <input type="checkbox" id="reply_trigger" ${c.reply_trigger ? "checked" : ""}>
          <span class="track"></span>
          <span>Khách nhắn tin trước khi đồng ý kết bạn thì gửi nội dung ngay</span>
        </label>
        <div class="hint">
          Khách chủ động nhắn nghĩa là họ đang quan tâm và kênh hội thoại đã mở, nên không cần chờ
          hết số ngày ở trên. Gửi ngay cả ngoài khung giờ, vì đây là đáp lại khách chứ không phải
          chủ động nhắn người lạ.
        </div>
        <div class="mt-16" style="max-width:360px">
          <select class="input" id="reply_trigger_kind">
            <option value="followup" ${c.reply_trigger_kind !== "direct" ? "selected" : ""}>Gửi nội dung ở mục 2 (tin sau khi kết bạn)</option>
            <option value="direct" ${c.reply_trigger_kind === "direct" ? "selected" : ""}>Gửi nội dung ở mục 3 (tin nhắn thẳng)</option>
          </select>
        </div>
      </div>
    </div>`;
  }

  function targetRow(t) {
    const meta = STATE_META[t.state] || STATE_META.pending;
    return `<tr>
      <td class="num mono">${U.esc(t.phone)}</td>
      <td class="ellipsis" title="${U.esc(t.name || t.display_name || "")}">${U.esc(t.name || t.display_name || "—")}</td>
      <td class="nowrap">${U.esc(t.account_name || "Chưa phân bổ")}</td>
      <td><span class="pill ${meta.tone} sm"><span class="dot"></span>${meta.label}</span></td>
      <td class="small muted nowrap col-opt">${t.invited_at ? U.fmtDateTime(t.invited_at) : "—"}</td>
      <td class="small muted ellipsis col-wide" title="${U.esc(t.last_error || "")}">${U.esc(t.last_error || "")}</td>
      <td><div class="table-actions">
        ${["failed", "no_zalo"].includes(t.state) ? `<button class="btn sm" data-retry="${t.id}">${U.icon("refresh", 15)}</button>` : ""}
        <button class="btn sm danger" data-del="${t.id}">${U.icon("trash", 15)}</button>
      </div></td>
    </tr>`;
  }

  function importModal(campaignId, reload) {
    U.modal({
      title: "Thêm số điện thoại",
      subtitle: "Nhập từ file Excel hoặc dán trực tiếp danh sách số.",
      wide: true,
      body: `<div class="field">
          <button class="btn" id="xls">${U.icon("sheet", 17)} Chọn file Excel (.xlsx)</button>
          <div class="hint">Ứng dụng tự nhận cột có tiêu đề như “SĐT”, “Số điện thoại”, “Phone”. Nếu file không có tiêu đề thì lấy cột đầu tiên.</div>
        </div>
        <div class="field">
          <label>Hoặc dán danh sách (mỗi dòng một số)</label>
          <textarea class="textarea" id="paste" style="min-height:150px" placeholder="0912345678&#10;0987654321&#9;Chị Lan&#10;0905111222"></textarea>
          <div class="hint">Có thể thêm tên sau dấu Tab hoặc dấu gạch đứng, ví dụ: 0912345678 | Anh Nam</div>
        </div>
        <div id="result"></div>`,
      footer: `<button class="btn" data-x="no">Đóng</button><button class="btn primary" data-x="yes">Thêm vào chiến dịch</button>`,
      onMount: ({ root, close }) => {
        let rows = [];
        const result = root.querySelector("#result");

        const showResult = (parsed, fileLabel) => {
          rows = parsed.rows;
          result.innerHTML = rows.length
            ? `<div class="notice">${U.icon("checkCircle", 19)}<div>Đọc được <b>${rows.length}</b> số hợp lệ${fileLabel ? ` từ ${U.esc(fileLabel)}` : ""}${parsed.invalid ? `, bỏ qua ${parsed.invalid} dòng không phải số điện thoại` : ""}.</div></div>`
            : `<div class="notice amber">${U.icon("alert", 19)}<div>Không tìm thấy số điện thoại hợp lệ nào.</div></div>`;
        };

        root.querySelector("#xls").onclick = async () => {
          const res = await U.call(window.api.importExcel(), "Không đọc được file");
          if (!res || res.canceled) return;
          showResult(res, res.file);
        };

        root.querySelector("#paste").oninput = async (e) => {
          const text = e.target.value;
          if (!text.trim()) {
            result.innerHTML = "";
            rows = [];
            return;
          }
          const res = await U.call(window.api.importPaste(text));
          if (res) showResult(res, null);
        };

        const cancelBtn = root.querySelector('[data-x="no"]');
        const addBtn = root.querySelector('[data-x="yes"]');
        cancelBtn.onclick = close;

        addBtn.onclick = async () => {
          if (!rows.length) return U.toast("Chưa có số nào", "Hãy chọn file Excel hoặc dán danh sách trước.", "amber");

          addBtn.disabled = true;
          cancelBtn.disabled = true;
          addBtn.innerHTML = '<span class="spinner"></span> Đang thêm…';
          result.innerHTML = `<div class="muted">Đang thêm <b>${rows.length}</b> số vào chiến dịch…</div>
            <div class="progress mt-16"><i class="active" id="impBar" style="width:0%"></i></div>`;

          const off = window.api.on("import:progress", (p) => {
            const bar = root.querySelector("#impBar");
            if (bar) bar.style.width = Math.round((p.done / p.total) * 100) + "%";
            addBtn.innerHTML = `<span class="spinner"></span> ${p.done}/${p.total}`;
          });

          const res = await U.call(window.api.campaigns.addTargets(campaignId, rows), "Không thêm được");
          off();
          close();

          if (res) {
            const detail = res.wasDone
              ? "Chiến dịch này đã chạy xong trước đó nên đang tạm dừng. Bấm Chạy chiến dịch để gửi cho các số mới."
              : res.duplicated
                ? `${res.duplicated} số đã có sẵn trong chiến dịch nên được bỏ qua.`
                : "Danh sách đã được chia đều cho các nick.";
            U.toast(`Đã thêm ${res.added} số`, detail, res.wasDone ? "amber" : "green");
            reload();
          }
        };
      },
    });
  }

  async function renderDetail(root, id, ctx) {
    const c = await U.call(window.api.campaigns.get(id));
    if (!c) return ctx.go("campaigns");

    const media = { followup: parseList(c.followup_media), direct: parseList(c.direct_media) };
    const filter = { state: "all", search: "", page: 1, pageSize: 50 };
    const meta = STATUS_META[c.status] || STATUS_META.draft;
    const s = c.stats;

    root.innerHTML = `<div class="page">
      <div class="page-head">
        <div>
          <button class="link-btn" data-act="back">← Tất cả chiến dịch</button>
          <h1 class="mt-0">${U.esc(c.name)}</h1>
          <p>${s.total} số điện thoại · chia cho các nick đang hoạt động · giãn cách ${c.min_delay}–${c.max_delay} giây</p>
        </div>
        <div class="spacer"></div>
        <div class="page-head-actions">
          <span class="pill ${meta.tone}"><span class="dot"></span>${meta.label}</span>
          <button class="btn" data-act="test">${U.icon("zap", 17)} Chạy thử</button>
          ${c.status === "running"
            ? `<button class="btn" data-act="pause">${U.icon("pause", 17)} Tạm dừng</button>`
            : `<button class="btn primary" data-act="start">${U.icon("play", 17)} Chạy chiến dịch</button>`}
          <button class="btn danger" data-act="delete">${U.icon("trash", 17)}</button>
        </div>
      </div>

      <div class="stat-row">
        <div class="stat"><div class="stat-label">${U.icon("clock", 16)} Chờ gửi lời mời</div><div class="stat-value">${s.pending}</div></div>
        <div class="stat amber"><div class="stat-label">${U.icon("userPlus", 16)} Đã mời, chờ đồng ý</div><div class="stat-value">${s.invited}</div></div>
        <div class="stat blue"><div class="stat-label">${U.icon("checkCircle", 16)} Đã kết bạn</div><div class="stat-value">${s.accepted}</div></div>
        <div class="stat green"><div class="stat-label">${U.icon("send", 16)} Đã gửi tin</div><div class="stat-value">${s.messaged + s.direct_sent}</div></div>
        <div class="stat red"><div class="stat-label">${U.icon("alert", 16)} Lỗi / không có Zalo</div><div class="stat-value">${s.failed + s.no_zalo}</div></div>
      </div>

      <div class="mt-16">${accountsCard(c)}</div>
      ${configCard(c, media)}
      ${rulesCard(c)}

      <div class="card">
        <div class="row" style="justify-content:flex-end;gap:10px">
          <span class="small muted" id="saveState"></span>
          <button class="btn primary" data-act="save">${U.icon("check", 17)} Lưu cấu hình</button>
        </div>
      </div>

      <div class="card">
        <div class="card-head">
          <div class="card-icon blue">${U.icon("listChecks", 23)}</div>
          <div class="spacer">
            <h3 class="card-title">Danh sách số điện thoại</h3>
            <p class="card-sub">Mỗi số được gán cho một nick cụ thể và chạy theo hàng đợi riêng của nick đó.</p>
          </div>
          <button class="btn primary" data-act="import">${U.icon("plus", 17)} Thêm số điện thoại</button>
        </div>
        <div class="toolbar">
          <select class="input" id="fState" style="width:220px">
            <option value="all">Tất cả trạng thái</option>
            ${Object.entries(STATE_META).map(([k, v]) => `<option value="${k}">${v.label}</option>`).join("")}
          </select>
          <input class="input" id="fSearch" placeholder="Tìm theo số hoặc tên…" style="width:260px">
          <div class="spacer"></div>
          <span class="small muted" id="tCount"></span>
        </div>
        <div id="targets"></div>
      </div>
    </div>`;

    const $ = (sel) => root.querySelector(sel);

    async function loadTargets() {
      const res = await U.call(
        window.api.campaigns.targets({
          id,
          state: filter.state,
          search: filter.search,
          limit: filter.pageSize,
          offset: (filter.page - 1) * filter.pageSize,
        })
      );
      if (!res) return;

      // Xoa bot trang thua khi bo loc lam danh sach ngan lai.
      const pages = Math.max(1, Math.ceil(res.total / filter.pageSize));
      if (filter.page > pages) {
        filter.page = pages;
        return loadTargets();
      }

      $("#tCount").textContent = `${res.total} số`;
      $("#targets").innerHTML = res.rows.length
        ? `<div class="table-wrap"><table>
            <thead><tr><th>Số điện thoại</th><th>Tên</th><th>Nick phụ trách</th><th>Trạng thái</th><th class="col-opt">Gửi lời mời</th><th class="col-wide">Lỗi</th><th></th></tr></thead>
            <tbody>${res.rows.map(targetRow).join("")}</tbody></table></div>
           ${U.pager({ page: filter.page, pageSize: filter.pageSize, total: res.total })}`
        : U.empty("sheet", "Chưa có số nào", "Bấm “Thêm số điện thoại” để nhập từ Excel hoặc dán danh sách.");

      U.bindPager($("#targets"), {
        page: filter.page,
        pageSize: filter.pageSize,
        total: res.total,
        onChange: (p) => {
          filter.page = p;
          loadTargets();
        },
        onSize: (n) => {
          filter.pageSize = n;
          filter.page = 1;
          loadTargets();
        },
      });

      $("#targets").querySelectorAll("[data-del]").forEach((b) => {
        b.onclick = async () => {
          await U.call(window.api.campaigns.removeTarget(Number(b.dataset.del)), "Không xoá được");
          loadTargets();
        };
      });
      $("#targets").querySelectorAll("[data-retry]").forEach((b) => {
        b.onclick = async () => {
          await U.call(window.api.campaigns.retryTarget(Number(b.dataset.retry)), "Không thử lại được");
          U.toast("Đã đưa vào hàng đợi lại", null, "green");
          loadTargets();
        };
      });
    }

    function collect() {
      const num = (sel) => Number($(sel).value);
      return {
        friend_msg: $("#friend_msg").value,
        followup_msg: $("#followup_msg").value,
        direct_msg: $("#direct_msg").value,
        followup_media: JSON.stringify(media.followup),
        direct_media: JSON.stringify(media.direct),
        wait_days: num("#wait_days"),
        recall_days: num("#recall_days"),
        accept_delay_min: num("#accept_delay_min"),
        daily_quota: num("#daily_quota"),
        min_delay: num("#min_delay"),
        max_delay: num("#max_delay"),
        work_start: num("#work_start"),
        work_end: num("#work_end"),
        max_attempts: num("#max_attempts"),
        retry_base_min: num("#retry_base_min"),
        recall_before_direct: $("#recall_before_direct").checked ? 1 : 0,
        reply_trigger: $("#reply_trigger").checked ? 1 : 0,
        reply_trigger_kind: $("#reply_trigger_kind").value,
      };
    }

    async function save(silent) {
      const patch = collect();
      if (patch.min_delay > patch.max_delay) {
        U.toast("Giãn cách chưa hợp lệ", "Giá trị tối thiểu phải nhỏ hơn hoặc bằng tối đa.", "amber");
        return false;
      }
      const okRes = await U.call(window.api.campaigns.update(id, patch), "Không lưu được");
      if (okRes) markClean();
      if (okRes && !silent) {
        $("#saveState").textContent = "Đã lưu lúc " + U.fmtTime(Date.now());
        U.toast(
          "Đã lưu cấu hình",
          c.status === "running" ? "Chiến dịch đang chạy sẽ dùng nội dung mới ngay từ lượt gửi tiếp theo." : null,
          "green"
        );
      }
      return Boolean(okRes);
    }

    async function saveAccounts(ids) {
      const res = await U.call(window.api.campaigns.setAccounts(id, ids), "Không lưu được danh sách nick");
      if (!res) return;
      const parts = [`Đang dùng ${res.selected} nick`];
      if (res.reassigned) parts.push(`${res.reassigned} số được chia lại`);
      if (res.keptInflight) parts.push(`${res.keptInflight} số đang chờ vẫn do nick cũ chăm tiếp`);
      U.toast(
        res.usable ? "Đã cập nhật nick" : "Đã lưu nhưng chưa có nick nào kết nối",
        parts.join(" · "),
        res.usable ? "green" : "amber"
      );
      ctx.go("campaigns", { id });
    }

    const currentAccountIds = () =>
      [...root.querySelectorAll("[data-acc]")].filter((b) => b.checked).map((b) => Number(b.dataset.acc));

    root.querySelectorAll("[data-acc]").forEach((box) => {
      box.onchange = () => saveAccounts(currentAccountIds());
    });
    const allBtn = root.querySelector("[data-acc-all]");
    if (allBtn) {
      allBtn.onclick = () =>
        saveAccounts((c.accounts || []).filter((a) => a.enabled).map((a) => a.id));
    }
    const noneBtn = root.querySelector("[data-acc-none]");
    if (noneBtn) noneBtn.onclick = () => saveAccounts([]);

    // Noi dung chi co hieu luc sau khi bam Luu, nen phai bao cho nguoi dung
    // biet dang con thay doi chua luu.
    let dirty = false;
    const saveBtn = () => $('[data-act="save"]');
    function markDirty() {
      if (dirty) return;
      dirty = true;
      const b = saveBtn();
      b.classList.add("primary");
      b.innerHTML = `${U.icon("alert", 17)} Lưu thay đổi`;
      $("#saveState").textContent = "Có thay đổi chưa lưu";
      $("#saveState").style.color = "var(--amber)";
    }
    function markClean() {
      dirty = false;
      const b = saveBtn();
      b.innerHTML = `${U.icon("check", 17)} Lưu cấu hình`;
      $("#saveState").style.color = "";
    }
    root
      .querySelectorAll(".card textarea, .card input[type=number], .card input[type=checkbox]")
      .forEach((el) => {
        if (el.dataset.acc !== undefined) return; // cong tac chon nick tu luu ngay
        el.addEventListener("input", markDirty);
        el.addEventListener("change", markDirty);
      });
    window.onbeforeunload = null;

    $('[data-act="back"]').onclick = () => ctx.go("campaigns");
    $('[data-act="test"]').onclick = async () => {
      await save(true);
      ctx.go("testrun", { campaignId: id });
    };
    $('[data-act="save"]').onclick = () => save(false);
    $('[data-act="import"]').onclick = () => importModal(id, () => ctx.go("campaigns", { id }));

    const startBtn = $('[data-act="start"]');
    if (startBtn) {
      startBtn.onclick = async () => {
        if (!(await save(true))) return;
        const res = await window.api.campaigns.setStatus(id, "running");
        if (!res.ok) return U.toast("Chưa chạy được", res.error, "amber");
        U.toast("Chiến dịch đang chạy", "Hệ thống sẽ gửi lời mời theo giãn cách đã đặt.", "green");
        ctx.go("campaigns", { id });
      };
    }
    const pauseBtn = $('[data-act="pause"]');
    if (pauseBtn) {
      pauseBtn.onclick = async () => {
        await U.call(window.api.campaigns.setStatus(id, "paused"), "Không dừng được");
        ctx.go("campaigns", { id });
      };
    }
    $('[data-act="delete"]').onclick = async () => {
      const yes = await U.confirmDialog(
        "Xoá chiến dịch này?",
        `Toàn bộ ${s.total} số điện thoại và tiến trình của "${c.name}" sẽ bị xoá. Lịch sử tin nhắn vẫn được giữ lại.`,
        "Xoá chiến dịch"
      );
      if (!yes) return;
      await U.call(window.api.campaigns.remove(id), "Không xoá được");
      ctx.go("campaigns");
    };

    root.querySelectorAll("[data-pick]").forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.dataset.pick;
        const res = await U.call(window.api.pickMedia(), "Không chọn được tệp");
        if (!res || res.canceled || !res.files.length) return;
        media[key] = media[key].concat(res.files);
        await save(true);
        ctx.go("campaigns", { id });
      };
    });

    root.querySelectorAll("[data-rm]").forEach((btn) => {
      btn.onclick = async () => {
        media[btn.dataset.rm].splice(Number(btn.dataset.i), 1);
        await save(true);
        ctx.go("campaigns", { id });
      };
    });

    $("#fState").onchange = (e) => {
      filter.state = e.target.value;
      filter.page = 1;
      loadTargets();
    };
    let searchTimer = null;
    $("#fSearch").oninput = (e) => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => {
        filter.search = e.target.value.trim();
        filter.page = 1;
        loadTargets();
      }, 280);
    };

    loadTargets();
  }

  window.Pages.campaigns = {
    async render(root, params, ctx) {
      if (params && params.id) return renderDetail(root, params.id, ctx);
      return renderList(root, ctx);
    },
  };
})();
