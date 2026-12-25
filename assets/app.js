/* QA Maker – web luyện đề từ JSON do AI tạo. Không cần build, dữ liệu lưu trong localStorage. */
(function () {
  'use strict';

  // ======================================================================
  // Tiện ích chung
  // ======================================================================
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));
  const app = $('#app');

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const shuffle = (arr) => { const a = arr.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0);
  const KEYS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

  function toast(msg, ms = 2200) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => t.classList.remove('show'), ms);
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select();
      let ok = false;
      try { ok = document.execCommand('copy'); } catch (e2) { ok = false; }
      ta.remove();
      return ok;
    }
  }

  function download(filename, text) {
    const blob = new Blob([text], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  function fmtTime(sec) {
    sec = Math.max(0, Math.round(sec));
    const m = Math.floor(sec / 60), s = sec % 60;
    return m + ':' + String(s).padStart(2, '0');
  }
  function fmtDate(ts) {
    if (!ts) return '—';
    const d = new Date(ts);
    return d.toLocaleDateString('vi-VN') + ' ' + d.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
  }
  function fmtInterval(days) {
    if (days < 1 / 24) return Math.max(1, Math.round(days * 1440)) + ' phút';
    if (days < 1) return Math.round(days * 24) + ' giờ';
    if (days < 30) return Math.round(days) + ' ngày';
    return Math.round(days / 30) + ' tháng';
  }

  function fmtAgo(ts) {
    const m = (Date.now() - ts) / 60000;
    if (m < 1) return 'vừa xong';
    if (m < 60) return Math.floor(m) + ' phút trước';
    if (m < 1440) return Math.floor(m / 60) + ' giờ trước';
    if (m < 43200) return Math.floor(m / 1440) + ' ngày trước';
    return new Date(ts).toLocaleDateString('vi-VN');
  }

  /**
   * Hộp thoại thay cho confirm()/prompt(). Trả về Promise:
   * có `input` → chuỗi đã nhập hoặc null; không có → true/false.
   */
  function ask({ title, body, ok = 'Đồng ý', cancel = 'Để sau', danger, input }) {
    return new Promise((resolve) => {
      const d = $('#dlg'), hasInput = input !== undefined;
      d.innerHTML = `<form method="dialog"><h2 id="dlgT">${esc(title)}</h2>${body ? `<p>${esc(body)}</p>` : ''}${hasInput ? `<input type="text" id="dlgI" aria-labelledby="dlgT" value="${esc(input)}">` : ''}
        <div class="acts"><button type="button" class="btn quiet" id="dlgNo">${esc(cancel)}</button><button class="btn ${danger ? 'danger' : 'primary'}" value="ok" id="dlgOk">${esc(ok)}</button></div></form>`;
      // Trả kết quả ngay khi bấm: sự kiện "close" của trình duyệt có thể đến trễ vài trăm ms.
      const settle = (yes) => { const v = hasInput ? (yes ? $('#dlgI').value : null) : yes; if (d.open) d.close(); resolve(v); };
      $('form', d).onsubmit = (e) => { e.preventDefault(); settle(true); };
      $('#dlgNo').onclick = () => settle(false);
      d.onclick = (e) => { if (e.target === d) settle(false); };
      d.onclose = () => { if (!d.open) settle(false); }; // Esc hoặc chuyển trang; promise đã xong thì bỏ qua
      d.showModal();
      if (hasInput) $('#dlgI').select(); else $(danger ? '#dlgNo' : '#dlgOk').focus();
    });
  }
  function closeDialog() { const d = $('#dlg'); if (d.open) d.close(); }

  // Dọn dẹp timer / phím tắt khi chuyển trang
  let cleanups = [];
  function onCleanup(fn) { cleanups.push(fn); }
  function runCleanups() { cleanups.forEach((f) => { try { f(); } catch (e) { /* bỏ qua */ } }); cleanups = []; }
  function onKey(handler) {
    const h = (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || $('#dlg').open) return;
      // Đang đứng ở nút hay liên kết thì để trình duyệt xử lý Enter/Space như thường (trừ phương án trả lời)
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest && e.target.closest('a, button:not(.opt), summary')) return;
      const tag = (e.target && e.target.tagName) || '';
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
      handler(e, typing);
    };
    document.addEventListener('keydown', h);
    onCleanup(() => document.removeEventListener('keydown', h));
  }
  function every(ms, fn) { const id = setInterval(fn, ms); onCleanup(() => clearInterval(id)); return id; }

  // ======================================================================
  // Lưu trữ (localStorage, có dự phòng bộ nhớ tạm)
  // ======================================================================
  const mem = {};
  const store = {
    get(key, def) {
      try {
        const v = localStorage.getItem(key);
        return v == null ? (key in mem ? mem[key] : def) : JSON.parse(v);
      } catch (e) { return key in mem ? mem[key] : def; }
    },
    set(key, val) {
      mem[key] = val;
      try { localStorage.setItem(key, JSON.stringify(val)); return true; } catch (e) {
        toast('Không lưu được: bộ nhớ trình duyệt đầy hoặc bị chặn. Dữ liệu chỉ giữ tạm trong phiên này.', 4000);
        return false;
      }
    },
    del(key) { delete mem[key]; try { localStorage.removeItem(key); } catch (e) { /* bỏ qua */ } },
  };

  const K = {
    index: 'qam:index',
    settings: 'qam:settings',
    deck: (id) => 'qam:deck:' + id,
    prog: (id) => 'qam:prog:' + id,
    meta: (id) => 'qam:meta:' + id,
    exam: (id) => 'qam:exam:' + id,
  };

  const settings = Object.assign({ theme: 'auto', scopes: {} }, store.get(K.settings, {}));
  const saveSettings = () => store.set(K.settings, settings);

  const getIndex = () => store.get(K.index, []);
  const setIndex = (idx) => store.set(K.index, idx);
  const loadDeck = (id) => store.get(K.deck(id), null);
  const getProg = (id) => store.get(K.prog(id), {});
  const setProg = (id, p) => store.set(K.prog(id), p);
  const getMeta = (id) => store.get(K.meta(id), {});
  const setMeta = (id, m) => store.set(K.meta(id), m);

  function saveDeck(deck) {
    deck.updatedAt = Date.now();
    store.set(K.deck(deck.id), deck);
    const idx = getIndex().filter((d) => d.id !== deck.id);
    idx.unshift({ id: deck.id, title: deck.title, subject: deck.subject, count: deck.questions.length, createdAt: deck.createdAt, updatedAt: deck.updatedAt });
    setIndex(idx);
  }
  function deleteDeck(id) {
    setIndex(getIndex().filter((d) => d.id !== id));
    [K.deck(id), K.prog(id), K.meta(id), K.exam(id)].forEach(store.del);
    delete settings.scopes[id]; saveSettings();
  }
  function touchDeck(id) {
    const m = getMeta(id); m.lastStudied = Date.now(); setMeta(id, m);
  }

  // Ghi nhận kết quả 1 câu
  function record(deckId, qid, correct) {
    const P = getProg(deckId);
    const p = P[qid] || (P[qid] = {});
    p.a = (p.a || 0) + 1;
    if (correct) p.c = (p.c || 0) + 1; else p.w = (p.w || 0) + 1;
    p.last = correct ? 1 : 0;
    p.t = Date.now();
    setProg(deckId, P);
    touchDeck(deckId);
  }
  function setQProp(deckId, qid, key, val) {
    const P = getProg(deckId);
    const p = P[qid] || (P[qid] = {});
    if (val === undefined) delete p[key]; else p[key] = val;
    setProg(deckId, P);
  }
  function toggleStar(deckId, qid) {
    const P = getProg(deckId);
    const on = !(P[qid] && P[qid].star);
    setQProp(deckId, qid, 'star', on || undefined);
    return on;
  }

  // ======================================================================
  // Đọc & chuẩn hóa JSON do AI tạo
  // ======================================================================
  const TYPE_ALIASES = {
    single: 'single', mcq: 'single', single_choice: 'single', multiple_choice: 'single', choice: 'single', radio: 'single', 'trac_nghiem': 'single',
    multiple: 'multiple', multi: 'multiple', multiple_answer: 'multiple', multiple_answers: 'multiple', multi_select: 'multiple', checkbox: 'multiple', multiple_select: 'multiple',
    true_false: 'true_false', truefalse: 'true_false', 'true-false': 'true_false', tf: 'true_false', boolean: 'true_false', dung_sai: 'true_false',
    fill_blank: 'fill_blank', fill: 'fill_blank', cloze: 'fill_blank', blank: 'fill_blank', fill_in_the_blank: 'fill_blank', fill_in_blank: 'fill_blank',
    short_answer: 'short_answer', short: 'short_answer', text: 'short_answer', numeric: 'short_answer', number: 'short_answer',
    essay: 'essay', open: 'essay', long: 'essay', long_answer: 'essay', free: 'essay', tu_luan: 'essay',
  };
  const TYPE_LABEL = { single: 'Trắc nghiệm', multiple: 'Nhiều đáp án', true_false: 'Đúng/Sai', fill_blank: 'Điền khuyết', short_answer: 'Trả lời ngắn', essay: 'Tự luận' };
  const GENERIC_OPT = /(còn lại|ở trên|nêu trên|trên đều|tất cả|cả hai|cả [a-e] và [a-e]|không có (phương án|đáp án|câu) nào|all of the above|none of the above|both [a-e] and|neither)/i;

  /** Lấy các khối JSON từ văn bản dán vào (hỗ trợ ```json ...```, lời dẫn thừa, nhiều phần một lúc). */
  function extractJsonBlocks(raw) {
    const text = String(raw || '').replace(/^﻿/, '').trim();
    if (!text) return [];
    const fenced = [];
    const re = /```(?:json|JSON)?\s*\n?([\s\S]*?)```/g;
    let m;
    while ((m = re.exec(text))) if (/[{[]/.test(m[1])) fenced.push(m[1].trim());
    if (fenced.length) return fenced;
    // Không có rào ``` → tách các khối { } cấp cao nhất
    const blocks = [];
    let depth = 0, start = -1, inStr = false, escNext = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (inStr) {
        if (escNext) escNext = false;
        else if (c === '\\') escNext = true;
        else if (c === '"') inStr = false;
        continue;
      }
      if (c === '"') { inStr = true; continue; }
      if (c === '{' || c === '[') {
        if (depth === 0) { if (c === '[' && !/^\[\s*\{/.test(text.slice(i, i + 200))) continue; start = i; }
        depth++;
      }
      else if ((c === '}' || c === ']') && depth > 0) { depth--; if (depth === 0 && start >= 0) { blocks.push(text.slice(start, i + 1)); start = -1; } if (depth < 0) depth = 0; }
    }
    if (start >= 0) blocks.push(text.slice(start)); // khối bị cắt cụt → để parser báo lỗi rõ ràng
    return blocks.length ? blocks : [text];
  }

  /** Sửa các lỗi JSON hay gặp từ AI: \ chưa nhân đôi, xuống dòng trong chuỗi, dấu phẩy thừa, nháy cong. */
  function repairJson(s) {
    let out = '';
    let inStr = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (!inStr) {
        if (c === '"' || c === '“' || c === '”') { inStr = true; out += '"'; continue; }
        out += c;
        continue;
      }
      if (c === '\\') {
        const n = s[i + 1];
        if (n === 'u' && /^[0-9a-fA-F]{4}$/.test(s.substr(i + 2, 4))) { out += s.substr(i, 6); i += 5; continue; }
        if (n !== undefined && '"\\/bfnrt'.includes(n)) { out += c + n; i++; continue; }
        out += '\\\\';
        continue;
      }
      if (c === '"') { inStr = false; out += c; continue; }
      if (c === '\n') { out += '\\n'; continue; }
      if (c === '\r') continue;
      if (c === '\t') { out += '\\t'; continue; }
      out += c;
    }
    return out.replace(/,\s*([}\]])/g, '$1');
  }

  function parseJsonLoose(text) {
    try { return { value: JSON.parse(text), repaired: false }; } catch (e1) {
      try { return { value: JSON.parse(repairJson(text)), repaired: true }; } catch (e2) {
        throw new Error(e1.message);
      }
    }
  }

  /** Khôi phục LaTeX bị JSON "ăn" mất dấu \ (\beta → backspace+eta, \frac → formfeed+rac, \times → tab+imes...). */
  function fixLatexStr(s) {
    if (typeof s !== 'string') return s;
    s = s.replace(/\u0008/g, '\\b').replace(/\u000c/g, '\\f').replace(/\t(?=[a-zA-Z])/g, '\\t');
    return s.replace(/(\$\$?)([\s\S]*?)\1/g, (m, d, body) => d + body
      .replace(/\r(?=[a-zA-Z])/g, '\\r')
      .replace(/\n(?=(?:eq|eqq|eg|abla|ot|u|i|e|leq|geq|mid|subseteq|subset|parallel|cong|sim|exists|ewline|atural|ormalsize|less|gtr)(?![a-zA-Z]))/g, '\\n') + d);
  }
  function deepFix(v) {
    if (typeof v === 'string') return fixLatexStr(v);
    if (Array.isArray(v)) return v.map(deepFix);
    if (v && typeof v === 'object') { const o = {}; for (const k in v) o[k] = deepFix(v[k]); return o; }
    return v;
  }

  const str = (v) => (v == null ? '' : typeof v === 'string' ? v : typeof v === 'number' || typeof v === 'boolean' ? String(v) : Array.isArray(v) ? v.map(str).join('\n') : '');

  function toBool(v) {
    if (typeof v === 'boolean') return v;
    if (Array.isArray(v)) return toBool(v[0]);
    const s = String(v == null ? '' : v).trim().toLowerCase();
    if (['true', 'đúng', 'dung', 'đ', 't', 'yes', 'y', '1', 'right', 'correct', 'a'].includes(s)) return true;
    if (['false', 'sai', 's', 'f', 'no', 'n', '0', 'wrong', 'incorrect', 'b'].includes(s)) return false;
    return null;
  }

  /** Chuẩn hóa 1 câu hỏi; trả về null nếu không dùng được. */
  function normalizeQuestion(raw, i, warn) {
    if (raw == null || typeof raw !== 'object') { warn(`Mục #${i + 1} không phải đối tượng câu hỏi – bỏ qua.`); return null; }
    const q = {};
    q.question = str(raw.question ?? raw.text ?? raw.prompt ?? raw.stem ?? raw.content ?? raw.q).trim();
    q.number = str(raw.number ?? raw.no ?? raw.num ?? raw.id ?? i + 1).trim() || String(i + 1);
    q.id = str(raw.id ?? '').trim();
    const label = `Câu ${q.number}`;
    if (!q.question) { warn(`${label}: thiếu nội dung câu hỏi – bỏ qua.`); return null; }
    q.question = q.question.replace(/^\s*(câu|cau|question|q)\s*\d+[a-z]?\s*[.:)]\s*/i, '');

    // Phương án
    let rawOpts = raw.options ?? raw.choices ?? raw.answers_options ?? null;
    let opts = [];
    const keyMap = {}; // key gốc (viết thường) -> key mới
    if (rawOpts && !Array.isArray(rawOpts) && typeof rawOpts === 'object') rawOpts = Object.keys(rawOpts).map((k) => ({ key: k, text: rawOpts[k] }));
    if (Array.isArray(rawOpts)) {
      rawOpts.forEach((o, j) => {
        let key = '', text = '';
        if (o && typeof o === 'object') { key = str(o.key ?? o.label ?? o.id ?? '').trim(); text = str(o.text ?? o.content ?? o.value ?? o.option ?? ''); }
        else text = str(o);
        if (!key) {
          const m = text.match(/^\s*([A-Za-z]|\d{1,2})\s*[.)]\s+/);
          if (m) { key = m[1]; text = text.slice(m[0].length); }
        } else {
          text = text.replace(new RegExp('^\\s*' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '\\s*[.)]\\s+'), '');
        }
        const nk = KEYS[j];
        if (key) keyMap[key.toLowerCase()] = nk;
        keyMap[nk.toLowerCase()] = keyMap[nk.toLowerCase()] || nk;
        opts.push({ key: nk, text: text.trim() });
      });
    }

    // Loại câu
    let type = TYPE_ALIASES[str(raw.type).trim().toLowerCase().replace(/[\s-]+/g, '_')] || '';
    let ans = raw.answer ?? raw.answers ?? raw.correct ?? raw.correctAnswer ?? raw.correct_answer ?? raw.key;
    if (!type) {
      if (opts.length) type = Array.isArray(ans) && ans.length > 1 ? 'multiple' : 'single';
      else if (typeof ans === 'boolean' || toBool(ans) !== null && /đúng hay sai|true or false|đúng\/sai/i.test(q.question)) type = 'true_false';
      else if (/_{3,}/.test(q.question)) type = 'fill_blank';
      else if (ans != null && str(ans).length <= 60) type = 'short_answer';
      else type = 'essay';
      warn(`${label}: không rõ loại câu, tự nhận là "${TYPE_LABEL[type]}".`);
    }
    if ((type === 'single' || type === 'multiple') && opts.length < 2) {
      if (type === 'single' && opts.length === 0 && toBool(ans) !== null) type = 'true_false';
      else { warn(`${label}: trắc nghiệm nhưng không đủ phương án → chuyển sang tự luận.`); type = 'essay'; }
    }
    // Đúng/Sai được viết thành trắc nghiệm 2 phương án "Đúng"/"Sai"
    if (type === 'single' && opts.length === 2 && /^(đúng|true)\.?$/i.test(opts[0].text.trim()) && /^(sai|false)\.?$/i.test(opts[1].text.trim())) {
      const a = Array.isArray(ans) ? ans[0] : ans;
      const k = keyMap[str(a).trim().toLowerCase()];
      ans = k ? k === 'A' : toBool(a);
      type = 'true_false'; opts = [];
    }

    // Đáp án
    let answer;
    if (type === 'single' || type === 'multiple') {
      const list = (Array.isArray(ans) ? ans : ans == null || ans === '' ? [] : String(ans).split(/[,;\s]+(?=[A-Za-z0-9](?:$|[,;\s]))/)).map((a) => {
        if (typeof a === 'number') return keyMap[String(a).toLowerCase()] || (a >= 1 && a <= opts.length ? KEYS[a - 1] : a === 0 ? 'A' : null);
        const s = str(a).trim().replace(/[.)]$/, '');
        if (keyMap[s.toLowerCase()]) return keyMap[s.toLowerCase()];
        const m = s.match(/^([A-Za-z])\s*[.)]/);
        if (m && keyMap[m[1].toLowerCase()]) return keyMap[m[1].toLowerCase()];
        const byText = opts.find((o) => o.text.trim().toLowerCase() === s.toLowerCase());
        return byText ? byText.key : null;
      });
      answer = Array.from(new Set(list.filter(Boolean)));
      if (list.some((x) => !x)) warn(`${label}: có đáp án không khớp phương án nào – đã bỏ phần không khớp.`);
      if (!answer.length) warn(`${label}: chưa có đáp án – khi ôn bạn sẽ tự chấm.`);
      if (type === 'single' && answer.length > 1) { type = 'multiple'; warn(`${label}: có ${answer.length} đáp án → chuyển sang dạng nhiều đáp án.`); }
    } else if (type === 'true_false') {
      answer = toBool(ans);
      if (answer === null) warn(`${label}: đáp án Đúng/Sai không hợp lệ – khi ôn bạn sẽ tự chấm.`);
    } else if (type === 'fill_blank') {
      let arr = Array.isArray(ans) ? ans : ans == null ? [] : [ans];
      answer = arr.map((a) => (Array.isArray(a) ? a.map(str) : str(a).split('|')).map((x) => x.trim()).filter(Boolean)).filter((a) => a.length);
      const blanks = (q.question.match(/_{3,}/g) || []).length;
      if (!blanks) { q.question += ' ___'.repeat(Math.max(1, answer.length)); }
      else if (answer.length && blanks !== answer.length) warn(`${label}: số chỗ trống (${blanks}) khác số đáp án (${answer.length}).`);
      if (!answer.length) warn(`${label}: chưa có đáp án – khi ôn bạn sẽ tự chấm.`);
    } else if (type === 'short_answer') {
      answer = (Array.isArray(ans) ? ans : ans == null ? [] : [ans]).map(str).map((x) => x.trim()).filter(Boolean);
      if (!answer.length) warn(`${label}: chưa có đáp án – khi ôn bạn sẽ tự chấm.`);
    } else {
      answer = str(ans).trim();
    }

    q.type = type;
    q.options = type === 'single' || type === 'multiple' ? opts : [];
    q.answer = answer;
    q.section = str(raw.section ?? raw.part ?? raw.chapter ?? raw.group ?? '').trim();
    q.context = str(raw.context ?? raw.stem_context ?? '').trim();
    q.passage = str(raw.passage ?? raw.passageId ?? raw.passage_id ?? '').trim();
    q.figure = str(raw.figure ?? raw.image ?? raw.imageDescription ?? raw.image_description ?? '').trim();
    q.explanation = str(raw.explanation ?? raw.explain ?? raw.solution ?? raw.rationale ?? '').trim();
    q.note = str(raw.note ?? raw.notes ?? raw.warning ?? '').trim();
    const src = str(raw.answerSource ?? raw.answer_source ?? raw.source ?? '').toLowerCase();
    q.answerSource = src.includes('ai') || src.includes('model') || src.includes('gen') ? 'ai' : src ? 'document' : '';
    q.fixedOrder = raw.fixedOrder === true || raw.fixed_order === true || q.options.some((o) => GENERIC_OPT.test(o.text));
    q.tags = (Array.isArray(raw.tags) ? raw.tags : raw.tags ? String(raw.tags).split(',') : []).map(str).map((t) => t.trim()).filter(Boolean).slice(0, 6);
    const diff = str(raw.difficulty).toLowerCase();
    q.difficulty = ['easy', 'medium', 'hard'].includes(diff) ? diff : '';
    return q;
  }

  /** Đọc văn bản dán vào → { deck, warnings, errors, parts } */
  function parseImport(raw) {
    const warnings = [], errors = [];
    const blocks = extractJsonBlocks(raw);
    if (!blocks.length) return { errors: ['Chưa có nội dung.'], warnings };
    const objs = [];
    let repaired = false;
    blocks.forEach((b, bi) => {
      try {
        const r = parseJsonLoose(b);
        repaired = repaired || r.repaired;
        objs.push(r.value);
      } catch (e) {
        errors.push(`Khối JSON ${blocks.length > 1 ? '#' + (bi + 1) + ' ' : ''}không hợp lệ: ${e.message}. Có thể AI trả lời bị cắt giữa chừng – hãy yêu cầu AI "xuất lại đầy đủ JSON" hoặc chia phần.`);
      }
    });
    if (!objs.length) return { errors, warnings };
    if (repaired) warnings.push('Đã tự sửa một số lỗi định dạng JSON (dấu \\ chưa nhân đôi, dấu phẩy thừa, xuống dòng trong chuỗi).');

    const deck = { title: '', subject: '', description: '', language: '', passages: {}, questions: [] };
    const parts = [];
    objs.forEach((o0) => {
      const o = deepFix(o0);
      let qs;
      if (Array.isArray(o)) qs = o;
      else {
        qs = o.questions || (o.data && o.data.questions) || o.items || [];
        deck.title = deck.title || str(o.title || o.name).trim();
        deck.subject = deck.subject || str(o.subject).trim();
        deck.description = deck.description || str(o.description).trim();
        deck.language = deck.language || str(o.language).trim();
        if (o.part) parts.push(o.part);
        const ps = Array.isArray(o.passages) ? o.passages : o.passages && typeof o.passages === 'object' ? Object.keys(o.passages).map((k) => Object.assign({ id: k }, typeof o.passages[k] === 'string' ? { text: o.passages[k] } : o.passages[k])) : [];
        ps.forEach((p, j) => { const id = str(p.id || 'p' + (j + 1)); deck.passages[id] = { id, title: str(p.title).trim(), text: str(p.text ?? p.content).trim() }; });
      }
      if (!Array.isArray(qs)) { errors.push('Không tìm thấy mảng "questions".'); return; }
      const base = deck.questions.length;
      qs.forEach((rq, i) => {
        const q = normalizeQuestion(rq, base + i, (m) => warnings.push(m));
        if (q) deck.questions.push(q);
      });
    });
    // id duy nhất
    const seen = new Set();
    deck.questions.forEach((q, i) => {
      let id = q.id || String(i + 1);
      if (seen.has(id)) { let n = 2; while (seen.has(id + '-' + n)) n++; id = id + '-' + n; }
      seen.add(id); q.id = id;
      if (q.passage && !deck.passages[q.passage]) { warnings.push(`Câu ${q.number}: không tìm thấy bài đọc "${q.passage}".`); q.passage = ''; }
    });
    if (!deck.questions.length && !errors.length) errors.push('Không có câu hỏi hợp lệ nào.');
    return { deck, warnings, errors, parts };
  }

  /** Gộp câu hỏi mới vào bộ đề có sẵn (dùng khi AI chia nhiều phần). */
  function mergeInto(target, add) {
    const ids = new Set(target.questions.map((q) => q.id));
    const pmap = {};
    Object.keys(add.passages || {}).forEach((pid) => {
      let nid = pid;
      if (target.passages[nid] && target.passages[nid].text !== add.passages[pid].text) { let n = 2; while (target.passages[pid + '-' + n]) n++; nid = pid + '-' + n; }
      pmap[pid] = nid;
      target.passages[nid] = Object.assign({}, add.passages[pid], { id: nid });
    });
    let renamed = 0;
    add.questions.forEach((q) => {
      const nq = Object.assign({}, q);
      if (ids.has(nq.id)) { let n = 2; while (ids.has(q.id + '-' + n)) n++; nq.id = q.id + '-' + n; renamed++; }
      if (nq.passage) nq.passage = pmap[nq.passage] || nq.passage;
      ids.add(nq.id);
      target.questions.push(nq);
    });
    return renamed;
  }

  // ======================================================================
  // Hiển thị nội dung (Markdown + LaTeX)
  // ======================================================================
  const hasMd = () => typeof window.marked !== 'undefined' && typeof window.DOMPurify !== 'undefined';
  function renderMath(tex, display) {
    if (window.katex) {
      try { return window.katex.renderToString(tex, { displayMode: display, throwOnError: false, strict: 'ignore', output: 'html' }); } catch (e) { /* rơi xuống dưới */ }
    }
    return '<code>' + esc(display ? '$$' + tex + '$$' : '$' + tex + '$') + '</code>';
  }
  /** Chuyển văn bản Markdown + $LaTeX$ thành HTML an toàn. inline=true: không bọc <p>. */
  function rich(text, inline) {
    if (text == null || text === '') return '';
    const maths = [];
    const ph = (tex, display) => { maths.push([tex, display]); return '@@M' + (maths.length - 1) + '@@'; };
    let s = String(text).replace(/\\\$/g, '@@DOLLAR@@');
    s = s.replace(/\$\$([\s\S]+?)\$\$/g, (m, t) => ph(t.trim(), true))
      .replace(/\\\[([\s\S]+?)\\\]/g, (m, t) => ph(t.trim(), true))
      .replace(/\\\(([\s\S]+?)\\\)/g, (m, t) => ph(t.trim(), false))
      .replace(/\$([^$\n]+?)\$/g, (m, t) => ph(t, false));
    s = s.replace(/_{3,}/g, '\\_\\_\\_\\_\\_');
    let html;
    if (hasMd()) {
      html = inline ? window.marked.parseInline(s, { breaks: true, gfm: true }) : window.marked.parse(s, { breaks: true, gfm: true });
      html = window.DOMPurify.sanitize(html);
    } else {
      html = esc(s.replace(/\\_/g, '_')).replace(/\n/g, '<br>');
    }
    return html.replace(/@@M(\d+)@@/g, (m, i) => renderMath(maths[+i][0], maths[+i][1])).replace(/@@DOLLAR@@/g, '$');
  }
  /** Văn bản thuần (bỏ LaTeX/Markdown) để tìm kiếm & so sánh. */
  const plain = (s) => String(s || '').replace(/\$+/g, '').replace(/\\[a-zA-Z]+/g, ' ').replace(/[{}*_#>|`]/g, ' ').replace(/\s+/g, ' ').trim();

  // Đánh số chỗ trống (1), (2)... khi hiển thị câu điền khuyết
  function numberBlanks(text) { let n = 0; return text.replace(/_{3,}/g, () => '**(' + (++n) + ')** ___'); }

  // ======================================================================
  // Mảnh giao diện dùng chung
  // ======================================================================
  const I = (name) => (window.icon ? window.icon(name) : '');
  const starBtn = (qid, on) => `<button class="ib star-btn ${on ? 'on' : ''}" data-qid="${esc(qid)}" aria-pressed="${!!on}" title="${on ? 'Bỏ đánh dấu' : 'Đánh dấu câu này'}" aria-label="Đánh dấu câu này">${I('star')}</button>`;
  /** Thanh tiến độ: phần đúng, phần sai trên tổng số. */
  const segHtml = (ok, bad, total) => `<div class="seg" role="img" aria-label="${ok} đúng, ${bad} sai trên ${total}"><i style="width:${total ? (ok / total) * 100 : 0}%"></i><i class="bad" style="width:${total ? (bad / total) * 100 : 0}%"></i></div>`;
  const tally = (ok, n, id) => `<span class="tally ${ok ? 't-ok' : 't-bad'}" title="${ok ? 'Đúng' : 'Sai'}">${I(ok ? 'check' : 'close')}<span ${id ? `id="${id}"` : ''}>${n}</span></span>`;
  /** Trạng thái một câu theo lần làm gần nhất: 'ok' | 'bad' | '' (chưa làm). */
  const qState = (p) => (!p || p.last === undefined ? '' : p.last ? 'ok' : 'bad');
  const STATE_LABEL = { ok: 'đang đúng', bad: 'đang sai', '': 'chưa làm' };

  /** Danh sách phương án chỉ để xem. o: { order, letters, cls(key) } */
  function optsHtml(q, o = {}) {
    if (!q.options.length) return '';
    return `<div class="options">${(o.order || q.options.map((x) => x.key)).map((k, i) => {
      const x = q.options.find((y) => y.key === k);
      return `<div class="opt ${q.type === 'multiple' ? 'multi' : ''} ${o.cls ? o.cls(k) : ''}"><span class="opt-key">${o.letters ? KEYS[i] : esc(k)}</span><span class="opt-text rich">${rich(x && x.text, true)}</span></div>`;
    }).join('')}</div>`;
  }

  /** opts: { prog, noStar, passageOpen, label, end } */
  function questionHtml(q, deck, opts = {}) {
    const P = opts.prog || {};
    const meta = [`<b>${esc(opts.label || 'Câu ' + q.number)}</b>`, `<span>${TYPE_LABEL[q.type]}</span>`];
    if (q.section) meta.push(`<span>${esc(q.section)}</span>`);
    if (q.answerSource === 'ai') meta.push('<span class="tag warn" title="Tài liệu không có đáp án, AI tự giải – nên kiểm tra lại">Đáp án do AI giải</span>');
    const passage = q.passage && deck.passages && deck.passages[q.passage];
    let html = `<div class="q-meta"><span class="m">${meta.join('')}</span><span class="end">${opts.end || ''}${opts.noStar ? '' : starBtn(q.id, P[q.id] && P[q.id].star)}</span></div>`;
    if (passage) html += `<details class="passage" ${opts.passageOpen === false ? '' : 'open'}><summary>${esc(passage.title || 'Bài đọc')}</summary><div class="rich">${rich(passage.text)}</div></details>`;
    if (q.context) html += `<div class="context rich">${rich(q.context)}</div>`;
    html += `<div class="q-text rich">${rich(q.type === 'fill_blank' ? numberBlanks(q.question) : q.question)}</div>`;
    if (q.figure) html += `<div class="figure">${I('image')}<div class="rich">${rich(q.figure, true)}</div></div>`;
    return html;
  }

  function hasAnswer(q) {
    if (q.type === 'true_false') return q.answer === true || q.answer === false;
    if (q.type === 'essay') return !!q.answer;
    return Array.isArray(q.answer) && q.answer.length > 0;
  }

  /** HTML đáp án đúng. */
  function answerHtml(q) {
    if (!hasAnswer(q)) return '<div class="answer muted">Tài liệu chưa có đáp án.</div>';
    const or = ' <span class="muted">hoặc</span> ';
    let h;
    switch (q.type) {
      case 'single': case 'multiple':
        h = q.answer.map((k) => { const o = q.options.find((x) => x.key === k); return `<div><b>${k}.</b> ${o ? rich(o.text, true) : ''}</div>`; }).join(''); break;
      case 'true_false': h = `<b>${q.answer ? 'Đúng' : 'Sai'}</b>`; break;
      case 'fill_blank': h = q.answer.map((a, i) => `<div><b>(${i + 1})</b> ${a.map((x) => rich(x, true)).join(or)}</div>`).join(''); break;
      case 'short_answer': h = q.answer.map((x) => rich(x, true)).join(or); break;
      default: h = rich(q.answer);
    }
    return `<div class="answer rich">${h}</div>`;
  }
  function explainHtml(q) {
    let h = '';
    if (q.explanation) h += `<div><span class="lbl">Giải thích</span><div class="explain rich">${rich(q.explanation)}</div></div>`;
    if (q.note) h += `<div class="note">${I('info')}<div class="rich">${rich(q.note, true)}</div></div>`;
    return h;
  }
  const answerBlock = (q, label) => `<div><span class="lbl">${label || 'Đáp án đúng'}</span>${answerHtml(q)}</div>`;
  const respBlock = (q, r) => `<div><span class="lbl">Bạn trả lời</span><div class="answer">${respText(q, r)}</div></div>`;
  /** Chữ ngắn gọn của đáp án đúng (dùng cho thẻ/ghép cặp/đúng-sai nhanh). */
  function answerText(q) {
    if (q.type === 'single' || q.type === 'multiple') return q.answer.map((k) => (q.options.find((o) => o.key === k) || {}).text || k).join('; ');
    if (q.type === 'true_false') return q.answer ? 'Đúng' : 'Sai';
    if (q.type === 'fill_blank') return q.answer.map((a) => a[0]).join('; ');
    if (q.type === 'short_answer') return q.answer[0] || '';
    return q.answer || '';
  }

  // ======================================================================
  // Chấm điểm
  // ======================================================================
  const normText = (s) => String(s == null ? '' : s).normalize('NFC').toLowerCase().replace(/\$/g, '').replace(/\s+/g, ' ').trim().replace(/[.;:!?]+$/, '').trim();
  const looseText = (s) => normText(s).normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/[^a-z0-9.,%+\-*/=<>()]/g, '');
  function toNum(s) {
    let t = String(s == null ? '' : s).replace(/\s/g, '').replace(/%$/, '');
    if (!t) return NaN;
    if (/^[-+]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) t = t.replace(/\./g, '').replace(',', '.');
    else if (/^[-+]?\d+,\d+$/.test(t)) t = t.replace(',', '.');
    return /^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?$/i.test(t) ? Number(t) : NaN;
  }
  function matchText(given, accepted) {
    const g = normText(given);
    if (!g) return false;
    return accepted.some((a) => {
      if (normText(a) === g || looseText(a) === looseText(given)) return true;
      const x = toNum(given), y = toNum(a);
      if (isNaN(x) || isNaN(y)) return false;
      const dec = (String(a).replace(/\s/g, '').match(/[.,](\d+)%?$/) || ['', ''])[1].length;
      return Math.abs(x - y) <= 0.5 * Math.pow(10, -dec) + 1e-9;
    });
  }
  function levenshtein(a, b) {
    if (a === b) return 0;
    if (!a.length) return b.length; if (!b.length) return a.length;
    let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) {
      const cur = [i];
      for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = cur;
    }
    return prev[b.length];
  }
  function similarity(a, b) {
    const x = looseText(plain(a)), y = looseText(plain(b));
    if (!x && !y) return 1;
    return 1 - levenshtein(x, y) / Math.max(x.length, y.length);
  }

  function isEmptyResp(q, r) {
    if (r == null) return true;
    if (q.type === 'multiple') return !r.length;
    if (q.type === 'fill_blank') return !r.some((x) => x && x.trim());
    if (typeof r === 'string') return !r.trim();
    return false;
  }
  /** true/false; null = cần tự chấm (tự luận hoặc chưa có đáp án). */
  function grade(q, r) {
    if (!hasAnswer(q) || q.type === 'essay') return null;
    switch (q.type) {
      case 'single': return q.answer.includes(r);
      case 'multiple': return r.length === q.answer.length && r.every((k) => q.answer.includes(k));
      case 'true_false': return r === q.answer;
      case 'fill_blank': return q.answer.every((acc, i) => matchText((r || [])[i], acc));
      case 'short_answer': return matchText(r, q.answer);
      default: return null;
    }
  }

  // ======================================================================
  // Ô nhập câu trả lời (dùng chung cho Luyện tập / Thi thử)
  // ======================================================================
  function optionOrder(q, doShuffle) {
    const keys = q.options.map((o) => o.key);
    return doShuffle && !q.fixedOrder ? shuffle(keys) : keys;
  }
  /**
   * Tạo khối nhập đáp án cho câu q.
   * opts: { order, initial, onChange, labelByPosition }
   * Trả về { el, get(), reveal(), lock(), pick(i), focus() }
   */
  function makeInput(q, opts = {}) {
    const el = document.createElement('div');
    let resp = opts.initial !== undefined ? opts.initial : q.type === 'multiple' ? [] : q.type === 'fill_blank' ? [] : null;
    let locked = false;
    const mark = (b, on) => { b.classList.toggle('sel', on); b.setAttribute('aria-pressed', on); };
    const changed = () => opts.onChange && opts.onChange(resp);

    if (q.type === 'single' || q.type === 'multiple') {
      const order = opts.order || q.options.map((o) => o.key);
      el.className = 'options';
      el.innerHTML = order.map((k, i) => {
        const o = q.options.find((x) => x.key === k);
        return `<button type="button" class="opt ${q.type === 'multiple' ? 'multi' : ''}" data-key="${k}"><span class="opt-key">${KEYS[i]}</span><span class="opt-text rich">${rich(o.text, true)}</span></button>`;
      }).join('');
      const paint = () => $$('.opt', el).forEach((b) => mark(b, q.type === 'multiple' ? resp.includes(b.dataset.key) : resp === b.dataset.key));
      const choose = (k) => {
        if (locked) return;
        if (q.type === 'multiple') resp = resp.includes(k) ? resp.filter((x) => x !== k) : resp.concat(k);
        else resp = k;
        paint(); changed();
      };
      el.addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (b) choose(b.dataset.key); });
      paint();
      return {
        el, get: () => resp,
        pick: (i) => { const b = $$('.opt', el)[i]; if (b) choose(b.dataset.key); },
        lock: () => { locked = true; $$('.opt', el).forEach((b) => (b.disabled = true)); },
        reveal: () => {
          el.classList.add('judged');
          $$('.opt', el).forEach((b) => {
            const k = b.dataset.key;
            const sel = q.type === 'multiple' ? resp.includes(k) : resp === k;
            b.classList.remove('sel');
            if (q.answer.includes(k)) b.classList.add('correct');
            else if (sel) b.classList.add('wrong');
          });
        },
        focus: () => {},
      };
    }
    if (q.type === 'true_false') {
      el.className = 'options tf';
      el.innerHTML = '<button type="button" class="opt" data-v="1"><span class="opt-key">Đ</span><span class="opt-text">Đúng</span></button><button type="button" class="opt" data-v="0"><span class="opt-key">S</span><span class="opt-text">Sai</span></button>';
      const paint = () => $$('.opt', el).forEach((b) => mark(b, resp !== null && (b.dataset.v === '1') === resp));
      const choose = (v) => { if (locked) return; resp = v; paint(); changed(); };
      el.addEventListener('click', (e) => { const b = e.target.closest('.opt'); if (b) choose(b.dataset.v === '1'); });
      paint();
      return {
        el, get: () => resp,
        pick: (i) => { if (i === 0 || i === 1) choose(i === 0); },
        lock: () => { locked = true; $$('.opt', el).forEach((b) => (b.disabled = true)); },
        reveal: () => el.classList.add('judged') || $$('.opt', el).forEach((b) => {
          const v = b.dataset.v === '1';
          b.classList.remove('sel');
          if (q.answer === v) b.classList.add('correct'); else if (resp === v) b.classList.add('wrong');
        }),
        focus: () => {},
      };
    }
    if (q.type === 'fill_blank') {
      const n = Math.max((q.question.match(/_{3,}/g) || []).length, Array.isArray(q.answer) ? q.answer.length : 0, 1);
      if (!Array.isArray(resp)) resp = [];
      el.className = 'blank-inputs';
      el.innerHTML = Array.from({ length: n }, (_, i) => `<label><b>(${i + 1})</b><input type="text" data-i="${i}" autocomplete="off" aria-label="Chỗ trống ${i + 1}" value="${esc(resp[i] || '')}"></label>`).join('');
      el.addEventListener('input', (e) => { const inp = e.target.closest('input'); if (inp) { resp = resp.slice(); resp[+inp.dataset.i] = inp.value; changed(); } });
      return {
        el, get: () => resp, pick: () => {},
        lock: () => { locked = true; $$('input', el).forEach((x) => (x.disabled = true)); },
        reveal: () => { if (!hasAnswer(q)) return; $$('input', el).forEach((x, i) => x.classList.add(q.answer[i] && matchText(x.value, q.answer[i]) ? 'is-ok' : 'is-bad')); },
        focus: () => { const x = $('input', el); if (x) x.focus(); },
      };
    }
    if (q.type === 'short_answer') {
      el.className = 'blank-inputs';
      el.innerHTML = `<input type="text" autocomplete="off" placeholder="Nhập câu trả lời" aria-label="Câu trả lời" value="${esc(resp || '')}">`;
      const inp = $('input', el);
      inp.addEventListener('input', () => { resp = inp.value; changed(); });
      return {
        el, get: () => resp, pick: () => {},
        lock: () => { locked = true; inp.disabled = true; },
        reveal: () => { if (hasAnswer(q)) inp.classList.add(matchText(inp.value, q.answer) ? 'is-ok' : 'is-bad'); },
        focus: () => inp.focus(),
      };
    }
    // essay
    el.className = 'blank-inputs';
    el.innerHTML = `<textarea aria-label="Câu trả lời" placeholder="Viết câu trả lời của bạn (không bắt buộc)">${esc(resp || '')}</textarea>`;
    const ta = $('textarea', el);
    ta.addEventListener('input', () => { resp = ta.value; changed(); });
    return { el, get: () => resp, pick: () => {}, lock: () => { locked = true; ta.disabled = true; }, reveal: () => {}, focus: () => ta.focus() };
  }

  function respText(q, r) {
    if (isEmptyResp(q, r)) return '<span class="muted">Bỏ trống</span>';
    if (q.options.length) return [].concat(r).sort().map((k) => { const o = q.options.find((x) => x.key === k); return `<div><b>${esc(k)}.</b> ${o ? rich(o.text, true) : ''}</div>`; }).join('');
    if (q.type === 'true_false') return r ? 'Đúng' : 'Sai';
    if (q.type === 'fill_blank') return r.map((x, i) => `(${i + 1}) ${esc(x || '—')}`).join('; ');
    return esc(r).replace(/\n/g, '<br>');
  }

  // Đánh dấu câu ở bất kỳ đâu
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.star-btn');
    if (!b || !current.deck) return;
    const on = toggleStar(current.deck.id, b.dataset.qid);
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', on);
    b.title = on ? 'Bỏ đánh dấu' : 'Đánh dấu câu này';
    toast(on ? 'Đã đánh dấu câu này' : 'Đã bỏ đánh dấu');
  });

  // ======================================================================
  // Phạm vi ôn tập (lọc câu hỏi)
  // ======================================================================
  const DEFAULT_SCOPE = { section: '', type: '', status: '', order: 'seq', limit: '', shuffleOpts: false };
  const getScope = (deckId) => Object.assign({}, DEFAULT_SCOPE, settings.scopes[deckId] || {});
  const STATUS_LABEL = { '': 'Tất cả', wrong: 'Đang làm sai', star: 'Đã đánh dấu', new: 'Chưa làm', unknown: 'Chưa thuộc (flashcard)', ai: 'Đáp án do AI giải' };

  function filterQs(deck, scope, eligible) {
    const P = getProg(deck.id);
    let qs = deck.questions.filter((q) => (eligible ? eligible(q) : true));
    if (scope.section) qs = qs.filter((q) => q.section === scope.section);
    if (scope.type) qs = qs.filter((q) => q.type === scope.type);
    const st = scope.status;
    if (st === 'wrong') qs = qs.filter((q) => P[q.id] && P[q.id].last === 0);
    else if (st === 'star') qs = qs.filter((q) => P[q.id] && P[q.id].star);
    else if (st === 'new') qs = qs.filter((q) => !(P[q.id] && P[q.id].a));
    else if (st === 'unknown') qs = qs.filter((q) => !(P[q.id] && P[q.id].known));
    else if (st === 'ai') qs = qs.filter((q) => q.answerSource === 'ai');
    if (scope.order === 'random') qs = shuffle(qs);
    const lim = parseInt(scope.limit, 10);
    if (lim > 0) qs = qs.slice(0, lim);
    return qs;
  }

  // ======================================================================
  // Các chế độ ôn tập
  // ======================================================================
  const autoGradable = (q) => q.type !== 'essay' && hasAnswer(q);
  const writeEligible = (q) => hasAnswer(q) && (q.type === 'fill_blank' || q.type === 'short_answer' || (q.type === 'single' && !GENERIC_OPT.test(answerText(q)) && plain(answerText(q)).length >= 2));
  const lightningEligible = (q) => hasAnswer(q) && (q.type === 'true_false' || q.type === 'single' || q.type === 'multiple');
  const matchEligible = (q) => q.type === 'single' && hasAnswer(q) && !q.passage && !q.figure && !GENERIC_OPT.test(answerText(q)) && plain(answerText(q)).length <= 140 && plain(q.question).length <= 260 && plain(q.question).length >= 8 && !/^(câu|đáp án|phương án)/i.test(answerText(q));

  // group: nhóm hiển thị ở trang bộ đề; noScope: trang tra cứu, không dùng phạm vi và không vào chế độ tập trung
  const GROUPS = { work: 'Làm bài', learn: 'Ghi nhớ', play: 'Trò chơi', look: 'Tra cứu' };
  const MODES = {
    practice: { group: 'work', name: 'Luyện tập', desc: 'Làm từng câu, chấm và giải thích ngay', run: (d, query) => runPractice(d, query.get('st') === 'new' ? { status: 'new' } : null) },
    exam: { group: 'work', name: 'Thi thử', desc: 'Làm cả đề có tính giờ, chấm thang điểm 10', run: runExam },
    wrong: { group: 'work', name: 'Ôn câu sai', desc: 'Làm lại những câu đang sai', run: (d) => runPractice(d, { status: 'wrong' }) },
    flashcard: { group: 'learn', name: 'Flashcard', desc: 'Lật thẻ hỏi – đáp, tách riêng thẻ chưa thuộc', run: runFlashcard },
    srs: { group: 'learn', name: 'Ôn ngắt quãng', desc: 'Gặp lại từng câu đúng lúc sắp quên', run: runSrs },
    write: { group: 'learn', name: 'Gõ đáp án', desc: 'Ẩn phương án, tự nhớ rồi gõ lại', run: runWrite, eligible: writeEligible },
    lightning: { group: 'play', name: 'Đúng / Sai nhanh', desc: '60 giây xét đáp án đưa ra là đúng hay sai', run: runLightning, eligible: lightningEligible },
    match: { group: 'play', name: 'Ghép cặp', desc: 'Ghép câu hỏi với đáp án, càng nhanh càng tốt', run: runMatch, eligible: matchEligible },
    browse: { group: 'look', name: 'Xem toàn bộ đề', desc: 'Đọc, tìm kiếm, ẩn hiện đáp án, in ra giấy', run: runBrowse, noScope: true },
    stats: { group: 'look', name: 'Thống kê', desc: 'Kết quả từng câu, từng phần, câu hay sai', run: runStats, noScope: true },
  };

  const current = { deck: null };

  const crumb = (href, label) => `<a class="crumb no-print" href="${href}">${I('left')}${esc(label)}</a>`;
  const deckHref = (deck, mode) => '#/deck/' + deck.id + (mode ? '/' + mode : '');
  /** Khung phiên ôn tập. o: { name, sub, right, bar (0–100), body, dock, hint, wide } */
  function frame(deck, o) {
    app.innerHTML = `<header class="sess"><div class="sess-in">
        <a class="ib" href="${deckHref(deck)}" title="Thoát về bộ đề" aria-label="Thoát về bộ đề">${I('close')}</a>
        <div class="sess-t"><b role="heading" aria-level="1">${esc(o.name)}</b><span id="sub">${o.sub || esc(deck.title)}</span></div>
        <div class="sess-r">${o.right || ''}</div>
      </div>${o.bar == null ? '' : `<div class="bar"><i id="bar" style="width:${o.bar}%"></i></div>`}</header>
      <div class="body ${o.wide ? 'wide' : ''}">${o.body}${o.dock ? `<div class="dock" id="dock">${o.dock}</div>` : ''}${o.hint ? `<p class="hint">${o.hint}</p>` : ''}</div>`;
  }
  const kbd = (...k) => k.map((x) => `<span class="kbd">${x}</span>`).join(' ');
  const backBtn = (deck) => `<a class="btn" href="${deckHref(deck)}">Về bộ đề</a>`;
  /** Bảng kết quả cuối phiên. o: { big, unit, title, sub, seg, acts } */
  const resultHtml = (o) => `<section class="deep result"><div class="big">${o.big}${o.unit ? `<small>${o.unit}</small>` : ''}</div>
      <div><h1>${o.title}</h1>${o.sub ? `<p>${o.sub}</p>` : ''}${o.seg || ''}</div><div class="acts">${o.acts}</div></section>`;
  function emptyState(deck, msg, title) {
    frame(deck, { name: 'Chưa thể bắt đầu', body: `<div class="panel empty"><h2>${title || 'Không có câu phù hợp'}</h2><p>${msg}</p><a class="btn primary" href="${deckHref(deck)}">Đổi phạm vi ôn tập</a></div>` });
  }
  /** setTimeout tự bỏ qua nếu người dùng đã sang trang khác. */
  function later(ms, fn) { const h = location.hash; setTimeout(() => { if (location.hash === h) fn(); }, ms); }

  // ---------------------------------------------------------------- Flashcard
  function runFlashcard(deck) {
    const scope = getScope(deck.id);
    let cards = filterQs(deck, scope);
    if (!cards.length) return emptyState(deck, 'Phạm vi đang chọn không có thẻ nào.');
    let i = 0, back = false, showOpts = settings.flashOpts !== false;
    const known = {}, unknown = {};

    function render() {
      if (i >= cards.length) return summary();
      const q = cards[i];
      const body = back
        ? `<div class="q-meta"><b>Đáp án câu ${esc(q.number)}</b></div><div class="mid">${answerHtml(q)}${explainHtml(q)}</div>`
        : questionHtml(q, deck, { prog: getProg(deck.id) }) + `<div class="mid">${showOpts ? optsHtml(q) : ''}</div>`;
      frame(deck, {
        name: 'Flashcard', sub: `Thẻ ${i + 1}/${cards.length}`, bar: pct(i, cards.length),
        right: tally(true, Object.keys(known).length) + tally(false, Object.keys(unknown).length),
        body: `<div class="panel paper flash ${back ? 'back' : ''}" id="flash">${body}<span class="turn">${back ? 'Bấm để xem lại câu hỏi' : 'Bấm vào thẻ để xem đáp án'}</span></div>
          <div class="flash-tools"><label class="check"><input type="checkbox" id="optsT" ${showOpts ? 'checked' : ''}> Hiện phương án ở mặt trước</label>
            <button class="btn sm quiet" id="shuf">${I('shuffle')}Xáo thẻ</button></div>`,
        dock: `<button class="ib" id="prev" aria-label="Thẻ trước" title="Thẻ trước" ${i === 0 ? 'disabled' : ''}>${I('left')}</button>
          <button class="ib gap" id="next" aria-label="Thẻ sau" title="Bỏ qua thẻ này">${I('right')}</button>
          ${back ? '' : '<button class="btn" id="flip">Lật thẻ</button>'}
          <button class="btn no" id="no">Chưa thuộc</button><button class="btn primary" id="yes">Đã thuộc</button>`,
        hint: `${kbd('Space')} lật · ${kbd('←', '→')} chuyển thẻ · ${kbd('1')} chưa thuộc · ${kbd('2')} đã thuộc`,
      });
      $('#flash').onclick = (e) => { if (!e.target.closest('.star-btn') && !e.target.closest('summary')) flip(); };
      if ($('#flip')) $('#flip').onclick = flip;
      $('#prev').onclick = () => go(-1);
      $('#next').onclick = () => go(1);
      $('#yes').onclick = () => mark(true);
      $('#no').onclick = () => mark(false);
      $('#optsT').onchange = (e) => { showOpts = e.target.checked; settings.flashOpts = showOpts; saveSettings(); render(); };
      $('#shuf').onclick = () => { cards = shuffle(cards); i = 0; back = false; render(); toast('Đã xáo thẻ'); };
    }
    let turning = false;
    function flip() {
      if (turning) return;
      turning = true;
      $('#flash').classList.add('turning');
      later(170, () => { turning = false; back = !back; render(); });
    }
    function go(d) { if (turning) return; i = Math.max(0, Math.min(cards.length, i + d)); back = false; render(); window.scrollTo(0, 0); }
    function mark(ok) {
      if (turning) return;
      const q = cards[i];
      if (ok) { known[q.id] = 1; delete unknown[q.id]; } else { unknown[q.id] = 1; delete known[q.id]; }
      setQProp(deck.id, q.id, 'known', ok || undefined);
      touchDeck(deck.id);
      go(1);
    }
    function summary() {
      const nk = Object.keys(known).length, nu = Object.keys(unknown).length, skip = cards.length - nk - nu;
      frame(deck, { name: 'Flashcard', body: resultHtml({
        big: nk, unit: '/' + cards.length, title: nu ? `Còn ${nu} thẻ chưa thuộc` : 'Đã xem hết thẻ',
        sub: `${nk} thẻ đã thuộc${skip > 0 ? ` · ${skip} thẻ bỏ qua` : ''}`, seg: segHtml(nk, nu, cards.length),
        acts: `${nu ? `<button class="btn primary" id="again">Học lại ${nu} thẻ chưa thuộc</button>` : ''}<button class="btn" id="restart">Học lại từ đầu</button>${backBtn(deck)}`,
      }) });
      const reset = () => { [known, unknown].forEach((o) => Object.keys(o).forEach((k) => delete o[k])); i = 0; back = false; render(); };
      if (nu) $('#again').onclick = () => { cards = cards.filter((q) => unknown[q.id]); reset(); };
      $('#restart').onclick = reset;
    }
    onKey((e, typing) => {
      if (typing || i >= cards.length) return;
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); flip(); }
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
      else if (e.key === '1') mark(false);
      else if (e.key === '2') mark(true);
    });
    render();
  }

  // ---------------------------------------------------------------- Luyện tập / Ôn câu sai
  function runPractice(deck, override) {
    const scope = Object.assign(getScope(deck.id), override || {});
    let qs = filterQs(deck, scope);
    const isWrongMode = override && override.status === 'wrong';
    const name = isWrongMode ? 'Ôn câu sai' : 'Luyện tập';
    if (!qs.length) return isWrongMode ? emptyState(deck, 'Trong phạm vi đang chọn, câu nào bạn đã làm cũng đang đúng.', 'Không còn câu sai') : emptyState(deck, 'Phạm vi đang chọn không có câu hỏi nào.');
    let i = 0, results = [];
    let widget, checked, q;

    function render() {
      if (i >= qs.length) return summary();
      q = qs[i]; checked = false;
      frame(deck, {
        name, sub: `Câu ${i + 1}/${qs.length}`, bar: pct(i, qs.length),
        right: tally(true, 0, 'nOk') + tally(false, 0, 'nBad'),
        body: `<div class="panel paper" id="qcard">${questionHtml(q, deck, { prog: getProg(deck.id) })}<div id="inp"></div><div id="fb"></div></div>`,
        dock: `<button class="btn quiet" id="skip">Bỏ qua</button><button class="btn primary lg" id="check">${q.type === 'essay' || !hasAnswer(q) ? 'Xem đáp án' : 'Kiểm tra'}</button>`,
        hint: `${kbd('1')} – ${kbd('9')} chọn phương án · ${kbd('Enter')} kiểm tra, sang câu tiếp`,
      });
      widget = makeInput(q, { order: q.options.length ? optionOrder(q, scope.shuffleOpts) : null });
      $('#inp').appendChild(widget.el);
      window.scrollTo(0, 0);
      widget.focus();
      $('#skip').onclick = next;
      $('#check').onclick = check;
      updateCounts();
    }
    function updateCounts() {
      const nOk = results.filter((r) => r.ok).length;
      $('#nOk').textContent = nOk;
      $('#nBad').textContent = results.length - nOk;
    }
    function check() {
      if (checked) return next();
      const r = widget.get();
      const g = grade(q, r);
      if (g !== null && isEmptyResp(q, r)) { toast('Hãy chọn hoặc nhập câu trả lời trước'); return; }
      checked = true;
      widget.lock(); widget.reveal();
      const fb = $('#fb');
      if (g === null) {
        fb.innerHTML = `<div class="feedback">${answerBlock(q, 'Đáp án tham khảo')}${explainHtml(q)}</div>`;
        $('#dock').innerHTML = '<span class="gap muted">Bạn làm câu này thế nào?</span><button class="btn no" id="selfBad">Làm sai</button><button class="btn primary" id="selfOk">Làm đúng</button>';
        $('#selfOk').onclick = () => finish(true);
        $('#selfBad').onclick = () => finish(false);
      } else {
        const typed = q.type === 'fill_blank' || q.type === 'short_answer';
        fb.innerHTML = `<div class="feedback ${g ? 'ok' : 'bad'}"><div class="verdict">${I(g ? 'check' : 'close')}${g ? 'Chính xác' : 'Chưa đúng'}</div>${typed || !g && q.type === 'multiple' ? answerBlock(q) : ''}${explainHtml(q)}</div>`;
        record(deck.id, q.id, g);
        results.push({ q, ok: g, r });
        updateCounts();
        $('#check').textContent = i + 1 < qs.length ? 'Câu tiếp theo' : 'Xem kết quả';
        $('#skip').classList.add('hidden');
      }
      fb.firstElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function finish(ok) {
      record(deck.id, q.id, ok);
      results.push({ q, ok, r: widget.get() });
      next();
    }
    function next() { i++; render(); }
    function summary() {
      const ok = results.filter((r) => r.ok).length;
      const wrong = results.filter((r) => !r.ok);
      const skip = qs.length - results.length;
      frame(deck, { name, body: resultHtml({
        big: pct(ok, results.length), unit: '%', title: `Đúng ${ok}/${results.length} câu`, sub: skip ? `Bỏ qua ${skip} câu` : '',
        seg: segHtml(ok, wrong.length, qs.length),
        acts: `${wrong.length ? `<button class="btn primary" id="redo">Làm lại ${wrong.length} câu sai</button>` : ''}<button class="btn" id="restart">Làm lại từ đầu</button>${backBtn(deck)}`,
      }) + (wrong.length ? `<h2>Các câu làm sai</h2>${wrong.map((x) => `<div class="panel paper">${questionHtml(x.q, deck, { prog: getProg(deck.id) })}<div class="feedback bad">${respBlock(x.q, x.r)}${answerBlock(x.q)}${explainHtml(x.q)}</div></div>`).join('')}` : '') });
      window.scrollTo(0, 0);
      if (wrong.length) $('#redo').onclick = () => { qs = wrong.map((x) => x.q); i = 0; results = []; render(); };
      $('#restart').onclick = () => { i = 0; results = []; if (scope.order === 'random') qs = shuffle(qs); render(); };
    }
    onKey((e, typing) => {
      if (i >= qs.length || !widget) return;
      if (e.key === 'Enter' && !(typing && e.target.tagName === 'TEXTAREA')) { e.preventDefault(); if ($('#check')) check(); return; }
      if (typing || checked) return;
      if (/^[1-9]$/.test(e.key)) widget.pick(+e.key - 1);
      else if (q.type === 'true_false' && /^[đdts]$/i.test(e.key)) widget.pick(/[đdt]/i.test(e.key) ? 0 : 1);
    });
    render();
  }

  // ---------------------------------------------------------------- Thi thử
  function runExam(deck) {
    const saved = store.get(K.exam(deck.id), null);
    if (saved && !saved.submitted && saved.ids.every((id) => deck.questions.some((q) => q.id === id))) return examRun(deck, saved);
    examSetup(deck);
  }
  function examSetup(deck) {
    const scope = getScope(deck.id);
    const pool = filterQs(deck, Object.assign({}, scope, { order: 'seq', limit: '' }));
    if (!pool.length) return emptyState(deck, 'Phạm vi đang chọn không có câu hỏi nào.');
    const nSelf = pool.length - pool.filter(autoGradable).length;
    const defN = Math.min(pool.length, 40);
    frame(deck, { name: 'Thi thử', body: `<div class="panel paper setup">
        <div><h2>Thiết lập bài thi</h2><p class="muted">Phạm vi đang chọn có ${pool.length} câu.${nSelf ? ` Trong đó ${nSelf} câu tự luận hoặc chưa có đáp án, bạn tự chấm sau khi nộp.` : ''}</p></div>
        <div class="fields">
          <label class="field"><span>Số câu</span><input type="number" id="n" min="1" max="${pool.length}" value="${defN}"></label>
          <label class="field"><span>Thời gian (phút)</span><input type="number" id="t" min="0" value="${Math.max(5, Math.round(defN * 1.2))}"></label>
        </div>
        <p class="muted small">Đặt thời gian bằng 0 nếu không muốn giới hạn.</p>
        <div><label class="check"><input type="checkbox" id="rq" checked> Xáo trộn thứ tự câu hỏi</label>
        <label class="check" style="margin-top:10px"><input type="checkbox" id="ro" ${scope.shuffleOpts ? 'checked' : ''}> Xáo trộn phương án, trừ câu có “các phương án còn lại”</label></div>
        <div><button class="btn primary lg" id="go">Bắt đầu làm bài</button></div>
      </div>` });
    $('#n').oninput = () => { $('#t').value = Math.max(5, Math.round((+$('#n').value || 0) * 1.2)); };
    $('#go').onclick = () => {
      const n = Math.max(1, Math.min(pool.length, parseInt($('#n').value, 10) || pool.length));
      const qs = $('#rq').checked ? shuffle(pool).slice(0, n) : pool.slice(0, n);
      const so = $('#ro').checked;
      const st = { ids: qs.map((q) => q.id), orders: {}, resp: {}, flags: {}, startedAt: Date.now(), duration: Math.max(0, +$('#t').value || 0) * 60, submitted: false };
      qs.forEach((q) => { if (q.options.length) st.orders[q.id] = optionOrder(q, so); });
      store.set(K.exam(deck.id), st);
      examRun(deck, st);
    };
  }
  function examRun(deck, st) {
    const byId = Object.fromEntries(deck.questions.map((q) => [q.id, q]));
    const qs = st.ids.map((id) => byId[id]);
    const save = () => store.set(K.exam(deck.id), st);
    frame(deck, {
      name: 'Thi thử', sub: '', bar: 0, wide: true,
      right: `<span class="timer" id="timer" title="${st.duration ? 'Thời gian còn lại' : 'Thời gian đã làm'}">--:--</span>
        <button class="ib only-s" id="navT" aria-label="Danh sách câu" aria-expanded="false">${I('list')}</button><button class="btn primary" id="submit">Nộp bài</button>`,
      body: `<div class="exam"><div class="exam-list" id="list"></div>
        <aside class="panel pad exam-side" id="side"><h2>Phiếu trả lời</h2><div class="bubbles" id="nav"></div>
          <div class="legend"><span><i class="key done"></i>Đã làm</span><span><i class="key"></i>Chưa làm</span><span><i class="key flag"></i>Gắn cờ</span></div>
          <button class="btn quiet del" id="quit">Huỷ bài thi</button></aside></div>`,
    });
    window.scrollTo(0, 0);
    const list = $('#list');
    const flagHtml = (on) => I('flag') + (on ? 'Đã gắn cờ' : 'Gắn cờ');
    qs.forEach((q, idx) => {
      const card = document.createElement('div');
      card.className = 'panel paper exam-q'; card.id = 'eq-' + idx;
      card.innerHTML = questionHtml(q, deck, { noStar: true, label: 'Câu ' + (idx + 1), end: `<button class="btn sm quiet flag-btn ${st.flags[q.id] ? 't-warn' : ''}" aria-pressed="${!!st.flags[q.id]}" title="Gắn cờ để xem lại trước khi nộp">${flagHtml(st.flags[q.id])}</button>` });
      const w = makeInput(q, { order: st.orders[q.id], initial: st.resp[q.id], onChange: (r) => { st.resp[q.id] = r; save(); paintNav(); } });
      card.appendChild(w.el);
      $('.flag-btn', card).onclick = (e) => {
        const on = (st.flags[q.id] = !st.flags[q.id]), b = e.currentTarget;
        b.innerHTML = flagHtml(on); b.classList.toggle('t-warn', on); b.setAttribute('aria-pressed', on);
        save(); paintNav();
      };
      list.appendChild(card);
    });
    function paintNav() {
      const answered = qs.filter((q) => !isEmptyResp(q, st.resp[q.id])).length;
      $('#sub').textContent = `Đã làm ${answered}/${qs.length}`;
      $('#bar').style.width = pct(answered, qs.length) + '%';
      $('#nav').innerHTML = qs.map((q, idx) => `<button class="${isEmptyResp(q, st.resp[q.id]) ? '' : 'done'} ${st.flags[q.id] ? 'flag' : ''}" data-i="${idx}" aria-label="Tới câu ${idx + 1}">${idx + 1}</button>`).join('');
    }
    const toggleSide = (on) => { const open = $('#side').classList.toggle('open', on); $('#navT').setAttribute('aria-expanded', open); };
    $('#nav').onclick = (e) => { const b = e.target.closest('button'); if (b) { toggleSide(false); $('#eq-' + b.dataset.i).scrollIntoView({ behavior: 'smooth' }); } };
    $('#navT').onclick = () => toggleSide();
    $('#quit').onclick = async () => { if (await ask({ title: 'Huỷ bài thi này?', body: 'Các câu đã làm trong bài sẽ không được lưu.', ok: 'Huỷ bài', cancel: 'Làm tiếp', danger: true }) && !st.submitted) { store.del(K.exam(deck.id)); runCleanups(); examSetup(deck); } };
    $('#submit').onclick = async () => {
      const left = qs.filter((q) => isEmptyResp(q, st.resp[q.id])).length;
      if (await ask({ title: 'Nộp bài?', body: left ? `Bạn còn ${left} câu chưa làm.` : 'Bạn đã làm hết các câu.', ok: 'Nộp bài', cancel: 'Làm tiếp' })) submit();
    };
    function tick() {
      const el = $('#timer'); if (!el) return;
      const used = (Date.now() - st.startedAt) / 1000;
      if (st.duration) {
        const left = st.duration - used;
        el.textContent = fmtTime(left);
        el.classList.toggle('low', left < 60);
        if (left <= 0) { toast('Hết giờ. Bài đã được nộp tự động.', 3000); submit(); }
      } else el.textContent = fmtTime(used);
    }
    function submit() {
      if (st.submitted) return;
      st.submitted = true; st.finishedAt = Date.now();
      closeDialog();
      qs.forEach((q) => { const g = grade(q, st.resp[q.id]); if (g !== null) record(deck.id, q.id, g); });
      store.del(K.exam(deck.id));
      runCleanups();
      examResult(deck, qs, st);
    }
    paintNav(); every(1000, tick); tick();
  }
  function examResult(deck, qs, st) {
    const self = {}; // tự chấm câu tự luận
    let onlyWrong = false;
    const verdict = (q) => { const g = grade(q, st.resp[q.id]); return g === null ? self[q.id] : g; };
    function render() {
      const vs = qs.map(verdict);
      const ok = vs.filter((v) => v === true).length, bad = vs.filter((v) => v === false).length, pending = qs.length - ok - bad;
      const ten = Math.round((ok / qs.length) * 100) / 10;
      frame(deck, { name: 'Kết quả thi thử', body: resultHtml({
        big: ten.toLocaleString('vi-VN'), unit: '/10', title: `Đúng ${ok}/${qs.length} câu`,
        sub: `Làm trong ${fmtTime((st.finishedAt - st.startedAt) / 1000)}${pending ? ` · ${pending} câu chờ bạn tự chấm bên dưới` : ''}`, seg: segHtml(ok, bad, qs.length),
        acts: `<button class="btn primary" id="again">Làm đề mới</button><button class="btn" id="ow" aria-pressed="${onlyWrong}">${onlyWrong ? 'Hiện tất cả câu' : 'Chỉ xem câu sai'}</button>${backBtn(deck)}`,
      }) + `<div class="panel pad"><div class="bubbles" id="rnav">${vs.map((v, i) => `<button class="${v === true ? 'ok' : v === false ? 'bad' : ''}" data-i="${i}" aria-label="Câu ${i + 1}">${i + 1}</button>`).join('')}</div></div>
        ${qs.map((q, i) => {
          const v = vs[i], r = st.resp[q.id];
          if (onlyWrong && v === true) return '';
          const picked = (k) => (q.type === 'multiple' ? (r || []).includes(k) : r === k);
          return `<div class="panel paper judged exam-q" id="er-${i}">
            ${questionHtml(q, deck, { prog: getProg(deck.id), label: 'Câu ' + (i + 1), end: v === true ? '<span class="tag ok">Đúng</span>' : v === false ? `<span class="tag bad">${isEmptyResp(q, r) ? 'Bỏ trống' : 'Sai'}</span>` : '<span class="tag warn">Chờ tự chấm</span>' })}
            ${optsHtml(q, { order: st.orders[q.id], letters: true, cls: (k) => (q.answer.includes(k) ? 'correct' : picked(k) ? 'wrong' : '') })}
            ${q.options.length && hasAnswer(q) ? (q.explanation || q.note ? `<div class="feedback">${explainHtml(q)}</div>` : '') : `<div class="feedback ${v === true ? 'ok' : v === false ? 'bad' : ''}">${respBlock(q, r)}${answerBlock(q)}${explainHtml(q)}
              ${grade(q, r) === null ? `<div class="acts"><span class="muted">Tự chấm:</span><button class="btn sm ${v === true ? 'primary' : ''}" data-self="1" data-q="${esc(q.id)}">Đúng</button><button class="btn sm ${v === false ? 'danger' : ''}" data-self="0" data-q="${esc(q.id)}">Sai</button></div>` : ''}</div>`}
          </div>`;
        }).join('')}` });
      $('#ow').onclick = () => { onlyWrong = !onlyWrong; render(); };
      $('#again').onclick = () => { examSetup(deck); window.scrollTo(0, 0); };
      $$('[data-self]').forEach((b) => (b.onclick = () => {
        const id = b.dataset.q, v = b.dataset.self === '1';
        if (self[id] === undefined) record(deck.id, id, v);
        self[id] = v; const y = window.scrollY; render(); window.scrollTo(0, y);
      }));
      $('#rnav').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; const el = $('#er-' + b.dataset.i); if (el) el.scrollIntoView({ behavior: 'smooth' }); else toast('Câu này đúng nên đang ẩn'); };
    }
    render();
    window.scrollTo(0, 0);
  }

  // ---------------------------------------------------------------- Ôn ngắt quãng (SRS)
  const DAY = 86400000;
  function srsNext(s, g) { // g: 0 lại, 1 khó, 2 được, 3 dễ
    s = Object.assign({ reps: 0, int: 0, ef: 2.5 }, s || {});
    if (g === 0) { s.reps = 0; s.int = 0; s.ef = Math.max(1.3, s.ef - 0.2); s.due = Date.now() + 60000; return s; }
    if (s.reps === 0) s.int = g === 1 ? 0.5 : g === 2 ? 1 : 3;
    else if (s.reps === 1) s.int = g === 1 ? 2 : g === 2 ? 3 : 6;
    else s.int = Math.round(s.int * (g === 1 ? 1.2 : g === 2 ? s.ef : s.ef * 1.3) * 10) / 10;
    s.ef = Math.max(1.3, s.ef + (g === 1 ? -0.15 : g === 3 ? 0.15 : 0));
    s.reps++;
    s.due = Date.now() + s.int * DAY;
    return s;
  }
  function runSrs(deck) {
    const scope = getScope(deck.id);
    const pool = filterQs(deck, Object.assign({}, scope, { limit: '' }));
    if (!pool.length) return emptyState(deck, 'Phạm vi đang chọn không có câu hỏi nào.');
    const P = getProg(deck.id);
    const now = Date.now();
    const due = pool.filter((q) => P[q.id] && P[q.id].srs && P[q.id].srs.due <= now).sort((a, b) => P[a.id].srs.due - P[b.id].srs.due);
    const fresh = pool.filter((q) => !(P[q.id] && P[q.id].srs));
    const newLimit = parseInt(scope.limit, 10) > 0 ? parseInt(scope.limit, 10) : 20;
    const queue = due.concat((scope.order === 'random' ? shuffle(fresh) : fresh).slice(0, newLimit));
    let showBack = false, doneCount = 0;
    const startTotal = queue.length;

    function render() {
      if (!queue.length) {
        const P2 = getProg(deck.id);
        const nextDue = pool.map((q) => P2[q.id] && P2[q.id].srs && P2[q.id].srs.due).filter(Boolean).sort((a, b) => a - b)[0];
        const rest = fresh.length - newLimit;
        frame(deck, { name: 'Ôn ngắt quãng', body: resultHtml({
          big: doneCount, unit: 'lượt', title: doneCount ? 'Xong lượt ôn này' : 'Chưa có thẻ nào đến hạn',
          sub: [nextDue ? 'Thẻ tiếp theo đến hạn lúc ' + fmtDate(nextDue) : '', rest > 0 ? `còn ${rest} thẻ mới chưa học` : ''].filter(Boolean).join(' · '),
          acts: `${rest > 0 ? '<button class="btn primary" id="more">Học thêm thẻ mới</button>' : ''}${backBtn(deck)}`,
        }) });
        if ($('#more')) $('#more').onclick = () => { runCleanups(); runSrs(deck); };
        return;
      }
      const q = queue[0];
      const s = (getProg(deck.id)[q.id] || {}).srs;
      const labels = [0, 1, 2, 3].map((g) => (g === 0 ? '1 phút' : fmtInterval(srsNext(s, g).int)));
      frame(deck, {
        name: 'Ôn ngắt quãng', sub: `Còn ${queue.length} thẻ`, bar: pct(Math.min(doneCount, startTotal), startTotal),
        right: `<span class="tag ${s ? '' : 'ok'}">${s ? 'Ôn lại' : 'Thẻ mới'}</span>`,
        body: `<div class="panel paper">${questionHtml(q, deck, { prog: getProg(deck.id) })}${optsHtml(q, { cls: (k) => (showBack && q.answer.includes(k) ? 'correct' : '') })}
          ${showBack && (!q.options.length || !hasAnswer(q) || q.explanation || q.note) ? `<div class="feedback" id="fb">${q.options.length && hasAnswer(q) ? '' : answerBlock(q, 'Đáp án')}${explainHtml(q)}</div>` : ''}</div>`,
        dock: showBack ? `<div class="rate" role="group" aria-label="Bạn nhớ câu này thế nào?">
            <button class="btn no" data-g="0">Quên<small>${labels[0]}</small></button><button class="btn" data-g="1">Khó<small>${labels[1]}</small></button>
            <button class="btn" data-g="2">Nhớ<small>${labels[2]}</small></button><button class="btn primary" data-g="3">Dễ<small>${labels[3]}</small></button></div>`
          : '<button class="btn primary lg" id="show">Hiện đáp án</button>',
        hint: showBack ? `${kbd('1')} – ${kbd('4')} chọn mức nhớ, số bên dưới là khoảng cách tới lần ôn sau` : `${kbd('Space')} hiện đáp án`,
      });
      if (!showBack) $('#show').onclick = show;
      $$('[data-g]').forEach((b) => (b.onclick = () => rate(+b.dataset.g)));
    }
    function show() { showBack = true; render(); if ($('#fb')) $('#fb').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
    function rate(g) {
      const q = queue.shift();
      const s = srsNext((getProg(deck.id)[q.id] || {}).srs, g);
      setQProp(deck.id, q.id, 'srs', s);
      record(deck.id, q.id, g >= 2);
      doneCount++;
      if (g === 0) queue.splice(Math.min(3, queue.length), 0, q);
      showBack = false; render(); window.scrollTo(0, 0);
    }
    onKey((e, typing) => {
      if (typing || !queue.length) return;
      if (!showBack && (e.key === ' ' || e.key === 'Enter')) { e.preventDefault(); show(); }
      else if (showBack && /^[1-4]$/.test(e.key)) rate(+e.key - 1);
    });
    render();
  }

  // ---------------------------------------------------------------- Gõ đáp án
  function runWrite(deck) {
    const scope = getScope(deck.id);
    let qs = filterQs(deck, scope, writeEligible);
    if (!qs.length) return emptyState(deck, 'Chế độ này cần câu trắc nghiệm một đáp án có nội dung cụ thể, câu điền khuyết hoặc câu trả lời ngắn.');
    let i = 0, ok = 0, done = 0, state = 'ask', q;
    let widget = null;

    const getVal = () => (widget ? widget.get() : $('#ans').value);
    const expected = (x) => (x.type === 'single' ? [answerText(x)] : x.answer);
    function render() {
      if (i >= qs.length) {
        frame(deck, { name: 'Gõ đáp án', body: resultHtml({
          big: pct(ok, done), unit: '%', title: `Đúng ${ok}/${done} câu`, seg: segHtml(ok, done - ok, done),
          acts: `<button class="btn primary" id="restart">Làm lại, xáo trộn</button>${backBtn(deck)}`,
        }) });
        $('#restart').onclick = () => { qs = shuffle(qs); i = ok = done = 0; state = 'ask'; render(); };
        return;
      }
      q = qs[i];
      frame(deck, {
        name: 'Gõ đáp án', sub: `Câu ${i + 1}/${qs.length}`, bar: pct(i, qs.length), right: tally(true, ok) + tally(false, done - ok),
        body: `<div class="panel paper">${questionHtml(q, deck, { prog: getProg(deck.id) })}<div id="inp"></div>
          ${q.type === 'single' ? '<p class="muted small" style="margin-top:10px">Phương án đã được ẩn. Gõ lại nội dung đáp án, không cần đúng từng chữ.</p>' : ''}<div id="fb"></div></div>`,
        dock: '<button class="btn quiet" id="skip">Không nhớ</button><button class="btn primary lg" id="check">Kiểm tra</button>',
        hint: `${kbd('Enter')} kiểm tra, sang câu tiếp`,
      });
      widget = null;
      if (q.type === 'fill_blank') { widget = makeInput(q); $('#inp').appendChild(widget.el); }
      else $('#inp').innerHTML = '<div class="blank-inputs"><input type="text" id="ans" autocomplete="off" placeholder="Gõ đáp án" aria-label="Đáp án của bạn"></div>';
      window.scrollTo(0, 0);
      if (widget) widget.focus(); else $('#ans').focus();
      state = 'ask';
      $('#skip').onclick = () => judge(getVal(), true);
      $('#check').onclick = () => (state === 'ask' ? judge(getVal()) : next());
    }
    let pending = false; // "gần đúng" đang chờ người dùng quyết định
    function judge(val, gaveUp) {
      if (state !== 'ask') return next();
      if (!gaveUp && isEmptyResp(q, val)) { toast('Hãy gõ câu trả lời, hoặc bấm “Không nhớ”'); return; }
      state = 'judged';
      let g, sim = null;
      if (gaveUp) g = false;
      else if (q.type === 'fill_blank') g = grade(q, val);
      else if (q.type === 'short_answer') g = matchText(val, q.answer);
      else { sim = Math.max(...expected(q).map((x) => similarity(val, x))); g = sim >= 0.8 ? true : sim >= 0.55 ? 'close' : false; }
      if (widget) { widget.lock(); widget.reveal(); }
      if ($('#ans')) { $('#ans').disabled = true; if (!gaveUp && g !== 'close') $('#ans').classList.add(g ? 'is-ok' : 'is-bad'); }
      const simTxt = sim != null ? `, giống ${Math.round(sim * 100)}%` : '';
      const cls = g === true ? 'ok' : g === 'close' || gaveUp ? '' : 'bad';
      $('#fb').innerHTML = `<div class="feedback ${cls}">${gaveUp ? '' : `<div class="verdict">${g === true ? I('check') + 'Chính xác' : g === 'close' ? 'Gần đúng' + simTxt : I('close') + 'Chưa đúng' + simTxt}</div>`}
        ${answerBlock(q)}${explainHtml(q)}
        ${g === true || gaveUp ? '' : `<div class="acts">${g === 'close' ? '<button class="btn sm" id="ovOk">Tính là đúng</button><button class="btn sm" id="ovBad">Tính là sai</button>' : '<button class="btn sm" id="ovOk">Thật ra tôi trả lời đúng</button>'}</div>`}</div>`;
      if (g === 'close') pending = true; else commit(g);
      if ($('#ovOk')) $('#ovOk').onclick = () => { if (pending) commit(true); else flipToCorrect(); next(); };
      if ($('#ovBad')) $('#ovBad').onclick = () => { commit(false); next(); };
      $('#check').textContent = i + 1 < qs.length ? 'Câu tiếp theo' : 'Xem kết quả';
      $('#skip').classList.add('hidden');
      $('#fb').firstElementChild.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
    function commit(v) { pending = false; record(deck.id, q.id, v); done++; if (v) ok++; }
    function flipToCorrect() {
      const P = getProg(deck.id); const p = P[q.id];
      if (p) { p.w = Math.max(0, (p.w || 1) - 1); p.c = (p.c || 0) + 1; p.last = 1; setProg(deck.id, P); }
      ok++;
    }
    function next() { if (pending) commit(false); i++; render(); }
    onKey((e) => {
      if (e.key !== 'Enter' || i >= qs.length) return;
      e.preventDefault();
      if (state === 'ask') judge(getVal()); else next();
    });
    render();
  }

  // ---------------------------------------------------------------- Đúng / Sai nhanh
  function runLightning(deck) {
    const scope = getScope(deck.id);
    const pool = filterQs(deck, Object.assign({}, scope, { limit: '' }), lightningEligible);
    if (!pool.length) return emptyState(deck, 'Trò này cần câu trắc nghiệm hoặc câu Đúng/Sai có đáp án.');
    const DURATION = 60;
    let score = 0, streak = 0, best = getMeta(deck.id).lightningBest || 0, mistakes = [], cur, endAt, running = false, busy = false;

    function makeItem() {
      const q = pool[Math.floor(Math.random() * pool.length)];
      if (q.type === 'true_false') return { q, claim: null, truth: q.answer };
      const wantTrue = Math.random() < 0.5;
      const wrongOpts = q.options.filter((o) => !q.answer.includes(o.key));
      if (q.type === 'single') {
        const o = wantTrue || !wrongOpts.length ? q.options.find((x) => x.key === q.answer[0]) : wrongOpts[Math.floor(Math.random() * wrongOpts.length)];
        return { q, claim: o.text, truth: q.answer.includes(o.key) };
      }
      const o = q.options[Math.floor(Math.random() * q.options.length)];
      return { q, claim: o.text, truth: q.answer.includes(o.key), multi: true };
    }
    function intro() {
      frame(deck, { name: 'Đúng / Sai nhanh', body: `<section class="deep result"><div class="big">${DURATION}<small>giây</small></div>
          <div><h1>Đáp án đưa ra là đúng hay sai?</h1><p>Mỗi lượt có một câu hỏi kèm một đáp án. Đúng liên tiếp 5 lượt thì mỗi câu được cộng thêm điểm.</p></div>
          <div class="acts"><button class="btn primary lg" id="go">Bắt đầu</button><span class="muted">${best ? `Kỷ lục ${best} điểm · ` : ''}${pool.length} câu trong phạm vi</span></div></section>`,
        hint: `${kbd('←')} sai · ${kbd('→')} đúng` });
      $('#go').onclick = start;
    }
    function start() {
      score = 0; streak = 0; mistakes = []; running = true; busy = false; endAt = Date.now() + DURATION * 1000;
      onKey(keyH); every(200, tick); onCleanup(() => { running = false; });
      nextItem();
    }
    function nextItem() { if (!running) return; busy = false; cur = makeItem(); render(); }
    function render() {
      frame(deck, {
        name: 'Đúng / Sai nhanh', sub: streak > 1 ? `${streak} câu đúng liên tiếp` : 'Đúng liên tiếp để thêm điểm', bar: pct(endAt - Date.now(), DURATION * 1000),
        right: `<span class="timer" id="lt">${Math.ceil((endAt - Date.now()) / 1000)}s</span><b>${score} điểm</b>`,
        body: `<div class="panel paper" id="lc">${questionHtml(cur.q, deck, { noStar: true, passageOpen: false })}
          <div class="claim"><span class="lbl">${cur.claim == null ? 'Phát biểu trên đúng hay sai?' : cur.multi ? 'Đây có phải một trong các đáp án đúng?' : 'Đáp án này đúng hay sai?'}</span>${cur.claim == null ? '' : `<div class="rich">${rich(cur.claim, true)}</div>`}</div></div>`,
        dock: '<div class="duo"><button class="btn no" id="no">Sai</button><button class="btn primary" id="yes">Đúng</button></div>',
        hint: `${kbd('←')} sai · ${kbd('→')} đúng`,
      });
      $('#yes').onclick = () => answer(true);
      $('#no').onclick = () => answer(false);
    }
    function answer(v) {
      if (!running || busy || Date.now() > endAt) return;
      busy = true;
      const right = v === cur.truth;
      if (right) { streak++; score += 1 + Math.floor(streak / 5); } else { streak = 0; mistakes.push(cur); toast('Đáp án đúng: ' + plain(answerText(cur.q)).slice(0, 120), 1800); }
      $('#lc').classList.add(right ? 'hit' : 'miss');
      later(right ? 180 : 450, nextItem);
    }
    function tick() {
      const left = endAt - Date.now();
      if (left <= 0) return finish();
      if ($('#lt')) { $('#lt').textContent = Math.ceil(left / 1000) + 's'; $('#lt').classList.toggle('low', left < 10000); $('#bar').style.width = pct(left, DURATION * 1000) + '%'; }
    }
    function finish() {
      runCleanups();
      const rec = score > best;
      if (rec) { best = score; const m = getMeta(deck.id); m.lightningBest = score; setMeta(deck.id, m); }
      touchDeck(deck.id);
      frame(deck, { name: 'Đúng / Sai nhanh', body: resultHtml({
        big: score, unit: 'điểm', title: rec ? 'Kỷ lục mới' : 'Hết giờ', sub: `Kỷ lục ${best} điểm · sai ${mistakes.length} lượt`,
        acts: `<button class="btn primary" id="again">Chơi lại</button>${backBtn(deck)}`,
      }) + (mistakes.length ? `<h2>Các lượt trả lời sai</h2>${mistakes.map((m) => `<div class="panel paper">${questionHtml(m.q, deck, { prog: getProg(deck.id), passageOpen: false })}<div class="feedback">${m.claim != null ? `<div><span class="lbl">Đáp án đưa ra (${m.truth ? 'đúng' : 'sai'})</span><div class="answer rich">${rich(m.claim, true)}</div></div>` : ''}${answerBlock(m.q)}${explainHtml(m.q)}</div></div>`).join('')}` : '') });
      window.scrollTo(0, 0);
      $('#again').onclick = start;
    }
    const keyH = (e, typing) => { if (typing || !running) return; if (e.key === 'ArrowRight') answer(true); else if (e.key === 'ArrowLeft') answer(false); };
    intro();
  }

  // ---------------------------------------------------------------- Ghép cặp
  function runMatch(deck) {
    const scope = getScope(deck.id);
    const pool = filterQs(deck, Object.assign({}, scope, { limit: '' }), matchEligible);
    // đáp án không trùng nhau
    const seenA = new Set();
    const uniq = pool.filter((q) => { const a = looseText(plain(answerText(q))); if (seenA.has(a)) return false; seenA.add(a); return true; });
    if (uniq.length < 3) return emptyState(deck, 'Trò này cần ít nhất 3 câu trắc nghiệm có đáp án ngắn và cụ thể.');
    const PAIRS = Math.min(6, uniq.length);
    let best = getMeta(deck.id).matchBest || 0;
    let tiles, sel, left, startAt, penalty, busy;
    const secs = (ms) => (ms / 1000).toLocaleString('vi-VN', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const subText = () => `Còn ${left} cặp${best ? ` · kỷ lục ${secs(best)} giây` : ''}`;

    function start() {
      const qs = shuffle(uniq).slice(0, PAIRS);
      tiles = shuffle(qs.flatMap((q) => [{ id: q.id, kind: 'q', html: rich(q.context ? plain(q.context).slice(0, 80) + '… ' + q.question : q.question, true) }, { id: q.id, kind: 'a', html: rich(answerText(q), true) }]));
      sel = null; left = PAIRS; startAt = Date.now(); penalty = 0; busy = false;
      render(); every(100, tick);
    }
    function render() {
      frame(deck, {
        name: 'Ghép cặp', sub: subText(), bar: 0, wide: true,
        right: `<span class="timer" id="mt">0,0</span><button class="btn sm" id="re">${I('shuffle')}Ván mới</button>`,
        body: `<p class="muted">Chọn một câu hỏi rồi chọn đáp án của nó. Ghép sai cộng thêm 2 giây.</p>
          <div class="match-grid">${tiles.map((t, i) => `<button class="tile ${t.kind}" data-i="${i}"><span class="lbl">${t.kind === 'q' ? 'Câu hỏi' : 'Đáp án'}</span><span class="rich">${t.html}</span></button>`).join('')}</div>`,
      });
      window.scrollTo(0, 0);
      $('#re').onclick = () => { runCleanups(); start(); };
      $$('.tile').forEach((b) => (b.onclick = () => pick(+b.dataset.i, b)));
    }
    function pick(i, el) {
      if (busy || tiles[i].gone) return;
      if (sel === null) { sel = i; el.classList.add('sel'); return; }
      if (sel === i) { sel = null; el.classList.remove('sel'); return; }
      const a = tiles[sel], b = tiles[i];
      const elA = $(`.tile[data-i="${sel}"]`);
      if (a.kind === b.kind) { elA.classList.remove('sel'); sel = i; el.classList.add('sel'); return; }
      if (a.id === b.id) {
        a.gone = b.gone = true; [elA, el].forEach((x) => { x.classList.add('gone'); x.disabled = true; }); sel = null; left--;
        $('#sub').textContent = subText(); $('#bar').style.width = pct(PAIRS - left, PAIRS) + '%';
        if (!left) finish();
      } else {
        penalty += 2000; busy = true;
        elA.classList.add('bad'); el.classList.add('bad');
        setTimeout(() => { elA.classList.remove('bad', 'sel'); el.classList.remove('bad'); sel = null; busy = false; }, 450);
      }
    }
    function tick() { const el = $('#mt'); if (el) el.textContent = secs(Date.now() - startAt + penalty); }
    function finish() {
      runCleanups();
      const t = Date.now() - startAt + penalty;
      const rec = !best || t < best;
      if (rec) { best = t; const m = getMeta(deck.id); m.matchBest = t; setMeta(deck.id, m); }
      touchDeck(deck.id);
      later(300, () => {
        frame(deck, { name: 'Ghép cặp', body: resultHtml({
          big: secs(t), unit: 'giây', title: rec ? 'Kỷ lục mới' : `Ghép xong ${PAIRS} cặp`, sub: `Kỷ lục ${secs(best)} giây${penalty ? ` · bị cộng ${penalty / 1000} giây do ghép sai` : ''}`,
          acts: `<button class="btn primary" id="again">Ván mới</button>${backBtn(deck)}`,
        }) });
        $('#again').onclick = start;
      });
    }
    start();
  }

  // ---------------------------------------------------------------- Xem toàn bộ đề
  function runBrowse(deck, query) {
    const P = getProg(deck.id);
    const sections = Array.from(new Set(deck.questions.map((q) => q.section)));
    let hide = !!settings.browseHide, kw = '', sec = '', onlyStar = false;
    app.innerHTML = `${crumb(deckHref(deck), deck.title)}
      <div class="head"><div><h1>Toàn bộ đề</h1></div><button class="btn no-print" id="print">${I('print')}In hoặc lưu PDF</button></div>
      <div class="tools no-print">
        <div class="r"><label class="find">${I('search')}<input type="search" id="kw" placeholder="Tìm trong câu hỏi, phương án, giải thích" aria-label="Tìm trong đề"></label>
          ${sections.length > 1 ? `<select id="sec" aria-label="Lọc theo phần"><option value="">Tất cả phần</option>${sections.map((s) => `<option value="${esc(s)}">${esc(s || '(không tên)')}</option>`).join('')}</select>` : ''}</div>
        <div class="r"><label class="check"><input type="checkbox" id="hide" ${hide ? 'checked' : ''}> Ẩn đáp án</label>
          <label class="check"><input type="checkbox" id="star"> Chỉ câu đã đánh dấu</label>
          <span class="muted small num" id="cnt" style="margin-left:auto"></span></div>
      </div>
      <div id="list" class="browse ${hide ? 'hide-answers' : ''}"></div><div class="panel empty hidden" id="none"><h2>Không tìm thấy câu nào</h2><p>Thử từ khoá khác hoặc bỏ bớt bộ lọc.</p></div>`;
    const list = $('#list');
    list.innerHTML = deck.questions.map((q) => {
      const p = P[q.id] || {};
      const extra = (q.options.length ? '' : answerBlock(q, 'Đáp án')) + explainHtml(q);
      return `<div class="panel paper browse-item" data-id="${esc(q.id)}">${questionHtml(q, deck, { prog: P })}${optsHtml(q, { cls: (k) => (q.answer.includes(k) ? 'correct' : '') })}
        ${extra ? `<div class="feedback reveal-box">${extra}</div>` : ''}
        <div class="browse-foot">${p.a ? `<span><i class="key ${qState(p)}" style="display:inline-block;margin-right:7px"></i>Đã làm ${p.a} lần, đúng ${p.c || 0}</span>` : ''}<button class="btn sm reveal-btn">Hiện đáp án</button></div></div>`;
    }).join('');
    const searchText = deck.questions.map((q) => looseText(plain([q.section, q.number, q.context, q.question, q.figure, q.options.map((o) => o.text).join(' '), answerText(q), q.explanation, q.tags.join(' ')].join(' '))));
    const items = $$('.browse-item', list);
    function apply() {
      const k = looseText(plain(kw));
      const Pn = getProg(deck.id);
      let n = 0;
      items.forEach((el, i) => {
        const q = deck.questions[i];
        const show = (!k || searchText[i].includes(k)) && (!sec || q.section === sec) && (!onlyStar || (Pn[q.id] && Pn[q.id].star));
        el.classList.toggle('hidden', !show); if (show) n++;
      });
      $('#cnt').textContent = `${n}/${deck.questions.length} câu`;
      $('#none').classList.toggle('hidden', n > 0);
    }
    const revealLabel = (it) => { $('.reveal-btn', it).textContent = it.classList.contains('shown') ? 'Ẩn đáp án' : 'Hiện đáp án'; };
    let tmr;
    $('#kw').oninput = (e) => { kw = e.target.value; clearTimeout(tmr); tmr = setTimeout(() => { if (list.isConnected) apply(); }, 150); };
    if ($('#sec')) $('#sec').onchange = (e) => { sec = e.target.value; apply(); };
    $('#star').onchange = (e) => { onlyStar = e.target.checked; apply(); };
    $('#hide').onchange = (e) => { hide = e.target.checked; settings.browseHide = hide; saveSettings(); list.classList.toggle('hide-answers', hide); items.forEach((x) => { x.classList.remove('shown'); revealLabel(x); }); };
    $('#print').onclick = () => window.print();
    list.addEventListener('click', (e) => { const b = e.target.closest('.reveal-btn'); if (b) { const it = b.closest('.browse-item'); it.classList.toggle('shown'); revealLabel(it); } });
    apply();
    const at = query && query.get('q') && items.find((x) => x.dataset.id === query.get('q'));
    if (at) { at.classList.add('at'); at.scrollIntoView(); }
  }

  // ---------------------------------------------------------------- Thống kê
  function deckStats(deck) {
    const P = getProg(deck.id);
    const s = { total: deck.questions.length, done: 0, att: 0, ok: 0, wrong: 0, known: 0, star: 0, due: 0, ai: 0, noAns: 0 };
    const now = Date.now();
    deck.questions.forEach((q) => {
      const p = P[q.id] || {};
      if (p.a) { s.done++; s.att += p.a; s.ok += p.c || 0; }
      if (p.last === 0) s.wrong++;
      if (p.known) s.known++;
      if (p.star) s.star++;
      if (p.srs && p.srs.due <= now) s.due++;
      if (q.answerSource === 'ai') s.ai++;
      if (!hasAnswer(q)) s.noAns++;
    });
    return s;
  }
  function runStats(deck) {
    const P = getProg(deck.id);
    const s = deckStats(deck);
    const meta = getMeta(deck.id);
    const secs = {};
    deck.questions.forEach((q) => {
      const k = q.section || '(không phân phần)';
      const x = secs[k] || (secs[k] = { n: 0, done: 0, att: 0, ok: 0 });
      const p = P[q.id] || {};
      x.n++; if (p.a) { x.done++; x.att += p.a; x.ok += p.c || 0; }
    });
    const hard = deck.questions.filter((q) => P[q.id] && P[q.id].w).sort((a, b) => (P[b.id].w - (P[b.id].c || 0)) - (P[a.id].w - (P[a.id].c || 0)) || P[b.id].w - P[a.id].w).slice(0, 10);
    const types = {};
    deck.questions.forEach((q) => (types[q.type] = (types[q.type] || 0) + 1));
    const fig = (n, label, unit) => `<div><b>${n}${unit ? `<small>${unit}</small>` : ''}</b><span>${label}</span></div>`;
    app.innerHTML = `${crumb(deckHref(deck), deck.title)}<div class="stack">
      <div class="head"><div><h1>Thống kê</h1><p>${meta.lastStudied ? 'Ôn lần cuối ' + fmtDate(meta.lastStudied) : 'Bộ đề này chưa được ôn lần nào.'}</p></div></div>
      <section class="panel pad figures">
        ${fig(s.done, 'Câu đã làm', '/' + s.total)}${fig(s.att ? pct(s.ok, s.att) : '–', `Tỉ lệ đúng, ${s.att} lượt`, s.att ? '%' : '')}${fig(s.wrong, 'Câu đang sai')}
        ${fig(s.known, 'Thẻ đã thuộc')}${fig(s.due, 'Thẻ đến hạn ôn')}${fig(s.star, 'Câu đánh dấu')}
        ${meta.lightningBest ? fig(meta.lightningBest, 'Kỷ lục Đúng / Sai nhanh', ' điểm') : ''}${meta.matchBest ? fig((meta.matchBest / 1000).toLocaleString('vi-VN', { maximumFractionDigits: 1 }), 'Kỷ lục ghép cặp', ' giây') : ''}
      </section>
      <section class="panel pad"><div class="sec-h"><h2>Kết quả từng câu</h2><div class="legend"><span><i class="key ok"></i>Đang đúng</span><span><i class="key bad"></i>Đang sai</span><span><i class="key"></i>Chưa làm</span></div></div>
        <div class="bubbles">${deck.questions.map((q) => { const st = qState(P[q.id]); return `<a class="${st}" href="${deckHref(deck, 'browse')}?q=${encodeURIComponent(q.id)}" title="Câu ${esc(q.number)}: ${STATE_LABEL[st]}">${esc(q.number)}</a>`; }).join('')}</div></section>
      ${Object.keys(secs).length > 1 ? `<section class="panel pad"><h2>Theo phần</h2><div class="table-wrap"><table class="data"><thead><tr><th>Phần</th><th class="n">Đã làm</th><th class="n">Tỉ lệ đúng</th></tr></thead><tbody>
        ${Object.keys(secs).map((k) => { const x = secs[k]; return `<tr><td>${esc(k)}${segHtml(x.ok, x.att - x.ok, x.att)}</td><td class="n">${x.done}/${x.n}</td><td class="n">${x.att ? pct(x.ok, x.att) + '%' : '–'}</td></tr>`; }).join('')}
      </tbody></table></div></section>` : ''}
      <section class="panel pad"><h2>Câu hay sai</h2>${hard.length ? `<div class="table-wrap"><table class="data"><thead><tr><th>Câu</th><th>Nội dung</th><th class="n">Sai</th><th class="n">Đúng</th></tr></thead><tbody>${hard.map((q) => `<tr><td class="num"><a href="${deckHref(deck, 'browse')}?q=${encodeURIComponent(q.id)}">${esc(q.number)}</a></td><td>${esc(plain(q.question).slice(0, 140))}</td><td class="n t-bad">${P[q.id].w}</td><td class="n">${P[q.id].c || 0}</td></tr>`).join('')}</tbody></table></div>` : '<p class="muted" style="margin-top:6px">Chưa có câu nào làm sai.</p>'}</section>
      <section class="panel pad"><h2>Bộ đề gồm</h2><p style="margin-top:6px">${Object.keys(types).map((t) => `${types[t]} câu ${TYPE_LABEL[t].toLowerCase()}`).join(', ')}.${s.ai ? ` ${s.ai} câu có đáp án do AI giải, nên kiểm tra lại.` : ''}${s.noAns ? ` ${s.noAns} câu chưa có đáp án.` : ''}</p></section>
      <section class="head"><div><h2>Xoá tiến độ</h2><p>Xoá kết quả, thẻ đã thuộc, lịch ôn, đánh dấu và kỷ lục. Câu hỏi giữ nguyên.</p></div><button class="btn quiet del" id="reset">${I('trash')}Xoá tiến độ</button></section>
    </div>`;
    $('#reset').onclick = async () => { if (await ask({ title: 'Xoá toàn bộ tiến độ?', body: `Kết quả ôn tập của “${deck.title}” sẽ mất và không thể khôi phục.`, ok: 'Xoá tiến độ', danger: true })) { store.del(K.prog(deck.id)); store.del(K.meta(deck.id)); paintRail(); runStats(deck); toast('Đã xoá tiến độ'); } };
  }

  // ======================================================================
  // Trang: Thư viện
  // ======================================================================
  const copyPrompt = async (extra) => toast((await copyText(window.buildPrompt(extra || ''))) ? 'Đã copy prompt. Gửi cho AI kèm file đề của bạn.' : 'Trình duyệt chặn copy. Mở “Xem toàn bộ prompt” ở trang Nhập đề để copy thủ công.', 3200);
  /** Gom theo môn học, giữ thứ tự xuất hiện. */
  function bySubject(list, get) {
    const m = new Map();
    list.forEach((x) => { const k = get(x) || 'Môn khác'; if (!m.has(k)) m.set(k, []); m.get(k).push(x); });
    return Array.from(m);
  }
  const groupsHtml = (groups, row) => groups.map(([name, xs]) => `<section class="group"><h3>${esc(name)}<span>${xs.length} bộ đề</span></h3><div class="panel">${xs.map(row).join('')}</div></section>`).join('');

  function viewHome() {
    current.deck = null;
    const decks = getIndex().map((d) => ({ d, deck: loadDeck(d.id) })).filter((x) => x.deck).map((x) => Object.assign(x, { s: deckStats(x.deck), m: getMeta(x.d.id) }));
    const restoreBtn = `<label class="btn sm quiet">${I('upload')}Khôi phục<input type="file" id="restore" accept=".json,application/json" hidden></label>`;
    const total = (k) => decks.reduce((n, x) => n + x.s[k], 0);

    if (!decks.length) {
      const art = 'BDACBDCA'.split('');
      app.innerHTML = `<div class="stack"><section class="start">
          <div class="start-l"><h1>Biến file đề thành bài ôn tập</h1>
            <p>Dùng được với PDF, ảnh chụp, Word của mọi môn. Đề và kết quả chỉ lưu trên trình duyệt này.</p>
            <ol class="steps">
              <li><h3>Copy prompt</h3><p>Prompt hướng dẫn AI đọc đề và trả về đúng định dạng.</p><button class="btn primary" id="copyP">${I('copy')}Copy prompt</button></li>
              <li><h3>Gửi cho AI kèm file đề</h3><p>Dán vào ChatGPT, Claude hoặc Gemini rồi đính kèm file.</p></li>
              <li><h3>Dán kết quả vào đây</h3><p>Web tự tạo flashcard, bài luyện tập, đề thi thử và trò chơi.</p><a class="btn" href="#/import">${I('add')}Nhập đề</a></li>
            </ol></div>
          <div class="art" aria-hidden="true">${art.map((a, i) => `<div>${i + 1}${'ABCD'.split('').map((k) => `<i class="${k === a ? 'on' : ''}">${k}</i>`).join('')}</div>`).join('')}</div>
        </section>
        <section class="head"><div><h2>Chưa có file đề?</h2><p>Xem trước với đề Kinh tế lượng, Tài chính tiền tệ và Tiền tệ ngân hàng có sẵn.</p></div><div class="acts">${restoreBtn}<a class="btn" href="#/samples">Chọn đề mẫu</a></div></section></div>`;
    } else {
      const last = decks.filter((x) => x.m.lastStudied).sort((a, b) => b.m.lastStudied - a.m.lastStudied)[0];
      const act = last && nextAction(last.deck);
      app.innerHTML = `<div class="stack">
        <div class="head"><div><h1>Bộ đề của bạn</h1><p>${decks.length} bộ đề, ${total('total').toLocaleString('vi-VN')} câu${total('due') ? ` · ${total('due')} thẻ đến hạn ôn` : ''}</p></div>
          <div class="acts"><button class="btn" id="copyP">${I('copy')}Copy prompt</button><a class="btn primary" href="#/import">${I('add')}Nhập đề</a></div></div>
        ${last ? `<section class="deep resume"><div><p>Ôn gần nhất ${fmtAgo(last.m.lastStudied)}</p><h2>${esc(last.d.title)}</h2>${segHtml(last.s.done - last.s.wrong, last.s.wrong, last.s.total)}<p class="small">${act.title}</p></div>
          <div class="acts"><a class="btn" href="${deckHref(last.deck)}">Mở bộ đề</a><a class="btn primary" href="${act.href}">${act.label}</a></div></section>` : ''}
        <section>${decks.length > 5 ? `<label class="find" style="margin-bottom:20px">${I('search')}<input type="search" id="kw" placeholder="Tìm theo tên hoặc môn học" aria-label="Tìm bộ đề"></label>` : ''}<div id="decks"></div></section>
        <div class="acts"><span class="muted small" style="margin-right:auto">Dữ liệu chỉ nằm trên trình duyệt này. Nên sao lưu trước khi đổi máy.</span><button class="btn sm quiet" id="backup">${I('download')}Sao lưu</button>${restoreBtn}</div>
      </div>`;
      const row = ({ d, s, m }) => `<div class="line deck-line">
          <div><a class="name" href="#/deck/${d.id}">${esc(d.title)}</a><div class="meta">${s.total} câu · ${m.lastStudied ? 'ôn ' + fmtAgo(m.lastStudied) : 'chưa ôn'}${s.due ? ` · <span class="t-warn">${s.due} thẻ đến hạn</span>` : ''}</div></div>
          <div class="prog">${segHtml(s.done - s.wrong, s.wrong, s.total)}<span class="num"><span>${s.done}/${s.total} đã làm</span>${s.wrong ? `<span class="t-bad">${s.wrong} sai</span>` : ''}</span></div>
          <button class="ib del" data-del="${d.id}" title="Xoá bộ đề" aria-label="Xoá bộ đề ${esc(d.title)}">${I('trash')}</button></div>`;
      const paint = () => {
        const k = $('#kw') ? looseText(plain($('#kw').value)) : '';
        const shown = decks.filter((x) => !k || looseText(plain(x.d.title + ' ' + (x.d.subject || ''))).includes(k));
        $('#decks').innerHTML = shown.length ? groupsHtml(bySubject(shown, (x) => x.d.subject), row) : '<div class="panel empty"><h2>Không tìm thấy bộ đề nào</h2><p>Thử một từ khoá khác.</p></div>';
      };
      paint();
      if ($('#kw')) $('#kw').oninput = paint;
      $('#decks').onclick = async (e) => {
        const b = e.target.closest('[data-del]');
        const x = b && decks.find((y) => y.d.id === b.dataset.del);
        if (x && await confirmDelete(x.deck)) viewHome();
      };
      $('#backup').onclick = () => {
        const all = { format: 'qa-maker-backup', version: 1, exportedAt: new Date().toISOString(), decks: getIndex().map((d) => ({ deck: loadDeck(d.id), progress: getProg(d.id), meta: getMeta(d.id) })).filter((x) => x.deck) };
        download('qa-maker-backup-' + new Date().toISOString().slice(0, 10) + '.json', JSON.stringify(all));
      };
    }
    $('#copyP').onclick = () => copyPrompt('');
    $('#restore').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      try {
        const data = JSON.parse(await f.text());
        if (data.format === 'qa-maker-backup') {
          let n = 0;
          data.decks.forEach((x) => { if (x.deck && x.deck.id && Array.isArray(x.deck.questions)) { saveDeck(x.deck); if (x.progress) setProg(x.deck.id, x.progress); if (x.meta) setMeta(x.deck.id, x.meta); n++; } });
          paintRail(); viewHome(); toast(`Đã khôi phục ${n} bộ đề`);
        } else {
          sessionStorage.setItem('qam:pending', await f.text());
          location.hash = '#/import';
        }
      } catch (err) { toast('File không hợp lệ: ' + err.message, 3500); }
    };
  }
  async function confirmDelete(deck) {
    if (!await ask({ title: 'Xoá bộ đề này?', body: `“${deck.title}” gồm ${deck.questions.length} câu và toàn bộ tiến độ ôn tập sẽ bị xoá, không thể khôi phục.`, ok: 'Xoá bộ đề', danger: true })) return false;
    deleteDeck(deck.id); paintRail(); toast('Đã xoá “' + deck.title + '”');
    return true;
  }

  // ======================================================================
  // Trang: Đề mẫu (đọc từ samples/index.json)
  // ======================================================================
  let samplesCache = null;
  function hashText(t) { let h = 5381; for (let i = 0; i < t.length; i++) h = ((h << 5) + h + t.charCodeAt(i)) | 0; return (h >>> 0).toString(36); }

  /** Tải danh sách đề mẫu: samples/index.json → { samples: ["file.json", { "file": "...", "title": "..." }] } */
  async function loadSamples() {
    if (samplesCache) return samplesCache;
    const res = await fetch('samples/index.json', { cache: 'no-cache' });
    if (!res.ok) throw new Error('Không đọc được samples/index.json (HTTP ' + res.status + ')');
    const man = await res.json();
    const entries = (Array.isArray(man) ? man : man.samples || []).map((e) => (typeof e === 'string' ? { file: e } : e)).filter((e) => e && e.file);
    const list = await Promise.all(entries.map(async (e) => {
      try {
        const r = await fetch('samples/' + e.file, { cache: 'no-cache' });
        if (!r.ok) throw new Error('HTTP ' + r.status);
        const text = await r.text();
        const p = parseImport(text);
        if (!p.deck || !p.deck.questions.length) throw new Error((p.errors || [])[0] || 'không có câu hỏi');
        if (e.title) p.deck.title = e.title;
        if (e.subject) p.deck.subject = e.subject;
        if (e.description) p.deck.description = e.description;
        return { file: e.file, deck: p.deck, hash: hashText(text) };
      } catch (err) { return { file: e.file, error: err.message }; }
    }));
    samplesCache = list;
    return list;
  }

  function addSample(sm) {
    const deck = Object.assign(JSON.parse(JSON.stringify(sm.deck)), { id: uid(), createdAt: Date.now(), sampleFile: sm.file, sampleHash: sm.hash });
    saveDeck(deck);
    return deck;
  }

  async function viewSamples() {
    current.deck = null;
    const myHash = location.hash;
    app.innerHTML = `<div class="stack">
      <div class="head"><div><h1>Đề mẫu</h1><p>Thêm một bộ đề có sẵn vào thư viện để ôn ngay.</p></div></div>
      <label class="find hidden" id="kwBox">${I('search')}<input type="search" id="kw" placeholder="Tìm theo tên hoặc môn học" aria-label="Tìm đề mẫu"></label>
      <div id="sl"><div class="panel empty">Đang tải danh sách đề mẫu…</div></div>
    </div>`;
    let list;
    try { list = await loadSamples(); } catch (e) {
      if (location.hash !== myHash) return;
      $('#sl').innerHTML = `<div class="msg bad">Không tải được đề mẫu: ${esc(e.message)}.<br>Nếu bạn đang mở file <code>index.html</code> trực tiếp (file://), hãy chạy qua web server, ví dụ <code>python3 -m http.server</code>.</div>`;
      return;
    }
    if (location.hash !== myHash) return; // người dùng đã chuyển trang
    if (!list.length) { $('#sl').innerHTML = '<div class="panel empty">Chưa có đề mẫu nào.</div>'; return; }

    function render() {
      const mine = getIndex().map((d) => loadDeck(d.id)).filter((d) => d && d.sampleFile);
      const k = looseText(plain($('#kw').value));
      const shown = list.filter((sm) => !k || looseText(plain([sm.file, sm.deck && sm.deck.title, sm.deck && sm.deck.subject, sm.deck && sm.deck.description].join(' '))).includes(k));
      $('#sl').innerHTML = shown.length ? groupsHtml(bySubject(shown, (sm) => sm.deck && sm.deck.subject), (sm) => {
        const i = list.indexOf(sm);
        if (sm.error) return `<div class="line sample-line"><div><b>${esc(sm.file)}</b><div class="meta t-bad">Lỗi: ${esc(sm.error)}</div></div></div>`;
        const d = sm.deck;
        const types = {};
        d.questions.forEach((q) => (types[q.type] = (types[q.type] || 0) + 1));
        const secs = new Set(d.questions.map((q) => q.section).filter(Boolean)).size;
        const have = mine.find((x) => x.sampleFile === sm.file);
        const outdated = have && have.sampleHash !== sm.hash;
        const names = Object.keys(types);
        const kinds = names.length > 1 ? names.map((t) => `${types[t]} ${TYPE_LABEL[t].toLowerCase()}`).join(', ') : TYPE_LABEL[names[0]].toLowerCase();
        return `<div class="line sample-line" title="${esc(d.description)}"><div><b>${esc(d.title || sm.file)}</b>
            <div class="meta">${d.questions.length} câu · ${kinds}${secs > 1 ? ` · ${secs} phần` : ''}</div></div>
          <div class="acts">${have
            ? `<button class="btn sm quiet" data-add="${i}" title="Thêm một bản riêng với tiến độ mới">Thêm bản nữa</button>${outdated ? `<button class="btn sm" data-upd="${i}" data-id="${have.id}" title="Đề mẫu đã thay đổi. Lấy bản mới, giữ nguyên tiến độ">${I('refresh')}Cập nhật</button>` : ''}<a class="btn sm primary" href="#/deck/${have.id}">Mở</a>`
            : `<button class="btn sm" data-add="${i}">${I('add')}Thêm và ôn</button>`}</div></div>`;
      }) : '<div class="panel empty"><h2>Không tìm thấy đề mẫu nào</h2><p>Thử một từ khoá khác.</p></div>';
      $$('[data-add]').forEach((b) => (b.onclick = () => { const deck = addSample(list[+b.dataset.add]); location.hash = '#/deck/' + deck.id; }));
      $$('[data-upd]').forEach((b) => (b.onclick = async () => {
        const sm = list[+b.dataset.upd];
        const old = loadDeck(b.dataset.id);
        if (!old || !await ask({ title: 'Cập nhật bộ đề?', body: `“${old.title}” sẽ được thay bằng bản mới gồm ${sm.deck.questions.length} câu. Tiến độ của các câu giữ nguyên.`, ok: 'Cập nhật' })) return;
        const fresh = JSON.parse(JSON.stringify(sm.deck));
        Object.assign(old, { title: fresh.title, subject: fresh.subject, description: fresh.description, language: fresh.language, passages: fresh.passages, questions: fresh.questions, sampleHash: sm.hash });
        saveDeck(old);
        toast('Đã cập nhật bộ đề');
        render();
      }));
    }
    $('#kwBox').classList.toggle('hidden', list.length < 5);
    $('#kw').oninput = render;
    render();
  }

  // ======================================================================
  // Trang: Nhập đề
  // ======================================================================
  function viewImport(targetId) {
    current.deck = null;
    const idx = getIndex();
    const pending = sessionStorage.getItem('qam:pending') || '';
    sessionStorage.removeItem('qam:pending');
    app.innerHTML = `<div class="stack">
      <div class="head"><div><h1>Nhập đề</h1><p>Nhờ AI đọc file đề, rồi dán kết quả vào đây.</p></div></div>
      <div class="import">
      <section class="panel pad">
        <div class="step-h"><span>1</span><h2>Gửi prompt cho AI</h2></div>
        <p class="muted">Đính kèm file đề vào ChatGPT, Claude hoặc Gemini rồi dán prompt. Dùng được cho mọi môn, mọi dạng câu, kể cả đề có công thức, bảng và hình.</p>
        <label class="field"><span>Ghi chú thêm cho AI (không bắt buộc)</span>
          <textarea id="extra" placeholder="Ví dụ: Chỉ lấy Đề số 01 và 02. Đáp án là phương án được tô vàng. Bỏ qua phần lý thuyết ở đầu file.">${esc(settings.lastExtra || '')}</textarea></label>
        <button class="btn primary" id="copyP">${I('copy')}Copy prompt</button>
        <p class="muted small">File dài thì AI sẽ chia phần. Gõ “tiếp” để lấy phần sau, rồi gộp vào cùng bộ đề.</p>
        <details class="plain"><summary>Xem toàn bộ prompt</summary><pre class="prompt-pre" id="promptPre"></pre></details>
      </section>
      <section class="panel pad dropzone" id="dz">
        <div class="step-h"><span>2</span><h2>Dán kết quả AI trả về</h2></div>
        <textarea class="code" id="json" aria-label="JSON từ AI" spellcheck="false" placeholder="Dán nguyên câu trả lời của AI, có thể gồm nhiều phần. Hoặc kéo thả file .json vào đây.">${esc(pending)}</textarea>
        <div class="acts"><label class="btn sm">${I('upload')}Chọn file .json<input type="file" id="file" accept=".json,.txt,application/json" hidden></label><button class="btn sm quiet" id="clear">Xoá nội dung</button><span class="muted small num" id="size" style="margin-left:auto"></span></div>
        <div id="result" aria-live="polite"></div>
        <div id="saveBox" class="hidden">
          <div class="fields">
            <label class="field"><span>Lưu vào</span><select id="target"><option value="">Bộ đề mới</option>${idx.map((d) => `<option value="${d.id}">Gộp vào: ${esc(d.title)} (${d.count} câu)</option>`).join('')}</select></label>
            <label class="field" id="titleF"><span>Tên bộ đề</span><input type="text" id="title"></label>
          </div>
          <button class="btn primary lg" id="save" style="margin-top:18px">Lưu và bắt đầu ôn</button>
        </div>
      </section></div>
    </div>`;
    const extra = $('#extra');
    const refreshPrompt = () => { $('#promptPre').textContent = window.buildPrompt(extra.value); };
    refreshPrompt();
    extra.oninput = () => { settings.lastExtra = extra.value; saveSettings(); refreshPrompt(); };
    $('#copyP').onclick = () => copyPrompt(extra.value);

    const ta = $('#json');
    let parsed = null, tmr;
    function check() {
      if (!ta.isConnected) return;
      const v = ta.value;
      $('#size').textContent = v ? (v.length / 1024).toLocaleString('vi-VN', { maximumFractionDigits: 1 }) + ' KB' : '';
      const box = $('#result');
      if (!v.trim()) { box.innerHTML = ''; $('#saveBox').classList.add('hidden'); parsed = null; return; }
      const r = parseImport(v);
      parsed = r.errors && r.errors.length && !(r.deck && r.deck.questions.length) ? null : r;
      let h = '';
      if (r.errors && r.errors.length) h += `<div class="msg bad"><b>Chưa đọc được</b><ul>${r.errors.map((e) => `<li>${esc(e)}</li>`).join('')}</ul></div>`;
      if (parsed) {
        const d = r.deck;
        const types = {};
        d.questions.forEach((q) => (types[q.type] = (types[q.type] || 0) + 1));
        const secs = Array.from(new Set(d.questions.map((q) => q.section).filter(Boolean)));
        const ai = d.questions.filter((q) => q.answerSource === 'ai').length;
        const part = r.parts[r.parts.length - 1];
        h += `<div class="msg ok"><b>Đọc được ${d.questions.length} câu hỏi</b><div>${Object.keys(types).map((t) => `${types[t]} ${TYPE_LABEL[t].toLowerCase()}`).join(', ')}${secs.length ? `. ${secs.length} phần: ${esc(secs.slice(0, 4).join(', '))}${secs.length > 4 ? '…' : ''}` : ''}${ai ? `. ${ai} câu do AI tự giải, nên kiểm tra lại` : ''}</div></div>`;
        if (part && part.done === false) h += `<div class="msg warn">Đây là phần ${esc(part.index || '?')} và AI báo còn tiếp. Hãy lưu phần này, gõ “tiếp” với AI, rồi dán phần sau và chọn “Gộp vào” bộ đề này.</div>`;
        if (r.warnings.length) h += `<details class="msg warn"><summary>${r.warnings.length} điểm cần lưu ý</summary><ul>${r.warnings.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>`;
        // gợi ý gộp nếu trùng tên
        const sel = $('#target');
        const same = idx.find((x) => x.title === d.title);
        if (!sel.dataset.touched) sel.value = targetId && idx.some((x) => x.id === targetId) ? targetId : same && part && part.index > 1 ? same.id : '';
        if (!$('#title').dataset.touched) $('#title').value = d.title || 'Bộ đề ' + new Date().toLocaleDateString('vi-VN');
        $('#titleF').classList.toggle('hidden', !!sel.value);
        $('#saveBox').classList.remove('hidden');
      } else $('#saveBox').classList.add('hidden');
      box.innerHTML = h;
    }
    ta.oninput = () => { clearTimeout(tmr); tmr = setTimeout(check, 250); };
    $('#clear').onclick = () => { ta.value = ''; check(); ta.focus(); };
    $('#target').onchange = (e) => { e.target.dataset.touched = 1; $('#titleF').classList.toggle('hidden', !!e.target.value); };
    $('#title').oninput = (e) => (e.target.dataset.touched = 1);
    const loadFile = async (f) => { if (f) { ta.value = await f.text(); check(); } };
    $('#file').onchange = (e) => loadFile(e.target.files[0]);
    const dz = $('#dz');
    dz.addEventListener('dragover', (e) => { e.preventDefault(); dz.classList.add('drag'); });
    dz.addEventListener('dragleave', () => dz.classList.remove('drag'));
    dz.addEventListener('drop', (e) => { e.preventDefault(); dz.classList.remove('drag'); loadFile(e.dataTransfer.files[0]); });
    $('#save').onclick = () => {
      if (!parsed) return;
      const tid = $('#target').value;
      let deck;
      if (tid) {
        deck = loadDeck(tid);
        if (!deck) { toast('Không tìm thấy bộ đề đích'); return; }
        const before = deck.questions.length;
        const renamed = mergeInto(deck, parsed.deck);
        if (!deck.description && parsed.deck.description) deck.description = parsed.deck.description;
        saveDeck(deck);
        toast(`Đã gộp thêm ${deck.questions.length - before} câu${renamed ? ' (' + renamed + ' câu được đổi id do trùng)' : ''}`, 3000);
      } else {
        deck = Object.assign(parsed.deck, { id: uid(), createdAt: Date.now() });
        deck.title = $('#title').value.trim() || deck.title || 'Bộ đề không tên';
        saveDeck(deck);
        toast(`Đã lưu ${deck.questions.length} câu`);
      }
      location.hash = '#/deck/' + deck.id;
    };
    if (pending) check();
  }

  // ======================================================================
  // Trang: Bộ đề
  // ======================================================================
  /** Việc nên làm tiếp với bộ đề, tính trong phạm vi đang chọn. */
  function nextAction(deck) {
    const scope = Object.assign(getScope(deck.id), { order: 'seq', limit: '' });
    const P = getProg(deck.id);
    const n = (st) => filterQs(deck, Object.assign({}, scope, { status: st })).length;
    const saved = store.get(K.exam(deck.id), null);
    if (saved && !saved.submitted) return { title: 'Bài thi thử đang làm dở', sub: 'Câu trả lời đã được lưu lại.', label: 'Làm tiếp', href: deckHref(deck, 'exam') };
    const due = filterQs(deck, scope).filter((q) => P[q.id] && P[q.id].srs && P[q.id].srs.due <= Date.now()).length;
    if (due) return { title: `${due} thẻ đến hạn ôn`, sub: 'Ôn lúc sắp quên giúp nhớ lâu hơn.', label: 'Ôn ngay', href: deckHref(deck, 'srs') };
    const wrong = n('wrong'), fresh = n('new'), all = n('');
    if (wrong >= 5 || (wrong && !fresh)) return { title: `${wrong} câu đang làm sai`, sub: 'Làm lại đến khi đúng hết.', label: 'Ôn câu sai', href: deckHref(deck, 'wrong') };
    if (fresh) return { title: fresh === all ? 'Chưa làm câu nào' : `Còn ${fresh} câu chưa làm`, sub: 'Làm từng câu, có chấm và giải thích ngay.', label: fresh === all ? 'Bắt đầu luyện tập' : 'Làm tiếp', href: deckHref(deck, 'practice') + '?st=new' };
    return { title: 'Đã làm hết và đang đúng cả', sub: 'Thử sức với một bài thi có tính giờ.', label: 'Thi thử', href: deckHref(deck, 'exam') };
  }

  function viewDeck(deck) {
    const s = deckStats(deck);
    const P0 = getProg(deck.id);
    const scope = getScope(deck.id);
    const sections = Array.from(new Set(deck.questions.map((q) => q.section)));
    const types = Array.from(new Set(deck.questions.map((q) => q.type)));
    const nSec = sections.filter(Boolean).length;
    const row = (cls, label, n) => `<div>${cls == null ? '' : `<i class="key ${cls}"></i>`}${label}<b>${n}</b></div>`;
    app.innerHTML = `${crumb('#/', 'Bộ đề')}<div class="stack">
      <div class="head"><div><h1>${esc(deck.title)}</h1><p>${[deck.subject && esc(deck.subject), s.total + ' câu', nSec > 1 && nSec + ' phần', s.ai && `${s.ai} câu do AI giải`].filter(Boolean).join(' · ')}</p>${deck.description ? `<div class="more ${deck.description.length > 180 ? 'cut' : ''}" id="desc"><p>${esc(deck.description)}</p>${deck.description.length > 180 ? '<button aria-expanded="false">Xem thêm</button>' : ''}</div>` : ''}</div></div>
      <div class="deck">
        <div>
          <section class="deep next" id="next"></section>
          <details class="panel fold" id="scopeP" ${settings.scopeOpen ? 'open' : ''}>
            <summary>${I('filter')}<b>Phạm vi ôn tập</b><span class="sum" id="scopeSum"></span>${I('down')}</summary>
            <div class="fold-b"><div class="fields">
              ${sections.length > 1 ? `<label class="field"><span>Phần</span><select data-k="section"><option value="">Tất cả</option>${sections.map((x) => `<option value="${esc(x)}">${esc(x || '(không tên)')}</option>`).join('')}</select></label>` : ''}
              ${types.length > 1 ? `<label class="field"><span>Loại câu</span><select data-k="type"><option value="">Tất cả</option>${types.map((t) => `<option value="${t}">${TYPE_LABEL[t]}</option>`).join('')}</select></label>` : ''}
              <label class="field"><span>Trạng thái</span><select data-k="status">${Object.keys(STATUS_LABEL).map((k) => `<option value="${k}">${STATUS_LABEL[k]}</option>`).join('')}</select></label>
              <label class="field"><span>Thứ tự</span><select data-k="order"><option value="seq">Theo đề</option><option value="random">Ngẫu nhiên</option></select></label>
              <label class="field"><span>Số câu tối đa</span><input type="number" min="0" data-k="limit" placeholder="Tất cả"></label>
            </div>
            <label class="check"><input type="checkbox" data-k="shuffleOpts"> Xáo trộn phương án, trừ câu có “các phương án còn lại”</label></div>
          </details>
          <section class="modes" id="modes"></section>
        </div>
        <aside>
          <section class="panel pad"><h2>Phiếu làm bài</h2><div class="dots" aria-hidden="true">${deck.questions.map((q) => `<i class="${qState(P0[q.id])}" title="Câu ${esc(q.number)}"></i>`).join('')}</div>
            <div class="tallies">${row('ok', 'Đang đúng', s.done - s.wrong)}${row('bad', 'Đang sai', s.wrong)}${row('', 'Chưa làm', s.total - s.done)}</div></section>
          <section class="panel manage" aria-label="Quản lý bộ đề">
            <a class="btn sm quiet" href="#/import?deck=${deck.id}">${I('add')}Thêm câu hỏi</a>
            <button class="btn sm quiet" id="ren">${I('edit')}Đổi tên</button>
            <button class="btn sm quiet" id="exp">${I('download')}Tải file JSON</button>
            <button class="btn sm quiet" id="copyJ">${I('copy')}Copy JSON</button>
            <button class="btn sm quiet del" id="del">${I('trash')}Xoá bộ đề</button>
          </section>
        </aside>
      </div></div>`;

    $$('[data-k]').forEach((el) => {
      const k = el.dataset.k;
      if (el.type === 'checkbox') el.checked = !!scope[k]; else el.value = scope[k] == null ? '' : scope[k];
      el.onchange = el.oninput = () => {
        scope[k] = el.type === 'checkbox' ? el.checked : el.value;
        settings.scopes[deck.id] = scope; saveSettings();
        paintModes();
      };
    });
    if ($('#desc button')) $('#desc button').onclick = (e) => { const cut = $('#desc').classList.toggle('cut'); e.target.textContent = cut ? 'Xem thêm' : 'Thu gọn'; e.target.setAttribute('aria-expanded', !cut); };
    $('#scopeP').ontoggle = (e) => { settings.scopeOpen = e.target.open; saveSettings(); };

    function paintModes() {
      const act = nextAction(deck);
      $('#next').innerHTML = `<div><h2>${act.title}</h2><p>${act.sub}</p></div><a class="btn primary lg" href="${act.href}">${act.label}</a>`;
      const base = filterQs(deck, Object.assign({}, scope, { order: 'seq' }));
      const parts = [base.length + ' câu'];
      if (scope.section) parts.push(scope.section);
      if (scope.type) parts.push(TYPE_LABEL[scope.type]);
      if (scope.status) parts.push(STATUS_LABEL[scope.status]);
      if (scope.order === 'random') parts.push('Ngẫu nhiên');
      if (scope.shuffleOpts) parts.push('Xáo phương án');
      $('#scopeSum').textContent = parts.join(' · ');
      const P = getProg(deck.id);
      const count = (key, m) => {
        if (m.noScope) return ['', true];
        if (key === 'srs') {
          const due = base.filter((q) => P[q.id] && P[q.id].srs && P[q.id].srs.due <= Date.now()).length, fresh = base.filter((q) => !(P[q.id] && P[q.id].srs)).length;
          return [due ? `${due} đến hạn` : `${fresh} mới`, base.length > 0];
        }
        const n = key === 'wrong' ? filterQs(deck, Object.assign({}, scope, { status: 'wrong', order: 'seq' })).length : base.filter(m.eligible || (() => true)).length;
        return [n + ' câu', n > 0];
      };
      $('#modes').innerHTML = Object.keys(GROUPS).map((g) => `<div><h3>${GROUPS[g]}</h3><div class="panel">${Object.keys(MODES).filter((k) => MODES[k].group === g).map((key) => {
        const m = MODES[key], [cnt, on] = count(key, m);
        return `<a class="mode ${on ? '' : 'off'}" ${on ? `href="${deckHref(deck, key)}"` : 'aria-disabled="true"'}>${I(key)}<b>${m.name}</b><span class="cnt">${cnt}</span><span class="d">${m.desc}</span></a>`;
      }).join('')}</div></div>`).join('');
    }
    paintModes();

    const exportJson = () => JSON.stringify({ format: 'qa-maker', version: 1, title: deck.title, subject: deck.subject, description: deck.description, language: deck.language, passages: Object.values(deck.passages || {}), questions: deck.questions }, null, 2);
    $('#exp').onclick = () => download(deck.title.replace(/[\\/:*?"<>|]+/g, '_').slice(0, 80) + '.json', exportJson());
    $('#copyJ').onclick = async () => toast((await copyText(exportJson())) ? 'Đã copy JSON của bộ đề' : 'Trình duyệt chặn copy');
    $('#ren').onclick = async () => { const t = await ask({ title: 'Đổi tên bộ đề', input: deck.title, ok: 'Lưu' }); if (t && t.trim()) { deck.title = t.trim(); saveDeck(deck); paintRail(); viewDeck(deck); } };
    $('#del').onclick = async () => { if (await confirmDelete(deck)) location.hash = '#/'; };
  }

  // ======================================================================
  // Khung trang & điều hướng
  // ======================================================================
  const NAV = [['', '#/', 'library', 'Bộ đề'], ['import', '#/import', 'add', 'Nhập đề'], ['samples', '#/samples', 'samples', 'Đề mẫu']];
  function paintRail() {
    const parts = location.hash.replace(/^#\/?/, '').split('?')[0].split('/');
    const at = parts[0] === 'deck' ? '' : parts[0];
    $('#nav-main').innerHTML = NAV.map(([k, href, ic, name]) => `<a href="${href}" ${k === at ? 'aria-current="page"' : ''}>${I(ic)}${name}</a>`).join('');
    const recent = getIndex().map((d) => ({ d, t: getMeta(d.id).lastStudied || 0 })).filter((x) => x.t).sort((a, b) => b.t - a.t).slice(0, 5);
    $('#recent').innerHTML = recent.length ? `<p>Ôn gần đây</p>${recent.map(({ d }) => `<a href="#/deck/${d.id}" title="${esc(d.title)}">${esc(d.title)}</a>`).join('')}` : '';
  }

  function route() {
    runCleanups();
    closeDialog();
    $('#toast').classList.remove('show');
    const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
    const parts = (path || '').split('/').filter(Boolean).map(decodeURIComponent);
    const query = new URLSearchParams(qs || '');
    const mode = parts[0] === 'deck' && MODES[parts[2]];
    document.title = 'QA Maker – Luyện đề';
    document.body.classList.toggle('focus', !!(mode && !mode.noScope && loadDeck(parts[1])));
    paintRail();
    window.scrollTo(0, 0);
    if (!parts.length) return viewHome();
    if (parts[0] === 'import') return viewImport(query.get('deck'));
    if (parts[0] === 'samples') return viewSamples();
    if (parts[0] === 'deck') {
      const deck = loadDeck(parts[1]);
      if (!deck) { app.innerHTML = '<div class="panel empty"><h2>Không tìm thấy bộ đề này</h2><p>Có thể bộ đề đã bị xoá, hoặc nằm ở trình duyệt khác.</p><a class="btn primary" href="#/">Về thư viện</a></div>'; return; }
      deck.passages = deck.passages || {};
      current.deck = deck;
      if (mode) { document.title = mode.name + ' · ' + deck.title; return mode.run(deck, query); }
      document.title = deck.title + ' – QA Maker';
      return viewDeck(deck);
    }
    location.hash = '#/';
  }

  const THEMES = [['auto', 'Theo hệ thống'], ['light', 'Sáng'], ['dark', 'Tối']];
  const sysDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() {
    const t = settings.theme === 'light' || settings.theme === 'dark' ? settings.theme : sysDark && sysDark.matches ? 'dark' : 'light';
    document.documentElement.dataset.theme = t;
    $('#theme').innerHTML = THEMES.map(([k, name]) => `<button data-t="${k}" aria-pressed="${k === (settings.theme || 'auto')}" title="${name}" aria-label="${name}">${I(k === 'light' ? 'sun' : k === 'dark' ? 'moon' : 'auto')}</button>`).join('');
  }
  $('#theme').onclick = (e) => { const b = e.target.closest('[data-t]'); if (b) { settings.theme = b.dataset.t; saveSettings(); applyTheme(); const n = $(`#theme [data-t="${b.dataset.t}"]`); if (n) n.focus(); } };
  if (sysDark && sysDark.addEventListener) sysDark.addEventListener('change', applyTheme);
  $('.skip').onclick = (e) => { e.preventDefault(); app.focus(); };

  applyTheme();
  window.addEventListener('hashchange', () => { app.focus({ preventScroll: true }); route(); });
  route();

  // Cho phép kiểm thử từ console
  window.QAM = { parseImport, normalizeQuestion, grade, matchText, rich, repairJson, similarity };
})();
