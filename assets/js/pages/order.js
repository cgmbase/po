/* =====================================================================
   발주서 작성 (FN-05 ~ FN-13, 재발주 FN-16)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;

  PO.page(async function (ctx) {
    var partner = ctx.partner;
    var app = $('#app');
    var res = await Promise.all([
      sb.rpc('get_order_options'),
      sb.from('shipping_addresses').select('*').order('is_default', { ascending: false }).order('created_at'),
    ]);
    var opts = res[0].data || { countries: [], shipping_methods: [], warehouses: [], brands: [] };
    var addresses = res[1].data || [];

    var st = {
      country: '', brand: '', shipping_method: '', warehouse: opts.warehouses.length === 1 ? opts.warehouses[0] : '',
      shipMode: addresses.some(function (a) { return a.is_default; }) ? 'saved' : 'default',
      addressId: (addresses.find(function (a) { return a.is_default; }) || addresses[0] || {}).id || '',
      lines: [], dropped: [], delivery_request: '', customer_request: '', touched: false,
      token: crypto.randomUUID(),
    };
    var keyN = 0;
    function newLine(product, name, qty, sample) { return { key: ++keyN, product: product, item_name: name, qty: String(qty), is_sample: !!sample }; }

    // 재발주: 본인 발주만 조회됨(RLS). 지금 발주할 수 없는 품목은 빼고 안내
    var from = q('from');
    if (valid.uuid(from)) {
      var src = (await sb.from('orders').select('*, order_items(*)').eq('id', from).maybeSingle()).data;
      if (src) {
        ['country', 'brand', 'shipping_method', 'warehouse'].forEach(function (k) {
          var list = { country: opts.countries, brand: opts.brands, shipping_method: opts.shipping_methods, warehouse: opts.warehouses }[k];
          if (list.indexOf(src[k]) >= 0) st[k] = src[k];
        });
        st.delivery_request = src.delivery_request; st.customer_request = src.customer_request;
        var lines = (src.order_items || []).sort(function (a, b) { return a.line_no - b.line_no; });
        var ids = lines.map(function (l) { return l.product_id; }).filter(Boolean);
        var prods = ids.length ? (await sb.from('products').select('*').in('id', ids)).data || [] : [];
        lines.forEach(function (l) {
          if (l.is_custom || !l.product_id) st.lines.push(newLine(null, l.item_name, l.qty, l.is_sample));
          else {
            var p = prods.find(function (x) { return x.id === l.product_id; });
            if (p) st.lines.push(newLine(p, p.model_name, l.qty, l.is_sample)); else st.dropped.push(l.item_name);
          }
        });
      }
    }

    function lineError(l) {
      if (!l.product && !l.item_name.trim()) return '품목명을 입력해 주세요.';
      if (!/^\d{1,7}$/.test(l.qty) || +l.qty < 1 || +l.qty > 1000000) return '수량을 1 이상 숫자로 입력해 주세요.';
      var p = l.product, n = +l.qty;
      if (!p) return '';
      if (l.is_sample) {
        if (!p.sample_allowed) return '샘플 주문이 불가능한 품목입니다.';
        if (p.sample_max_qty && n > p.sample_max_qty) return '샘플은 최대 ' + fmt.num(p.sample_max_qty) + '개까지 가능합니다.';
        return '';
      }
      if (n < p.moq) return '최소 주문 수량은 ' + fmt.num(p.moq) + '개입니다.';
      if (n % p.order_unit !== 0) return fmt.num(p.order_unit) + '개 단위로 주문해 주세요.';
      return '';
    }
    function select(id, label, list, value) {
      return html`<div><label class="label" for="${id}">${label}</label>
        <select class="input" id="${id}" data-field="${id}"><option value="">선택</option>
        ${list.map(function (o) { return html`<option ${raw(o === value ? 'selected' : '')}>${o}</option>`; })}</select></div>`;
    }

    setHtml(app, html`
      <div class="page-head"><div><h1>발주서 작성</h1><p>표시된 항목을 채워 제출하면 담당자에게 바로 전달됩니다. 금액은 담당자가 별도로 안내합니다.</p></div></div>
      <form id="order-form" class="grid split" novalidate>
        <div class="panel pad-lg">
          ${st.dropped.length ? html`<p class="msg msg-info" role="status">지난 발주 품목 중 현재 발주할 수 없는 품목은 제외했습니다: ${st.dropped.join(', ')}</p>` : ''}
          <section class="step"><span class="step-no" aria-hidden="true">1</span><div>
            <h2>납품 정보</h2>
            <div class="grid cols-2 mt">
              ${select('country', '납품 국가', opts.countries, st.country)}
              ${select('brand', '브랜드', opts.brands, st.brand)}
              ${select('shipping_method', '출고 방법', opts.shipping_methods, st.shipping_method)}
              ${select('warehouse', '출하창고', opts.warehouses, st.warehouse)}
            </div></div></section>
          <section class="step"><span class="step-no" aria-hidden="true">2</span><div>
            <h2>배송지</h2>
            <div class="seg mt" role="radiogroup" aria-label="배송지 선택">
              <label><input type="radio" name="ship_mode" value="default" ${raw(st.shipMode === 'default' ? 'checked' : '')}>회원 정보 주소</label>
              ${addresses.length ? html`<label><input type="radio" name="ship_mode" value="saved" ${raw(st.shipMode === 'saved' ? 'checked' : '')}>저장된 배송지</label>` : ''}
              <label><input type="radio" name="ship_mode" value="custom">별도 배송지</label>
            </div>
            <div class="mt" id="ship-default" ${raw(st.shipMode === 'default' ? '' : 'hidden')}>
              <p class="msg msg-info">${partner.contact_name} · ${partner.contact_phone}<br>(${partner.zipcode}) ${partner.address} ${partner.address_detail}</p></div>
            <div class="mt" id="ship-saved" ${raw(st.shipMode === 'saved' ? '' : 'hidden')}>
              <select class="input" id="address_id" aria-label="저장된 배송지">${addresses.map(function (a) {
                return html`<option value="${a.id}" ${raw(a.id === st.addressId ? 'selected' : '')}>${a.label} — ${a.recipient} / ${a.address} ${a.address_detail}</option>`;
              })}</select></div>
            <div class="mt stack-sm" id="ship-custom" hidden>
              <div class="grid cols-2">
                <input class="input" id="ship_recipient" placeholder="받는 사람" maxlength="50" aria-label="받는 사람">
                <input class="input" id="ship_phone" placeholder="연락처 (010-0000-0000)" maxlength="15" inputmode="tel" aria-label="연락처">
              </div>
              <div id="ship-addr"></div></div>
          </div></section>
          <section class="step"><span class="step-no" aria-hidden="true">3</span><div>
            <h2>품목</h2>
            <p class="small sub mt-sm">브랜드를 고른 뒤 모델명이나 카테고리로 검색하세요. 목록에 없는 품목은 직접 입력할 수 있습니다.</p>
            <div class="row mt">
              <input type="search" class="input grow" id="search" maxlength="50" aria-label="제품 검색">
              <button type="button" class="btn btn-secondary" id="add-custom">직접 입력</button>
            </div>
            <ul class="results" id="results" aria-live="polite"></ul>
            <div class="table-wrap mt">
              <table class="table"><thead><tr><th>품목</th><th class="center">샘플</th><th class="right">수량</th><th></th></tr></thead>
                <tbody id="lines"></tbody></table>
              <p class="xs sub mt-sm">샘플로 체크한 품목은 최소 주문 수량(MOQ)을 적용하지 않습니다.</p>
            </div></div></section>
          <section class="step"><span class="step-no" aria-hidden="true">4</span><div>
            <h2>요청사항</h2>
            <div class="stack mt">
              <div><label class="label" for="delivery_request">배송 요청사항</label><textarea class="input" id="delivery_request" maxlength="1000">${st.delivery_request}</textarea></div>
              <div><label class="label" for="customer_request">주문자 요구사항</label><textarea class="input" id="customer_request" maxlength="1000">${st.customer_request}</textarea></div>
            </div></div></section>
        </div>
        <aside class="sticky"><div class="panel pad summary">
          <h2>발주 요약</h2>
          <dl><dt>품목</dt><dd class="num" id="sum-count">0건</dd><dt>총 수량</dt><dd class="num" id="sum-qty">0개</dd><dt>샘플</dt><dd class="num" id="sum-sample">0건</dd></dl>
          <p class="msg mt" id="order-msg" hidden></p>
          <button type="submit" class="btn btn-primary btn-lg btn-block mt">발주서 제출</button>
          <p class="xs sub mt">제출 후에는 직접 수정·취소할 수 없습니다. 변경이 필요하면 담당자에게 연락해 주세요.</p>
        </div></aside>
      </form>`);

    var form = $('#order-form');
    PO.addressFields($('#ship-addr'), { prefix: 'ship_', required: false });

    function renderLines() {
      var tb = $('#lines');
      if (!st.lines.length) setHtml(tb, html`<tr><td colspan="4" class="empty">검색 결과에서 품목을 담아 주세요.</td></tr>`);
      else setHtml(tb, st.lines.map(function (l) {
        var err = st.touched ? lineError(l) : '', p = l.product;
        return html`<tr data-key="${l.key}">
          <td>${p ? html`<p class="strong">${p.model_name}</p><p class="xs sub">${p.category} · MOQ ${fmt.num(p.moq)} · ${fmt.num(p.order_unit)}개 단위</p>`
                  : html`<input class="input" data-line="item_name" value="${l.item_name}" maxlength="100" placeholder="품목명 직접 입력" aria-label="품목명">`}
            ${err ? html`<p class="xs danger-text">${err}</p>` : ''}</td>
          <td class="center"><input type="checkbox" data-line="is_sample" aria-label="샘플" ${raw(l.is_sample ? 'checked' : '')} ${raw(p && !p.sample_allowed ? 'disabled' : '')}></td>
          <td><input class="input num right" data-line="qty" value="${l.qty}" inputmode="numeric" maxlength="7" aria-label="수량"></td>
          <td class="right"><button type="button" class="text-btn" data-remove>삭제</button></td></tr>`;
      }));
      $('#sum-count').textContent = st.lines.length + '건';
      $('#sum-qty').textContent = fmt.num(st.lines.reduce(function (s, l) { return s + (+l.qty || 0); }, 0)) + '개';
      $('#sum-sample').textContent = st.lines.filter(function (l) { return l.is_sample; }).length + '건';
    }
    function lineOf(el) { var k = +el.closest('tr').dataset.key; return st.lines.find(function (l) { return l.key === k; }); }
    var tbody = $('#lines');
    tbody.addEventListener('input', function (e) {
      var l = lineOf(e.target), f = e.target.dataset.line;
      if (f === 'qty') { e.target.value = e.target.value.replace(/\D/g, ''); l.qty = e.target.value; }
      if (f === 'item_name') l.item_name = e.target.value;
      $('#sum-qty').textContent = fmt.num(st.lines.reduce(function (s, x) { return s + (+x.qty || 0); }, 0)) + '개';
    });
    tbody.addEventListener('change', function (e) { if (e.target.dataset.line === 'is_sample') { lineOf(e.target).is_sample = e.target.checked; renderLines(); } });
    PO.on(tbody, 'click', '[data-remove]', function (e, t) { var l = lineOf(t); st.lines = st.lines.filter(function (x) { return x !== l; }); renderLines(); });
    $('#add-custom').addEventListener('click', function () { st.lines.push(newLine(null, '', 1, false)); renderLines(); });

    // 납품 정보·배송지
    form.addEventListener('change', function (e) {
      var f = e.target.dataset.field;
      if (f) { st[f] = e.target.value; if (f === 'brand') search(); }
      if (e.target.name === 'ship_mode') {
        st.shipMode = e.target.value;
        ['default', 'saved', 'custom'].forEach(function (m) { var el = $('#ship-' + m); if (el) el.hidden = m !== st.shipMode; });
      }
    });

    // 제품 검색 (RLS 로 발주 가능 품목만 조회됨)
    var timer, seq = 0, results = [];
    async function search() {
      var box = $('#results'), input = $('#search');
      input.disabled = !st.brand;
      input.placeholder = st.brand ? st.brand + ' 제품 검색' : '먼저 브랜드를 선택해 주세요';
      if (!st.brand) { box.hidden = true; return; }
      box.hidden = false;
      var my = ++seq, term = input.value.trim().slice(0, 50);
      var base = function () { return sb.from('products').select('*').eq('is_active', true).eq('is_orderable', true).eq('brand', st.brand).order('model_name').limit(30); };
      var rows;
      if (!term) rows = (await base()).data || [];
      else {
        var r = await Promise.all([base().ilike('model_name', PO.likePattern(term)), base().ilike('category', PO.likePattern(term))]);
        var map = {};
        (r[0].data || []).concat(r[1].data || []).forEach(function (p) { map[p.id] = p; });
        rows = Object.keys(map).map(function (k) { return map[k]; }).slice(0, 30);
      }
      if (my !== seq) return;
      results = rows;
      setHtml(box, rows.length ? rows.map(function (p) {
        return html`<li><div class="grow"><p class="small strong truncate">${p.model_name}</p>
          <p class="xs sub">${p.category} · MOQ ${fmt.num(p.moq)} · ${fmt.num(p.order_unit)}개 단위${p.sample_allowed ? '' : ' · 샘플 불가'}</p></div>
          <button type="button" class="btn btn-secondary btn-sm" data-add="${p.id}">담기</button></li>`;
      }) : html`<li class="small sub">검색 결과가 없습니다.</li>`);
    }
    $('#search').addEventListener('input', function () { clearTimeout(timer); timer = setTimeout(search, 300); });
    PO.on($('#results'), 'click', '[data-add]', function (e, t) {
      var p = results.find(function (x) { return x.id === t.dataset.add; });
      if (!p || st.lines.some(function (l) { return l.product && l.product.id === p.id && !l.is_sample; })) return;
      st.lines.push(newLine(p, p.model_name, p.moq, false));
      renderLines();
    });

    // 제출
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      st.touched = true;
      renderLines();
      st.delivery_request = $('#delivery_request').value.trim();
      st.customer_request = $('#customer_request').value.trim();
      var msg = $('#order-msg'), shipTo;
      if (!st.country || !st.brand || !st.shipping_method || !st.warehouse) return PO.showMsg(msg, 'error', '납품 정보를 모두 선택해 주세요.');
      if (st.shipMode === 'saved') st.addressId = $('#address_id').value;
      if (st.shipMode === 'custom') {
        var fv = PO.formValues(form);
        shipTo = { recipient: $('#ship_recipient').value.trim(), phone: $('#ship_phone').value.trim(), zipcode: fv.ship_zipcode, address: fv.ship_address, address_detail: fv.ship_address_detail || '' };
        if (!shipTo.recipient || !valid.phone(shipTo.phone) || !valid.zip(shipTo.zipcode) || !shipTo.address) return PO.showMsg(msg, 'error', '배송지의 받는 사람, 연락처, 주소를 입력해 주세요.');
      }
      if (!st.lines.length) return PO.showMsg(msg, 'error', '품목을 1개 이상 담아 주세요.');
      if (st.lines.length > 50) return PO.showMsg(msg, 'error', '품목은 50개까지 담을 수 있습니다.');
      var bad = st.lines.find(lineError);
      if (bad) return PO.showMsg(msg, 'error', (bad.item_name || '직접 입력 품목') + ': ' + lineError(bad));
      PO.showMsg(msg);

      await PO.busy($('button[type=submit]', form), '제출 중…', async function () {
        var r = await sb.rpc('create_order', { p: {
          country: st.country, brand: st.brand, shipping_method: st.shipping_method, warehouse: st.warehouse,
          ship_mode: st.shipMode, address_id: st.shipMode === 'saved' ? st.addressId : null, ship_to: shipTo,
          delivery_request: st.delivery_request, customer_request: st.customer_request, submit_token: st.token,
          items: st.lines.map(function (l) { return { product_id: l.product ? l.product.id : null, item_name: l.product ? l.product.model_name : l.item_name.trim(), qty: +l.qty, is_sample: l.is_sample }; }),
        } });
        if (r.error) return PO.showMsg(msg, 'error', PO.errMsg(r.error));
        var row = Array.isArray(r.data) ? r.data[0] : r.data;
        // 내부 담당자 메일 + EXCEL 첨부 (실패해도 발주는 접수됨. 관리자가 재발송 가능)
        await Promise.race([PO.api('order_mail', { order_id: row.order_id }).catch(function () {}), new Promise(function (ok) { setTimeout(ok, 10000); })]);
        location.replace('order-complete.html');
      });
    });

    renderLines();
    search();
  }, { auth: true, menu: 'order' });
})();
