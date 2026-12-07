/* =====================================================================
   CG MBASE 발주시스템 (거래처) 공통 스크립트 core.js
   - Supabase 연결, 로그인·권한 확인, 상단 메뉴·Footer, 자동 로그아웃
   - 화면 출력 시 모든 값을 이스케이프(XSS 방지)하는 html`` 도우미
   - 입력 검증, 날짜·숫자 표시, 주소 검색, Edge Function 호출
   각 화면 스크립트(assets/js/pages/*.js)는 PO.page(...) 로 시작한다.
   ===================================================================== */
(function () {
  'use strict';

  var C = window.PO_CONFIG || {};
  if (!C.SUPABASE_URL || /YOUR|example/i.test(C.SUPABASE_URL) || !window.supabase) {
    document.addEventListener('DOMContentLoaded', function () {
      document.body.classList.remove('guarding');
      document.body.textContent = 'assets/js/config.js 에 Supabase 주소와 anon 키를 입력해 주세요. (config.example.js 를 복사해 만듭니다)';
    });
    throw new Error('PO_CONFIG missing');
  }

  var sb = window.supabase.createClient(C.SUPABASE_URL, C.SUPABASE_ANON_KEY, {
    // 거래처·관리자 사이트가 같은 주소(예: 아이디.github.io)에 있어도 로그인이 섞이지 않도록 저장 이름을 나눔
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'po-partner-auth' },
  });
  var IDLE_MINUTES = C.IDLE_MINUTES || 30;
  var ACTIVE_KEY = 'po-partner-last-active';

  /* ------------------------------------------------------------------
     HTML 출력 (모든 값은 자동 이스케이프, raw() 로 감싼 값만 그대로 출력)
     ------------------------------------------------------------------ */
  var ESC_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;', '`': '&#96;' };
  function esc(v) { return String(v == null ? '' : v).replace(/[&<>"'`]/g, function (c) { return ESC_MAP[c]; }); }
  function Raw(s) { this.s = s; }
  Raw.prototype.toString = function () { return this.s; };
  function raw(s) { return new Raw(s); }
  function out(v) {
    if (v instanceof Raw) return v.s;
    if (Array.isArray(v)) return v.map(out).join('');
    if (v === false || v === null || v === undefined) return '';
    return esc(v);
  }
  function html(strings) {
    var s = strings[0];
    for (var i = 1; i < arguments.length; i++) s += out(arguments[i]) + strings[i];
    return raw(s);
  }
  function setHtml(el, content) { el.innerHTML = out(content); }

  /* ------------------------------------------------------------------
     DOM 도우미
     ------------------------------------------------------------------ */
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function on(root, type, selector, handler) {
    root.addEventListener(type, function (e) {
      var t = e.target.closest(selector);
      if (t && root.contains(t)) handler(e, t);
    });
  }
  function formValues(form) {
    var o = {};
    new FormData(form).forEach(function (v, k) {
      if (typeof v !== 'string') return;
      if (k in o) { o[k] = [].concat(o[k], v.trim()); } else { o[k] = v.trim(); }
    });
    return o;
  }
  function showMsg(el, type, text) {
    if (!el) return;
    if (!text) { el.hidden = true; el.textContent = ''; return; }
    el.className = 'msg ' + (type === 'ok' ? 'msg-ok' : type === 'info' ? 'msg-info' : 'msg-error');
    el.setAttribute('role', type === 'error' ? 'alert' : 'status');
    el.textContent = text;
    el.hidden = false;
  }
  var toastTimer;
  function toast(text) {
    var t = $('#po-toast');
    if (!t) { t = document.createElement('div'); t.id = 'po-toast'; t.className = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = text; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 3000);
  }
  /** 버튼을 처리 중 상태로 바꾸고 작업이 끝나면 되돌림 */
  async function busy(btn, text, fn) {
    var prev = btn ? btn.textContent : '';
    if (btn) { btn.disabled = true; btn.textContent = text || '처리 중…'; }
    try { return await fn(); } finally { if (btn) { btn.disabled = false; btn.textContent = prev; } }
  }

  /* ------------------------------------------------------------------
     표시 형식
     ------------------------------------------------------------------ */
  var dtf = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false });
  var df = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
  var nf = new Intl.NumberFormat('ko-KR');
  var fmt = {
    date: function (v) { return v ? df.format(new Date(v)) : '-'; },
    dateTime: function (v) { return v ? dtf.format(new Date(v)) : '-'; },
    num: function (n) { return nf.format(Number(n) || 0); },
    bizNo: function (v) { v = String(v || ''); return v.length === 10 ? v.slice(0, 3) + '-' + v.slice(3, 5) + '-' + v.slice(5) : v; },
    today: function () { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date()); },
    addDays: function (ymd, n) { var d = new Date(ymd + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); },
    isYmd: function (v) { return typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(Date.parse(v)); },
  };

  /* ------------------------------------------------------------------
     입력 검증 (DB 에서도 같은 규칙을 다시 확인함)
     ------------------------------------------------------------------ */
  var UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  var valid = {
    uuid: function (v) { return typeof v === 'string' && UUID_RE.test(v); },
    email: function (v) { return /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v) && v.length <= 254; },
    phone: function (v) { return /^[0-9-]{9,15}$/.test(v); },
    zip: function (v) { return /^\d{5}$/.test(v); },
    bizNo: function (v) {
      v = String(v || '').replace(/\D/g, '');
      if (!/^\d{10}$/.test(v)) return false;
      var w = [1, 3, 7, 1, 3, 7, 1, 3, 5], sum = 0;
      for (var i = 0; i < 9; i++) sum += Number(v[i]) * w[i];
      sum += Math.floor((Number(v[8]) * 5) / 10);
      return (10 - (sum % 10)) % 10 === Number(v[9]);
    },
    /** 비밀번호 정책: 10~72자, 영문·숫자·특수문자 포함. 문제가 없으면 '' */
    password: function (v) {
      if (!v || v.length < 10) return '비밀번호는 10자 이상이어야 합니다.';
      if (v.length > 72) return '비밀번호는 72자 이하여야 합니다.';
      if (!/[A-Za-z]/.test(v) || !/[0-9]/.test(v) || !/[^A-Za-z0-9]/.test(v)) return '비밀번호에 영문·숫자·특수문자를 모두 포함해 주세요.';
      return '';
    },
  };

  /* ------------------------------------------------------------------
     오류 메시지 (DB 함수 오류 코드 → 한국어). 내부 오류 내용은 화면에 보이지 않음
     ------------------------------------------------------------------ */
  var ERR = {
    NOT_ALLOWED: '이 작업을 할 권한이 없습니다. 다시 로그인해 주세요.',
    NOT_FOUND: '대상을 찾을 수 없습니다.',
    INVALID_COUNTRY: '납품 국가를 목록에서 선택해 주세요.',
    INVALID_SHIPPING_METHOD: '출고 방법을 목록에서 선택해 주세요.',
    INVALID_WAREHOUSE: '출하창고를 목록에서 선택해 주세요.',
    INVALID_BRAND: '브랜드를 목록에서 선택해 주세요.',
    INVALID_SHIP_TO: '배송지 정보를 확인해 주세요. 받는 사람, 연락처, 우편번호, 주소가 필요합니다.',
    INVALID_ITEMS: '품목은 1개 이상 50개 이하로 담아 주세요.',
    INVALID_QTY: '수량은 1 이상 1,000,000 이하의 숫자로 입력해 주세요.',
    INVALID_ITEM_NAME: '직접 입력 품목의 이름을 100자 이내로 입력해 주세요.',
    PRODUCT_NOT_ORDERABLE: '현재 발주할 수 없는 품목이 있습니다',
    SAMPLE_NOT_ALLOWED: '샘플 주문이 불가능한 품목입니다',
    SAMPLE_QTY_EXCEEDED: '샘플 최대 수량을 넘었습니다',
    MOQ_NOT_MET: '최소 주문 수량(MOQ)보다 적습니다',
    ORDER_UNIT_MISMATCH: '주문 단위의 배수로 입력해 주세요',
    DAILY_LIMIT_EXCEEDED: '오늘 접수 가능한 발주 건수(99건)를 넘었습니다. 담당자에게 문의해 주세요.',
    TEXT_TOO_LONG: '요청사항은 1,000자, 사유는 500자 이내로 입력해 주세요.',
    ORDER_CANCELLED: '이미 취소된 발주는 수정할 수 없습니다.',
    NO_CHANGES: '변경된 내용이 없습니다.',
    REASON_REQUIRED: '취소 사유를 입력해 주세요.',
    INVALID_RANGE: '조회 기간을 1년 이내로 지정해 주세요.',
    INVALID_INPUT: '입력값을 확인해 주세요.',
    RATE_LIMITED: '요청이 많아 잠시 후 다시 시도해 주세요.',
    FORBIDDEN: '권한 설정은 최고 관리자만 변경할 수 있습니다.',
    CANNOT_CHANGE_OWN_ROLE: '본인 계정의 역할과 활성 상태는 변경할 수 없습니다.',
  };
  function errMsg(error, fallback) {
    if (!error) return fallback || '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.';
    var code = String(error.message || '').trim();
    if (ERR[code]) return error.details ? ERR[code] + ': ' + error.details : ERR[code];
    if (error.code === '23505') return '이미 등록된 값입니다. (중복)';
    if (/JWT|session|token/i.test(code)) return '로그인이 만료되었습니다. 다시 로그인해 주세요.';
    return fallback || '요청을 처리하지 못했습니다. 입력값을 확인한 뒤 다시 시도해 주세요.';
  }
  function likePattern(q) { return '%' + String(q).replace(/[\\%_]/g, function (m) { return '\\' + m; }) + '%'; }


  /* ------------------------------------------------------------------
     Edge Function 호출 (메일, 엑셀, 계정 처리)
     ------------------------------------------------------------------ */
  async function apiFetch(action, body) {
    var s = await sb.auth.getSession();
    var token = s.data.session && s.data.session.access_token;
    if (!token) throw new Error('로그인이 만료되었습니다. 다시 로그인해 주세요.');
    var res = await fetch(C.SUPABASE_URL + '/functions/v1/' + (C.FUNCTION_NAME || 'po-api'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token, apikey: C.SUPABASE_ANON_KEY },
      body: JSON.stringify(Object.assign({ action: action }, body || {})),
    });
    if (!res.ok) {
      var j = await res.json().catch(function () { return {}; });
      throw new Error(j.error || '요청을 처리하지 못했습니다. (' + res.status + ')');
    }
    return res;
  }
  async function api(action, body) { return (await apiFetch(action, body)).json(); }
  async function apiDownload(action, body, fallbackName) {
    var res = await apiFetch(action, body);
    var cd = res.headers.get('Content-Disposition') || '';
    var m = cd.match(/filename\*=UTF-8''([^;]+)/);
    download(await res.blob(), m ? decodeURIComponent(m[1]) : fallbackName);
  }
  function download(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
  }
  /** CSV 셀: 수식 실행(=,+,-,@) 방지 + 따옴표 처리 */
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function downloadCsv(rows, name) {
    var text = '﻿' + rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    download(new Blob([text], { type: 'text/csv;charset=utf-8' }), name);
  }

  /* ------------------------------------------------------------------
     주소 검색 (Daum 우편번호 서비스)
     ------------------------------------------------------------------ */
  var postcodeLoading;
  function loadPostcode() {
    if (window.daum && window.daum.Postcode) return Promise.resolve();
    if (postcodeLoading) return postcodeLoading;
    postcodeLoading = new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'https://t1.daumcdn.net/mapjsapi/bundle/postcode/prod/postcode.v2.js';
      s.async = true;
      s.onload = function () { resolve(); };
      s.onerror = function () { postcodeLoading = null; reject(new Error('주소 검색을 불러오지 못했습니다.')); };
      document.head.appendChild(s);
    });
    return postcodeLoading;
  }
  /** container 안에 우편번호·주소·상세주소 입력칸을 만든다. 입력 이름 앞에 prefix 를 붙임 */
  function addressFields(container, opts) {
    opts = opts || {};
    var p = opts.prefix || '', d = opts.defaults || {}, req = opts.required !== false;
    setHtml(container, html`
      <div class="stack-sm">
        <div class="row">
          <input class="input input-sm num" name="${p}zipcode" value="${d.zipcode || ''}" readonly ${raw(req ? 'required' : '')} placeholder="우편번호" aria-label="우편번호">
          <button type="button" class="btn btn-secondary" data-addr-search>주소 검색</button>
        </div>
        <input class="input" name="${p}address" value="${d.address || ''}" readonly ${raw(req ? 'required' : '')} placeholder="주소 검색으로 입력" aria-label="주소">
        <input class="input" name="${p}address_detail" value="${d.address_detail || ''}" maxlength="200" placeholder="상세 주소 (동·호수 등)" aria-label="상세 주소">
        <p class="xs danger-text" data-addr-error hidden></p>
      </div>`);
    $('[data-addr-search]', container).addEventListener('click', async function () {
      var errEl = $('[data-addr-error]', container);
      errEl.hidden = true;
      try {
        await loadPostcode();
        new window.daum.Postcode({
          oncomplete: function (r) {
            container.querySelector('[name="' + p + 'zipcode"]').value = r.zonecode;
            container.querySelector('[name="' + p + 'address"]').value = r.roadAddress || r.jibunAddress;
            if (opts.onChange) opts.onChange();
          },
        }).open();
      } catch (e) { errEl.textContent = e.message; errEl.hidden = false; }
    });
  }


  /* ------------------------------------------------------------------
     로그인·권한 공통
     ------------------------------------------------------------------ */
  var PERM_LABELS = { dashboard: '대시보드', orders: '발주내역 관리', partners: '거래처 관리', products: '제품 관리', mail: '발주서·메일 관리', logs: '로그관리', settings: '시스템 설정' };
  var HALT = new Promise(function () {});   // 다른 화면으로 이동할 때까지 멈춤

  function q(name) { return new URLSearchParams(location.search).get(name); }
  function currentFile() { return (location.pathname.split('/').pop() || 'index.html') + location.search; }

  async function getProfile() {
    var res = await sb.auth.getUser();   // Supabase Auth 서버에서 토큰을 검증
    var user = res.data && res.data.user;
    if (!user) return null;
    var p = await sb.from('profiles').select('id, role, name, email, permissions, partner_id, is_active').eq('id', user.id).single();
    // 로그인은 됐는데 회원정보를 못 읽으면(DB 권한 문제 등) 로그인 화면과 무한 반복하지 않도록 멈추고 알림
    if (p.error) { console.error('profiles', p.error); throw new Error('회원정보를 불러오지 못했습니다 (' + (p.error.code || '') + ')'); }
    return p.data || null;
  }
  function goLogin(reason) {
    var qs = '?next=' + encodeURIComponent(currentFile());
    if (reason) qs += '&error=' + reason;
    location.replace('index.html' + qs);
    return HALT;
  }
  async function forceLogout(reason) {
    try { await sb.auth.signOut(); } catch (e) { /* 무시 */ }
    try { localStorage.removeItem(ACTIVE_KEY); } catch (e) { /* 무시 */ }
    location.replace('index.html' + (reason ? '?error=' + reason : ''));
    return HALT;
  }
  function hasPerm(p, perm) {
    return !!p && p.is_active && (p.role === 'super_admin' || (p.role === 'admin' && (p.permissions || []).indexOf(perm) >= 0));
  }
  async function logout() {
    try { await sb.rpc('log_access', { p_event: 'logout' }); } catch (e) { /* 무시 */ }
    return forceLogout();
  }
  /** 로그인 후 이동 경로: 이 사이트 안의 HTML 파일만 허용 (외부 사이트로 보내는 공격 방지) */
  function safeNext(v, fallback) {
    if (!v || typeof v !== 'string') return fallback;
    if (!/^[a-z0-9-]+\.html(\?[A-Za-z0-9=&_%.\-]*)?$/.test(v) || v.indexOf('index.html') === 0) return fallback;
    return v;
  }

  /** 30분 동안 활동이 없으면 자동 로그아웃 (탭을 닫았다 다시 열어도 이어서 계산) */
  var idleStarted = false;
  function startIdleWatch() {
    if (idleStarted) return;
    idleStarted = true;
    var KEY = ACTIVE_KEY, limit = IDLE_MINUTES * 60000, last = 0;
    function read() { try { return Number(localStorage.getItem(KEY)) || Date.now(); } catch (e) { return Date.now(); } }
    function touch() {
      var now = Date.now();
      if (now - last < 15000) return;
      last = now;
      try { localStorage.setItem(KEY, String(now)); } catch (e) { /* 무시 */ }
    }
    if (Date.now() - read() > limit) { forceLogout('idle'); return; }
    touch();
    ['click', 'keydown', 'scroll', 'touchstart'].forEach(function (t) { window.addEventListener(t, touch, { passive: true }); });
    setInterval(function () { if (Date.now() - read() > limit) forceLogout('idle'); }, 30000);
  }
  function markActive() { try { localStorage.setItem(ACTIVE_KEY, String(Date.now())); } catch (e) { /* 무시 */ } }

  /** 비밀번호 재설정·초대 메일 링크가 로그인 화면으로 왔을 때 설정 화면으로 넘김 */
  function forwardTokenLink() {
    if (q('token_hash') && q('type')) { location.replace('reset-password.html' + location.search); return true; }
    return false;
  }

  /* ------------------------------------------------------------------
     목록 페이지 번호 (현재 주소의 검색 조건을 유지한 링크)
     ------------------------------------------------------------------ */
  function pageFrom(v) { var n = Number(v); return Number.isInteger(n) && n > 0 && n < 10000 ? n : 1; }
  function pager(total, page, size) {
    var last = Math.max(1, Math.ceil(total / size));
    if (last <= 1) return '';
    function href(n) { var p = new URLSearchParams(location.search); p.set('page', String(n)); return '?' + p.toString(); }
    var start = Math.max(1, Math.min(page - 2, last - 4)), items = [];
    if (page > 1) items.push(html`<a href="${href(page - 1)}">이전</a>`);
    for (var i = start; i <= Math.min(last, start + 4); i++) {
      items.push(i === page ? html`<a aria-current="page" class="num">${i}</a>` : html`<a href="${href(i)}" class="num">${i}</a>`);
    }
    if (page < last) items.push(html`<a href="${href(page + 1)}">다음</a>`);
    return html`<nav class="pager" aria-label="페이지">${items}</nav>`;
  }

  function brand(caption) {
    return html`<span class="brand"><span class="brand-bar" aria-hidden="true"></span><span class="brand-name">CG MBASE</span><span class="brand-cap">${caption}</span></span>`;
  }
  function head(title, desc, actions) {
    return html`<div class="page-head"><div><h1>${title}</h1>${desc ? html`<p>${desc}</p>` : ''}</div>${actions ? html`<div class="row">${actions}</div>` : ''}</div>`;
  }
  function opt(value, label, current) { return html`<option value="${value}" ${raw(String(value) === String(current) ? 'selected' : '')}>${label}</option>`; }

  /** 화면 시작: 권한 확인이 끝날 때까지 본문을 숨겼다가(body.guarding) 화면 함수를 실행 */
  function start(fn) {
    document.addEventListener('DOMContentLoaded', function () {
      Promise.resolve().then(fn).catch(function (e) {
        console.error(e);
        document.body.classList.remove('guarding');
        toast((e && e.message && e.message.indexOf('회원정보') === 0) ? e.message + ' 관리자에게 문의해 주세요.' : '화면을 불러오지 못했습니다. 새로고침해 주세요.');
      });
    });
  }
  function reveal() { document.body.classList.remove('guarding'); }

  /* ------------------------------------------------------------------
     거래처 화면: 승인·활성 거래처만 (관리자 계정은 관리자 사이트 이용)
     ------------------------------------------------------------------ */
  async function requirePartner() {
    var p = await getProfile();
    if (!p) return goLogin();
    if (p.role !== 'partner') return forceLogout('admin');
    if (!p.is_active || !p.partner_id) return forceLogout('inactive');
    var r = await sb.from('partners').select('*').eq('id', p.partner_id).single();
    var pt = r.data;
    if (!pt || pt.status !== 'approved' || !pt.is_active || pt.withdrawn_at) return forceLogout('inactive');
    startIdleWatch();
    return { profile: p, partner: pt };
  }

  var MENU = [['order.html', '발주서 작성', 'order'], ['orders.html', '발주내역', 'orders'], ['mypage.html', '마이페이지', 'mypage']];

  /** FN-CM-01 GNB + FN-CM-03 Footer */
  function renderShell(ctx, active) {
    setHtml($('#top'), html`
      <div class="topbar-in">
        <a href="order.html">${brand('발주시스템')}</a>
        <nav class="gnb" aria-label="주 메뉴">${MENU.map(function (m) {
          return html`<a href="${m[0]}" ${raw(m[2] === active ? 'aria-current="page"' : '')}>${m[1]}</a>`;
        })}</nav>
        <div class="topbar-right"><span class="who">${ctx.partner.company_name}</span>
          <button type="button" class="btn-ghost" id="logout">로그아웃</button></div>
      </div>`);
    $('#logout').addEventListener('click', logout);
    renderFooter($('#footer'));
  }
  async function renderFooter(el) {
    if (!el) return;
    var r = await sb.from('system_settings').select('value').eq('key', 'company').maybeSingle();
    var c = (r.data && r.data.value) || {};
    var info = [c.ceo && '대표자 ' + c.ceo, c.biz_no && '사업자등록번호 ' + fmt.bizNo(c.biz_no), c.address, c.phone && '대표 전화 ' + c.phone, c.email].filter(Boolean);
    var name = c.name || 'CG MBASE';
    setHtml(el, html`
      <div class="footer-in">
        <div class="stack-sm">
          <p class="strong footer-name">${name}</p>
          ${info.length ? html`<p>${info.join('  |  ')}</p>` : ''}
          <p>© ${new Date().getFullYear()} ${name}. All rights reserved.</p>
        </div>
        <nav aria-label="정책"><a href="terms.html">이용약관</a><a href="privacy.html" class="strong">개인정보처리방침</a></nav>
      </div>`);
  }
  /** 로그인·가입 화면 왼쪽 안내 영역 */
  function renderAuthSide() {
    setHtml($('#side'), html`
      <a href="index.html">${brand('발주시스템')}</a>
      <div class="lead"><p class="big">거래처 전용<br>웹 발주서</p>
        <p class="desc">가입 신청 후 관리자 승인이 끝나면 발주서를 작성하고 지난 발주 내역을 확인할 수 있습니다.</p></div>
      <p class="foot"><a href="terms.html">이용약관</a> &nbsp;|&nbsp; <a href="privacy.html">개인정보처리방침</a></p>`);
  }

  /**
   * 화면 등록
   *  PO.page(fn)                         로그인 불필요 화면 (가입, 정책 등)
   *  PO.page(fn, { auth: true, menu })   로그인한 승인 거래처만. fn(ctx) 의 ctx = { profile, partner }
   */
  function page(fn, opts) {
    opts = opts || {};
    start(async function () {
      if (!opts.auth) { reveal(); return fn(); }
      var ctx = await requirePartner();
      renderShell(ctx, opts.menu);
      reveal();
      return fn(ctx);
    });
  }

  window.PO = {
    sb: sb, config: C,
    esc: esc, raw: raw, html: html, setHtml: setHtml,
    $: $, $$: $$, on: on, formValues: formValues, showMsg: showMsg, toast: toast, busy: busy,
    fmt: fmt, valid: valid, errMsg: errMsg, likePattern: likePattern, q: q,
    getProfile: getProfile, hasPerm: hasPerm, logout: logout, forceLogout: forceLogout, safeNext: safeNext,
    markActive: markActive, forwardTokenLink: forwardTokenLink, PERM_LABELS: PERM_LABELS,
    api: api, apiDownload: apiDownload, download: download, downloadCsv: downloadCsv,
    addressFields: addressFields, pager: pager, pageFrom: pageFrom, brand: brand, head: head, opt: opt,
    page: page,
    renderAuthSide: renderAuthSide, renderFooter: renderFooter,
  };
})();

