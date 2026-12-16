/*
 * 寰宇點餐系統：活動管理頁（/admin，只有管理員）。新增／編輯活動：標題、日期時間、地點、地址交通、菜單與價格、子選項、升級套餐與飲品、服務費。
 * 填到一半按上一頁／返回手勢：先問「儲存／放棄／繼續編輯」（CLAUDE.md 規定）。
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var root = $("root");
  var events = [], admins = { admins: [], meSuper: false };
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  var toastTimer = null;
  function toast(msg) { var t = $("toast"); t.textContent = msg; t.style.display = "block"; clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.style.display = "none"; }, 2400); }

  function api(method, path, body) {
    return HJAuth.accessToken().then(function (t) {
      var h = {};
      if (t) h.authorization = "Bearer " + t;
      if (body) h["content-type"] = "application/json";
      return fetch("/api" + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined });
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (d) {
        if (!res.ok) { var e = new Error((d && d.error && d.error.message) || "網站正在升級中，請3分鐘後再試"); e.status = res.status; throw e; }
        return d;
      });
    });
  }

  // ───── 上一頁攔截 ─────
  var guard = null, skipPop = 0;
  window.addEventListener("popstate", function () {
    if (skipPop > 0) { skipPop--; return; }
    if (modalOpen) { closeModal(true); history.pushState({ a: 1 }, ""); return; }
    if (guard) { var g = guard; history.pushState({ a: 1 }, ""); g(); }
  });
  var modalOpen = false;
  function openModal(html) { $("panel").innerHTML = html; $("modal").classList.remove("hidden"); $("panel").style.marginTop = "15vh"; modalOpen = true; return $("panel"); }
  function closeModal() { $("modal").classList.add("hidden"); $("panel").innerHTML = ""; modalOpen = false; }
  $("modal").addEventListener("click", function (e) { if (e.target === $("modal")) closeModal(); });
  var dirtyFn = null;
  window.addEventListener("beforeunload", function (e) { if (dirtyFn && dirtyFn()) { e.preventDefault(); e.returnValue = ""; } });

  function message(html) { root.innerHTML = '<div class="card pad" style="text-align:center">' + html + "</div>"; }

  // ───── 活動清單 ─────
  function showList() {
    guard = null;
    dirtyFn = null;
    window.scrollTo(0, 0);
    root.innerHTML = '<div style="display:flex;gap:10px;margin-bottom:12px"><button class="btn" id="new-ev" style="font-size:1.15rem;padding:14px">＋ 新增活動</button></div><div class="card" id="ev-list"></div>';
    root.insertAdjacentHTML("beforeend", adminsHtml());
    wireAdmins();
    $("new-ev").onclick = function () { edit(null, null); };
    $("ev-list").innerHTML = events.length ? events.map(function (e) {
      var pills = (e.closed ? '<span class="pill off">已關閉</span>' : '<span class="pill">開放中</span>') + (e.hidden ? ' <span class="pill hid">不在首頁</span>' : "");
      return '<div class="ev-row"><div class="t"><b>' + esc(e.title) + "</b><small>" + esc([e.dateText, e.place].filter(Boolean).join("｜")) + "・" + e.orderCount + " 份</small><div style=\"margin-top:4px\">" + pills + "</div></div>" +
        '<a class="tbtn" style="text-decoration:none;display:inline-flex;align-items:center" href="/e/' + esc(e.id) + '">開啟</a><button class="tbtn dark" data-edit="' + esc(e.id) + '">編輯</button></div>';
    }).join("") : '<p class="empty">還沒有活動</p>';
    $("ev-list").onclick = function (ev) {
      var b = ev.target.closest("[data-edit]");
      if (b) edit(events.filter(function (x) { return x.id === b.getAttribute("data-edit"); })[0], null);
    };
  }

  // ───── 管理員名單（杜杜龍 2026-12-16：管理員一律在 App 內用邀請網址新增，不靠 Cloudflare 變數） ─────
  function adminsHtml() {
    var rows = admins.admins.map(function (a) {
      return '<div class="ev-row"><div class="t"><b>' + esc(a.name) + (a.me ? "（你）" : "") + "</b><small>" + new Date(a.addedAt).toLocaleDateString("zh-TW") + ' 加入</small></div><button class="tbtn red" data-rm="' + esc(a.sub) + '">刪除</button></div>';
    }).join("");
    return '<h2 style="margin:24px 0 8px;font-size:1.25rem">管理員名單</h2><div class="card" id="ad-list">' + (rows || '<p class="empty">名單裡還沒有管理員</p>') + "</div>" +
      '<p style="color:var(--text-muted);font-size:.95rem;margin:8px 4px">' + (admins.meSuper ? "你是中央超級管理員：" : "") + "中央超級管理員不在名單內，永遠都是管理員。</p>" +
      '<button class="btn" id="invite" style="background:#fff;color:var(--accent);border:2px solid var(--accent);box-shadow:none">＋ 邀請管理員</button>';
  }
  function wireAdmins() {
    $("ad-list").onclick = function (e) {
      var b = e.target.closest("[data-rm]");
      if (!b) return;
      var a = admins.admins.filter(function (x) { return x.sub === b.getAttribute("data-rm"); })[0];
      if (!a) return;
      var p = openModal("<h3>移除「" + esc(a.name) + "」的管理員資格？</h3><p class=\"d\">" + (a.me ? "移除自己之後，你就不能再管理活動了。" : "移除後他就不能再管理活動；之後要再加回來，重新傳邀請網址就好。") + '</p><div class="acts"><button class="b-cancel" id="r-no">取消</button><button class="b-danger" id="r-yes">確定移除</button></div>');
      p.querySelector("#r-no").onclick = closeModal;
      p.querySelector("#r-yes").onclick = function () {
        api("DELETE", "/admin/admins/" + encodeURIComponent(a.sub)).then(function () { closeModal(); toast("已移除"); return load(); }, function (err) { toast(err.message); });
      };
    };
    $("invite").onclick = function () {
      var btn = $("invite");
      btn.disabled = true;
      api("POST", "/admin/invites").then(function (d) {
        btn.disabled = false;
        var text = "邀請你成為「寰宇點餐系統」的管理員（24 小時內有效，只能一個人使用）：\n" + d.url;
        var p = openModal('<h3>邀請管理員</h3><p class="d">把這個網址傳給要當管理員的人（例如 LINE）。對方打開、用寰宇會員登入後按「接受」就成為管理員。<b>24 小時內有效，只能一個人使用。</b></p>' +
          '<p style="word-break:break-all;background:var(--muted);border-radius:12px;padding:12px;font-size:1rem;margin:0">' + esc(d.url) + "</p>" +
          '<div class="acts">' + (navigator.share ? '<button class="b-save" id="i-share">分享</button>' : "") + '<button class="b-plain" id="i-copy">複製</button></div><div class="acts" style="margin-top:8px"><button class="b-plain" id="i-close">關閉</button></div>');
        if (p.querySelector("#i-share")) p.querySelector("#i-share").onclick = function () { navigator.share({ text: text }).catch(function () {}); };
        p.querySelector("#i-copy").onclick = function () {
          var ok = function () { toast("已複製邀請網址"); };
          if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(ok, function () { toast("複製失敗，請長按網址自己複製"); });
          else toast("請長按網址自己複製");
        };
        p.querySelector("#i-close").onclick = closeModal;
      }, function (err) { btn.disabled = false; toast(err.message); });
    };
  }

  function load() {
    return Promise.all([api("GET", "/admin/events"), api("GET", "/admin/admins")]).then(function (r) { events = r[0].events; admins = r[1]; showList(); }, function (e) {
      if (e.status === 401) loginCard();
      else message('<p style="font-size:1.15rem;font-weight:700;color:var(--danger)">' + esc(e.message) + '</p><p><a class="lnk" href="/">回到點餐頁</a></p>');
    });
  }
  function loginCard() {
    message('<p style="font-size:1.15rem;font-weight:700">活動管理只有管理員能用，請先用寰宇會員登入。</p><button class="btn" id="in" style="margin-top:12px">用寰宇會員登入</button><p><a class="lnk" href="/">回到點餐頁</a></p>');
    $("in").onclick = function () { HJAuth.signIn("/admin").catch(function (e) { toast(e.message); }); };
  }

  // ───── 編輯活動 ─────
  var EMPTY = { title: "", startsAt: "", hidden: false, dateText: "", place: "", address: "", transport: "", serviceRate: 0.1, menu: [], upgrade: { enabled: false, price: 0, title: "是否升級套餐？", desc: "", tag: "套餐", drinkTitle: "選擇套餐飲品", drinks: [] } };

  function field(id, label, value, opt) {
    opt = opt || {};
    var tag = opt.area ? '<textarea class="inp" id="' + id + '" rows="' + (opt.rows || 3) + '">' + esc(value) + "</textarea>"
      : '<input class="inp" id="' + id + '" type="' + (opt.type || "text") + '" value="' + esc(value) + '"' + (opt.ph ? ' placeholder="' + esc(opt.ph) + '"' : "") + (opt.dis ? " disabled" : "") + (opt.extra || "") + ">";
    return '<label class="f"><span>' + label + (opt.hint ? " <small>" + opt.hint + "</small>" : "") + "</span>" + tag + "</label>";
  }
  function menuRow(m, i) {
    var ch = m.choice || { title: "", options: [] };
    return '<div class="mi" data-i="' + i + '" data-id="' + esc(m.id || "") + '"><div class="top"><input class="inp m-name" placeholder="餐點名稱" value="' + esc(m.name) + '"><input class="inp price m-price" type="number" inputmode="numeric" min="0" placeholder="價格" value="' + esc(m.price == null ? "" : m.price) + '"></div>' +
      '<input class="inp m-note" placeholder="括弧備註（只在選擇時顯示，例如：素食可）" value="' + esc(m.note || "") + '">' +
      '<input class="inp m-ct" placeholder="子選項標題（選填，例如：三杯杏鮑菇的高湯選擇）" value="' + esc(ch.title) + '">' +
      '<input class="inp m-co" placeholder="子選項，用、分隔（例如：葷、純素）" value="' + esc(ch.options.join("、")) + '">' +
      '<div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" class="tbtn m-up">上移</button><button type="button" class="tbtn red m-del">刪除這道</button></div></div>';
  }

  /** ev＝要編輯的活動（null＝新增）；from＝以哪一場為範本。 */
  function edit(ev, from) {
    var src = ev || from || EMPTY;
    var isNew = !ev;
    window.scrollTo(0, 0);
    var u = src.upgrade;
    root.innerHTML = '<form id="f" class="card pad" novalidate style="display:flex;flex-direction:column;gap:16px">' +
      "<h2 style=\"margin:0;font-size:1.25rem\">" + (isNew ? "新增活動" : "編輯活動") + "</h2>" +
      (isNew ? field("f-id", "網址代號", from ? "" : "", { ph: "例如 pgc-0120", hint: "英文小寫、數字、-；網址會是 /e/代號" }) : '<p style="margin:0;color:var(--text-muted)">網址：<a class="lnk" href="/e/' + esc(ev.id) + '">/e/' + esc(ev.id) + "</a></p>") +
      field("f-title", "活動標題", src.title, { ph: "例如：新竹PGC試營運 球敘晚餐交流" }) +
      field("f-date", "日期時間（顯示在標題下方）", src.dateText, { ph: "12/15 (二) 17:30" }) + field("f-starts", "開始時間", src.startsAt, { type: "datetime-local", hint: "首頁顯示開始時間最晚的那一場" }) +
      field("f-place", "地點", src.place, { ph: "奕家親餐廳 2F" }) +
      field("f-addr", "地址", src.address) +
      field("f-trans", "交通", src.transport, { area: true, rows: 2 }) +
      field("f-rate", "服務費（%）", Math.round((src.serviceRate || 0) * 1000) / 10, { type: "number", extra: ' inputmode="decimal" min="0" max="50"' }) +
      '<div class="f"><span>菜單</span><div id="menu" style="display:flex;flex-direction:column;gap:10px">' + src.menu.map(menuRow).join("") + '</div><button type="button" class="tbtn" id="add-dish">＋ 新增餐點</button></div>' +
      '<div class="f"><label style="display:flex;align-items:center;gap:8px;font-weight:800"><input type="checkbox" id="u-on"' + (u.enabled ? " checked" : "") + ' style="width:20px;height:20px;accent-color:var(--accent)">提供升級套餐</label>' +
      '<div id="u-box" class="mi" style="' + (u.enabled ? "" : "display:none") + '"><div class="grid2">' + field("u-price", "加價", u.price, { type: "number", extra: ' inputmode="numeric" min="0"' }) + field("u-tag", "清單標籤", u.tag) + "</div>" +
      field("u-title", "問題", u.title) + field("u-desc", "說明", u.desc, { ph: "精緻蛋糕＋飲品" }) + field("u-dt", "飲品標題", u.drinkTitle) +
      field("u-drinks", "飲品", u.drinks.join("\n"), { area: true, rows: 6, hint: "一行一種；「熱」開頭顯示紅字、「冰」開頭顯示藍字" }) + "</div></div>" +
      '<label style="display:flex;align-items:center;gap:8px;font-weight:700"><input type="checkbox" id="f-hidden"' + (src.hidden ? " checked" : "") + ' style="width:20px;height:20px;accent-color:var(--accent)">不在首頁出現（只有知道網址的人能開）</label>' +
      '<p class="err hidden" id="f-err"></p>' +
      (isNew ? "" : '<div style="display:flex;gap:8px;flex-wrap:wrap"><button type="button" class="tbtn" id="copy-ev">以這場為範本新增</button><button type="button" class="tbtn red" id="del-ev">刪除活動</button></div>') +
      '<div class="foot"><button type="button" class="b-cancel" id="f-cancel">取消</button><button type="submit" class="b-save" id="f-save">儲存</button></div></form>';

    var menuBox = $("menu");
    $("add-dish").onclick = function () { menuBox.insertAdjacentHTML("beforeend", menuRow({ name: "", price: "" }, menuBox.children.length)); };
    menuBox.onclick = function (e) {
      var row = e.target.closest(".mi");
      if (!row) return;
      if (e.target.classList.contains("m-del")) row.remove();
      if (e.target.classList.contains("m-up") && row.previousElementSibling) row.parentNode.insertBefore(row, row.previousElementSibling);
    };
    $("u-on").onchange = function () { $("u-box").style.display = this.checked ? "" : "none"; };

    function collect() {
      var menu = Array.prototype.map.call(menuBox.children, function (r) {
        var opts = r.querySelector(".m-co").value.split(/[、,，\n]/).map(function (x) { return x.trim(); }).filter(Boolean);
        var m = { id: r.getAttribute("data-id") || "", name: r.querySelector(".m-name").value.trim(), note: r.querySelector(".m-note").value.trim(), price: Number(r.querySelector(".m-price").value || 0) };
        if (opts.length) m.choice = { title: r.querySelector(".m-ct").value.trim(), options: opts };
        return m;
      });
      return {
        id: isNew ? $("f-id").value.trim().toLowerCase() : ev.id,
        title: $("f-title").value.trim(),
        startsAt: $("f-starts").value,
        hidden: $("f-hidden").checked,
        config: {
          dateText: $("f-date").value.trim(), place: $("f-place").value.trim(), address: $("f-addr").value.trim(), transport: $("f-trans").value.trim(),
          serviceRate: Number($("f-rate").value || 0) / 100,
          menu: menu,
          upgrade: { enabled: $("u-on").checked, price: Number($("u-price").value || 0), tag: $("u-tag").value.trim(), title: $("u-title").value.trim(), desc: $("u-desc").value.trim(), drinkTitle: $("u-dt").value.trim(), drinks: $("u-drinks").value.split("\n").map(function (x) { return x.trim(); }).filter(Boolean) },
        },
      };
    }
    var start = JSON.stringify(collect());
    var dirty = function () { return JSON.stringify(collect()) !== start; };
    dirtyFn = dirty;
    history.pushState({ a: 1 }, "");
    guard = function () { if (dirty()) askLeave(); else leave(); };
    function leave() { guard = null; dirtyFn = null; skipPop++; history.back(); showList(); }
    function askLeave() {
      var p = openModal('<h3>有修改還沒儲存</h3><p class="d">要怎麼處理這次的修改？</p><div class="acts" style="flex-direction:column"><button class="b-save" id="l-save">儲存</button><button class="b-cancel" id="l-drop">放棄修改</button><button class="b-plain" id="l-stay">繼續編輯</button></div>');
      p.querySelector("#l-save").onclick = function () { closeModal(); save(); };
      p.querySelector("#l-drop").onclick = function () { closeModal(); leave(); };
      p.querySelector("#l-stay").onclick = closeModal;
    }
    $("f-cancel").onclick = guard;
    function save() {
      var d = collect(), err = $("f-err");
      var msg = isNew && !/^[a-z0-9][a-z0-9-]{1,39}$/.test(d.id) ? "網址代號只能用英文小寫、數字與 -（2～40 個字）" : !d.title ? "請輸入活動標題" : !d.config.menu.filter(function (m) { return m.name; }).length ? "菜單至少要有一項" : "";
      if (msg) { err.textContent = msg; err.classList.remove("hidden"); err.scrollIntoView({ block: "center" }); return; }
      $("f-save").disabled = true;
      api(isNew ? "POST" : "PUT", isNew ? "/admin/events" : "/admin/events/" + ev.id, d).then(function () {
        toast("已儲存");
        start = JSON.stringify(collect());
        return load().then(leave);
      }, function (e) { $("f-save").disabled = false; err.textContent = e.message; err.classList.remove("hidden"); err.scrollIntoView({ block: "center" }); });
    }
    $("f").addEventListener("submit", function (e) { e.preventDefault(); save(); });
    if (!isNew) {
      $("copy-ev").onclick = function () {
        if (dirty()) { toast("請先儲存或取消這次的修改"); return; }
        guard = null; dirtyFn = null; skipPop++; history.back();
        var copy = JSON.parse(JSON.stringify(ev));
        copy.title = ""; copy.startsAt = ""; copy.dateText = "";
        edit(null, copy);
      };
      $("del-ev").onclick = function () {
        var p = openModal('<h3>刪除「' + esc(ev.title) + '」？</h3><p class="d">這場活動與它的 ' + ev.orderCount + ' 份點餐都會從清單消失，網址也打不開。</p><input class="ok-in" placeholder="請輸入 ok 才能按確定" autocomplete="off" autocapitalize="off"><div class="acts"><button class="b-cancel" id="d-no">取消</button><button class="b-danger" id="d-yes" disabled>確定刪除</button></div>');
        p.querySelector(".ok-in").oninput = function () { p.querySelector("#d-yes").disabled = this.value.trim().toLowerCase() !== "ok"; };
        p.querySelector("#d-no").onclick = closeModal;
        p.querySelector("#d-yes").onclick = function () {
          api("DELETE", "/admin/events/" + ev.id).then(function () {
            closeModal(); toast("已刪除活動");
            start = JSON.stringify(collect());
            return load().then(leave);
          }, function (e) { toast(e.message); });
        };
      };
    }
  }

  HJAuth.restore().then(function (ok) {
    if (ok || HJAuth.hasLogin()) return load();
    return HJAuth.ssoCheck().then(function (went) { if (!went) loginCard(); });
  });
})();
