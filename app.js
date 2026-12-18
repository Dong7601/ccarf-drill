(() => {
"use strict";
const M = window.META, QS = window.Q;
const QMAP = Object.fromEntries(QS.map(q => [q.id, q]));
const KEY = "ccarf.v1";
const LETTERS = ["A", "B", "C", "D"];
const MOCK_TARGET = { 1: 16, 2: 11, 3: 12, 4: 12, 5: 9 }; // 60問の配点比率
const MOCK_MIN = 120;

// ---------- 保存 ----------
function blank() { return { hist: {}, star: {}, memo: {}, settings: { shuffle: true }, session: null }; }
function load() {
  try { const s = JSON.parse(localStorage.getItem(KEY)); if (s && s.hist) return Object.assign(blank(), s); } catch (e) {}
  return blank();
}
let S = load();
function save() { localStorage.setItem(KEY, JSON.stringify(S)); }

// ---------- ユーティリティ ----------
const $ = (sel, el = document) => el.querySelector(sel);
const app = $("#app");
function esc(s) { return String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
function fmt(s) { return esc(s).replace(/`([^`]+)`/g, "<code>$1</code>").replace(/\n/g, "<br>"); }
function shuffle(a) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }
function pct(n, d) { return d ? Math.round(n / d * 100) : 0; }
function toast(msg) { const t = document.createElement("div"); t.className = "toast"; t.textContent = msg; document.body.appendChild(t); setTimeout(() => t.remove(), 1800); }
function dstr(t) { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`; }
function tsSort(a, b) { const [a1, a2] = a.split(".").map(Number), [b1, b2] = b.split(".").map(Number); return a1 - b1 || a2 - b2; }

// ---------- 成績の集計 ----------
function hist(id) { return S.hist[id] || []; }
function last(id) { const h = hist(id); return h.length ? h[h.length - 1] : null; }
function wrongCount(id) { return hist(id).filter(x => !x.ok).length; }
function mastered(id) { const h = hist(id); return h.length >= 2 && h[h.length - 1].ok && h[h.length - 2].ok; }
function unresolved(id) { return wrongCount(id) > 0 && !mastered(id); }
function summarize(ids) {
  let answered = 0, ok = 0, wrongQ = 0;
  ids.forEach(id => { const l = last(id); if (l) { answered++; if (l.ok) ok++; } if (unresolved(id)) wrongQ++; });
  return { total: ids.length, answered, ok, acc: pct(ok, answered), wrongQ };
}
const idsBy = f => QS.filter(f).map(q => q.id);
function priority(id) {
  const h = hist(id);
  if (!h.length) return 2.5;
  if (mastered(id)) return 0.3;
  const l = h[h.length - 1];
  return (l.ok ? 1 : 3) + Math.min(wrongCount(id), 3) * 0.5;
}
function pickWeak(pool, n) {
  return pool.map(id => [id, priority(id) + Math.random() * 0.9]).sort((a, b) => b[1] - a[1]).slice(0, n).map(x => x[0]);
}

// ---------- セッション ----------
function startSession(ids, title, mode = "practice") {
  if (!ids.length) { toast("対象の問題がありません"); return; }
  const order = {};
  ids.forEach(id => { order[id] = S.settings.shuffle ? shuffle([0, 1, 2, 3]) : [0, 1, 2, 3]; });
  S.session = { mode, title, ids, i: 0, order, ans: {}, start: Date.now(), done: false };
  if (mode === "mock") S.session.deadline = Date.now() + MOCK_MIN * 60000;
  save(); location.hash = "#/quiz"; render();
}
function record(id, chosenOrig, mode) {
  const q = QMAP[id]; const ok = chosenOrig === q.a;
  (S.hist[id] = S.hist[id] || []).push({ t: Date.now(), c: chosenOrig, ok, m: mode === "mock" ? "mock" : "p" });
  return ok;
}
function buildMock() {
  const scs = shuffle([1, 2, 3, 4, 5, 6]).slice(0, 4);
  let pool = QS.filter(q => scs.includes(q.sc));
  const picked = [];
  for (const d of [1, 2, 3, 4, 5]) {
    const cand = shuffle(pool.filter(q => q.d === d));
    picked.push(...cand.slice(0, MOCK_TARGET[d]));
  }
  if (picked.length < 60) { // 不足分は、まず選ばれた4シナリオの残りから補い、それでも足りなければ他から補う
    const restIn = shuffle(pool.filter(q => !picked.includes(q)));
    picked.push(...restIn.slice(0, 60 - picked.length));
  }
  if (picked.length < 60) {
    const restOut = shuffle(QS.filter(q => !picked.includes(q)));
    picked.push(...restOut.slice(0, 60 - picked.length));
  }
  return picked.sort((a, b) => a.sc - b.sc || Math.random() - 0.5).map(q => q.id);
}

// ---------- ルーター ----------
function setNav(name) { document.querySelectorAll("[data-nav]").forEach(a => a.classList.toggle("on", a.dataset.nav === name)); }
let timerId = null;
function render() {
  clearInterval(timerId);
  const h = location.hash.replace(/^#\/?/, "");
  const [r, arg] = h.split("/");
  window.scrollTo(0, 0);
  if (r === "quiz") return viewQuiz();
  if (r === "domain") return viewDomain(+arg);
  if (r === "review") return viewReview();
  if (r === "stats") return viewStats();
  if (r === "data") return viewData();
  if (r === "q") return viewQuestion(decodeURIComponent(arg));
  if (r === "result") return viewResult();
  return viewHome();
}
window.addEventListener("hashchange", render);

// ---------- ホーム ----------
function viewHome() {
  setNav("home");
  const all = QS.map(q => q.id), s = summarize(all);
  const unres = all.filter(unresolved);
  const unanswered = all.filter(id => !hist(id).length);
  const stars = all.filter(id => S.star[id]);
  const cur = S.session && !S.session.done ? S.session : null;
  let html = `<h1>CCAR-F 演習ドリル</h1>
  <div class="card"><div class="stat-row"><b>全体の進み具合</b><span class="muted">${s.answered} / ${s.total} 問</span></div>
  <div class="bar"><i style="width:${pct(s.answered, s.total)}%"></i></div>
  <div class="row" style="margin-top:8px"><span class="pill ok">正答率 ${s.acc}%</span><span class="pill ng">未克服の誤答 ${unres.length}</span><span class="pill gray">未回答 ${unanswered.length}</span></div>
  <div class="muted small" style="margin-top:6px">正答率は各問題の最新の回答で計算。誤答は「2回続けて正解」で克服になります。</div></div>`;
  if (cur) html += `<a class="btn primary block" href="#/quiz">続きから再開：${esc(cur.title)}（${Object.keys(cur.ans).length}/${cur.ids.length}）</a>`;
  html += `<h2>演習を始める</h2><div class="grid2 big-actions">
    <button class="btn" data-act="weak">苦手優先で10問<span class="sub">誤答・未回答を優先して出題</span></button>
    <button class="btn" data-act="new">未回答から10問<span class="sub">まだ解いていない問題だけ</span></button>
    <button class="btn" data-act="wrong">誤答ノートを解き直す<span class="sub">未克服 ${unres.length} 問</span></button>
    <button class="btn" data-act="mock">模試（60問・120分）<span class="sub">4シナリオ・配点比率どおり。解説は最後に表示</span></button>
    <button class="btn" data-act="star">★ブックマーク<span class="sub">${stars.length} 問</span></button>
    <button class="btn" data-act="all">全問ランダム<span class="sub">${all.length} 問</span></button>
  </div>
  <h2>分野別</h2>`;
  for (const d of [1, 2, 3, 4, 5]) {
    const ids = idsBy(q => q.d === d), ds = summarize(ids);
    html += `<div class="card domain-card" data-domain="${d}"><div class="stat-row"><b>分野${d}：${esc(M.domains[d].name)}</b><span class="pill gray">配点${M.domains[d].weight}%</span></div>
    <div class="stat-row muted small"><span>${ds.answered}/${ds.total}問 回答済み・正答率 ${ds.acc}%</span><span>誤答 ${ds.wrongQ}</span></div>
    <div class="bar okbar"><i style="width:${ds.acc}%"></i></div></div>`;
  }
  html += `<h2>シナリオ別</h2><div class="stack">`;
  for (const n of [1, 2, 3, 4, 5, 6]) {
    const ids = idsBy(q => q.sc === n), ss = summarize(ids);
    html += `<button class="btn block" style="justify-content:space-between" data-sc="${n}"><span>シナリオ${n}：${esc(M.scenarios[n])}</span><span class="muted small">${ss.answered}/${ss.total}・${ss.acc}%</span></button>`;
  }
  html += `</div>`;
  app.innerHTML = html;
  app.querySelectorAll("[data-domain]").forEach(el => el.onclick = () => location.hash = "#/domain/" + el.dataset.domain);
  app.querySelectorAll("[data-sc]").forEach(el => el.onclick = () => startSession(shuffle(idsBy(q => q.sc === +el.dataset.sc)), "シナリオ" + el.dataset.sc));
  app.querySelectorAll("[data-act]").forEach(el => el.onclick = () => {
    const a = el.dataset.act;
    if (a === "weak") startSession(pickWeak(all, 10), "苦手優先10問");
    if (a === "new") startSession(shuffle(unanswered).slice(0, 10), "未回答10問");
    if (a === "wrong") startSession(shuffle(unres), "誤答ノートの解き直し");
    if (a === "star") startSession(shuffle(stars), "★ブックマーク");
    if (a === "all") startSession(shuffle(all), "全問ランダム");
    if (a === "mock") { if (confirm("模試を開始します（60問・120分）。途中で閉じても続きから再開できます。")) startSession(buildMock(), "模試", "mock"); }
  });
}

// ---------- 分野の詳細 ----------
function viewDomain(d) {
  setNav("home");
  const ids = idsBy(q => q.d === d), ds = summarize(ids);
  const tss = Object.keys(M.ts).filter(t => t.startsWith(d + ".")).sort(tsSort);
  let html = `<a href="#/" class="muted small">← ホーム</a><h1>分野${d}：${esc(M.domains[d].name)}</h1>
  <div class="muted">配点${M.domains[d].weight}%・${ds.total}問・正答率 ${ds.acc}%</div>
  <div class="grid2" style="margin-top:12px">
   <button class="btn primary" data-go="weak">この分野を苦手優先で10問</button>
   <button class="btn" data-go="all">この分野を全問（${ids.length}問）</button></div>
  <h2>タスクステートメント</h2>`;
  for (const t of tss) {
    const tids = idsBy(q => q.ts === t), ts = summarize(tids);
    html += `<div class="card"><div class="stat-row"><b>${t}</b><span class="muted small">${ts.answered}/${ts.total}・${ts.acc}%</span></div>
    <div>${esc(M.ts[t])}</div><div class="bar okbar"><i style="width:${ts.acc}%"></i></div>
    <div class="row" style="margin-top:10px"><button class="btn" data-ts="${t}">この項目を解く（${tids.length}問）</button>
    ${(M.refs[t] || []).map(r => `<a class="small" href="${r[1]}" target="_blank" rel="noopener">${esc(r[0])}</a>`).join("")}</div></div>`;
  }
  app.innerHTML = html;
  app.querySelector('[data-go="weak"]').onclick = () => startSession(pickWeak(ids, 10), `分野${d} 苦手優先`);
  app.querySelector('[data-go="all"]').onclick = () => startSession(shuffle(ids), `分野${d} 全問`);
  app.querySelectorAll("[data-ts]").forEach(el => el.onclick = () => startSession(shuffle(idsBy(q => q.ts === el.dataset.ts)), "TS " + el.dataset.ts));
}

// ---------- 問題の描画（共通） ----------
function qMeta(q) {
  return `<div class="row small"><span class="pill">分野${q.d}</span><span class="pill gray">TS ${q.ts}</span><span class="pill gray">シナリオ${q.sc}：${esc(M.scenarios[q.sc])}</span></div>`;
}
function feedbackHTML(q, order, chosenOrig) {
  const ok = chosenOrig === q.a;
  const pos = orig => LETTERS[order.indexOf(orig)];
  let h = chosenOrig == null ? `<div class="verdict">解答と解説</div>` :
    `<div class="verdict ${ok ? "ok" : "ng"}">${ok ? "✅ 正解" : "❌ 不正解"}<span class="muted small" style="font-weight:400">　正解は ${pos(q.a)}</span></div>`;
  h += `<div class="opts">${order.map((orig, i) => `<div class="opt ${orig === q.a ? "correct" : (orig === chosenOrig ? "wrong" : "")}"><span class="lb">${LETTERS[i]}</span><span>${orig === q.a ? "✓ " : (orig === chosenOrig ? "✗ " : "")}${fmt(q.o[orig])}</span></div>`).join("")}</div>`;
  h += `<div class="explain">${fmt(q.ex)}</div><h3>選択肢ごとの解説</h3><ul class="why">`;
  order.forEach((orig, i) => {
    h += `<li class="${orig === q.a ? "c" : ""}"><b>${LETTERS[i]}${orig === q.a ? " ✓" : (orig === chosenOrig ? " ✗" : "")}</b>${fmt(q.why[orig])}</li>`;
  });
  h += `</ul><h3>調べ先</h3><div class="stack small">${(M.refs[q.ts] || []).map(r => `<a href="${r[1]}" target="_blank" rel="noopener">${esc(r[0])} ↗</a>`).join("")}
   <span class="muted">試験ガイド：タスクステートメント ${q.ts}「${esc(M.ts[q.ts])}」</span></div>
   <h3>自分用メモ</h3><textarea data-memo="${q.id}" placeholder="調べたこと・覚え方など（自動保存）">${esc(S.memo[q.id] || "")}</textarea>`;
  return h;
}
function bindMemo(root) {
  root.querySelectorAll("[data-memo]").forEach(t => t.oninput = () => { const v = t.value.trim(); if (v) S.memo[t.dataset.memo] = t.value; else delete S.memo[t.dataset.memo]; save(); });
}
function starBtn(id) { return `<button class="star" data-star="${id}" title="ブックマーク">${S.star[id] ? "★" : "☆"}</button>`; }
function bindStar(root) {
  root.querySelectorAll("[data-star]").forEach(b => b.onclick = () => { const id = b.dataset.star; if (S.star[id]) delete S.star[id]; else S.star[id] = 1; save(); b.textContent = S.star[id] ? "★" : "☆"; });
}

// ---------- 演習・模試 ----------
function viewQuiz() {
  setNav("");
  const s = S.session;
  if (!s || s.done) { location.hash = "#/"; return; }
  const id = s.ids[s.i], q = QMAP[id], order = s.order[id], a = s.ans[id];
  const mock = s.mode === "mock";
  let html = `<div class="qhead"><span class="muted small">${esc(s.title)}</span><span class="row"><b>問 ${s.i + 1} / ${s.ids.length}</b>${mock ? `<span class="timer" id="timer"></span>` : ""}${starBtn(id)}</span></div>
  ${qMeta(q)}<div class="stem">${fmt(q.q)}</div><div class="opts">`;
  order.forEach((orig, i) => {
    let cls = "";
    if (a != null) {
      if (mock) cls = a.c === orig ? "sel" : "";
      else cls = orig === q.a ? "correct" : (orig === a.c ? "wrong" : "");
    }
    html += `<button class="opt ${cls}" data-o="${orig}" ${a != null && !mock ? "disabled" : ""}><span class="lb">${LETTERS[i]}</span><span>${fmt(q.o[orig])}</span></button>`;
  });
  html += `</div>`;
  if (!mock && a != null) html += feedbackHTML(q, order, a.c);
  if (mock) {
    html += `<div class="navgrid">${s.ids.map((x, k) => `<button data-j="${k}" class="${s.ans[x] ? "ans" : ""} ${k === s.i ? "cur" : ""}">${k + 1}</button>`).join("")}</div>`;
    html += `<div class="sticky-next row"><button class="btn" data-mv="-1" ${s.i === 0 ? "disabled" : ""}>前へ</button><button class="btn" data-mv="1" ${s.i === s.ids.length - 1 ? "disabled" : ""}>次へ</button><button class="btn primary" data-finish style="margin-left:auto">採点する</button></div>`;
  } else {
    html += `<div class="sticky-next row"><button class="btn ghost" data-quit>中断</button>${a != null ? `<button class="btn primary" style="margin-left:auto;flex:1" data-next>${s.i === s.ids.length - 1 ? "結果を見る" : "次の問題へ →"}</button>` : ""}</div>`;
  }
  app.innerHTML = html;
  bindStar(app); bindMemo(app);
  app.querySelectorAll(".opt").forEach(b => b.onclick = () => {
    const orig = +b.dataset.o;
    if (mock) { s.ans[id] = { c: orig }; save(); viewQuiz(); return; }
    if (s.ans[id] != null) return;
    const ok = record(id, orig, "p"); s.ans[id] = { c: orig, ok }; save(); viewQuiz();
    const v = $(".verdict"); if (v) v.scrollIntoView({ behavior: "smooth", block: "start" });
  });
  const nx = $("[data-next]"); if (nx) nx.onclick = () => { if (s.i < s.ids.length - 1) { s.i++; save(); render(); } else finish(); };
  const qt = $("[data-quit]"); if (qt) qt.onclick = () => { if (Object.keys(s.ans).length === 0 || confirm("中断して結果を表示しますか？（回答済みの記録は保存されています）")) finish(); };
  app.querySelectorAll("[data-mv]").forEach(b => b.onclick = () => { s.i += +b.dataset.mv; save(); render(); });
  app.querySelectorAll("[data-j]").forEach(b => b.onclick = () => { s.i = +b.dataset.j; save(); render(); });
  const fin = $("[data-finish]"); if (fin) fin.onclick = () => {
    const n = Object.keys(s.ans).length;
    if (confirm(`採点します（回答 ${n}/${s.ids.length} 問）。未回答は不正解になります。`)) finish();
  };
  if (mock) {
    const tick = () => {
      const rest = s.deadline - Date.now(), el = $("#timer");
      if (rest <= 0) { clearInterval(timerId); alert("試験時間が終了しました。採点します。"); finish(); return; }
      if (el) { const m = Math.floor(rest / 60000), sec = Math.floor(rest / 1000) % 60; el.textContent = `残り ${m}:${String(sec).padStart(2, "0")}`; }
    };
    tick(); timerId = setInterval(tick, 1000);
  }
}
function finish() {
  const s = S.session; if (!s) return;
  if (s.mode === "mock") {
    s.ids.forEach(id => { const a = s.ans[id]; if (a) { a.ok = record(id, a.c, "mock"); } });
  }
  s.done = true; s.end = Date.now(); save();
  location.hash = "#/result";
}
function viewResult() {
  setNav("");
  const s = S.session; if (!s) { location.hash = "#/"; return; }
  const answered = s.ids.filter(id => s.ans[id]);
  const ok = s.ids.filter(id => s.ans[id] && s.ans[id].ok).length;
  const base = s.mode === "mock" ? s.ids.length : answered.length;
  const rate = pct(ok, base);
  const mins = Math.round(((s.end || Date.now()) - s.start) / 60000);
  let html = `<h1>結果：${esc(s.title)}</h1><div class="card"><div class="verdict ${rate >= 72 ? "ok" : "ng"}">${ok} / ${base} 問正解（${rate}%）</div>
  <div class="muted small">所要 ${mins} 分${s.mode === "mock" ? "・合格ラインの目安は正答率72%前後（本番はスケールスコア720/1000）" : ""}</div></div>`;
  html += `<h2>分野別</h2><table><tr><th>分野</th><th class="num">正解</th><th class="num">正答率</th></tr>`;
  for (const d of [1, 2, 3, 4, 5]) {
    const ids = s.ids.filter(id => QMAP[id].d === d); if (!ids.length) continue;
    const dn = s.mode === "mock" ? ids.length : ids.filter(id => s.ans[id]).length;
    const o = ids.filter(id => s.ans[id] && s.ans[id].ok).length;
    html += `<tr><td>${d}. ${esc(M.domains[d].short)}</td><td class="num">${o}/${dn}</td><td class="num">${pct(o, dn)}%</td></tr>`;
  }
  html += `</table><h2>問題の一覧</h2><div class="navgrid">${s.ids.map((id, k) => { const a = s.ans[id]; return `<button data-q="${id}" class="${a ? (a.ok ? "ok" : "ng") : ""}">${k + 1}</button>`; }).join("")}</div>
  <div class="muted small">番号をタップすると、その問題の解説を表示します（緑=正解・赤=不正解・白=未回答）。</div>`;
  const wrongIds = s.ids.filter(id => !(s.ans[id] && s.ans[id].ok));
  html += `<div class="stack" style="margin-top:16px">${wrongIds.length ? `<button class="btn primary" data-retry>間違えた ${wrongIds.length} 問をもう一度解く</button>` : ""}<a class="btn" href="#/">ホームへ</a></div>`;
  app.innerHTML = html;
  app.querySelectorAll("[data-q]").forEach(b => b.onclick = () => location.hash = "#/q/" + encodeURIComponent(b.dataset.q));
  const rt = $("[data-retry]"); if (rt) rt.onclick = () => startSession(shuffle(wrongIds), "間違えた問題の解き直し");
}

// ---------- 個別の問題（解説を見る・解き直す） ----------
function viewQuestion(id) {
  setNav("");
  const q = QMAP[id]; if (!q) { location.hash = "#/"; return; }
  const h = hist(id), order = [0, 1, 2, 3];
  const lastChosen = S.session && S.session.ans[id] ? S.session.ans[id].c : (h.length ? h[h.length - 1].c : null);
  let html = `<div class="qhead"><a href="javascript:history.back()" class="muted small">← 戻る</a>${starBtn(id)}</div>${qMeta(q)}
  <div class="stem">${fmt(q.q)}</div><div class="opts">${order.map((o, i) => `<div class="opt ${o === q.a ? "correct" : (o === lastChosen ? "wrong" : "")}"><span class="lb">${LETTERS[i]}</span><span>${fmt(q.o[o])}</span></div>`).join("")}</div>
  ${feedbackHTML(q, order, null)}
  <h3>回答履歴</h3>${h.length ? `<div class="row">${h.map(x => `<span class="pill ${x.ok ? "ok" : "ng"}">${dstr(x.t)} ${x.ok ? "○" : "×"}${x.m === "mock" ? "（模試）" : ""}</span>`).join("")}</div>` : `<div class="muted">まだ回答していません</div>`}
  <div class="stack" style="margin-top:14px"><button class="btn primary" data-retry>この問題を解き直す</button></div>`;
  app.innerHTML = html;
  bindStar(app); bindMemo(app);
  $("[data-retry]").onclick = () => startSession([id], "1問の解き直し");
}

// ---------- 誤答ノート ----------
let reviewTab = "un", reviewDomain = 0;
function viewReview() {
  setNav("review");
  const all = QS.map(q => q.id);
  const lists = {
    un: all.filter(unresolved),
    ms: all.filter(id => wrongCount(id) > 0 && mastered(id)),
    memo: all.filter(id => S.memo[id]),
    star: all.filter(id => S.star[id])
  };
  let ids = lists[reviewTab].filter(id => !reviewDomain || QMAP[id].d === reviewDomain);
  ids.sort((a, b) => (last(b) ? last(b).t : 0) - (last(a) ? last(a).t : 0));
  let html = `<h1>誤答ノート</h1><div class="muted small">一度でも間違えた問題が記録されます。2回続けて正解すると「克服済み」に移ります。</div>
  <div class="tabs">${[["un", "未克服"], ["ms", "克服済み"], ["memo", "メモあり"], ["star", "★"]].map(([k, l]) => `<button data-tab="${k}" class="${reviewTab === k ? "on" : ""}">${l} ${lists[k].length}</button>`).join("")}</div>
  <div class="tabs">${[0, 1, 2, 3, 4, 5].map(d => `<button data-d="${d}" class="${reviewDomain === d ? "on" : ""}">${d ? "分野" + d : "全分野"}</button>`).join("")}</div>`;
  if (ids.length) html += `<button class="btn primary block" data-run style="margin:8px 0">この ${ids.length} 問を解き直す</button>`;
  html += ids.map(id => {
    const q = QMAP[id], l = last(id), wc = wrongCount(id);
    const need = unresolved(id) ? (l && l.ok ? "あと1回正解で克服" : "直近は不正解") : "";
    return `<a class="card list-item" href="#/q/${encodeURIComponent(id)}"><div class="row small"><span class="pill gray">TS ${q.ts}</span><span class="pill ng">誤答 ${wc}回</span>${need ? `<span class="muted">${need}</span>` : ""}<span class="muted" style="margin-left:auto">${l ? dstr(l.t) : ""}</span></div>
    <div class="t" style="margin-top:6px">${esc(q.q)}</div>${S.memo[id] ? `<div class="muted small" style="margin-top:4px">📝 ${esc(S.memo[id].slice(0, 60))}</div>` : ""}</a>`;
  }).join("") || `<div class="card muted">該当する問題はありません。</div>`;
  app.innerHTML = html;
  app.querySelectorAll("[data-tab]").forEach(b => b.onclick = () => { reviewTab = b.dataset.tab; viewReview(); });
  app.querySelectorAll("[data-d]").forEach(b => b.onclick = () => { reviewDomain = +b.dataset.d; viewReview(); });
  const run = $("[data-run]"); if (run) run.onclick = () => startSession(shuffle(ids), "誤答ノート：" + ({ un: "未克服", ms: "克服済み", memo: "メモあり", star: "★" })[reviewTab]);
}

// ---------- 分析 ----------
function viewStats() {
  setNav("stats");
  let html = `<h1>分析</h1><div class="muted small">正答率は各問題の最新の回答で計算。苦手なタスクステートメントほど上に表示します。</div><h2>分野別</h2>
  <table><tr><th>分野</th><th class="num">配点</th><th class="num">回答</th><th class="num">正答率</th></tr>`;
  for (const d of [1, 2, 3, 4, 5]) { const s = summarize(idsBy(q => q.d === d)); html += `<tr><td>${d}. ${esc(M.domains[d].short)}</td><td class="num">${M.domains[d].weight}%</td><td class="num">${s.answered}/${s.total}</td><td class="num">${s.acc}%</td></tr>`; }
  html += `</table><h2>タスクステートメント別（苦手順）</h2><table><tr><th>TS</th><th>内容</th><th class="num">回答</th><th class="num">正答率</th></tr>`;
  const rows = Object.keys(M.ts).map(t => { const s = summarize(idsBy(q => q.ts === t)); return { t, s }; });
  rows.sort((a, b) => (a.s.answered ? a.s.acc : 101) - (b.s.answered ? b.s.acc : 101) || tsSort(a.t, b.t));
  rows.forEach(({ t, s }) => { html += `<tr><td><a href="#/domain/${t[0]}">${t}</a></td><td class="small">${esc(M.ts[t])}</td><td class="num">${s.answered}/${s.total}</td><td class="num">${s.answered ? s.acc + "%" : "—"}</td></tr>`; });
  html += `</table>`;
  const totalAttempts = Object.values(S.hist).reduce((n, h) => n + h.length, 0);
  html += `<div class="muted small" style="margin-top:12px">累計回答数：${totalAttempts} 回</div>`;
  app.innerHTML = html;
}

// ---------- 設定・データ ----------
function viewData() {
  setNav("data");
  app.innerHTML = `<h1>設定・データ</h1>
  <div class="card"><label class="row"><input type="checkbox" id="shuf" ${S.settings.shuffle ? "checked" : ""}> 選択肢の順番を毎回シャッフルする</label></div>
  <h2>記録の引き継ぎ（PC ⇔ スマホ）</h2>
  <div class="card"><div class="muted small">回答記録・メモ・★は、この端末のブラウザに保存されています。別の端末に移すときは「書き出し」したテキストを、移動先の「読み込み」に貼り付けてください。</div>
  <div class="row" style="margin-top:10px"><button class="btn" id="exp">書き出し（コピー）</button><button class="btn" id="dl">ファイルに保存</button></div>
  <textarea id="imp" placeholder="ここに書き出したテキストを貼り付け" style="margin-top:10px"></textarea>
  <div class="row" style="margin-top:8px"><button class="btn" id="merge">読み込み（記録を合算）</button><button class="btn ghost" id="replace">読み込み（上書き）</button></div></div>
  <h2>リセット</h2><div class="card"><button class="btn ghost" id="reset">すべての記録を消去</button></div>
  <div class="muted small">収録 ${QS.length} 問（${M.version}）</div>`;
  $("#shuf").onchange = e => { S.settings.shuffle = e.target.checked; save(); };
  const dump = () => JSON.stringify({ v: 1, hist: S.hist, star: S.star, memo: S.memo });
  $("#exp").onclick = async () => { try { await navigator.clipboard.writeText(dump()); toast("コピーしました"); } catch (e) { $("#imp").value = dump(); toast("下の欄に出力しました。手動でコピーしてください"); } };
  $("#dl").onclick = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob([dump()], { type: "application/json" })); a.download = `ccarf-record-${new Date().toISOString().slice(0, 10)}.json`; a.click(); };
  const imp = mode => {
    let d; try { d = JSON.parse($("#imp").value); } catch (e) { toast("読み込めませんでした"); return; }
    if (!d || !d.hist) { toast("形式が違います"); return; }
    if (mode === "replace") { S.hist = d.hist; S.star = d.star || {}; S.memo = d.memo || {}; }
    else {
      for (const [id, h] of Object.entries(d.hist)) {
        const seen = new Set((S.hist[id] || []).map(x => x.t));
        S.hist[id] = (S.hist[id] || []).concat(h.filter(x => !seen.has(x.t))).sort((a, b) => a.t - b.t);
      }
      Object.assign(S.star, d.star || {});
      for (const [id, m] of Object.entries(d.memo || {})) if (!S.memo[id]) S.memo[id] = m; else if (S.memo[id] !== m) S.memo[id] += "\n" + m;
    }
    save(); toast("読み込みました"); $("#imp").value = "";
  };
  $("#merge").onclick = () => imp("merge");
  $("#replace").onclick = () => { if (confirm("この端末の記録を、貼り付けた内容で上書きします。")) imp("replace"); };
  $("#reset").onclick = () => { if (confirm("すべての回答記録・メモ・★を消去します。元に戻せません。")) { S = blank(); save(); toast("消去しました"); render(); } };
}

render();
})();
