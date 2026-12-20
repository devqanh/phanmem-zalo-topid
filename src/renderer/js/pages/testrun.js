/* Trang Chay thu: di qua tung buoc cua luong tren Zalo that. */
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

  function stepRow(s) {
    const meta = STATUS_META[s.status] || STATUS_META.running;
    return `<div class="account-box" data-step="${U.esc(s.key)}">
      <div class="card-icon ${meta.tone === "green" ? "green" : meta.tone === "red" ? "red" : meta.tone === "amber" ? "amber" : "blue"}"
           style="width:38px;height:38px;flex:0 0 38px;border-radius:11px">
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

  window.Pages.testrun = {
    async render(root, _params, ctx) {
      const [accounts, campaigns] = await Promise.all([
        U.call(window.api.accounts.list()),
        U.call(window.api.campaigns.list()),
      ]);
      if (!accounts) return;

      const online = accounts.filter((a) => a.live);
      let media = [];
      let running = false;

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Chạy <span class="accent">thử</span></h1>
            <p>Thử toàn bộ luồng trên một số điện thoại thật để chắc chắn mọi bước hoạt động trước khi chạy hàng loạt.</p>
          </div>
        </div>

        ${online.length ? "" : `<div class="card"><div class="notice amber">${U.icon("alert", 19)}<div>Chưa có nick Zalo nào đang kết nối. Hãy vào trang <b>Tài khoản Zalo</b> đăng nhập trước khi chạy thử.</div></div></div>`}

        <div class="card">
          <div class="card-head">
            <div class="card-icon indigo">${U.icon("zap", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Thiết lập lần thử</h3>
              <p class="card-sub">Nên dùng số điện thoại của chính bạn hoặc của đồng nghiệp để không làm phiền khách hàng.</p>
            </div>
          </div>

          <div class="field-row">
            <div class="field">
              <label>Nick Zalo dùng để thử</label>
              <select class="input" id="account">
                ${online.map((a) => `<option value="${a.id}">${U.esc(a.display_name)}</option>`).join("")}
                ${online.length ? "" : '<option value="">Chưa có nick nào kết nối</option>'}
              </select>
            </div>
            <div class="field">
              <label>Số điện thoại cần thử</label>
              <input class="input mono" id="phone" placeholder="0912345678" autocomplete="off">
            </div>
            <div class="field">
              <label>Lấy nội dung từ chiến dịch</label>
              <select class="input" id="campaign">
                <option value="">— Tự nhập bên dưới —</option>
                ${campaigns.map((c) => `<option value="${c.id}">${U.esc(c.name)}</option>`).join("")}
              </select>
            </div>
          </div>

          <div class="field">
            <label>Lời nhắn gửi kèm lời mời kết bạn</label>
            <textarea class="textarea" id="friendMessage" style="min-height:70px" placeholder="Xin chào, mình muốn kết bạn để trao đổi thêm."></textarea>
          </div>

          <div class="field">
            <label>Tin nhắn thử</label>
            <textarea class="textarea" id="message" style="min-height:70px" placeholder="Đây là tin nhắn thử từ phần mềm."></textarea>
            <div class="row mt-16">
              <button class="btn sm" id="pick">${U.icon("image", 15)} Thêm ảnh / video</button>
              <span class="small muted" id="mediaCount">0 tệp đính kèm</span>
            </div>
            <div id="mediaChips"></div>
          </div>

          <div class="field">
            <label>Những việc sẽ thực hiện thật trên Zalo</label>
            <div class="col" style="gap:12px;margin-top:8px">
              <label class="switch"><input type="checkbox" id="doInvite" checked><span class="track"></span>
                <span>Gửi lời mời kết bạn thật</span></label>
              <label class="switch"><input type="checkbox" id="doMessage"><span class="track"></span>
                <span>Gửi tin nhắn thử thật</span></label>
              <label class="switch"><input type="checkbox" id="doRecall"><span class="track"></span>
                <span>Thu hồi lời mời ngay sau khi thử</span></label>
            </div>
            <div class="hint">Tắt hết các mục trên thì lần thử chỉ tra cứu số và đọc trạng thái, không gửi gì cả.</div>
          </div>

          <div class="notice amber">${U.icon("alert", 19)}<div>
            Các bước được bật ở trên tác động thật lên tài khoản Zalo và người nhận sẽ nhận được thông báo.
            Luôn có một bước xác nhận trước khi chạy.
          </div></div>

          <div class="mt-16">
            <button class="btn primary" id="start" ${online.length ? "" : "disabled"}>${U.icon("play", 17)} Bắt đầu chạy thử</button>
          </div>
        </div>

        <div class="card" id="resultCard" style="display:none">
          <div class="card-head">
            <div class="card-icon blue">${U.icon("listChecks", 23)}</div>
            <div class="spacer">
              <h3 class="card-title">Kết quả từng bước</h3>
              <p class="card-sub" id="resultSub">Đang chạy…</p>
            </div>
          </div>
          <div id="steps"></div>
        </div>
      </div>`;

      const $ = (s) => root.querySelector(s);

      function renderMedia() {
        $("#mediaCount").textContent = `${media.length} tệp đính kèm`;
        $("#mediaChips").innerHTML = media.length
          ? `<div class="media-chips">${media.map((p, i) => `<div class="chip">${U.icon("image", 14)}<span>${U.esc(U.fileName(p))}</span><button data-i="${i}">${U.icon("x", 14)}</button></div>`).join("")}</div>`
          : "";
        $("#mediaChips").querySelectorAll("[data-i]").forEach((b) => {
          b.onclick = () => {
            media.splice(Number(b.dataset.i), 1);
            renderMedia();
          };
        });
      }

      $("#pick").onclick = async () => {
        const res = await U.call(window.api.pickMedia(), "Không chọn được tệp");
        if (!res || res.canceled) return;
        media = media.concat(res.files);
        renderMedia();
      };

      $("#campaign").onchange = async (e) => {
        const id = Number(e.target.value);
        if (!id) return;
        const c = await U.call(window.api.campaigns.get(id));
        if (!c) return;
        $("#friendMessage").value = c.friend_msg || "";
        $("#message").value = c.followup_msg || "";
        try {
          media = JSON.parse(c.followup_media || "[]");
        } catch (_) {
          media = [];
        }
        renderMedia();
        U.toast("Đã lấy nội dung", `Dùng kịch bản của chiến dịch "${c.name}".`, "green");
      };

      /* ---------- Chạy thử ---------- */
      const stepsEl = () => $("#steps");
      let live = [];

      const unsubscribe = window.api.on("test:progress", (step) => {
        const idx = live.findIndex((s) => s.key === step.key);
        if (idx >= 0) live[idx] = step;
        else live.push(step);
        stepsEl().innerHTML = live.map(stepRow).join("");
      });

      $("#start").onclick = async () => {
        if (running) return;
        const phone = $("#phone").value.trim();
        if (!phone) {
          $("#phone").focus();
          return U.toast("Chưa nhập số điện thoại", "Hãy nhập số cần chạy thử.", "amber");
        }
        const opts = {
          accountId: Number($("#account").value),
          phone,
          friendMessage: $("#friendMessage").value,
          message: $("#message").value,
          media,
          doInvite: $("#doInvite").checked,
          doMessage: $("#doMessage").checked,
          doRecall: $("#doRecall").checked,
        };

        const realActions = [];
        if (opts.doInvite) realActions.push("gửi lời mời kết bạn");
        if (opts.doMessage) realActions.push("gửi tin nhắn thử");
        if (opts.doRecall) realActions.push("thu hồi lời mời sau khi thử");

        if (realActions.length) {
          const yes = await U.confirmDialog(
            `Chạy thử với số ${phone}?`,
            `Phần mềm sẽ ${realActions.join(", ")}. Người nhận sẽ thấy thông báo thật trên Zalo.`,
            "Chạy thử ngay"
          );
          if (!yes) return;
        }

        running = true;
        live = [];
        $("#resultCard").style.display = "";
        $("#resultSub").textContent = "Đang chạy…";
        stepsEl().innerHTML = "";
        $("#start").disabled = true;
        $("#start").innerHTML = '<span class="spinner"></span> Đang chạy thử';

        const res = await U.call(window.api.testRun(opts), "Không chạy thử được");

        running = false;
        $("#start").disabled = false;
        $("#start").innerHTML = `${U.icon("play", 17)} Bắt đầu chạy thử`;

        if (!res) {
          $("#resultSub").textContent = "Lần thử không hoàn tất.";
          return;
        }

        live = res.results;
        stepsEl().innerHTML = live.map(stepRow).join("");
        const failed = live.filter((s) => s.status === "fail").length;
        const warned = live.filter((s) => s.status === "warn").length;

        if (res.ok && !failed && !warned) {
          $("#resultSub").textContent = `Toàn bộ ${live.length} bước chạy tốt trong ${(res.ms / 1000).toFixed(1)} giây. Luồng đã sẵn sàng chạy thật.`;
          U.toast("Luồng hoạt động tốt", "Mọi bước đều thành công trên Zalo thật.", "green");
        } else if (res.ok) {
          $("#resultSub").textContent = `Hoàn tất với ${warned} bước cần xem lại.`;
          U.toast("Hoàn tất, có cảnh báo", "Xem chi tiết từng bước bên dưới.", "amber");
        } else {
          $("#resultSub").textContent = "Dừng lại ở bước thất bại. Xem gợi ý xử lý bên dưới.";
          U.toast("Luồng chưa chạy được", "Xem bước bị lỗi để biết nguyên nhân.", "red");
        }
      };

      $("#phone").onkeydown = (e) => {
        if (e.key === "Enter") $("#start").click();
      };

      renderMedia();
      void ctx;
      return () => unsubscribe();
    },
  };
})();
