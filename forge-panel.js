/* FAFO Forge panel — a drop-in feature-request + status board for any lab app.
 * Renders: "Request a feature" → kanban (New/Queued/Building/Review/Done) → read-only
 * detail popup (restatement, reviewer verdict, diffstat, live build log) + Open-on-Forge.
 * Talks ONLY to the host app's OWN endpoints (same-origin, so the app's auth/session
 * applies) — the app relays submits to the central Forge and mirrors status back.
 *
 *   ForgePanel.mount({ el, base:"/api/features", forgeUrl:"https://coder.fafolab.net",
 *                      canRequest:true, project:"surplus", pageOptions:[...] })
 *
 * API contract (host app implements these against the central Forge):
 *   GET  base            -> [feature]  or  {features:[...]}
 *   GET  base/:id        -> feature    or  {feature:{...}}
 *   POST base  {title, detail, description, requested_by, page}
 * Feature fields tolerated: detail|description, restatement|ai_summary, review,
 *   diffstat, log, status, branch, image, requested_by, created_at.
 */
(function () {
  "use strict";
  var KCOLS = [["new", "📝 New"], ["queued", "⏳ Queued"], ["building", "🔨 Building"],
               ["needs_review", "👀 Review"], ["done", "🗂 Done"]];
  var esc = function (s) { return (s == null ? "" : "" + s).replace(/[&<>"]/g, function (c) {
    return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); };
  var kcolOf = function (f) { return ["done", "approved", "rejected", "failed"].indexOf(f.status) >= 0 ? "done" : f.status; };
  var detailOf = function (f) { return f.detail != null ? f.detail : (f.description || ""); };
  var restateOf = function (f) { return f.restatement != null && f.restatement !== "" ? f.restatement : (f.ai_summary || ""); };
  var arr = function (r) { return Array.isArray(r) ? r : (r && r.features) || []; };
  var one = function (r) { return r && r.feature ? r.feature : r; };

  function mount(opts) {
    var host = typeof opts.el === "string" ? document.querySelector(opts.el) : opts.el;
    if (!host) return;
    var base = opts.base || "/api/features";
    var forgeUrl = opts.forgeUrl || "";
    var canRequest = opts.canRequest !== false;
    var pageOptions = opts.pageOptions || null;
    var poll = null, sig = "", detailId = null, detailPoll = null;

    injectCss();
    host.innerHTML =
      '<div class="fp-bar">' +
        (canRequest ? '<button class="fp-btn" data-fp="new">+ Request a feature</button>'
                    : '<span class="fp-hint">Only managers can request features.</span>') +
        (forgeUrl ? '<a class="fp-btn fp-ghost" href="' + esc(forgeUrl) + '" target="_blank" rel="noopener">Open the Forge →</a>' : "") +
        '<span class="fp-hint fp-auto">· auto-refreshing</span>' +
      '</div>' +
      '<div class="fp-list"><div class="fp-hint">Loading…</div></div>' +
      '<div class="fp-modal-wrap" data-fp="wrap"></div>';

    host.querySelector('[data-fp="new"]') && host.querySelector('[data-fp="new"]').addEventListener("click", requestModal);

    function api(url, o) {
      return fetch(url, o).then(function (r) {
        if (!r.ok) return r.text().then(function (t) { throw new Error(t || r.status); });
        var ct = r.headers.get("content-type") || "";
        return ct.indexOf("json") >= 0 ? r.json() : r.text();
      });
    }
    function signature(fs) { return fs.map(function (f) {
      return f.id + ":" + f.status + ":" + (restateOf(f) || "").length + ":" + (f.diffstat || "").length + ":" + (f.review || "").length; }).join("|"); }

    function refresh() {
      if (!document.body.contains(host)) { stop(); return; }
      if (host.querySelector('[data-fp="wrap"]').innerHTML) return; // don't redraw under an open popup
      api(base).then(function (r) {
        var fs = arr(r);
        var s = signature(fs);
        if (s !== sig) { sig = s; draw(fs); }
      }).catch(function () {});
    }
    function draw(fs) {
      var el = host.querySelector(".fp-list");
      if (!fs.length) { el.innerHTML = '<div class="fp-hint" style="margin-top:14px">No requests yet' + (canRequest ? ' — hit “+ Request a feature”.' : '.') + '</div>'; return; }
      var queued = fs.filter(function (f) { return f.status === "queued"; })
        .sort(function (a, b) { return (a.queued_at || "").localeCompare(b.queued_at || "") || a.id - b.id; });
      var qpos = {}; queued.forEach(function (f, i) { qpos[f.id] = i + 1; });
      el.innerHTML = '<div class="fp-kanban">' + KCOLS.map(function (kv) {
        var k = kv[0], label = kv[1];
        var cards = k === "queued" ? queued : fs.filter(function (f) { return kcolOf(f) === k; });
        return '<div class="fp-kcol"><h4>' + label + (cards.length ? ' <span>' + cards.length + '</span>' : "") + '</h4>' +
          (cards.map(function (f) { return kcard(f, k === "queued" ? qpos[f.id] : 0); }).join("") || '<div class="fp-hint" style="margin:2px 4px">—</div>') +
          '</div>';
      }).join("") + '</div>';
      [].forEach.call(el.querySelectorAll("[data-fid]"), function (d) {
        d.addEventListener("click", function () { openDetail(+d.getAttribute("data-fid")); }); });
    }
    function badge(st) { return '<span class="fp-badge fp-b-' + st + '">' + esc(String(st).replace("_", " ")) + "</span>"; }
    function kcard(f, qpos) {
      var reviewed = f.review && f.review.indexOf("✅") === 0;
      var showBadge = ["building", "needs_review", "done", "rejected", "failed"].indexOf(f.status) >= 0;
      return '<div class="fp-kcard" data-fid="' + f.id + '">' +
        '<div class="fp-kt">' + esc(f.title) + (f.image ? " 📎" : "") + "</div>" +
        '<div class="fp-km">' +
          (showBadge ? badge(f.status) + " " : "") +
          (qpos ? '<span>#' + qpos + " in line</span>" : "") +
          (f.status === "new" && !restateOf(f) ? "<span>🤖 restating…</span>" : "") +
          (f.status === "needs_review" && reviewed ? '<span class="fp-rv">reviewed ✓</span>' : "") +
          (f.status === "needs_review" && f.review && !reviewed ? '<span class="fp-rh">⚠ held</span>' : "") +
          (f.requested_by ? "<span>👤 " + esc(f.requested_by) + "</span>" : "") +
        "</div></div>";
    }

    function openDetail(id) {
      stopDetailPoll(); detailId = id;
      api(base + "/" + id).then(function (r) {
        var f = one(r); if (detailId !== id) return;
        var reviewed = f.review && f.review.indexOf("✅") === 0;
        var onForge = forgeUrl ? '<a class="fp-btn fp-ghost fp-sm" href="' + esc(forgeUrl) + '" target="_blank" rel="noopener">' +
          (f.status === "needs_review" ? "Review &amp; approve on the Forge →" : "Open on the Forge →") + "</a>" : "";
        modal('Feature #' + f.id,
          '<div class="fp-dh">' + badge(f.status) + "<b>" + esc(f.title) + "</b></div>" +
          (detailOf(f) ? '<div class="fp-desc">' + esc(detailOf(f)) + "</div>" : "") +
          '<div class="fp-meta">' + (f.requested_by ? "<span>👤 " + esc(f.requested_by) + "</span>" : "") +
            "<span>" + esc((f.created_at || "").slice(0, 16).replace("T", " ")) + "</span></div>" +
          (restateOf(f) ? '<div class="fp-vet"><b>🤖 The AI’s understanding</b><div>' + esc(restateOf(f)) + "</div></div>"
            : (f.status === "new" ? '<div class="fp-hint" style="margin-top:8px">🤖 restating your request…</div>' : "")) +
          (f.review ? '<div class="fp-review ' + (reviewed ? "fp-ok" : "fp-hold") + '"><b>' + (reviewed ? "✅ Reviewer" : "⚠️ Reviewer — held") + '</b><div>' + esc(f.review) + "</div></div>" : "") +
          (onForge ? '<div class="fp-acts">' + onForge + '<span class="fp-hint">Review, build &amp; approval happen on the Forge.</span></div>' : "") +
          '<div class="fp-hint" style="margin-top:6px">branch ' + esc(f.branch || "—") + "</div>" +
          (f.diffstat ? '<pre class="fp-log" id="fp_diff">' + esc(f.diffstat) + "</pre>" : "") +
          (f.log ? '<pre class="fp-log" id="fp_log">' + esc(f.log) + "</pre>" : ""));
        var live = f.status === "building" || f.status === "queued" || (f.status === "new" && !restateOf(f));
        if (live) detailPoll = setInterval(function () {
          if (detailId !== id || !host.querySelector('[data-fp="wrap"]').innerHTML) { stopDetailPoll(); return; }
          api(base + "/" + id).then(function (r2) {
            var g = one(r2);
            if (g.status !== f.status || (!restateOf(f) && restateOf(g))) { openDetail(id); refresh(); return; }
            var lg = document.getElementById("fp_log"); if (lg && g.log) lg.textContent = g.log;
            var df = document.getElementById("fp_diff"); if (df && g.diffstat) df.textContent = g.diffstat;
          }).catch(function () {});
        }, 2500);
      }).catch(function (e) { alert(e.message); });
    }
    function stopDetailPoll() { if (detailPoll) { clearInterval(detailPoll); detailPoll = null; } }

    function requestModal() {
      var pageSel = pageOptions ? '<label>Where in the app</label><select id="fp_page">' +
        pageOptions.map(function (p) { return "<option>" + esc(p) + "</option>"; }).join("") + "</select>" : "";
      modal("Request a feature",
        '<label>What would you like?</label>' +
        '<input id="fp_title" placeholder="e.g. Add a watchlist star to cards">' +
        '<label>Details (what &amp; where)</label>' +
        '<textarea id="fp_detail" placeholder="Describe the change. (Ctrl/⌘+Enter to submit)"></textarea>' +
        pageSel +
        '<label>Your name (optional)</label><input id="fp_by" placeholder="Who’s asking">' +
        '<div class="fp-err" id="fp_err"></div>' +
        '<div class="fp-hint" style="margin-top:6px">Goes to the central Forge; a reviewer validates it before it ships.</div>' +
        '<div class="fp-acts"><button class="fp-btn" id="fp_send">Send to the Forge</button></div>');
      var t = document.getElementById("fp_title"), d = document.getElementById("fp_detail");
      t.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); send(); } });
      d.addEventListener("keydown", function (e) { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); send(); } });
      document.getElementById("fp_send").addEventListener("click", send);
      setTimeout(function () { t.focus(); }, 40);
    }
    function send() {
      var title = (document.getElementById("fp_title").value || "").trim();
      var detail = (document.getElementById("fp_detail").value || "").trim();
      var page = document.getElementById("fp_page") ? document.getElementById("fp_page").value : "";
      var by = (document.getElementById("fp_by").value || "").trim();
      if (!title) { document.getElementById("fp_err").textContent = "Give it a title."; return; }
      api(base, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ title: title, detail: detail, description: detail, page: page, requested_by: by }) })
        .then(function () { closeModal(); sig = ""; refresh(); })
        .catch(function (e) { document.getElementById("fp_err").textContent = e.message; });
    }

    function modal(title, bodyHtml) {
      var wrap = host.querySelector('[data-fp="wrap"]');
      wrap.innerHTML = '<div class="fp-modal-bg"><div class="fp-modal"><div class="fp-mh"><b>' + esc(title) +
        '</b><button class="fp-x" data-fp="close">✕</button></div><div class="fp-mb">' + bodyHtml + "</div></div></div>";
      wrap.querySelector('[data-fp="close"]').addEventListener("click", closeModal);
      wrap.querySelector(".fp-modal-bg").addEventListener("click", function (e) { if (e.target === wrap.querySelector(".fp-modal-bg")) closeModal(); });
    }
    function closeModal() { stopDetailPoll(); detailId = null; host.querySelector('[data-fp="wrap"]').innerHTML = ""; refresh(); }

    function stop() { if (poll) { clearInterval(poll); poll = null; } stopDetailPoll(); }
    refresh();
    poll = setInterval(refresh, 4000);
    return { refresh: refresh, stop: stop };
  }

  var CSS_DONE = false;
  function injectCss() {
    if (CSS_DONE) return; CSS_DONE = true;
    if (document.getElementById("fp-css")) return;
    var s = document.createElement("style"); s.id = "fp-css"; s.textContent = FP_CSS;
    document.head.appendChild(s);
  }
  var FP_CSS = ".fp-bar{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:8px 0 14px}\n.fp-auto{margin-left:auto;opacity:.6}\n.fp-btn{display:inline-flex;align-items:center;gap:6px;padding:8px 14px;border-radius:9px;border:1px solid var(--accent,#ffac02);background:var(--accent,#ffac02);color:var(--accent-ink,#04140f);font:inherit;font-weight:600;cursor:pointer;text-decoration:none;line-height:1.1}\n.fp-btn.fp-ghost{background:transparent;color:var(--accent,#ffac02)}\n.fp-btn.fp-sm{padding:5px 10px;font-size:.9em}\n.fp-btn:hover{filter:brightness(1.08)}\n.fp-hint{color:var(--muted,#8fb3b3);font-size:.86em}\n.fp-kanban{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:10px}\n.fp-kcol{background:var(--card2,rgba(255,255,255,.03));border:1px solid var(--line,#173a3a);border-radius:12px;padding:8px;min-height:60px}\n.fp-kcol h4{margin:2px 4px 8px;font-size:.82em;font-weight:600;color:var(--muted,#9fc3c3);display:flex;align-items:center;gap:6px}\n.fp-kcol h4 span{background:var(--line,#173a3a);border-radius:20px;padding:0 7px;font-size:.9em}\n.fp-kcard{background:var(--card,#0a2626);border:1px solid var(--line,#173a3a);border-radius:9px;padding:9px 10px;margin-bottom:8px;cursor:pointer}\n.fp-kcard:hover{border-color:var(--accent,#ffac02)}\n.fp-kt{font-weight:600;font-size:.92em;line-height:1.25}\n.fp-km{display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-top:6px;color:var(--muted,#8fb3b3);font-size:.78em}\n.fp-badge{border-radius:20px;padding:1px 8px;font-size:.9em;font-weight:600;border:1px solid transparent}\n.fp-b-new{color:#9fc3c3;border-color:#2a4a4a}\n.fp-b-queued{color:#ffd47a;border-color:#7a5a10}\n.fp-b-building{color:#7ac6ff;border-color:#1a5a8a;background:rgba(30,110,170,.12)}\n.fp-b-needs_review{color:#ffac02;border-color:#7a5a10;background:rgba(255,172,2,.1)}\n.fp-b-done,.fp-b-approved{color:#7ee0a0;border-color:#1a7a4a;background:rgba(30,170,90,.1)}\n.fp-b-rejected,.fp-b-failed{color:#ff9a9a;border-color:#8a2a2a}\n.fp-rv{color:#7ee0a0}.fp-rh{color:#ffb37a}\n.fp-modal-bg{position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:flex-start;justify-content:center;padding:6vh 16px;z-index:9999;overflow:auto}\n.fp-modal{background:var(--bg,#04201c);border:1px solid var(--line,#173a3a);border-radius:14px;max-width:640px;width:100%;box-shadow:0 20px 60px rgba(0,0,0,.5)}\n.fp-mh{display:flex;align-items:center;gap:8px;padding:14px 16px;border-bottom:1px solid var(--line,#173a3a)}\n.fp-mh b{flex:1}\n.fp-x{background:none;border:none;color:var(--muted,#8fb3b3);font-size:1.1em;cursor:pointer}\n.fp-mb{padding:16px}\n.fp-mb label{display:block;margin:10px 0 4px;font-size:.85em;color:var(--muted,#9fc3c3)}\n.fp-mb input,.fp-mb textarea,.fp-mb select{width:100%;box-sizing:border-box;padding:9px 11px;border-radius:9px;border:1px solid var(--line,#173a3a);background:var(--card,#0a2626);color:inherit;font:inherit}\n.fp-mb textarea{min-height:96px;resize:vertical}\n.fp-dh{display:flex;gap:8px;align-items:center;flex-wrap:wrap}\n.fp-desc{margin-top:8px;white-space:pre-wrap;line-height:1.4}\n.fp-meta{display:flex;gap:12px;flex-wrap:wrap;margin-top:8px;color:var(--muted,#8fb3b3);font-size:.82em}\n.fp-vet{margin-top:12px;background:var(--card2,rgba(255,255,255,.03));border:1px solid var(--line,#173a3a);border-radius:10px;padding:10px 12px}\n.fp-vet b{font-size:.9em}.fp-vet>div{margin-top:5px;line-height:1.4}\n.fp-review{margin-top:10px;border-radius:10px;padding:10px 12px;border:1px solid}\n.fp-review.fp-ok{border-color:#1a7a4a;background:rgba(30,170,90,.08)}\n.fp-review.fp-hold{border-color:#8a5a10;background:rgba(255,172,2,.07)}\n.fp-review>div{margin-top:5px;white-space:pre-wrap;line-height:1.4;font-size:.92em}\n.fp-acts{display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-top:12px}\n.fp-err{color:#ff9a9a;font-size:.86em;margin-top:6px;min-height:1em}\n.fp-log{margin-top:10px;background:#04140f;border:1px solid var(--line,#173a3a);border-radius:8px;padding:10px;font:12px/1.45 var(--mono,ui-monospace,Menlo,Consolas,monospace);white-space:pre-wrap;word-break:break-word;max-height:340px;overflow:auto;color:#bfe6d6}\n";

  window.ForgePanel = { mount: mount };
})();
