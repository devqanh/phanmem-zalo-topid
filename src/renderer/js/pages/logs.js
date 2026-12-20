/* Trang Nhat ky he thong. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const TONE = { error: "red", warn: "amber", info: "" };

  window.Pages.logs = {
    async render(root, _params, ctx) {
      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Nhật <span class="accent">ký</span></h1>
            <p>Diễn biến chi tiết của bộ lập lịch, hữu ích khi cần kiểm tra vì sao một số bị bỏ qua.</p>
          </div>
          <div class="spacer"></div>
          <div class="page-head-actions">
            <button class="btn" data-act="reload">${U.icon("refresh", 17)} Làm mới</button>
          </div>
        </div>
        <div id="body"></div>
      </div>`;

      async function load() {
        const logs = await U.call(window.api.logs.list(300));
        if (!logs) return;
        root.querySelector("#body").innerHTML = logs.length
          ? `<div class="table-wrap"><table>
              <thead><tr><th style="width:150px">Thời điểm</th><th style="width:100px">Mức</th><th style="width:110px" class="col-opt">Nguồn</th><th>Nội dung</th></tr></thead>
              <tbody>${logs.map((l) => `<tr>
                <td class="small muted nowrap">${U.fmtDateTime(l.created_at)}</td>
                <td><span class="pill ${TONE[l.level] || ""} sm"><span class="dot"></span>${U.esc(l.level)}</span></td>
                <td class="small muted col-opt">${U.esc(l.scope)}</td>
                <td class="small">${U.esc(l.message)}</td>
              </tr>`).join("")}</tbody></table></div>`
          : `<div class="card">${U.empty("scroll", "Chưa có nhật ký", "Nhật ký sẽ được ghi khi chiến dịch bắt đầu chạy.")}</div>`;
      }

      root.querySelector('[data-act="reload"]').onclick = load;
      await load();
      void ctx;
      const timer = setInterval(load, 25000);
      return () => clearInterval(timer);
    },
  };
})();