/* ------------------------------------------------------------------
   발주 상세 표시·변경 이력 문장 변환 (거래처·관리자 공용)
   ------------------------------------------------------------------ */
(function () {
  'use strict';
  var html = PO.html, fmt = PO.fmt;

  var FIELD_LABELS = {
    country: '납품 국가', brand: '브랜드', shipping_method: '출고 방법', warehouse: '출하창고',
    recipient: '받는 사람', recipient_phone: '연락처', zipcode: '우편번호', address: '주소',
    address_detail: '상세 주소', delivery_request: '배송 요청사항', customer_request: '주문자 요구사항', status: '상태',
  };
  var STATUS = { received: '접수', cancelled: '취소' };

  function show(key, v) {
    if (key === 'status') return STATUS[v] || String(v);
    var s = String(v == null ? '' : v);
    return s === '' ? '(없음)' : s;
  }

  /** 이력의 변경 전·후 스냅샷 → 사람이 읽는 문장 목록 */
  function describeChanges(before, after) {
    before = before || {}; after = after || {};
    var outList = [];
    Object.keys(FIELD_LABELS).forEach(function (k) {
      if (before[k] !== after[k]) outList.push(FIELD_LABELS[k] + ': ' + show(k, before[k]) + ' → ' + show(k, after[k]));
    });
    function f(i) { return i.item_name + ' ' + fmt.num(i.qty) + '개' + (i.is_sample ? '(샘플)' : ''); }
    var b = (before.items || []).map(f), a = (after.items || []).map(f);
    if (b.join('|') !== a.join('|')) {
      var removed = b.filter(function (x) { return a.indexOf(x) < 0; });
      var added = a.filter(function (x) { return b.indexOf(x) < 0; });
      if (removed.length) outList.push('품목 변경 전: ' + removed.join(', '));
      if (added.length) outList.push('품목 변경 후: ' + added.join(', '));
    }
    return outList;
  }

  /** 발주 상세 (왼쪽 정보 + 오른쪽 품목표) */
  function orderSummary(o, showPartner) {
    var items = (o.order_items || []).slice().sort(function (a, b) { return a.line_no - b.line_no; });
    var total = items.reduce(function (s, i) { return s + i.qty; }, 0);
    var rows = [];
    if (showPartner) {
      rows.push(['거래처', o.partner_name + (o.partner_code ? ' (' + o.partner_code + ')' : '')]);
      rows.push(['담당자', o.contact_name]);
    }
    rows.push(['발주일시', fmt.dateTime(o.created_at)], ['납품 국가', o.country], ['브랜드', o.brand],
      ['출고 방법', o.shipping_method], ['출하창고', o.warehouse], ['받는 사람', o.recipient + ' · ' + o.recipient_phone],
      ['배송지', ('(' + o.zipcode + ') ' + o.address + ' ' + (o.address_detail || '')).trim()],
      ['배송 요청', o.delivery_request || '-'], ['요구사항', o.customer_request || '-']);
    return html`
      <div class="grid split-wide">
        <dl class="panel dl">${rows.map(function (r) { return html`<dt>${r[0]}</dt><dd class="pre">${r[1]}</dd>`; })}</dl>
        <div class="panel table-wrap">
          <table class="table">
            <thead><tr><th>No</th><th>품목</th><th class="right">수량</th></tr></thead>
            <tbody>${items.map(function (i) {
              return html`<tr>
                <td class="sub num">${i.line_no}</td>
                <td>${i.item_name}
                  ${i.is_sample ? html` <span class="badge badge-blue">샘플</span>` : ''}
                  ${i.is_custom ? html` <span class="badge badge-gray">직접 입력</span>` : ''}
                  ${i.category ? html`<div class="xs sub">${i.category}</div>` : ''}</td>
                <td class="right num">${fmt.num(i.qty)}</td></tr>`;
            })}</tbody>
            <tfoot><tr><td></td><td class="strong">합계</td><td class="right num strong">${fmt.num(total)}</td></tr></tfoot>
          </table>
        </div>
      </div>`;
  }

  PO.describeChanges = describeChanges;
  PO.orderSummary = orderSummary;
})();
