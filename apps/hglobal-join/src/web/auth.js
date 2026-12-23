/*
 * 中央會員登入（精簡網頁版；輕量網頁版 App 專用，不拖進 React Native）。
 * 對應關係（行為要和這兩份一致，改一邊記得看另一邊）：
 *   packages/ui/src/lib/central-client.ts：createCentralRequest → central()、createTokenVault → store／withLock
 *   apps/homework-app/src/central/auth.ts 的網頁部分：restore、refresh、accessToken、signIn、handleWebReturn、ssoCheck、signOutAll、deleteAccount
 * 登入永久維持（杜杜龍 2026-12-12）：憑證放 localStorage（關分頁、關瀏覽器都還是登入）；跨分頁換發用 navigator.locks 加鎖；
 * 只有會員中心回 401 invalid_refresh 才清除登入；不清空 localStorage、不把版本號綁進登入資料、鍵名不可改。
 */
(function () {
  var CENTRAL = "https://id.hglobal1985.com";
  var APP_ID = "hglobal-join";
  // 中央登記的網頁版來源（其他網址中央不接受登入回傳）；正式網址 join.hglobal1985.com（2026-12-16 起）
  var ORIGINS = ["https://join.hglobal1985.com", "https://hglobal-join.hglobal1985-static.workers.dev"];
  var K = { access: "hglobal-join.access", accessExp: "hglobal-join.access-exp", refresh: "hglobal-join.refresh", pending: "hglobal-join.pending", ssoWeb: "hglobal-join.sso", ssoCheckAt: "hglobal-join.sso-check-at", back: "hglobal-join.back" };
  var UPGRADING = "網站正在升級中，請3分鐘後再試";

  function ls() { try { return window.localStorage; } catch (e) { return null; } }
  function ss() { try { return window.sessionStorage; } catch (e) { return null; } }
  function get(k) { try { var s = ls(); return s ? s.getItem(k) : null; } catch (e) { return null; } }
  function set(k, v) { try { var s = ls(); if (!s) return; if (v) s.setItem(k, v); else s.removeItem(k); } catch (e) {} }
  function putTemp(k, v) { try { ss() && ss().setItem(k, v); } catch (e) {} set(k, v); }
  function peekTemp(k) { try { return (ss() && ss().getItem(k)) || get(k); } catch (e) { return null; } }
  function takeTemp(k) { var v = null; try { v = ss() && ss().getItem(k); ss() && ss().removeItem(k); } catch (e) {} v = v || get(k); set(k, null); return v; }

  function CentralError(status, code, message) { this.status = status; this.code = code; this.message = message; }
  var FRIENDLY = { app_unavailable: UPGRADING, account_disabled: "這個帳號已停用，請聯絡客服", rate_limited: "操作太頻繁，請稍後再試" };
  function central(path, method, body, token) {
    var headers = {};
    if (body) headers["content-type"] = "application/json";
    if (token) headers.authorization = "Bearer " + token;
    return fetch(CENTRAL + path, { method: method || "GET", headers: headers, body: body ? JSON.stringify(body) : undefined }).then(function (res) {
      if (res.ok) return res.status === 204 ? null : res.json();
      return res.json().catch(function () { return null; }).then(function (b) {
        var e = (b && b.error) || {};
        var code = e.code || "central_error";
        throw new CentralError(res.status, code, FRIENDLY[code] || e.message || "登入失敗，請再試一次");
      });
    }, function () {
      throw new CentralError(0, "network", navigator.onLine === false ? "目前沒有連上網路，請檢查網路後再試" : UPGRADING);
    });
  }

  function memberOfToken(t) {
    try {
      var p = t.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
      return JSON.parse(atob(p + "===".slice((p.length + 3) % 4))).sub || null;
    } catch (e) { return null; }
  }

  // 會員中心回 5xx、429、逾時、斷線＝「暫時不知道」（不是登出；串接指令 2026-12-23.1，和 packages/server-shared/src/central-ask.ts 同一個判斷）
  function isUnknown(status) { return !status || status >= 500 || status === 429 || status === 408; }
  function wait(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
  /** 照對方說的秒數（Retry-After），最少 1 秒、最多 5 秒。 */
  function waitOf(res) { return Math.min(5000, Math.max(1000, (Number(res.headers.get("retry-after")) || 0) * 1000)); }

  var access = null, accessExp = 0, memberId = null, inflight = null, listeners = [];
  // 換憑證時會員中心沒有回答：這個時間以前先不要再換
  var unknownUntil = 0;
  function emit() { listeners.forEach(function (f) { try { f(); } catch (e) {} }); }

  function saveTokens(t) {
    access = t.access_token;
    accessExp = Date.now() + Math.max(60, (t.expires_in || 600) - 30) * 1000;
    memberId = (t.user && t.user.member_id) || memberOfToken(t.access_token);
    set(K.refresh, t.refresh_token);
    set(K.access, t.access_token);
    set(K.accessExp, String(accessExp));
  }
  function clearLocal() {
    access = null; accessExp = 0; memberId = null;
    set(K.refresh, null); set(K.access, null); set(K.accessExp, null);
  }

  /** 跨分頁加鎖：同一時間只有一個分頁在換發。 */
  function withLock(fn) {
    var locks = navigator.locks;
    return locks && locks.request ? locks.request("hglobal.hglobal-join.refresh", fn) : fn();
  }
  // 別的分頁換發或登出時，這個分頁的記憶體跟著更新
  window.addEventListener("storage", function (e) {
    if (e.key === null || e.key === K.access || e.key === K.refresh) {
      access = null; accessExp = 0;
      if (!get(K.refresh)) { memberId = null; emit(); }
    }
  });

  /** 換憑證只是查詢：會員中心一瞬間沒回答時隔一下再問，最多 3 次；問得太頻繁（429）就先停。 */
  function askRefresh(rt, n) {
    return central("/v1/auth/refresh", "POST", { refresh_token: rt }).catch(function (e) {
      if (n >= 3 || !isUnknown(e.status) || e.status === 429) throw e;
      return wait(n * 1000).then(function () { return askRefresh(rt, n + 1); });
    });
  }

  function refresh() {
    if (inflight) return inflight;
    var stale = access;
    inflight = withLock(function () {
      var savedAccess = get(K.access);
      var savedExp = Number(get(K.accessExp) || 0);
      if (savedAccess && savedAccess !== stale && savedExp > Date.now()) {
        access = savedAccess; accessExp = savedExp; memberId = memberOfToken(savedAccess);
        return true;
      }
      var rt = get(K.refresh);
      if (!rt || Date.now() < unknownUntil) return false;
      return askRefresh(rt, 1).then(function (t) { unknownUntil = 0; saveTokens(t); return true; }, function (e) {
        // 只有會員中心明確說這張憑證無效才登出；其他（升級中、斷線、忙碌）一律保留登入
        if (e && e.status === 401 && e.code === "invalid_refresh") { clearLocal(); emit(); }
        else if (e && isUnknown(e.status)) unknownUntil = Date.now() + 3000;
        return false;
      });
    }).then(function (ok) { setTimeout(function () { inflight = null; }, 0); return ok; }, function () { setTimeout(function () { inflight = null; }, 0); return false; });
    return inflight;
  }

  /** 開機：讀回保存的登入。回傳是否有登入（換發暫時失敗但長期憑證還在也算有登入）。 */
  function restore() {
    var a = get(K.access), exp = Number(get(K.accessExp) || 0);
    if (a && exp > Date.now()) { access = a; accessExp = exp; memberId = memberOfToken(a); return Promise.resolve(true); }
    var rt = get(K.refresh);
    if (!rt) return Promise.resolve(false);
    if (a) memberId = memberOfToken(a);
    return refresh().then(function (ok) { return ok || !!get(K.refresh); });
  }

  function accessToken() {
    if (access && accessExp > Date.now()) return Promise.resolve(access);
    if (!get(K.refresh)) return Promise.resolve(null);
    return refresh().then(function (ok) { return ok ? access : null; });
  }

  /**
   * 呼叫自己的後端（點餐頁、管理頁、邀請頁共用）：自動帶登入憑證；401 先換新的憑證再送一次；讀取遇到 503 照秒數再問一次（寫入不自動重送）。
   * 有登入但這一刻換不到憑證（會員中心沒有回答）時，被說「沒登入／沒權限」不算數，改成「網站正在升級中」（2026-12-23）。
   */
  function send(method, path, headers, body, tried) {
    var h = {};
    for (var k in headers || {}) h[k] = headers[k];
    if (body) h["content-type"] = "application/json";
    return accessToken().then(function (t) {
      if (t) h.authorization = "Bearer " + t;
      return fetch("/api" + path, { method: method, headers: h, body: body ? JSON.stringify(body) : undefined }).then(function (res) {
        if (res.status === 401 && t && !tried) {
          return refresh().then(function (ok) { return ok ? send(method, path, headers, body, true) : settle(res, !!get(K.refresh)); });
        }
        if (res.status === 503 && method === "GET" && !tried) return wait(waitOf(res)).then(function () { return send(method, path, headers, body, true); });
        return settle(res, !t && !!get(K.refresh));
      });
    });
  }
  function settle(res, pending) {
    if (!pending || (res.status !== 401 && res.status !== 403)) return res;
    return res.clone().json().catch(function () { return null; }).then(function (d) {
      if (d && d.error && d.error.code === "closed") return res; // 點餐已關閉：這是活動的狀態，不是權限
      return new Response(JSON.stringify({ ok: false, error: { code: "identity_busy", message: UPGRADING } }), { status: 503, headers: { "content-type": "application/json" } });
    });
  }

  function loginAvailable() { return ORIGINS.indexOf(location.origin) >= 0; }
  function returnUrl() { return location.origin + "/auth/done"; }
  function hex(s) {
    return crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)).then(function (b) {
      return Array.prototype.map.call(new Uint8Array(b), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
    });
  }
  function randomState() {
    return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(16)), function (x) { return ("0" + x.toString(16)).slice(-2); }).join("");
  }
  function startRelay(purpose, back) {
    return central("/v1/auth/nonce", "POST", { app_id: APP_ID }).then(function (r) {
      var pending = { nonce: r.nonce, state: randomState(), purpose: purpose, back: back || location.pathname + location.search, created: Date.now() };
      var path = purpose === "sso" ? "/auth/sso/check" : "/auth/google/start";
      return hex(r.nonce).then(function (h) {
        return { pending: pending, url: CENTRAL + path + "?app_id=" + APP_ID + "&nonce=" + h + "&return=" + encodeURIComponent(returnUrl()) + "&state=" + pending.state };
      });
    });
  }

  /** 按「用寰宇會員登入」：整頁導向中央（Google 登入），回來落在 /auth/done。 */
  function signIn(back) {
    if (!loginAvailable()) return Promise.reject(new CentralError(0, "origin", "這個網址還不能登入，請改用正式網址"));
    return startRelay("login", back).then(function (r) { putTemp(K.pending, JSON.stringify(r.pending)); location.assign(r.url); });
  }

  function ssoStart() {
    if (!access) return Promise.resolve(null);
    var prev = ss() && ss().getItem(K.ssoWeb);
    return central("/v1/auth/sso/start", "POST", prev ? { previous_sso_token: prev } : {}, access).then(function (r) {
      try { ss() && ss().setItem(K.ssoWeb, r.sso_token); } catch (e) {}
      return r.sso_token;
    }, function () { return null; });
  }

  /** /auth/done：處理從中央回來的登入結果。回傳要導回的路徑（"" 表示已經再導去中央）。 */
  function handleWebReturn() {
    var hash = location.hash.charAt(0) === "#" ? location.hash.slice(1) : "";
    if (!hash) return Promise.resolve({ back: takeTemp(K.back) || "/" });
    var q = new URLSearchParams(hash);
    history.replaceState(null, "", location.pathname + location.search);
    if (q.get("sso_adopted")) return Promise.resolve({ back: takeTemp(K.back) || "/" });
    var raw = takeTemp(K.pending), pending = null;
    try { pending = raw ? JSON.parse(raw) : null; } catch (e) { pending = null; }
    if (!pending || pending.state !== q.get("state")) {
      if (q.get("sso_none")) return Promise.resolve({ back: "/" });
      return Promise.reject(new CentralError(400, "state", "登入逾時，請再試一次"));
    }
    if (pending.purpose === "sso") {
      var code = q.get("sso_code"), who = q.get("sso_member");
      if (q.get("sso_none") || !code || !who || who === memberId) return Promise.resolve({ back: pending.back });
      return central("/v1/auth/sso/web-exchange", "POST", { app_id: APP_ID, code: code, nonce: pending.nonce }).then(function (t) {
        saveTokens(t); emit(); return { back: pending.back };
      }, function () { return { back: pending.back }; });
    }
    if (q.get("error") || !q.get("id_token")) return Promise.reject(new CentralError(400, q.get("error") || "cancelled", "登入沒有完成，請再試一次"));
    return central("/v1/auth/google", "POST", { app_id: APP_ID, id_token: q.get("id_token"), nonce: pending.nonce, device_label: "網頁版" }).then(function (t) {
      saveTokens(t);
      set(K.ssoCheckAt, String(Date.now()));
      emit();
      // 讓中央記住這個瀏覽器（其他寰宇網頁版自動登入）
      return ssoStart().then(function (sso) {
        if (!sso) return { back: pending.back };
        return central("/v1/auth/sso/web-code", "POST", { sso_token: sso }).then(function (r) {
          putTemp(K.back, pending.back);
          location.assign(CENTRAL + "/auth/sso/adopt?c=" + r.code + "&app_id=" + APP_ID + "&return=" + encodeURIComponent(returnUrl()));
          return { back: "" };
        }, function () { return { back: pending.back }; });
      });
    });
  }

  /**
   * 共用登入檢查：在別的寰宇 App 登入過就自動登入。只在「還沒登入」時做，而且一天最多問一次
   * （整頁導向中央再回來；大家從 LINE 點進來，速度優先）。回傳 true 表示已導向。
   */
  function ssoCheck() {
    if (!loginAvailable() || memberId || get(K.refresh) || location.pathname.indexOf("/auth/") === 0) return Promise.resolve(false);
    var last = Number(get(K.ssoCheckAt) || 0);
    if (Date.now() - last < 86400000 || peekTemp(K.pending)) return Promise.resolve(false);
    set(K.ssoCheckAt, String(Date.now()));
    return startRelay("sso").then(function (r) { putTemp(K.pending, JSON.stringify(r.pending)); location.assign(r.url); return true; }, function () { return false; });
  }

  /** 登出（所有寰宇 App 一起登出，和其他 App 相同）。 */
  function signOutAll() {
    var token = access;
    var done = function () {
      try { ss() && ss().removeItem(K.ssoWeb); } catch (e) {}
      clearLocal(); emit();
      if (loginAvailable()) location.assign(CENTRAL + "/auth/sso/logout?app_id=" + APP_ID + "&return=" + encodeURIComponent(location.origin + "/"));
    };
    return (token ? central("/v1/auth/logout", "POST", {}, token) : Promise.resolve()).then(done, done);
  }

  /** 刪除帳號（畫面上已要求輸入 ok）。 */
  function deleteAccount() {
    return accessToken().then(function (t) {
      if (!t) throw new CentralError(401, "unauthenticated", "請先登入");
      return central("/v1/me/delete-account", "POST", {}, t);
    }).then(function () { clearLocal(); emit(); });
  }

  window.HJAuth = {
    restore: restore,
    accessToken: accessToken,
    send: send,
    member: function () { return memberId; },
    hasLogin: function () { return !!get(K.refresh); },
    onChange: function (f) { listeners.push(f); },
    signIn: signIn,
    signOutAll: signOutAll,
    deleteAccount: deleteAccount,
    ssoCheck: ssoCheck,
    handleWebReturn: handleWebReturn,
    loginAvailable: loginAvailable,
  };
})();
