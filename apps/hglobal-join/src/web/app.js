/*
 * 寰宇點餐系統：點餐頁（原生 JS，不用框架；從舊版 dinner_order_form.html 完整移植，資料改走本站 API）。
 * 速度：伺服器把活動與點餐資料直接放進網頁（window.__BOOT）立即顯示；本機也存一份（localStorage），下次先顯示再更新。
 */
(function () {
  "use strict";
  var $ = function (id) { return document.getElementById(id); };
  var B = window.__BOOT || {};
  var UPGRADING = "網站正在升級中，請3分鐘後再試";
  var DEFAULT_NOTICE = "點餐已截止\n謝謝大家！";
  var UNDO_MS = 10 * 60 * 1000;

  var ev = null, orders = [], mine = new Set(), device = "", member = null, isAdmin = false, adminMode = false;
  var menuSig = "";

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return "&#" + c.charCodeAt(0) + ";"; }); }
  function money(n) { return "$" + Number(n || 0).toLocaleString(); }
  function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }

  // ───── 裝置編號（沒登入時認「自己的點餐」；localStorage＋cookie 兩邊都存） ─────
  (function initDevice() {
    var saved = lsGet("hj.device");
    device = /^[a-z0-9]{16,40}$/.test(saved || "") ? saved : (B.device || "");
    if (!device) device = Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(12)), function (b) { return ("0" + b.toString(36)).slice(-2); }).join("");
    lsSet("hj.device", device);
    document.cookie = "hj_dev=" + device + "; path=/; max-age=34560000; SameSite=Lax; Secure";
  })();

  // ───── 呼叫 API ─────
  function api(method, path, body) {
    return HJAuth.send(method, path, { "x-hj-device": device }, body).then(function (res) {
      return res.json().catch(function () { return null; }).then(function (d) {
        if (d && d.event && d.orders) applyState(d);
        if (!res.ok) {
          var e = new Error((d && d.error && d.error.message) || UPGRADING);
          e.code = d && d.error && d.error.code;
          e.status = res.status;
          throw e;
        }
        return d;
      });
    }, function (e) {
      if (e && e.status) throw e;
      var err = new Error(navigator.onLine === false ? "目前沒有連上網路，請檢查網路後再試" : UPGRADING);
      err.code = "network";
      throw err;
    });
  }

  function applyState(d) {
    ev = d.event;
    orders = d.orders.slice().sort(function (a, b) { return a.at - b.at; });
    mine = new Set(d.mine || []);
    lsSet("hj.cache." + ev.id, JSON.stringify({ event: d.event, orders: d.orders, mine: d.mine }));
    renderAll();
  }

  // ───── 小工具：提示、復原列 ─────
  var toastTimer = null;
  function toast(msg) {
    var t = $("toast");
    t.textContent = msg;
    t.style.display = "block";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.style.display = "none"; }, 2400);
  }
  var undoStack = [], undoTimer = null;
  function pushUndo(msg, ids) {
    if (!ids.length) return;
    undoStack.push({ msg: msg, ids: ids, expires: Date.now() + UNDO_MS });
    renderUndo();
  }
  function renderUndo() {
    var now = Date.now();
    undoStack = undoStack.filter(function (u) { return u.expires > now; });
    clearTimeout(undoTimer);
    var bar = $("undo");
    if (!undoStack.length) { bar.style.display = "none"; $("toast").classList.remove("up"); return; }
    var top = undoStack[undoStack.length - 1];
    var mins = Math.max(1, Math.ceil((top.expires - now) / 60000));
    $("undo-msg").textContent = top.msg + "（" + mins + " 分鐘內可復原" + (undoStack.length > 1 ? "，共 " + undoStack.length + " 筆" : "") + "）";
    bar.style.display = "flex";
    $("toast").classList.add("up");
    undoTimer = setTimeout(renderUndo, Math.min(30000, top.expires - now + 50));
  }
  $("undo-btn").onclick = function () {
    var item = undoStack.pop();
    renderUndo();
    if (!item || item.expires <= Date.now()) return;
    toast(item.ids.length > 1 ? "復原中…（" + item.ids.length + " 份）" : "復原中…");
    api("POST", "/orders/restore", { ids: item.ids }).then(function (d) {
      toast(d.restored ? "已復原" : "已經超過可以復原的時間");
    }, function (e) { toast(e.message); });
  };
  $("undo-close").onclick = function () { undoStack = []; renderUndo(); };

  // ───── 上一頁／返回手勢：一律先攔（CLAUDE.md 規定） ─────
  var layers = [], skipPop = 0;
  function pushLayer(onBack) { layers.push(onBack); history.pushState({ hj: layers.length }, ""); }
  // 同一輪移除好幾層時合併成一次 history.go(-n)（連續呼叫 history.back() 有些瀏覽器只會退一次）
  var pendingBack = 0;
  function dropLayer(fn) {
    var i = layers.lastIndexOf(fn);
    if (i < 0) return;
    layers.splice(i, 1);
    if (!pendingBack) setTimeout(function () { var n = pendingBack; pendingBack = 0; skipPop++; history.go(-n); }, 0);
    pendingBack++;
  }
  window.addEventListener("popstate", function () {
    if (skipPop > 0) { skipPop--; return; }
    var fn = layers.pop();
    if (fn && fn() === false) { layers.push(fn); history.pushState({ hj: layers.length }, ""); }
  });

  // ───── 視窗（放在剛點的那一列附近） ─────
  var modalBack = null;
  function openModal(html, anchor, onBack) {
    var m = $("modal"), p = $("panel");
    p.innerHTML = html;
    m.classList.remove("hidden");
    p.style.marginTop = "0px";
    var vh = window.innerHeight, ph = p.offsetHeight;
    var top = anchor ? anchor.getBoundingClientRect().top - 60 : (vh - ph) / 2;
    p.style.marginTop = Math.max(12, Math.min(top, vh - ph - 12)) + "px";
    modalBack = function () { var r = onBack ? onBack() : (hideModal(), true); if (r !== false) modalBack = null; return r; };
    pushLayer(modalBack);
    return p;
  }
  function hideModal() { $("modal").classList.add("hidden"); $("panel").innerHTML = ""; }
  function closeModal() { hideModal(); if (modalBack) { var f = modalBack; modalBack = null; dropLayer(f); } }
  $("modal").addEventListener("click", function (e) { var f = modalBack; if (e.target === $("modal") && f && f() !== false) dropLayer(f); });

  /** 高度危險動作：要打字輸入 ok 才能按確定（本專案規定）。 */
  function wireOk(p, btnId) {
    var inp = p.querySelector(".ok-in"), btn = p.querySelector("#" + btnId);
    if (!inp) return;
    btn.disabled = true;
    inp.addEventListener("input", function () { btn.disabled = inp.value.trim().toLowerCase() !== "ok"; });
  }
  var OK_FIELD = '<input class="ok-in" placeholder="請輸入 ok 才能按確定" autocomplete="off" autocapitalize="off">';

  // ───── 顯示 ─────
  function drinkHtml(d) {
    var f = d.charAt(0);
    if (f === "熱") return '<span class="hot">熱</span>' + esc(d.slice(1));
    if (f === "冰") return '<span class="ice">冰</span>' + esc(d.slice(1));
    return esc(d);
  }
  function choiceLabel(t) { return t.replace(/^.*的/, "").replace(/選擇$/, "") || t; }
  function choiceDishes() { return ev.menu.filter(function (m) { return m.choice; }); }

  function renderAll() {
    if (!ev) return;
    $("ev-title").textContent = ev.title;
    $("ev-sub").textContent = [ev.dateText, ev.place].filter(Boolean).join("｜");
    document.title = ev.title;
    $("venue-addr").classList.toggle("hidden", !ev.address);
    $("venue-addr").lastChild.textContent = ev.address;
    $("venue-trans").classList.toggle("hidden", !ev.transport);
    $("venue-trans").lastChild.textContent = ev.transport;
    $("venue-card").classList.toggle("hidden", !ev.address && !ev.transport);
    renderMenu();
    renderStatus();
    renderMine();
    renderSummary();
    renderAdmin();
    scheduleFit();
  }

  function renderMenu() {
    var sig = JSON.stringify([ev.menu, ev.upgrade, ev.serviceRate]);
    if (sig === menuSig) return;
    var keep = formValues();
    menuSig = sig;
    $("menu-options").innerHTML = ev.menu.map(function (m) {
      var item =
        '<div class="pick dish"><input type="radio" id="dish-' + esc(m.id) + '" name="dish" value="' + esc(m.id) + '">' +
        '<label for="dish-' + esc(m.id) + '"><span class="l"><span class="dot"></span><span class="nm" data-fit-group="dish">' + esc(m.name) +
        (m.note ? "<small>(" + esc(m.note) + ")</small>" : "") + '</span></span><span class="pr" data-fit-follow="dish">' + money(m.price) + "</span></label></div>";
      if (m.choice) {
        item += '<div class="choice hidden" id="choice-' + esc(m.id) + '"><span class="sub-lbl">' + esc(m.choice.title) + '</span><div class="opts2">' +
          m.choice.options.map(function (o, i) {
            var id = "ch-" + esc(m.id) + "-" + i;
            return '<div class="pick"><input type="radio" id="' + id + '" name="choice-' + esc(m.id) + '" value="' + esc(o) + '"><label for="' + id + '"><span class="dot"></span><span class="t">' + esc(o) + "</span></label></div>";
          }).join("") + '</div><p class="err hidden" id="choice-err-' + esc(m.id) + '">請選擇' + esc(choiceLabel(m.choice.title)) + "：" + esc(m.choice.options.join("或")) + "</p></div>";
      }
      return item;
    }).join("");
    var u = ev.upgrade;
    $("upgrade-block").classList.toggle("hidden", !u.enabled);
    $("upgrade-title").textContent = u.title;
    $("upgrade-desc").textContent = (u.desc ? u.desc : "") + "（+" + money(u.price) + "）";
    $("drink-title").textContent = u.drinkTitle;
    $("drink-list").innerHTML = u.drinks.map(function (d, i) {
      return '<div class="pick"><input type="radio" id="drink-' + i + '" name="drink" value="' + esc(d) + '"><label for="drink-' + i + '"><span class="dot"></span><span class="t" data-fit-group="drink">' + drinkHtml(d) + "</span></label></div>";
    }).join("");
    var pct = Math.round(ev.serviceRate * 1000) / 10;
    $("fee-note").textContent = pct ? "以上餐點另加收 " + pct + "% 服務費" : "";
    $("fee-note").classList.toggle("hidden", !pct);
    setFormValues(keep);
    syncPanels();
  }

  function renderStatus() {
    var closed = ev.closed;
    $("closed-notice").classList.toggle("hidden", !closed);
    $("closed-notice-text").textContent = (ev.notice || "").trim() || DEFAULT_NOTICE;
    $("form-sec").classList.toggle("hidden", closed && !adminMode);
    $("status-btn").textContent = closed ? "開放點餐／改公告" : "關閉點餐";
    $("status-btn").className = "tbtn " + (closed ? "go" : "dark");
  }

  function orderTime(o) {
    var d = new Date(o.at), p = function (n) { return ("0" + n).slice(-2); };
    return '<span class="tm">' + (d.getMonth() + 1) + "/" + d.getDate() + "<br>" + p(d.getHours()) + ":" + p(d.getMinutes()) + "</span>";
  }
  function dishLabel(o) { return o.dishName + (o.choice ? "（" + o.choice + "）" : ""); }
  var ICON_EDIT = '<svg fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
  var ICON_DEL = '<svg fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" viewBox="0 0 24 24"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';

  /** 每人一行（最新在上）：時間、姓名（＋介紹人）、餐點、標籤（套餐／飲品／子選項）、金額、編輯／移除。 */
  function orderItem(o, opt) {
    var ref = o.referrer && o.referrer !== "無" ? o.referrer : "";
    var who = opt.referrer
      ? '<span class="who"><b>' + esc(o.name) + "</b><small>" + esc(ref) + "</small></span>"
      : '<span class="who1">' + esc(o.name) + "</span>";
    var tags = [];
    if (o.upgrade) tags.push('<span class="tag">' + esc(ev.upgrade.tag || "套餐") + "</span>");
    if (o.upgrade && o.drink) tags.push('<span class="tag d">' + esc(o.drink) + "</span>");
    if (o.choice) tags.push('<span class="tag c">' + esc(o.choice) + "</span>");
    return "<li>" + (opt.time ? orderTime(o) : "") +
      '<span class="mid">' + who +
      '<span class="what"><b>' + esc(o.dishName) + "</b>" + (tags.length ? '<span class="tags">' + tags.join("") + "</span>" : "") + "</span></span>" +
      (opt.price ? '<span class="amt">' + money(o.total) + "</span>" : "") +
      (opt.actions ? '<button type="button" class="ib e" data-edit="' + esc(o.id) + '" aria-label="編輯">' + ICON_EDIT + '</button><button type="button" class="ib" data-del="' + esc(o.id) + '" aria-label="移除">' + ICON_DEL + "</button>" : "") +
      "</li>";
  }

  function renderMine() {
    var list = orders.filter(function (o) { return mine.has(o.id); });
    $("mine").classList.toggle("hidden", !list.length);
    $("mine-count").textContent = list.length;
    $("mine-amount").textContent = money(list.reduce(function (s, o) { return s + o.total; }, 0));
    var canEdit = !ev.closed || isAdmin;
    $("mine-list").innerHTML = list.map(function (o) { return orderItem(o, { referrer: false, time: false, price: true, actions: canEdit }); }).reverse().join("");
  }

  function tallyCard(name, count, parts, wide) {
    return '<div class="tc' + (count ? " on" : "") + (wide ? " wide" : "") + '"><div class="h"><span class="n">' + esc(name) + '</span><span class="c">' + count + " 份</span></div>" +
      (parts.length ? '<div class="sub">' + parts.map(function (t) { return "<span>" + esc(t) + "</span>"; }).join("") + "</div>" : "") + "</div>";
  }
  function countParts(names, list, key, unknownLabel) {
    var extra = [];
    list.forEach(function (o) { if (o[key] && names.indexOf(o[key]) < 0 && extra.indexOf(o[key]) < 0) extra.push(o[key]); });
    var parts = names.concat(extra).map(function (n) { return [n, list.filter(function (o) { return o[key] === n; }).length]; })
      .filter(function (x) { return x[1] > 0; }).map(function (x) { return x[0] + " " + x[1]; });
    var none = list.filter(function (o) { return !o[key]; }).length;
    if (none && unknownLabel) parts.push(unknownLabel + " " + none);
    return parts;
  }

  function renderSummary() {
    var sub = orders.reduce(function (s, o) { return s + o.price + o.upgradePrice; }, 0);
    var fee = orders.reduce(function (s, o) { return s + o.fee; }, 0);
    $("total-count").textContent = orders.length;
    $("total-amount").textContent = money(sub + fee);
    $("f-sub").textContent = money(sub);
    $("f-fee").textContent = money(fee);
    $("f-total").textContent = money(sub + fee);
    $("f-rate").textContent = Math.round(ev.serviceRate * 1000) / 10 + "% 服務費";
    $("copy-btn").disabled = !orders.length;
    $("clear-btn").disabled = !orders.length;
    var ids = ev.menu.map(function (m) { return m.id; });
    var html = ev.menu.map(function (m) {
      var list = orders.filter(function (o) { return o.dishId === m.id; });
      return tallyCard(m.name, list.length, m.choice && list.length ? countParts(m.choice.options, list, "choice", "未選") : [], false);
    }).join("");
    // 菜單改過、已經不在菜單上的餐點也列出來（不會漏算）
    var gone = {};
    orders.forEach(function (o) { if (ids.indexOf(o.dishId) < 0) gone[o.dishName] = (gone[o.dishName] || 0) + 1; });
    Object.keys(gone).forEach(function (n) { html += tallyCard(n, gone[n], [], false); });
    var up = orders.filter(function (o) { return o.upgrade; });
    if (ev.upgrade.enabled || up.length) html += tallyCard((ev.upgrade.title || "").replace(/^是否|？$/g, "") + (ev.upgrade.desc ? "（" + ev.upgrade.desc + "）" : ""), up.length, countParts(ev.upgrade.drinks, up, "drink", ev.upgrade.drinks.length ? "未選飲品" : ""), true);
    $("tally").innerHTML = html;
    $("empty").classList.toggle("hidden", orders.length > 0);
    $("orders").classList.toggle("hidden", !orders.length);
    $("orders").innerHTML = orders.map(function (o) { return orderItem(o, { referrer: true, time: true, price: adminMode, actions: adminMode }); }).reverse().join("");
  }

  function renderAdmin() {
    $("gear").classList.toggle("on", adminMode);
    $("gear").setAttribute("aria-label", adminMode ? "管理員模式（點一下關閉）" : "管理員");
    $("admin-tools").classList.toggle("hidden", !adminMode);
    $("total-amount-wrap").classList.toggle("hidden", !adminMode);
    $("fees").classList.toggle("hidden", !adminMode);
    $("form-sec").classList.toggle("hidden", ev.closed && !adminMode);
  }

  // ───── 強制一行：放不下時自動縮小字體（LINE、大字體設定的手機也不換行） ─────
  function fitToWidth(el) {
    if (!el || !el.clientWidth) return;
    var targets = el.hasAttribute("data-fit-row") ? Array.prototype.slice.call(el.children) : [el];
    targets.forEach(function (t) { t.style.fontSize = ""; });
    for (var i = 0; i < 6 && el.scrollWidth > el.clientWidth + 1; i++) {
      var ratio = el.clientWidth / el.scrollWidth;
      targets.forEach(function (t) { t.style.fontSize = Math.max(10, parseFloat(getComputedStyle(t).fontSize) * ratio * 0.97) + "px"; });
    }
  }
  /** 同一組（例如所有餐點名稱）一起縮成相同字級，看起來一致。 */
  function fitGroup(name) {
    var members = Array.prototype.slice.call(document.querySelectorAll('[data-fit-group="' + name + '"]'));
    var all = members.concat(Array.prototype.slice.call(document.querySelectorAll('[data-fit-follow="' + name + '"]')));
    all.forEach(function (t) { t.style.fontSize = ""; });
    var visible = members.filter(function (m) { return m.clientWidth > 0; });
    if (!visible.length) return;
    for (var i = 0; i < 6; i++) {
      var ratio = Math.min.apply(null, visible.map(function (m) { return m.clientWidth / m.scrollWidth; }));
      if (ratio >= 0.995) break;
      var sizes = all.map(function (t) { return parseFloat(getComputedStyle(t).fontSize); });
      all.forEach(function (t, k) { t.style.fontSize = Math.max(10, sizes[k] * ratio * 0.97) + "px"; });
    }
  }
  var fitRaf = 0;
  function scheduleFit() {
    cancelAnimationFrame(fitRaf);
    fitRaf = requestAnimationFrame(function () {
      document.querySelectorAll("[data-fit],[data-fit-row]").forEach(fitToWidth);
      fitGroup("dish");
      fitGroup("drink");
    });
  }
  window.addEventListener("resize", scheduleFit);
  setTimeout(scheduleFit, 300);
  setTimeout(scheduleFit, 1200);

  // ───── 收合 ─────
  function wireToggle(btnId, bodyId, after) {
    $(btnId).addEventListener("click", function () {
      var open = $(btnId).getAttribute("aria-expanded") !== "true";
      $(btnId).setAttribute("aria-expanded", String(open));
      $(bodyId).classList.toggle("hidden", !open);
      if (after) after(open);
      scheduleFit();
    });
  }
  wireToggle("venue-toggle", "venue-body");
  wireToggle("mine-toggle", "mine-body");
  wireToggle("sum-toggle", "sum-body");
  function openSection(btnId, bodyId) { $(btnId).setAttribute("aria-expanded", "true"); $(bodyId).classList.remove("hidden"); }

  // ───── 點餐表單 ─────
  function selectedDish() { var r = document.querySelector('input[name="dish"]:checked'); return r ? ev.menu.filter(function (m) { return m.id === r.value; })[0] || null : null; }
  function formValues() {
    var dish = document.querySelector('input[name="dish"]:checked');
    var v = { name: $("guest-name").value, referrer: $("referrer-name").value, none: $("referrer-none").checked, dish: dish ? dish.value : "", upgrade: $("upgrade-yes").checked, drink: "", choice: "" };
    var d = document.querySelector('input[name="drink"]:checked');
    if (d) v.drink = d.value;
    var c = v.dish && document.querySelector('input[name="choice-' + v.dish + '"]:checked');
    if (c) v.choice = c.value;
    return v;
  }
  function setFormValues(v) {
    $("guest-name").value = v.name || "";
    $("referrer-name").value = v.none ? "" : v.referrer || "";
    $("referrer-none").checked = !!v.none;
    $("referrer-name").disabled = !!v.none;
    document.querySelectorAll('#menu-options input, #drink-list input').forEach(function (r) {
      r.checked = (r.name === "dish" && r.value === v.dish) || (r.name === "drink" && r.value === v.drink) || (r.name === "choice-" + v.dish && r.value === v.choice);
    });
    $("upgrade-yes").checked = !!v.upgrade;
    $("upgrade-no").checked = !v.upgrade;
  }
  function formDirty() { var v = formValues(); return !!(v.name.trim() && v.name.trim() !== autoName) || !!v.referrer.trim() || v.none || !!v.dish || v.upgrade; }

  function syncPanels() {
    var d = selectedDish();
    choiceDishes().forEach(function (m) {
      var show = !!d && d.id === m.id;
      var box = $("choice-" + m.id);
      if (box) box.classList.toggle("hidden", !show);
      if (!show && $("choice-err-" + m.id)) $("choice-err-" + m.id).classList.add("hidden");
    });
    var up = $("upgrade-yes").checked && ev.upgrade.drinks.length > 0;
    $("drink-options").classList.toggle("hidden", !up);
    if (!up) $("drink-error").classList.add("hidden");
    updatePreview();
    scheduleFit();
  }
  function updatePreview() {
    var d = selectedDish();
    if (!d) { $("price-preview").classList.add("hidden"); return; }
    var base = d.price + ($("upgrade-yes").checked ? ev.upgrade.price : 0);
    var fee = Math.round(base * ev.serviceRate);
    $("pp-detail").textContent = ev.serviceRate ? "小計 " + money(base) + " + 服務費 " + money(fee) : "小計 " + money(base);
    $("pp-total").textContent = "合計 " + money(base + fee);
    $("price-preview").classList.remove("hidden");
    scheduleFit();
  }
  $("order-form").addEventListener("change", function (e) {
    if (e.target.name === "dish" || e.target.name === "upgrade") syncPanels();
    if (e.target.name === "drink") $("drink-error").classList.add("hidden");
    if (/^choice-/.test(e.target.name || "")) { var er = $("choice-err-" + e.target.name.slice(7)); if (er) er.classList.add("hidden"); }
    guardForm();
  });
  $("order-form").addEventListener("input", guardForm);
  // 填了就把該欄的紅字提示收起來
  $("guest-name").addEventListener("input", function () { if ($("guest-name").value.trim()) $("name-error").classList.add("hidden"); });
  $("referrer-name").addEventListener("input", function () { if ($("referrer-name").value.trim()) $("referrer-error").classList.add("hidden"); });
  $("menu-options").addEventListener("change", function (e) { if (e.target.name === "dish") $("dish-error").classList.add("hidden"); });
  $("referrer-none").addEventListener("change", function () {
    var inp = $("referrer-name");
    if ($("referrer-none").checked) { inp.value = ""; inp.disabled = true; $("referrer-error").classList.add("hidden"); }
    else { inp.disabled = false; inp.focus(); }
  });
  $("referrer-name").addEventListener("input", function () { if ($("referrer-name").value.trim()) $("referrer-none").checked = false; });

  // 填到一半按上一頁／返回手勢：先問「送出／放棄／繼續填寫」
  var formLayer = null;
  function guardForm() {
    if (formLayer || !formDirty()) return;
    formLayer = function () {
      if (!formDirty()) { formLayer = null; return true; }
      setTimeout(askLeave, 0);
      return false;
    };
    pushLayer(formLayer);
  }
  function askLeave() {
    var p = openModal('<h3>還沒送出點餐</h3><p class="d">填好的內容還沒送出，要怎麼做？</p><div class="acts" style="flex-direction:column"><button class="b-save" id="lv-send">送出點餐</button><button class="b-cancel" id="lv-drop">放棄，離開這頁</button><button class="b-plain" id="lv-stay">繼續填寫</button></div>', null);
    p.querySelector("#lv-send").onclick = function () { closeModal(); $("order-form").requestSubmit ? $("order-form").requestSubmit() : $("submit-btn").click(); };
    p.querySelector("#lv-stay").onclick = closeModal;
    p.querySelector("#lv-drop").onclick = function () {
      hideModal();
      modalBack = null;
      var n = layers.length;
      layers = [];
      formLayer = null;
      leaving = true;
      skipPop++;
      setTimeout(function () { skipPop = 0; leaving = false; }, 800); // 前面沒有上一頁（直接從 LINE 開）時離不開，恢復正常
      history.go(-(n + 1));
    };
  }
  var leaving = false;
  window.addEventListener("beforeunload", function (e) { if (!leaving && formDirty()) { e.preventDefault(); e.returnValue = ""; } });
  function releaseForm() { var f = formLayer; formLayer = null; if (f) dropLayer(f); }

  function flashInvalid(el, focusEl) {
    if (!el) return;
    el.style.scrollMarginTop = ($("hd").offsetHeight + 16) + "px";
    try { el.scrollIntoView({ behavior: "smooth", block: "start" }); } catch (e) { el.scrollIntoView(true); }
    if (focusEl) setTimeout(function () { try { focusEl.focus({ preventScroll: true }); } catch (e) { focusEl.focus(); } }, 350);
    var box = el.classList.contains("choice") || el.id === "drink-options" ? el : el.parentElement || el;
    box.classList.add("flash");
    setTimeout(function () { box.classList.remove("flash"); }, 1600);
  }

  $("order-form").addEventListener("submit", function (e) {
    e.preventDefault();
    if (ev.closed && !isAdmin) { toast("點餐已關閉"); return; }
    var v = formValues();
    var first = null;
    var mark = function (el, f) { if (!first) first = [el, f]; };
    var name = v.name.trim(), refRaw = v.referrer.trim();
    $("name-error").classList.toggle("hidden", !!name);
    if (!name) mark(document.querySelector('label[for="guest-name"]'), $("guest-name"));
    var refOk = v.none || !!refRaw;
    $("referrer-error").classList.toggle("hidden", refOk);
    if (!refOk) mark(document.querySelector('label[for="referrer-name"]'), $("referrer-name"));
    var dish = selectedDish();
    $("dish-error").classList.toggle("hidden", !!dish);
    if (!dish) mark($("dish-heading"));
    if (dish && dish.choice && !v.choice) { $("choice-err-" + dish.id).classList.remove("hidden"); mark($("choice-" + dish.id)); }
    var needDrink = v.upgrade && ev.upgrade.drinks.length > 0;
    $("drink-error").classList.toggle("hidden", !(needDrink && !v.drink));
    if (needDrink && !v.drink) mark($("drink-options"));
    if (first) { flashInvalid(first[0], first[1]); return; }

    var body = { name: name, referrer: v.none ? "無" : refRaw, dishId: dish.id, choice: dish.choice ? v.choice : "", upgrade: v.upgrade && ev.upgrade.enabled, drink: needDrink ? v.drink : "" };
    // 先顯示在畫面上（不等伺服器），伺服器回來再換成正式資料
    var upPrice = body.upgrade ? ev.upgrade.price : 0, fee = Math.round((dish.price + upPrice) * ev.serviceRate);
    var temp = { id: "tmp" + Date.now(), name: body.name, referrer: body.referrer, dishId: dish.id, dishName: dish.name, price: dish.price, choice: body.choice, upgrade: body.upgrade, upgradePrice: upPrice, drink: body.drink, fee: fee, total: dish.price + upPrice + fee, at: Date.now() };
    orders.push(temp);
    mine.add(temp.id);
    renderMine();
    renderSummary();
    setFormValues({});
    syncPanels();
    releaseForm();
    openSection("mine-toggle", "mine-body");
    toast("點餐成功！已加入 " + name + " 的餐點");
    setTimeout(function () { $("mine").scrollIntoView({ behavior: "smooth", block: "start" }); }, 80);
    api("POST", "/events/" + ev.id + "/orders", body).catch(function (err) {
      orders = orders.filter(function (o) { return o.id !== temp.id; });
      mine.delete(temp.id);
      renderMine();
      renderSummary();
      setFormValues({ name: body.name, referrer: v.referrer, none: v.none, dish: dish.id, choice: v.choice, upgrade: v.upgrade, drink: v.drink });
      syncPanels();
      toast(err.code === "closed" ? "點餐已關閉，無法再點餐" : "點餐沒有送出：" + err.message);
      try { $("form-sec").scrollIntoView({ behavior: "smooth", block: "start" }); } catch (x) {}
    });
  });

  // ───── 編輯、移除（自己的；管理員可以改所有人的） ─────
  function canTouch(o) { return isAdmin && adminMode ? true : mine.has(o.id) && (!ev.closed || isAdmin); }
  function onListClick(e) {
    var del = e.target.closest("[data-del]"), ed = e.target.closest("[data-edit]");
    var id = (del || ed) && (del || ed).getAttribute(del ? "data-del" : "data-edit");
    if (!id) return;
    var o = orders.filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    if (/^tmp/.test(o.id)) { toast("還在送出中，請稍等一下"); return; }
    if (!canTouch(o)) { toast(del ? "只能移除自己登記的餐點" : "只能編輯自己登記的餐點"); return; }
    if (del) askRemove(o, del); else openEdit(o, ed);
  }
  $("mine-list").addEventListener("click", onListClick);
  $("orders").addEventListener("click", onListClick);

  function askRemove(o, anchor) {
    var p = openModal('<h3>確定要移除這份餐點嗎？</h3><p class="d" style="font-size:1.1rem;color:var(--text)"><b>' + esc(o.name) + "</b>：<span style=\"color:var(--accent);font-weight:700\">" + esc(dishLabel(o)) + "</span>" +
      (o.upgrade ? "＋升級" + esc(ev.upgrade.tag || "套餐") + (o.drink ? "（" + esc(o.drink) + "）" : "") : "") + '</p><div class="acts"><button class="b-cancel" id="rm-no">取消</button><button class="b-danger" id="rm-yes">確定移除</button></div>', anchor);
    p.querySelector("#rm-no").onclick = closeModal;
    p.querySelector("#rm-yes").onclick = function () {
      closeModal();
      orders = orders.filter(function (x) { return x.id !== o.id; });
      renderMine();
      renderSummary();
      toast("已移除 " + o.name);
      api("DELETE", "/orders/" + o.id).then(function () { pushUndo("已移除 " + o.name, [o.id]); }, function (err) { toast(err.message); refresh(); });
    };
  }

  function openEdit(o, anchor) {
    var opt = function (v, label, sel) { return '<option value="' + esc(v) + '"' + (sel ? " selected" : "") + ">" + esc(label) + "</option>"; };
    var dishes = ev.menu.map(function (m) { return opt(m.id, m.name + (m.note ? "(" + m.note + ")" : "") + " (" + money(m.price) + ")", m.id === o.dishId); }).join("");
    var refNone = o.referrer === "無";
    var html = '<h3 style="font-size:1.1rem;margin-bottom:12px">編輯餐點</h3><form class="ef" id="ef" novalidate>' +
      '<div class="r"><span>用餐人</span><input class="inp" id="e-name" maxlength="40" value="' + esc(o.name) + '"></div>' +
      '<div class="r"><span>介紹人</span><input class="inp" id="e-ref" maxlength="40" placeholder="介紹人姓名" value="' + esc(refNone ? "" : o.referrer) + '"' + (refNone ? " disabled" : "") + '><label class="mini-none"><input type="checkbox" id="e-none"' + (refNone ? " checked" : "") + ">無</label></div>" +
      '<div class="r"><span>餐點</span><select id="e-dish">' + dishes + "</select></div>" +
      '<div class="r" id="e-choice-row"><span id="e-choice-lbl">選項</span><select id="e-choice"></select></div>' +
      (ev.upgrade.enabled ? '<label class="ck"><input type="checkbox" id="e-up"' + (o.upgrade ? " checked" : "") + ">升級" + esc(ev.upgrade.tag || "套餐") + ' <span style="color:var(--text-muted);font-weight:400">(+' + money(ev.upgrade.price) + ")</span></label>" : "") +
      (ev.upgrade.drinks.length ? '<div class="r" id="e-drink-row"><span>飲品</span><select id="e-drink">' + opt("", "請選擇") + ev.upgrade.drinks.map(function (d) { return opt(d, d, d === o.drink); }).join("") + "</select></div>" : "") +
      '<p class="err hidden" id="e-err"></p><div class="acts" style="margin-top:4px"><button type="button" class="b-cancel" id="e-cancel">取消</button><button type="submit" class="b-save">儲存</button></div></form>';
    var p = openModal(html, anchor, function () { if (!dirty()) { hideModal(); return true; } askEditLeave(); return false; });
    var start = null;
    function cur() {
      return { name: p.querySelector("#e-name").value.trim(), none: p.querySelector("#e-none").checked, ref: p.querySelector("#e-ref").value.trim(), dish: p.querySelector("#e-dish").value,
        choice: p.querySelector("#e-choice").value, up: !!(p.querySelector("#e-up") && p.querySelector("#e-up").checked), drink: p.querySelector("#e-drink") ? p.querySelector("#e-drink").value : "" };
    }
    function dirty() { return start && JSON.stringify(cur()) !== start; }
    function syncRows(initial) {
      var d = ev.menu.filter(function (m) { return m.id === p.querySelector("#e-dish").value; })[0];
      var row = p.querySelector("#e-choice-row");
      row.classList.toggle("hidden", !(d && d.choice));
      if (d && d.choice) {
        p.querySelector("#e-choice-lbl").textContent = choiceLabel(d.choice.title).slice(0, 4) || "選項";
        var keep = initial ? o.choice : p.querySelector("#e-choice").value;
        p.querySelector("#e-choice").innerHTML = opt("", "請選擇") + d.choice.options.map(function (c) { return opt(c, c, c === keep); }).join("");
      } else p.querySelector("#e-choice").innerHTML = opt("", "");
      if (p.querySelector("#e-drink-row")) p.querySelector("#e-drink-row").classList.toggle("hidden", !(p.querySelector("#e-up") && p.querySelector("#e-up").checked));
    }
    syncRows(true);
    start = JSON.stringify(cur());
    p.querySelector("#e-dish").onchange = function () { syncRows(false); };
    if (p.querySelector("#e-up")) p.querySelector("#e-up").onchange = function () { syncRows(false); };
    p.querySelector("#e-none").onchange = function () { var i = p.querySelector("#e-ref"); i.disabled = this.checked; if (this.checked) i.value = ""; };
    p.querySelector("#e-cancel").onclick = function () { if (dirty()) askEditLeave(); else closeModal(); };
    function askEditLeave() {
      if (p.querySelector("#e-ask")) return;
      var box = document.createElement("div");
      box.id = "e-ask";
      box.innerHTML = '<p class="d" style="margin:12px 0 0;color:var(--danger);font-weight:700">有修改還沒儲存</p><div class="acts" style="margin-top:8px"><button type="button" class="b-cancel" id="a-drop">放棄</button><button type="button" class="b-plain" id="a-stay">繼續編輯</button><button type="button" class="b-save" id="a-save">儲存</button></div>';
      p.appendChild(box);
      box.querySelector("#a-drop").onclick = closeModal;
      box.querySelector("#a-stay").onclick = function () { box.remove(); };
      box.querySelector("#a-save").onclick = function () { box.remove(); save(); };
    }
    function save() {
      var v = cur(), err = p.querySelector("#e-err");
      var d = ev.menu.filter(function (m) { return m.id === v.dish; })[0];
      var msg = !v.name ? "請輸入用餐人姓名" : !v.none && !v.ref ? "請輸入介紹人姓名或勾選「無」" : d && d.choice && !v.choice ? "請選擇" + choiceLabel(d.choice.title) : v.up && ev.upgrade.drinks.length && !v.drink ? "請選擇套餐飲品" : "";
      if (msg) { err.textContent = msg; err.classList.remove("hidden"); return; }
      var body = { name: v.name, referrer: v.none ? "無" : v.ref, dishId: v.dish, choice: d && d.choice ? v.choice : "", upgrade: v.up, drink: v.up ? v.drink : "" };
      closeModal();
      toast("已更新餐點");
      api("PATCH", "/orders/" + o.id, body).catch(function (e2) { toast(e2.message); });
    }
    p.querySelector("#ef").addEventListener("submit", function (e) { e.preventDefault(); save(); });
  }

  // ───── 管理員 ─────
  $("gear").onclick = function (e) {
    if (adminMode) { adminMode = false; renderAll(); toast("已關閉管理員模式"); return; }
    if (isAdmin) { adminMode = true; renderAll(); openSection("sum-toggle", "sum-body"); toast("已開啟管理員模式"); return; }
    if (member && adminUnsure) { toast(UPGRADING); askTries = 0; loadMember(); return; } // 會員中心還沒回答，不可以說「不是管理員」
    if (member) { toast("這個帳號還不是管理員，請向管理員要「邀請管理員」的網址"); return; }
    var p = openModal('<h3>管理員</h3><p class="d">管理員請先用寰宇會員登入（登入後一直有效，只有自己按登出才會登出）。</p><div class="acts"><button class="b-plain" id="ad-no">取消</button><button class="b-save" id="ad-in">用寰宇會員登入</button></div>', e.currentTarget);
    p.querySelector("#ad-no").onclick = closeModal;
    p.querySelector("#ad-in").onclick = function () { closeModal(); login(); };
  };

  function buildCopyText() {
    var sub = orders.reduce(function (s, o) { return s + o.price + o.upgradePrice; }, 0);
    var fee = orders.reduce(function (s, o) { return s + o.fee; }, 0);
    var place = ev.place + (ev.address ? "（" + ev.address.replace(/（.*$/, "") + "）" : "");
    var lines = ["【" + ev.title + "】點餐明細", "時間：" + ev.dateText, "地點：" + place, "", "--- 餐點統計 ---"];
    ev.menu.forEach(function (m) {
      var list = orders.filter(function (o) { return o.dishId === m.id; });
      if (!list.length) return;
      lines.push("• " + m.name + " (" + money(m.price) + ") x " + list.length);
      if (m.choice) m.choice.options.forEach(function (c) { var n = list.filter(function (o) { return o.choice === c; }).length; if (n) lines.push("    - " + c + " x " + n); });
    });
    var up = orders.filter(function (o) { return o.upgrade; });
    if (up.length) {
      lines.push("• 升級" + (ev.upgrade.tag || "套餐") + "（" + (ev.upgrade.desc ? ev.upgrade.desc + " " : "") + "+" + money(ev.upgrade.price) + "）x " + up.length);
      ev.upgrade.drinks.forEach(function (d) { var n = up.filter(function (o) { return o.drink === d; }).length; if (n) lines.push("    - " + d + " x " + n); });
    }
    lines.push("", "--- 用餐人明細（含" + Math.round(ev.serviceRate * 1000) / 10 + "%服務費）---");
    orders.forEach(function (o, i) {
      var ref = o.referrer && o.referrer !== "無" ? "（介紹人：" + o.referrer + "）" : "";
      var u = o.upgrade ? "＋升級" + (ev.upgrade.tag || "套餐") + (o.drink ? "（" + o.drink + "）" : "") : "";
      lines.push(i + 1 + ". " + o.name + ref + "：" + dishLabel(o) + u + " " + money(o.total));
    });
    lines.push("", "餐點小計：" + money(sub), "服務費：" + money(fee), "總計（" + orders.length + " 份）：" + money(sub + fee));
    return lines.join("\n");
  }
  $("copy-btn").onclick = function () {
    if (!orders.length) return;
    var text = buildCopyText();
    var fallback = function () {
      var ta = document.createElement("textarea");
      ta.value = text; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); toast("已複製點餐明細！"); } catch (e) { toast("複製失敗，請手動選取複製"); }
      document.body.removeChild(ta);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(text).then(function () { toast("已複製點餐明細！"); }, fallback);
    else fallback();
  };

  $("status-btn").onclick = function (e) {
    var closed = ev.closed;
    var p = openModal("<h3>" + (closed ? "點餐目前已關閉" : "關閉點餐") + '</h3><p class="d">' + (closed ? "可以修改公告文字，或重新開放點餐。" : "關閉後所有人都無法再點餐、修改或刪除，最上方會顯示你輸入的公告。") + "</p>" +
      '<label class="sub-lbl" for="nt">公告文字（可換行）</label><textarea id="nt" class="inp" rows="4" maxlength="500"></textarea>' + (closed ? "" : OK_FIELD) +
      '<div class="acts" style="flex-wrap:wrap">' + (closed ? '<button class="b-go" id="st-open" style="flex-basis:100%">重新開放點餐</button>' : "") + '<button class="b-cancel" id="st-no">取消</button><button class="' + (closed ? "b-save" : "b-danger") + '" id="st-yes">' + (closed ? "更新公告" : "確定關閉") + "</button></div>", e.currentTarget);
    p.querySelector("#nt").value = ev.notice || DEFAULT_NOTICE;
    if (!closed) wireOk(p, "st-yes");
    p.querySelector("#st-no").onclick = closeModal;
    var send = function (toClosed) {
      var notice = p.querySelector("#nt").value.trim();
      p.querySelectorAll("button").forEach(function (b) { b.disabled = true; });
      toast("處理中…");
      api("PUT", "/events/" + ev.id + "/status", { closed: toClosed, notice: notice }).then(function (d) {
        closeModal();
        toast(d.event.closed ? "已關閉點餐，公告已發布" : "已重新開放點餐");
        if (d.event.closed) window.scrollTo({ top: 0, behavior: "smooth" });
      }, function (err) { toast(err.message); p.querySelectorAll("button").forEach(function (b) { b.disabled = false; }); if (!closed) wireOk(p, "st-yes"); });
    };
    p.querySelector("#st-yes").onclick = function () { send(true); };
    if (closed) p.querySelector("#st-open").onclick = function () { send(false); };
  };

  // 清空全部：兩次確認，第二次要輸入 ok
  $("clear-btn").onclick = function (e) {
    if (!orders.length) return;
    var n = orders.length;
    var p = openModal('<h3>確定清空全部點餐？</h3><p class="d">將刪除所有人的 <b style="color:var(--danger)">' + n + ' 份</b>點餐紀錄。</p><div class="acts"><button class="b-cancel" id="c-no">取消</button><button class="b-danger" id="c-next">下一步</button></div>', e.currentTarget);
    p.querySelector("#c-no").onclick = closeModal;
    p.querySelector("#c-next").onclick = function () {
      p.innerHTML = '<h3>最後確認：真的要全部清空？</h3><p class="d"><b style="color:var(--danger)">' + n + ' 份</b>點餐會全部清空。清空後 10 分鐘內可按「復原」救回。</p>' + OK_FIELD +
        '<div class="acts"><button class="b-cancel" id="c-no2">取消</button><button class="b-danger" id="c-yes">確定全部清空</button></div>';
      wireOk(p, "c-yes");
      p.querySelector("#c-no2").onclick = closeModal;
      p.querySelector("#c-yes").onclick = function () {
        closeModal();
        api("POST", "/events/" + ev.id + "/clear").then(function (d) {
          toast("已清空 " + d.cleared.length + " 份點餐");
          pushUndo("已清空 " + d.cleared.length + " 份點餐", d.cleared);
        }, function (err) { toast(err.message); });
      };
    };
  };

  // ───── 會員登入 ─────
  var autoName = "";
  function login() {
    HJAuth.signIn(location.pathname).catch(function (e) { toast(e.message || UPGRADING); });
  }
  function renderLogin() {
    var row = $("login-row");
    if (member) {
      row.innerHTML = '<span>👤 ' + esc(member.name || "寰宇會員") + " 已登入</span><button type=\"button\" id=\"me-btn\">帳號</button>";
      row.classList.remove("hidden");
      $("me-btn").onclick = function (e) {
        var p = openModal("<h3>" + esc(member.name || "寰宇會員") + '</h3><p class="d">登入後換手機也看得到自己的點餐。</p><button class="sheet-row" id="m-out">登出（所有寰宇 App 一起登出）</button><button class="sheet-row red" id="m-del">刪除帳號</button><div class="acts"><button class="b-plain" id="m-close">關閉</button></div>', e.currentTarget);
        p.querySelector("#m-close").onclick = closeModal;
        p.querySelector("#m-out").onclick = function () { closeModal(); HJAuth.signOutAll(); };
        p.querySelector("#m-del").onclick = function () {
          p.innerHTML = '<h3>刪除帳號</h3><p class="d">會刪除你在所有寰宇 App 的會員帳號，而且救不回來。已經點的餐點會保留給主辦單位統計。</p>' + OK_FIELD + '<div class="acts"><button class="b-cancel" id="d-no">取消</button><button class="b-danger" id="d-yes">確定刪除</button></div>';
          wireOk(p, "d-yes");
          p.querySelector("#d-no").onclick = closeModal;
          p.querySelector("#d-yes").onclick = function () {
            HJAuth.deleteAccount().then(function () { closeModal(); member = null; isAdmin = false; adminMode = false; renderLogin(); renderAll(); toast("帳號已刪除"); }, function (err) { toast(err.message); });
          };
        };
      };
    } else if (HJAuth.loginAvailable()) {
      row.innerHTML = '<button type="button" id="in-btn">👤 用寰宇會員登入</button><span>換手機也看得到自己的點餐</span>';
      row.classList.remove("hidden");
      $("in-btn").onclick = login;
    } else row.classList.add("hidden");
  }
  // 會員中心這次沒有回答：登入與管理按鈕照舊，隔幾秒在背景再問（2026-12-23）
  var askTries = 0, askTimer = null, adminUnsure = false;
  function askAgain() {
    var waits = [5000, 15000, 60000];
    clearTimeout(askTimer);
    if (askTries < waits.length) askTimer = setTimeout(loadMember, waits[askTries++]);
  }
  function loadMember() {
    return api("GET", "/me").then(function (d) {
      var same = member && member.sub === d.sub;
      member = { sub: d.sub, name: d.name || (d.unsure && same ? member.name : "") };
      var was = isAdmin;
      isAdmin = !!d.admin || (!!d.unsure && !!same && isAdmin);
      adminUnsure = !!d.unsure && !isAdmin;
      if (d.unsure) askAgain(); else askTries = 0;
      if (ev && was !== isAdmin) renderAll();
      renderLogin();
      if (d.name && !$("guest-name").value.trim()) { $("guest-name").value = d.name; autoName = d.name; }
      return api("POST", "/claim").then(function (c) { if (c.claimed) refresh(); });
    }, function (e) {
      // 伺服器說沒登入，但這台裝置還有長期憑證：當成暫時連不上，保留登入（登入永久維持規則）
      if (e.status === 401 && !HJAuth.hasLogin()) { member = null; isAdmin = false; }
      else if (HJAuth.hasLogin()) { adminUnsure = !isAdmin; askAgain(); }
      renderLogin();
    });
  }
  HJAuth.onChange(function () { if (!HJAuth.hasLogin()) { member = null; isAdmin = false; adminMode = false; renderLogin(); if (ev) renderAll(); } });

  // ───── 更新 ─────
  function refresh() {
    if (!ev) return Promise.resolve();
    $("sync").classList.remove("hidden");
    return api("GET", "/events/" + ev.id).then(function () {}, function () {}).then(function () { $("sync").classList.add("hidden"); });
  }
  var hiddenAt = 0;
  document.addEventListener("visibilitychange", function () {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt && Date.now() - hiddenAt > 30000) refresh();
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted) refresh(); });

  // ───── 開機 ─────
  if (B.missing) {
    $("missing").classList.remove("hidden");
    ["venue-card", "form-sec", "sum-card"].forEach(function (id) { $(id).classList.add("hidden"); });
    $("ev-title").textContent = "寰宇點餐系統";
    $("ev-sub").textContent = "";
  } else if (B.event) {
    applyState(B);
  } else {
    var cached = null;
    try { cached = JSON.parse(lsGet("hj.cache." + (location.pathname.split("/")[2] || "")) || "null"); } catch (e) {}
    if (cached) applyState(cached);
  }
  renderLogin();
  HJAuth.restore().then(function (ok) {
    if (ok || HJAuth.hasLogin()) {
      member = { sub: HJAuth.member(), name: "" };
      renderLogin();
      return loadMember().then(refresh);
    }
    return HJAuth.ssoCheck();
  });
})();
