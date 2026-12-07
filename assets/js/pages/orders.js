/* =====================================================================
   발주내역 목록 (FN-14)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, setHtml = PO.setHtml, $ = PO.$, fmt = PO.fmt, q = PO.q;

  PO.page(async function () {
    var size = 20, page = PO.pageFrom(q('page'));
    var from = fmt.isYmd(q('from')) ? q('from') : '', to = fmt.isYmd(q('to')) ? q('to') : '';
    var form = $('#filter');
    form.from.value = from; form.to.value = to;

    var qy = sb.from('orders').select('id, order_no, order_date, status, recipient, address, order_items(item_name, qty)', { count: 'exact' })
      .order('order_date', { ascending: false }).order('created_at', { ascending: false }).range((page - 1) * size, page * size - 1);
    if (from) qy = qy.gte('order_date', from);
    if (to) qy = qy.lte('order_date', to);
    var r = await qy, rows = r.data || [];
    setHtml($('#rows'), rows.length ? rows.map(function (o) {
      var items = o.order_items || [], qty = items.reduce(function (s, i) { return s + i.qty; }, 0);
      return html`<tr><td class="num nowrap">${o.order_date}</td>
        <td class="nowrap"><a class="num strong blue-text" href="order-detail.html?id=${o.id}">${o.order_no}</a>
          ${o.status === 'cancelled' ? html` <span class="badge badge-red">취소됨</span>` : ''}</td>
        <td>${items[0] ? items[0].item_name : '-'}${items.length > 1 ? html`<span class="sub"> 외 ${items.length - 1}건</span>` : ''}</td>
        <td class="right num">${fmt.num(qty)}</td><td class="sub truncate">${o.recipient} · ${o.address}</td></tr>`;
    }) : html`<tr><td colspan="5" class="empty">발주 내역이 없습니다. 첫 발주서를 작성해 보세요.</td></tr>`);
    setHtml($('#pager'), PO.pager(r.count || 0, page, size));
  }, { auth: true, menu: 'orders' });
})();
