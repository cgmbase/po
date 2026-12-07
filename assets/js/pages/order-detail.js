/* =====================================================================
   발주 상세·변경 이력·재발주 (FN-15, FN-16)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;

  PO.page(async function () {
    var id = q('id'), app = $('#app');
    if (!valid.uuid(id)) return setHtml(app, html`<p class="loading">발주를 찾을 수 없습니다.</p>`);
    var o = (await sb.from('orders').select('*, order_items(*), order_histories(*)').eq('id', id).maybeSingle()).data;
    if (!o) return setHtml(app, html`<p class="loading">발주를 찾을 수 없습니다.</p>`);
    var hs = (o.order_histories || []).sort(function (a, b) { return b.created_at.localeCompare(a.created_at); });
    setHtml(app, html`
      <div class="page-head"><div><p class="crumb"><a href="orders.html">발주내역</a></p><h1 class="num">${o.order_no}</h1></div>
        <a class="btn btn-primary" href="order.html?from=${o.id}">이 내용으로 재발주</a></div>
      ${o.status === 'cancelled' ? html`<p class="msg msg-error">담당자가 취소한 발주입니다.${o.cancel_reason ? ' 사유: ' + o.cancel_reason : ''}</p><div class="mt"></div>` : ''}
      ${PO.orderSummary(o, false)}
      <section class="mt-lg"><h2>변경 이력</h2>
        ${hs.length ? html`<ol class="stack-sm mt plain-list">${hs.map(function (h) {
          return html`<li class="panel pad small"><p class="row"><span class="badge ${raw(h.action === 'cancel' ? 'badge-red' : 'badge-blue')}">${h.action === 'cancel' ? '취소' : '수정'}</span>
            <span class="sub num">${fmt.dateTime(h.created_at)}</span></p>
            <ul class="mt-sm">${PO.describeChanges(h.before, h.after).map(function (c) { return html`<li>${c}</li>`; })}</ul>
            ${h.reason ? html`<p class="sub mt-sm">사유: ${h.reason}</p>` : ''}</li>`;
        })}</ol>` : html`<p class="small sub mt-sm">담당자가 수정하거나 취소한 이력이 없습니다.</p>`}
      </section>`);
  }, { auth: true, menu: 'orders' });
})();
