/* Trang Hoi thoai: xem lai toan bo tin nhan va nhan tiep cho khach. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const KIND_LABEL = {
    followup: "Tin sau khi kết bạn",
    direct: "Tin nhắn thẳng",
    manual: "Bạn gửi tay",
    test: "Tin nhắn chạy thử",
    incoming: "Khách gửi",
  };

  const view = {
    threads: [],
    current: null,
    search: "",
    onlyUnread: false,
    media: [],
    root: null,
    total: 0,
    limit: 60,
  };

  function threadItem(t) {
    const active = view.current && view.current.account_id === t.account_id && view.current.thread_id === t.thread_id;
    const name = t.peer_name || t.phone || "Khách Zalo";
    return `<div class="thread-item ${active ? "active" : ""}" data-aid="${t.account_id}" data-tid="${U.esc(t.thread_id)}">
      ${U.avatar(t.avatar, name, true)}
      <div class="thread-main">
        <div class="thread-top">
          <span class="thread-name">${U.esc(name)}</span>
          <span class="thread-time">${U.fmtRelative(t.last_at)}</span>
        </div>
        <div class="thread-preview">${U.esc(t.last_message || "")}</div>
        <div class="thread-preview muted">${U.esc(t.account_name || "")}${t.campaign_name ? " · " + U.esc(t.campaign_name) : ""}</div>
      </div>
      ${t.unread > 0 ? `<div class="thread-unread">${t.unread}</div>` : ""}
    </div>`;
  }

  function bubble(m) {
    let attachments = [];
    try {
      attachments = JSON.parse(m.attachments || "[]");
    } catch (_) {
      attachments = [];
    }
    // Noi chuoi sat nhau vi .bubble giu nguyen khoang trang (white-space: pre-wrap).
    const body = m.content ? U.esc(m.content.trim()) : '<i style="opacity:.8">[Tệp đính kèm]</i>';
    const files = attachments.length
      ? `<div class="bubble-media">${attachments.map((p) => `<span>📎 ${U.esc(U.fileName(p))}</span>`).join("")}</div>`
      : "";
    const when = `<div class="bubble-time">${U.fmtDateTime(m.created_at)}${m.kind && KIND_LABEL[m.kind] ? " · " + KIND_LABEL[m.kind] : ""}</div>`;
    return `<div class="bubble ${m.direction === "out" ? "out" : "in"}">${body}${files}${when}</div>`;
  }

  /** Chi tai mot phan danh sach, con lai lay them khi nguoi dung bam Xem them. */
  async function loadThreads() {
    const res = await U.call(
      window.api.messages.threads({
        search: view.search,
        onlyUnread: view.onlyUnread,
        limit: view.limit,
        offset: 0,
      })
    );
    if (!res) return;
    view.threads = res.rows;
    view.total = res.total;

    const list = view.root.querySelector("#threads");
    const more =
      view.threads.length < view.total
        ? `<button class="btn block" id="moreThreads" style="margin:12px;width:calc(100% - 24px)">
             Xem thêm ${view.total - view.threads.length} cuộc trò chuyện
           </button>`
        : "";
    list.innerHTML = view.threads.length
      ? view.threads.map(threadItem).join("") + more
      : `<div class="empty" style="padding:40px 18px">${U.icon("inbox", 40)}<h4>Chưa có hội thoại</h4><p>Khi khách nhắn lại hoặc hệ thống gửi tin, cuộc trò chuyện sẽ xuất hiện ở đây.</p></div>`;

    list.querySelectorAll("[data-tid]").forEach((el) => {
      el.onclick = () => openThread(Number(el.dataset.aid), el.dataset.tid);
    });
    const moreBtn = list.querySelector("#moreThreads");
    if (moreBtn) {
      moreBtn.onclick = () => {
        view.limit += 60;
        loadThreads();
      };
    }
  }

  async function openThread(accountId, threadId) {
    const thread = view.threads.find((t) => t.account_id === accountId && t.thread_id === threadId);
    view.current = thread || { account_id: accountId, thread_id: threadId, peer_name: "" };
    view.media = [];
    await window.api.messages.markRead(accountId, threadId);
    if (window.App) window.App.refreshBadges();
    await renderChat();
    await loadThreads();
  }

  async function renderChat() {
    const pane = view.root.querySelector("#chat");
    const t = view.current;
    if (!t) {
      pane.innerHTML = `<div class="empty" style="margin:auto">${U.icon("message", 46)}<h4>Chọn một cuộc trò chuyện</h4><p>Danh sách bên trái lưu toàn bộ tin đã gửi cho khách và tin khách trả lời.</p></div>`;
      return;
    }

    const messages = await U.call(window.api.messages.list(t.account_id, t.thread_id));
    const name = t.peer_name || t.phone || "Khách Zalo";

    pane.innerHTML = `
      <div class="chat-head">
        ${U.avatar(t.avatar, name, true)}
        <div class="account-meta">
          <div class="account-name">${U.esc(name)}</div>
          <div class="account-sub">${t.phone ? U.esc(t.phone) + " · " : ""}gửi bằng nick ${U.esc(t.account_name || "—")}</div>
        </div>
        ${t.campaign_name ? `<span class="pill sm indigo"><span class="dot"></span>${U.esc(t.campaign_name)}</span>` : ""}
      </div>
      <div class="chat-body" id="chatBody">
        ${(messages || []).length ? messages.map(bubble).join("") : '<div class="empty" style="margin:auto"><p>Chưa có tin nhắn nào trong cuộc trò chuyện này.</p></div>'}
      </div>
      <div id="mediaBar"></div>
      <div class="chat-compose">
        <textarea class="textarea" id="reply" placeholder="Nhập tin nhắn gửi cho khách… (Ctrl + Enter để gửi)"></textarea>
        <button class="btn" id="attach" title="Đính kèm ảnh hoặc video">${U.icon("image", 17)}</button>
        <button class="btn primary" id="send">${U.icon("send", 17)} Gửi</button>
      </div>`;

    const body = pane.querySelector("#chatBody");
    body.scrollTop = body.scrollHeight;

    const renderMediaBar = () => {
      const bar = pane.querySelector("#mediaBar");
      bar.innerHTML = view.media.length
        ? `<div style="padding:10px 16px 0">${view.media.map((p, i) => `<div class="chip">${U.icon("image", 14)}<span>${U.esc(U.fileName(p))}</span><button data-i="${i}">${U.icon("x", 14)}</button></div>`).join("")}</div>`
        : "";
      bar.querySelectorAll("[data-i]").forEach((b) => {
        b.onclick = () => {
          view.media.splice(Number(b.dataset.i), 1);
          renderMediaBar();
        };
      });
    };
    renderMediaBar();

    pane.querySelector("#attach").onclick = async () => {
      const res = await U.call(window.api.pickMedia(), "Không chọn được tệp");
      if (!res || res.canceled) return;
      view.media = view.media.concat(res.files);
      renderMediaBar();
    };

    const sendBtn = pane.querySelector("#send");
    const input = pane.querySelector("#reply");

    const send = async () => {
      const text = input.value.trim();
      if (!text && !view.media.length) return;
      sendBtn.disabled = true;
      sendBtn.innerHTML = '<span class="spinner"></span>';
      const res = await window.api.messages.send(t.account_id, t.thread_id, text, view.media);
      sendBtn.disabled = false;
      sendBtn.innerHTML = `${U.icon("send", 17)} Gửi`;
      if (!res.ok) return U.toast("Không gửi được tin", res.error, "red");
      input.value = "";
      view.media = [];
      await renderChat();
      await loadThreads();
    };

    sendBtn.onclick = send;
    input.onkeydown = (e) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        send();
      }
    };
    input.focus();
  }

  window.Pages.messages = {
    async render(root, _params, ctx) {
      view.root = root;
      view.current = null;
      view.media = [];
      view.limit = 60;

      root.innerHTML = `<div class="page">
        <div class="page-head">
          <div>
            <h1>Hội thoại <span class="accent">với khách</span></h1>
            <p>Toàn bộ tin nhắn đã gửi và tin khách trả lời được lưu tại đây để bạn chăm sóc tiếp.</p>
          </div>
          <div class="spacer"></div>
          <div class="page-head-actions">
            <label class="switch"><input type="checkbox" id="unread"><span class="track"></span><span class="small">Chỉ hiện chưa đọc</span></label>
          </div>
        </div>
        <div class="chat-layout">
          <div class="thread-list">
            <div class="thread-search">
              <input class="input" id="search" placeholder="Tìm theo tên, số điện thoại…">
            </div>
            <div class="thread-scroll" id="threads"></div>
          </div>
          <div class="chat-pane" id="chat"></div>
        </div>
      </div>`;

      let timer = null;
      root.querySelector("#search").oninput = (e) => {
        clearTimeout(timer);
        timer = setTimeout(() => {
          view.search = e.target.value.trim();
          view.limit = 60;
          loadThreads();
        }, 280);
      };
      root.querySelector("#unread").onchange = (e) => {
        view.onlyUnread = e.target.checked;
        view.limit = 60;
        loadThreads();
      };

      await loadThreads();
      await renderChat();
      if (view.threads.length) {
        await openThread(view.threads[0].account_id, view.threads[0].thread_id);
      }
      void ctx;
      return () => {
        clearTimeout(timer);
        view.root = null;
      };
    },

    /** Goi tu app.js khi co tin nhan moi den. */
    async onIncoming() {
      if (!view.root) return;
      await loadThreads();
      if (view.current) {
        const body = view.root.querySelector("#chatBody");
        const atBottom = body && body.scrollHeight - body.scrollTop - body.clientHeight < 80;
        const messages = await U.call(window.api.messages.list(view.current.account_id, view.current.thread_id));
        if (messages && body) {
          body.innerHTML = messages.map(bubble).join("");
          if (atBottom) body.scrollTop = body.scrollHeight;
        }
        await window.api.messages.markRead(view.current.account_id, view.current.thread_id);
      }
    },
  };
})();
