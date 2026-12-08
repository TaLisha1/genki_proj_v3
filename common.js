/* Общие функции для всех страниц */
"use strict";
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"]/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));

function getData(){
  if (!window.DATA || !window.DATA.vocab) {
    const app = document.getElementById("app");
    if (app) app.innerHTML = '<section><b>Не удалось загрузить данные.</b><p>Файл data.js должен лежать в той же папке, что и страницы сайта.</p></section>';
    return null;
  }
  return window.DATA;
}

/* Перемешивание Фишера — Йетса: возвращает новый массив */
function shuffle(a){
  const r = a.slice();
  for (let i = r.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [r[i], r[j]] = [r[j], r[i]];
  }
  return r;
}

function lessonTitle(D, n){
  const l = D.lessons.find(x => x.n === n);
  return l ? "Урок " + n + " — " + l.jp + " (" + l.en + ")" : "Урок " + n;
}

/* Кнопки-переключатели. items = [[значение, подпись], ...]; selected — Set; single — выбор одного */
function chips(container, items, selected, onChange, single){
  container._items = items;
  container._sel = selected;
  container._single = !!single;
  container._cb = onChange;
  container.innerHTML = items.map((it, i) =>
    '<button type="button" class="chip' + (selected.has(it[0]) ? " on" : "") + '" data-i="' + i + '" aria-pressed="' + selected.has(it[0]) + '">' + esc(it[1]) + '</button>').join("");
  if (!container._bound) {
    container._bound = true;
    container.addEventListener("click", e => {
      const b = e.target.closest(".chip");
      if (!b) return;
      const v = container._items[+b.dataset.i][0], set = container._sel;
      if (container._single) { set.clear(); set.add(v); }
      else if (set.has(v)) set.delete(v); else set.add(v);
      chips(container, container._items, set, container._cb, container._single);
      if (container._cb) container._cb();
    });
  }
}

/* ===== Нормализация и проверка ответов ===== */
const KATA = /[\u30A1-\u30F6]/g;
function hira(s){
  return String(s || "").normalize("NFKC")
    .replace(KATA, c => String.fromCharCode(c.charCodeAt(0) - 0x60))
    .replace(/[\s\u3000]+/g, "").replace(/[。、．，.,!！?？]/g, "");
}
function stripBr(s){ return String(s || "").replace(/\[[^\]]*\]/g, " "); }
function rn(s){
  return String(s || "").toLowerCase().replace(/ё/g, "е")
    .replace(/[^a-zа-я0-9\u3040-\u30ff\u4e00-\u9fff\s]/g, " ").replace(/\s+/g, " ").trim();
}
function dropN(s){ return s.split(" ").filter(t => t && t !== "n").join(" "); }
function splitTop(str, seps){
  const out = []; let cur = "", depth = 0;
  for (const ch of str) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0 && seps.indexOf(ch) >= 0) { out.push(cur); cur = ""; } else cur += ch;
  }
  out.push(cur);
  return out;
}
/* Допустимые варианты русского значения. Текст в [ ] не учитывается. */
function ruVariants(w){
  const out = new Set();
  const add = p => { const n = dropN(rn(p)); if (n) out.add(n); };
  [w.meaning, w.extra].forEach(txt => {
    if (!txt) return;
    const nb = stripBr(txt);
    splitTop(nb, "/;,").forEach(part => {
      add(part.replace(/\([^)]*\)/g, " "));
      add(part.replace(/[()]/g, " "));
    });
    add(nb.replace(/\([^)]*\)/g, " "));
    add(nb.replace(/[()]/g, " "));
  });
  return out;
}
function lev(a, b){
  const m = a.length, n = b.length;
  if (Math.abs(m - n) > 2) return 9;
  let prev = Array.from({length: n + 1}, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++)
      cur[j] = Math.min(prev[j] + 1, cur[j-1] + 1, prev[j-1] + (a[i-1] === b[j-1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}
/* Верен ли русский ответ: полное совпадение с вариантом; для длинных ответов допускается 1 опечатка */
function okRu(w, ans){
  const a = dropN(rn(stripBr(ans)));
  if (!a) return false;
  for (const v of ruVariants(w)) {
    if (a === v) return true;
    if (a.length >= 5 && v.length >= 5 && lev(a, v) <= 1) return true;
  }
  return false;
}
function normJp(s){ return String(s || "").normalize("NFKC").replace(/[\s\u3000]+/g, ""); }
function sameMeaning(a, b){
  const x = rn(stripBr(a.meaning)), y = rn(stripBr(b.meaning));
  return !!x && x === y;
}
/* Ответ «русский → японский»: иероглифическая запись или чтение; засчитывается и слово с тем же значением */
function okJp(entry, ans, pool){
  const a = normJp(ans);
  if (!a) return false;
  const cands = [entry].concat(pool.filter(e => e.id !== entry.id && sameMeaning(e, entry)));
  return cands.some(e => a === normJp(e.word) || hira(a) === hira(e.kana));
}
function hasKanji(w){ return /[\u3400-\u9fff々]/.test(w.word); }
function isCardable(w){ return w.type !== "Суффикс" && w.type !== "Фраза-шаблон"; }

/* Копирование: сначала Clipboard API, затем запасной вариант */
async function copyText(text, ta){
  let done = false;
  try { if (navigator.clipboard && window.isSecureContext) { await navigator.clipboard.writeText(text); done = true; } } catch (e) {}
  if (!done && ta) { ta.focus(); ta.select(); try { done = document.execCommand("copy"); } catch (e) {} }
  return done;
}
