/*
 * 管理員邀請頁 /admin-invite/<代碼>（杜杜龍 2026-12-16：管理員一律在 App 內用邀請網址新增）。
 * 沒登入先走中央登入（回來還是這一頁）；登入後按「接受」就成為管理員。
 */
(function () {
  "use strict";
  var box = document.getElementById("box");
  var code = (location.pathname.split("/")[2] || "").toLowerCase();
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function show(html) { box.innerHTML = html; }
  var BIG = 'style="font-size:1.2rem;font-weight:800;margin:8px 0 16px"';
  function call(method, path) {
    return HJAuth.accessToken().then(function (t) {
      return fetch("/api" + path, { method: method, headers: t ? { authorization: "Bearer " + t } : {} });
    }).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (d) {
        if (!res.ok) { var e = new Error((d && d.error && d.error.message) || "網站正在升級中，請3分鐘後再試"); e.status = res.status; throw e; }
        return d;
      });
    });
  }
  function fail(msg) { show('<p ' + BIG + ' class="err">' + esc(msg) + '</p><a class="lnk" href="/" style="color:var(--accent);font-weight:700">回到點餐頁</a>'); }
  function done() { show('<p ' + BIG + '>🎉 你已經是管理員了</p><a class="btn" href="/admin" style="text-decoration:none">前往活動管理</a><p style="margin-top:14px;color:var(--text-muted)">在點餐頁按「大家都點什麼？」旁的齒輪，也能開啟管理員模式。</p>'); }
  function render(info, loggedIn) {
    if (info.already && loggedIn) return done();
    if (info.state === "used") return fail("這個邀請網址已經被使用過了，請向邀請人要新的網址");
    if (info.state === "expired") return fail("這個邀請網址已經超過 24 小時，請向邀請人要新的網址");
    var who = info.inviter ? "「" + esc(info.inviter) + "」" : "管理員";
    if (!loggedIn) {
      show('<p ' + BIG + '>' + who + '邀請你成為寰宇點餐系統的管理員</p><p style="color:var(--text-muted);margin:0 0 16px">請先用寰宇會員登入，登入後回到這頁按「接受」。</p><button class="btn" id="in">用寰宇會員登入</button>');
      document.getElementById("in").onclick = function () { HJAuth.signIn(location.pathname).catch(function (e) { fail(e.message); }); };
      return;
    }
    show('<p ' + BIG + '>' + who + '邀請你成為寰宇點餐系統的管理員</p><p style="color:var(--text-muted);margin:0 0 16px">管理員可以管理活動、關閉點餐、編輯所有人的點餐、邀請其他管理員。</p><button class="btn" id="ok">接受</button>');
    document.getElementById("ok").onclick = function () {
      this.disabled = true;
      call("POST", "/admin-invite/" + code + "/accept").then(done, function (e) { fail(e.status === 401 ? "登入已失效，請重新整理後再試" : e.message); });
    };
  }
  HJAuth.restore().then(function (ok) {
    var loggedIn = ok || HJAuth.hasLogin();
    return call("GET", "/admin-invite/" + code).then(function (info) { render(info, loggedIn); }, function (e) { fail(e.message); });
  });
})();
