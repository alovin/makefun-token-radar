// Token Launch Radar dashboard. Renders window.RADAR (data.js, written by
// main.ts from the same board as board.json): ranked board, filters, sort,
// and a detail panel showing each protocol's valuation arithmetic, its
// category comps and its farm plan. No network, no framework.
(function () {
  "use strict";
  var D = window.RADAR;
  var rows = D.rows;
  var $ = function (id) { return document.getElementById(id); };
  var esc = function (s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  };
  function money(v) {
    if (v >= 1e9) return "$" + (v / 1e9).toFixed(2) + "B";
    if (v >= 1e6) return "$" + (v / 1e6).toFixed(v >= 1e8 ? 0 : 1) + "M";
    if (v >= 1e3) return "$" + (v / 1e3).toFixed(0) + "K";
    return "$" + v;
  }
  function full(v) { return "$" + v.toLocaleString("en-US"); }
  function pct(v) {
    if (v === null || v === undefined) return '<span class="flat">—</span>';
    var cls = v > 0.05 ? "up" : v < -0.05 ? "down" : "flat";
    return '<span class="' + cls + '">' + (v > 0 ? "+" : "") + v.toFixed(1) + "%</span>";
  }
  function ageText(days) {
    if (days === null) return "age unrecorded";
    if (days < 90) return days + " days tracked";
    if (days < 730) return (days / 30.4).toFixed(0) + " months tracked";
    return (days / 365).toFixed(1) + " years tracked";
  }

  // ---- header stats + method strip -------------------------------------
  var watchValue = rows.filter(function (r) { return r.watchlist; })
    .reduce(function (a, r) { return a + r.implied_value_usd; }, 0);
  $("stats").innerHTML =
    stat(D.watchlist_size, "watchlist") +
    stat(rows.length, "ranked pre-token") +
    stat(money(watchValue), "watchlist implied") +
    stat("×" + D.global_multiple.toFixed(2), "median comp mcap/TVL");
  function stat(v, label) {
    return '<div class="stat"><b>' + esc(v) + "</b><span>" + esc(label) + "</span></div>";
  }
  $("method").innerHTML =
    '<span class="step formula">implied value = <b>TVL × comp multiple × momentum × maturity × breadth</b></span>' +
    '<span class="step"><b>comp multiple</b> median mcap/TVL of token-bearing peers in the category</span>' +
    '<span class="step"><b>momentum</b> 7-day TVL change, damped</span>' +
    '<span class="step"><b>maturity</b> years tracked, saturating at 3</span>' +
    '<span class="step"><b>breadth</b> +3% per extra chain</span>' +
    '<span class="step">snapshot ' + esc(D.as_of) + " · " + D.universe + " protocols scanned</span>";
  $("source").textContent = "Source: " + D.source + " · model " + D.model_version +
    " · watchlist floor " + money(D.floor_usd) + " TVL, no token recorded";

  // ---- filter options ----------------------------------------------------
  function fillSelect(el, values, allLabel) {
    el.innerHTML = '<option value="">' + allLabel + "</option>" + values.map(function (v) {
      return '<option value="' + esc(v) + '">' + esc(v) + "</option>";
    }).join("");
  }
  var cats = {}, chains = {};
  rows.forEach(function (r) {
    if (r.category) cats[r.category] = 1;
    r.chains.forEach(function (c) { chains[c] = 1; });
  });
  fillSelect($("cat"), Object.keys(cats).sort(), "All categories");
  fillSelect($("chain"), Object.keys(chains).sort(), "All chains");

  // ---- board -------------------------------------------------------------
  var selected = rows[0];
  function visible() {
    var q = $("q").value.trim().toLowerCase();
    var cat = $("cat").value, chain = $("chain").value, uni = $("universe").value;
    var list = rows.filter(function (r) {
      if (cat && r.category !== cat) return false;
      if (chain && r.chains.indexOf(chain) < 0) return false;
      if (uni === "watch" && !r.watchlist) return false;
      if (uni === "early" && r.watchlist) return false;
      if (q && (r.name + " " + (r.category || "") + " " + r.chains.join(" "))
        .toLowerCase().indexOf(q) < 0) return false;
      return true;
    });
    var sort = $("sort").value;
    var key = {
      rank: function (r) { return r.rank; },
      tvl: function (r) { return -r.tvl_usd; },
      change: function (r) { return -(r.change_7d == null ? -999 : r.change_7d); },
      score: function (r) { return -r.score; },
      age: function (r) { return -(r.age_days || 0); },
    }[sort];
    return list.sort(function (a, b) { return key(a) - key(b) || a.rank - b.rank; });
  }

  function renderBoard() {
    var list = visible();
    $("count").textContent = list.length + " of " + rows.length + " protocols";
    $("empty").hidden = list.length > 0;
    $("rows").innerHTML = list.slice(0, 60).map(function (r) {
      return '<tr data-slug="' + esc(r.slug) + '"' +
        (selected && r.slug === selected.slug ? ' class="sel"' : "") + ">" +
        '<td class="rank r">' + r.rank + "</td>" +
        '<td class="name">' + esc(r.name) +
          (r.watchlist ? '<span class="flag">◆ WATCHLIST</span>' : "") +
          '<span class="chains">' + esc(r.chains.slice(0, 3).join(" · ")) +
          (r.chains.length > 3 ? " +" + (r.chains.length - 3) : "") + "</span></td>" +
        '<td class="cat">' + esc(r.category || "—") + "</td>" +
        '<td class="r">' + money(r.tvl_usd) + "</td>" +
        '<td class="r">' + pct(r.change_7d) + "</td>" +
        '<td class="r">×' + r.model.comp_multiple.toFixed(2) + "</td>" +
        '<td class="r val">' + money(r.implied_value_usd) + "</td>" +
        '<td><span class="bar" title="signal ' + r.score + '/100"><i style="width:' + r.score + '%"></i></span></td></tr>';
    }).join("");
    Array.prototype.forEach.call($("rows").children, function (tr) {
      tr.addEventListener("click", function () {
        select(rows.filter(function (r) { return r.slug === tr.dataset.slug; })[0]);
      });
    });
  }

  // ---- detail --------------------------------------------------------------
  function renderDetail(r) {
    var m = r.model;
    var comps = m.comp_names.length
      ? "Priced against <b>" + m.comp_count + " token-bearing " +
        esc(r.category || "") + " peers</b> — largest: " +
        m.comp_names.map(esc).join(", ") +
        ". Their median mcap/TVL, shrunk toward the global ×" +
        D.global_multiple.toFixed(2) + ", is this row's ×" + m.comp_multiple.toFixed(2) + "."
      : "No token-bearing peers in this category clear the comp floor, so the " +
        "global median multiple ×" + D.global_multiple.toFixed(2) + " prices it.";
    $("detail").innerHTML =
      '<div class="kicker">#' + r.rank + " · " +
        (r.watchlist ? "watchlist — $50M+ TVL, no token recorded" : "early radar — below the watchlist floor") +
        "</div>" +
      "<h2>" + esc(r.name) + "</h2>" +
      '<div class="meta">' + esc(r.category || "Uncategorised") + " · " +
        esc(r.chains.join(", ")) + " · " + ageText(r.age_days) +
        (r.listed_at ? " (since " + esc(r.listed_at) + ")" : "") + "</div>" +
      '<div class="big">' + money(r.implied_value_usd) + "</div>" +
      '<div class="biglab">implied launch value · signal ' + r.score + "/100</div>" +
      '<div class="math">' +
        "TVL <b>" + full(r.tvl_usd) + "</b><br>" +
        "× comp multiple <b>×" + m.comp_multiple.toFixed(3) + "</b><br>" +
        "× momentum (7d " + (r.change_7d == null ? "unreported" :
          (r.change_7d > 0 ? "+" : "") + r.change_7d.toFixed(1) + "%") + ") <b>×" +
          m.momentum.toFixed(3) + "</b><br>" +
        "× maturity <b>×" + m.maturity.toFixed(3) + "</b><br>" +
        "× chain breadth (" + r.chains.length + ") <b>×" + m.breadth.toFixed(3) + "</b><br>" +
        '<span class="tot">= implied value <b>' + full(r.implied_value_usd) + "</b></span>" +
      "</div>" +
      '<h3>Why this multiple</h3><p class="comps">' + comps + "</p>" +
      "<h3>Farm plan</h3><ol class=\"farm\">" +
        r.farm_steps.map(function (s) { return "<li>" + esc(s) + "</li>"; }).join("") +
      "</ol>" +
      '<div class="live"><h3>Already trading — the market\'s own prices</h3><table>' +
        D.live.slice(0, 5).map(function (l) {
          return "<tr><td>" + esc(l.name) + (l.symbol ? " (" + esc(l.symbol) + ")" : "") +
            '</td><td class="r">' + money(l.mcap_usd) + '</td><td class="r">×' +
            l.multiple.toFixed(2) + " TVL</td></tr>";
        }).join("") +
      "</table></div>";
  }

  function select(r) {
    if (!r) return;
    selected = r;
    renderBoard();
    renderDetail(r);
  }

  ["q", "cat", "chain", "universe", "sort"].forEach(function (id) {
    $(id).addEventListener("input", renderBoard);
    $(id).addEventListener("change", renderBoard);
  });

  // Deep links for screenshots and sharing: ?shot=board|detail|filtered,
  // ?cat=<category>, ?slug=<protocol>.
  var params = new URLSearchParams(location.search);
  if (params.get("shot") === "filtered") {
    $("cat").value = params.get("cat") || "Risk Curators";
    $("sort").value = "change";
  }
  if (params.get("cat")) $("cat").value = params.get("cat");
  var start = rows[0];
  if (params.get("slug")) {
    start = rows.filter(function (r) { return r.slug === params.get("slug"); })[0] || start;
  } else if (params.get("shot") === "filtered") {
    start = visible()[0] || start;
  } else if (params.get("shot") === "detail") {
    // Highest-ranked protocol priced against named category comps.
    start = rows.filter(function (r) { return r.model.comp_count >= 3; })[0] || start;
  }
  select(start);
})();
