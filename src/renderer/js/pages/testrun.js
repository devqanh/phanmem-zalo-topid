/* Trang Chay thu: thu dung kich ban cua mot chien dich trong mot so dien thoai that. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const STATUS_META = {
    running: { tone: "", icon: "clock", label: "Đang chạy" },
    ok: { tone: "green", icon: "checkCircle", label: "Xong" },
    warn: { tone: "amber", icon: "alert", label: "Cần xem lại" },
    fail: { tone: "red", icon: "x", label: "Thất bại" },
    skip: { tone: "blue", icon: "info", label: "Bỏ qua" },
  };

  function parseMedia(json) {
    try {
      const v = JSON.parse(json || "[]");
      return Array.isArray(v) ? v : [];
    } catch (_) {
      return [];
    }
  }

  function stepRow(s) {
    const meta = STATUS_META[s.status] || STATUS_META.running;
    const tone = meta.tone === "green" ? "green" : meta.tone === "red" ? "red" : meta.tone === "amber" ? "amber" : "blue";
    return `<div class="account-box">
      <div class="card-icon ${tone}" style="width:38px;height:38px;flex:0 0 38px;border-radius:11px">
        ${s.status === "running" ? '<span class="spinner"></span>' : U.icon(meta.icon, 18)}
      </div>
      <div class="account-meta">
        <div class="account-name">${U.esc(s.label)}</div>
        <div class="account-sub">${U.esc(s.detail || (s.status === "running" ? "Đang thực hiện…" : ""))}</div>
        ${s.hint ? `<div class="small" style="color:var(--amber);margin-top:4px">${U.esc(s.hint)}</div>` : ""}
      </div>
      <div class="row">
        ${s.ms !== undefined ? `<span class="small muted mono">${(s.ms / 1000).toFixed(1)}s</span>` : ""}
        <span class="pill ${meta.tone} sm"><span class="dot"></span>${meta.label}</span>
      </div>
    </div>`;
  }

  function scriptPreview(c) {
    if (!c) {
      return `<div class="notice blue">${U.icon("info", 19)}<div>Chọn một chiến dịch ở trên để xem kịch bản sẽ được dùng khi chạy thử.</div></div>`;
    }
    const fu = parseMedia(c.followup_media);
    const dr = parseMedia(c.direct_media);
    // Noi chuoi sat nhau vi .script-box giu nguyen khoang trang.
    const block = (num, title, text, media, empty) => {
      const body = text && text.trim() ? U.esc(text.trim()) : `<i class="muted">${empty}</i>`;
      const files = media.length
        ? `<div class="script-files">${media.map((p) => `<span>📎 ${U.esc(U.fileName(p))}</span>`).join("")}</div>`
        : "";
      return `<div class="field"><label>${num}. ${title}</label><div class="script-box">${body}${files}</div></div>`;
    };

    return `
      ${block(1, "Lời nhắn gửi kèm lời mời kết bạn", c.friend_msg, [], "Chưa nhập — chiến dịch chưa chạy được")}
      ${block(2, "Tin nhắn sau khi khách đồng ý kết bạn", c.followup_msg, fu, "Chưa nhập — chiến dịch chưa chạy được")}
      ${block(3, "Tin nhắn thẳng khi khách không đồng ý", c.direct_msg, dr, "Để trống, sẽ dùng lại nội dung ở mục 2")}
      <div class="row small muted" style="gap:18px;flex-wrap:wrap">
        <span>Chờ <b>${c.wait_days}</b> ngày rồi nhắn thẳng</span>
        <span>Giãn cách <b>${c.min_delay}–${c.max_delay}</b> giây</span>
        <span>Hạn mức <b>${c.daily_quota}</b> lời mời/nick/ngày</span>
        <span>Chạy từ <b>${c.work_start}h</b> đến <b>${c.work_end}h</b></span>
        <span>${c.recall_before_direct ? "Có" : "Không"} thu hồi lời mời trước khi nhắn thẳng</span>
      </div>`;
  }

  window.Pages.testrun = {
    async render(root, params, ctx) {
      const [accounts, campaigns] = await Promise.all([
        U.call(window.api.accounts.list()),
        U.call(window.api.campaigns.list()),
      ]);
      if (!accounts || !campaigns) return;

      const online = accounts.filter((a) => a.live);
      const runnable = campaigns.filter((c) => c.status !== "done");
      let current = null;
      let running = false;
      let live = [];

      const preselect = params && params.campaignId ? Number(params.campaignId) : runnable.length ? runnable[0].id : 0;

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Chạy <span class="accent">thử</span></h1>
            <p>Thử đúng kịch bản của một chiến dịch trên một số điện thoại thật, xem chạy ổn rồi mới bấm chạy hàng loạt.</p>
          </div>
        </div>

        ${online.length ? "" : `<div class="card"><div class="notice amber">${U.icon("alert", 19)}<div>Chưa có nick Zalo nào đang kết nối. Hãy vào trang <b>Tài khoản Zalo</b> đăng nhập trước khi chạy thử.</div></div></div>`}
        ${runnable.length ? "" : `<div class="card"><div class="notice amber">${U.icon("alert", 19)}<div>Chưa có chiến dịch nào. Hãy tạo chiến dịch và nhập danh sách số điện thoại trước.</div></div></div>`}

        <div class="card">
          <div class="card-head">
            <div class="card-icon indigo">${U.icon("zap", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Chọn chiến dịch cần kiểm tra</h3>
              <p class="card-sub">Lần thử dùng nguyên văn nội dung và tệp đính kèm của chiến dịch, không nhập lại gì cả.</p>
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label>Chiến dịch</label>
              <select class="input" id="campaign">
                ${runnable.map((c) => `<option value="${c.id}" ${c.id === preselect ? "selected" : ""}>${U.esc(c.name)} — ${c.stats.total} số</option>`).join("")}
                ${runnable.length ? "" : '<option value="">Chưa có chiến dịch</option>'}
              </select>
            </div>
            <div class="field">
              <label>Nick Zalo dùng để thử</label>
              <select class="input" id="account">
                ${online.map((a) => `<option value="${a.id}">${U.esc(a.display_name)}</option>`).join("")}
                ${online.length ? "" : '<option value="">Chưa có nick nào kết nối</option>'}
              </select>
            </div>
            <div class="field">
              <label>Số điện thoại để thử</label>
              <input class="input mono" id="phone" placeholder="0912345678" autocomplete="off">
              <div class="hint">Nên dùng số của bạn hoặc đồng nghiệp.</div>
            </div>
          </div>

          <div id="preview"></div>
        </div>

        <div class="card">
          <div class="card-head">
            <div class="card-icon amber">${U.icon("shield", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Mức độ thử</h3>
              <p class="card-sub">Chọn những bước thực sự tác động lên Zalo trong lần thử này.</p>
            </div>
          </div>

          <div class="field">
            <div class="col" style="gap:14px">
              <label class="switch"><input type="checkbox" id="doInvite" checked><span class="track"></span>
                <span>Gửi lời mời kết bạn bằng lời nhắn ở mục 1</span></label>
              <label class="switch"><input type="checkbox" id="doMessage"><span class="track"></span>
                <span>Gửi thử luôn tin nhắn của chiến dịch</span></label>
              <div id="kindRow" style="display:none;padding-left:58px">
                <select class="input" id="messageKind" style="max-width:340px">
                  <option value="followup">Tin nhắn sau khi kết bạn (mục 2)</option>
                  <option value="direct">Tin nhắn thẳng (mục 3)</option>
                </select>
                <div class="hint">Khi chạy thật, tin ở mục 2 chỉ gửi sau khi khách đồng ý. Bật ở đây để kiểm tra nội dung và ảnh/video có gửi được không.</div>
              </div>
              <label class="switch"><input type="checkbox" id="doRecall"><span class="track"></span>
                <span>Thu hồi lời mời ngay sau khi thử xong</span></label>
            </div>
            <div class="hint">Tắt hết thì lần thử chỉ kiểm tra kịch bản, tra số và đọc trạng thái — không gửi gì cả.</div>
          </div>

          <div class="notice amber">${U.icon("alert", 19)}<div>
            Các bước được bật tác động thật lên Zalo và người nhận sẽ thấy thông báo. Luôn có bước xác nhận trước khi chạy.
          </div></div>

          <div class="mt-16 row">
            <button class="btn primary" id="start" ${online.length && runnable.length ? "" : "disabled"}>${U.icon("play", 17)} Chạy thử chiến dịch</button>
            <button class="btn" id="openCampaign">${U.icon("megaphone", 17)} Mở chiến dịch để sửa</button>
          </div>
        </div>

        <div class="card" id="resultCard" style="display:none">
          <div class="card-head">
            <div class="card-icon blue">${U.icon("listChecks", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Kết quả từng bước</h3>
              <p class="card-sub" id="resultSub">Đang chạy…</p>
            </div>
            <div id="startCampaignWrap"></div>
          </div>
          <div id="steps"></div>
        </div>
      </div>`;

      const $ = (s) => root.querySelector(s);

      async function loadCampaign(id) {
        current = id ? await U.call(window.api.campaigns.get(id)) : null;
        $("#preview").innerHTML = scriptPreview(current);

        // Chi cho chon nick thuc su chay chien dich nay, de lan thu giong that.
        const allowed = current
          ? (current.accounts || []).filter((a) => a.selected && a.status === "online")
          : [];
        const sel = $("#account");
        sel.innerHTML = allowed.length
          ? allowed.map((a) => `<option value="${a.id}">${U.esc(a.display_name)}</option>`).join("")
          : '<option value="">Chiến dịch này chưa có nick nào kết nối</option>';
        $("#start").disabled = !allowed.length || !runnable.length;
      }

      $("#campaign").onchange = (e) => loadCampaign(Number(e.target.value));
      $("#doMessage").onchange = (e) => {
        $("#kindRow").style.display = e.target.checked ? "" : "none";
      };
      $("#openCampaign").onclick = () => {
        if (current) ctx.go("campaigns", { id: current.id });
      };
      $("#phone").onkeydown = (e) => {
        if (e.key === "Enter") $("#start").click();
      };

      const unsubscribe = window.api.on("test:progress", (step) => {
        const i = live.findIndex((s) => s.key === step.key);
        if (i >= 0) live[i] = step;
        else live.push(step);
        $("#steps").innerHTML = live.map(stepRow).join("");
      });

      $("#start").onclick = async () => {
        if (running || !current) return;
        const phone = $("#phone").value.trim();
        if (!phone) {
          $("#phone").focus();
          return U.toast("Chưa nhập số điện thoại", "Hãy nhập một số để chạy thử.", "amber");
        }

        const opts = {
          campaignId: current.id,
          accountId: Number($("#account").value),
          phone,
          doInvite: $("#doInvite").checked,
          doMessage: $("#doMessage").checked,
          messageKind: $("#messageKind").value,
          doRecall: $("#doRecall").checked,
        };

        const acts = [];
        if (opts.doInvite) acts.push("gửi lời mời kết bạn");
        if (opts.doMessage) acts.push(opts.messageKind === "direct" ? "gửi tin nhắn thẳng" : "gửi tin nhắn sau kết bạn");
        if (opts.doRecall) acts.push("thu hồi lời mời sau khi thử");
        if (acts.length) {
          const yes = await U.confirmDialog(
            `Chạy thử "${current.name}" với số ${phone}?`,
            `Phần mềm sẽ ${acts.join(", ")} bằng đúng nội dung của chiến dịch. Người nhận sẽ thấy thông báo thật trên Zalo.`,
            "Chạy thử ngay"
          );
          if (!yes) return;
        }

        running = true;
        live = [];
        $("#resultCard").style.display = "";
        $("#resultSub").textContent = "Đang chạy…";
        $("#steps").innerHTML = "";
        $("#startCampaignWrap").innerHTML = "";
        $("#start").disabled = true;
        $("#start").innerHTML = '<span class="spinner"></span> Đang chạy thử';

        const res = await U.call(window.api.testRun(opts), "Không chạy thử được");

        running = false;
        $("#start").disabled = false;
        $("#start").innerHTML = `${U.icon("play", 17)} Chạy thử chiến dịch`;
        if (!res) {
          $("#resultSub").textContent = "Lần thử không hoàn tất.";
          return;
        }

        live = res.results;
        $("#steps").innerHTML = live.map(stepRow).join("");
        const failed = live.filter((s) => s.status === "fail").length;
        const warned = live.filter((s) => s.status === "warn").length;

        if (res.ok && !failed && !warned) {
          $("#resultSub").textContent = `Cả ${live.length} bước đều tốt trong ${(res.ms / 1000).toFixed(1)} giây. Chiến dịch sẵn sàng chạy thật.`;
          U.toast("Kịch bản chạy tốt", "Có thể bắt đầu chiến dịch ngay.", "green");
          if (current.status !== "running") {
            $("#startCampaignWrap").innerHTML = `<button class="btn primary" id="startCampaign">${U.icon("play", 17)} Bắt đầu chạy chiến dịch</button>`;
            $("#startCampaign").onclick = async () => {
              const r = await window.api.campaigns.setStatus(current.id, "running");
              if (!r.ok) return U.toast("Chưa chạy được", r.error, "amber");
              U.toast("Chiến dịch đang chạy", `"${current.name}" đã bắt đầu gửi lời mời.`, "green");
              ctx.go("campaigns", { id: current.id });
            };
          } else {
            $("#startCampaignWrap").innerHTML = `<span class="pill green"><span class="dot"></span>Chiến dịch đang chạy</span>`;
          }
        } else if (res.ok) {
          $("#resultSub").textContent = `Hoàn tất nhưng có ${warned} bước cần xem lại.`;
          U.toast("Hoàn tất, có cảnh báo", "Xem chi tiết từng bước bên dưới.", "amber");
        } else {
          $("#resultSub").textContent = "Dừng ở bước thất bại. Xem gợi ý xử lý bên dưới rồi sửa chiến dịch.";
          U.toast("Kịch bản chưa chạy được", "Xem bước bị lỗi để biết nguyên nhân.", "red");
        }
      };

      await loadCampaign(preselect);
      return () => unsubscribe();
    },
  };
})();
