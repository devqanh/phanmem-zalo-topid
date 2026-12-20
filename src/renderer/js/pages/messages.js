/* Trang Hoi thoai: xem lai toan bo tin nhan va nhan tiep cho khach. */
(function () {
  "use strict";
  const U = window.UI;
  window.Pages = window.Pages || {};

  const KIND_LABEL = {
    followup: "Tin sau khi kết bạn",
    direct: "Tin nhắn thẳng",
    manual: "Bạn gửi tay",
    reply: "Gửi khi khách nhắn trước",
    script: "Bạn gửi kịch bản",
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

  /** Nhan cho biet khach da la ban be hay chua, de biet duong nhan tin. */
  function friendPill(isFriend, small) {
    const cls = small ? "pill sm" : "pill";
    if (isFriend === 1) return `<span class="${cls} green"><span class="dot"></span>Bạn bè</span>`;
    if (isFriend === 0) return `<span class="${cls} amber"><span class="dot"></span>Chưa là bạn</span>`;
    return `<span class="${cls}"><span class="dot"></span>Chưa rõ</span>`;
  }

  function threadItem(t) {
    const active = view.current && view.current.account_id === t.account_id && view.current.thread_id === t.thread_id;
    const name = t.peer_name || t.phone || "Khách Zalo";
    const isFriend = t.is_friend === null || t.is_friend === undefined ? null : Number(t.is_friend);
    return `<div class="thread-item ${active ? "active" : ""}" data-aid="${t.account_id}" data-tid="${U.esc(t.thread_id)}">
      ${U.avatar(t.avatar, name, true)}
      <div class="thread-main">
        <div class="thread-top">
          <span class="thread-name">${U.esc(name)}</span>
          <span class="thread-time">${U.fmtRelative(t.last_at)}</span>
        </div>
        <div class="thread-preview">${U.esc(t.last_message || "")}</div>
        <div class="row" style="gap:7px;margin-top:5px">
          ${friendPill(isFriend, true)}
          <span class="thread-preview muted" style="flex:1">${U.esc(t.account_name || "")}</span>
        </div>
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
        ${friendPill(t.is_friend === null || t.is_friend === undefined ? null : Number(t.is_friend))}
        ${t.campaign_name ? `<span class="pill sm indigo"><span class="dot"></span>${U.esc(t.campaign_name)}</span>` : ""}
      </div>
      <div class="chat-body" id="chatBody">
        ${(messages || []).length ? messages.map(bubble).join("") : '<div class="empty" style="margin:auto"><p>Chưa có tin nhắn nào trong cuộc trò chuyện này.</p></div>'}
      </div>
      <div id="mediaBar"></div>
      <div class="chat-compose">
        <textarea class="textarea" id="reply" placeholder="Nhập tin nhắn gửi cho khách… (Ctrl + Enter để gửi)"></textarea>
        <button class="btn" id="script" title="Gửi nguyên kịch bản của chiến dịch">${U.icon("megaphone", 17)} Kịch bản</button>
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

    pane.querySelector("#script").onclick = () => openScriptModal(t);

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

  /** Hop thoai chon kich ban de gui nhanh cho mot khach. */
  async function openScriptModal(thread) {
    const campaigns = await U.call(window.api.campaigns.list());
    if (!campaigns || !campaigns.length) {
      return U.toast("Chưa có chiến dịch nào", "Hãy tạo chiến dịch và nhập nội dung trước.", "amber");
    }
    const preferred = thread.campaign_id || campaigns[0].id;
    const name = thread.peer_name || thread.phone || "khách này";

    U.modal({
      title: "Gửi theo kịch bản",
      subtitle: `Gửi nguyên nội dung và tệp đính kèm của chiến dịch cho ${name}.`,
      wide: true,
      body: `<div class="field-row">
          <div class="field">
            <label>Chiến dịch</label>
            <select class="input" id="scCamp">
              ${campaigns.map((c) => `<option value="${c.id}" ${c.id === preferred ? "selected" : ""}>${U.esc(c.name)}</option>`).join("")}
            </select>
          </div>
          <div class="field">
            <label>Nội dung gửi</label>
            <select class="input" id="scKind">
              <option value="followup">Tin sau khi kết bạn (mục 2)</option>
              <option value="direct">Tin nhắn thẳng (mục 3)</option>
            </select>
          </div>
        </div>
        <div class="field"><label>Xem trước</label><div id="scPreview"></div></div>`,
      footer: `<button class="btn" data-x="no">Huỷ</button><button class="btn primary" data-x="yes">${U.icon("send", 17)} Gửi ngay</button>`,
      onMount: ({ root, close }) => {
        const prev = root.querySelector("#scPreview");
        let current = null;

        async function refresh() {
          const id = Number(root.querySelector("#scCamp").value);
          const kind = root.querySelector("#scKind").value;
          current = await U.call(window.api.campaigns.get(id));
          if (!current) return;
          const useDirect = kind === "direct";
          const text = useDirect ? current.direct_msg || current.followup_msg : current.followup_msg;
          let media = [];
          try {
            media = JSON.parse((useDirect ? current.direct_media : current.followup_media) || "[]");
          } catch (_) {
            media = [];
          }
          const files = media.length
            ? `<div class="script-files">${media.map((f) => `<span>📎 ${U.esc(U.fileName(f))}</span>`).join("")}</div>`
            : "";
          prev.innerHTML = text || media.length
            ? `<div class="script-box">${U.esc((text || "").trim()) || '<i class="muted">Không có chữ, chỉ gửi tệp</i>'}${files}</div>`
            : `<div class="notice amber">${U.icon("alert", 19)}<div>Kịch bản này đang để trống.</div></div>`;
        }

        root.querySelector("#scCamp").onchange = refresh;
        root.querySelector("#scKind").onchange = refresh;
        root.querySelector('[data-x="no"]').onclick = close;
        root.querySelector('[data-x="yes"]').onclick = async () => {
          const btn = root.querySelector('[data-x="yes"]');
          btn.disabled = true;
          btn.innerHTML = '<span class="spinner"></span> Đang gửi';
          const res = await U.call(
            window.api.messages.sendScript(
              thread.account_id,
              thread.thread_id,
              Number(root.querySelector("#scCamp").value),
              root.querySelector("#scKind").value
            ),
            "Không gửi được kịch bản"
          );
          btn.disabled = false;
          btn.innerHTML = `${U.icon("send", 17)} Gửi ngay`;
          if (!res) return;
          close();
          const extra = [];
          if (res.media) extra.push(`${res.media} tệp đính kèm`);
          if (res.missing) extra.push(`${res.missing} tệp không còn trên máy nên bị bỏ qua`);
          if (res.marked) extra.push("đã đánh dấu để hệ thống không gửi lại");
          U.toast("Đã gửi kịch bản", extra.join(" · ") || null, res.missing ? "amber" : "green");
          await renderChat();
          await loadThreads();
        };
        refresh();
      },
    });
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
