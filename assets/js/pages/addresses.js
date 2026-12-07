/* =====================================================================
   배송지 관리 (FN-18)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;

  PO.page(async function (ctx) {
    var form = $('#addr-form'), msg = $('#addr-msg'), list = [];
    PO.addressFields($('#addr'));
    async function load() {
      list = (await sb.from('shipping_addresses').select('*').order('is_default', { ascending: false }).order('created_at')).data || [];
      setHtml($('#list'), list.length ? list.map(function (a) {
        return html`<li class="panel pad small"><div class="between">
          <div><p class="strong">${a.label}${a.is_default ? html` <span class="badge badge-blue">기본</span>` : ''}</p>
            <p class="mt-sm">${a.recipient} · ${a.phone}</p><p class="sub">(${a.zipcode}) ${a.address} ${a.address_detail}</p></div>
          <div class="row"><button type="button" class="btn btn-secondary btn-sm" data-edit="${a.id}">수정</button>
            <button type="button" class="btn btn-danger btn-sm" data-del="${a.id}">삭제</button></div></div></li>`;
      }) : html`<li class="panel pad small sub">저장된 배송지가 없습니다. 오른쪽에서 추가해 주세요.</li>`);
    }
    function edit(a) {
      form.id.value = a ? a.id : '';
      form.label.value = a ? a.label : ''; form.recipient.value = a ? a.recipient : ''; form.phone.value = a ? a.phone : '';
      form.is_default.checked = a ? a.is_default : false;
      PO.addressFields($('#addr'), { defaults: a || {} });
      $('#form-title').textContent = a ? '배송지 수정' : '새 배송지';
      $('#cancel-edit').hidden = !a;
      PO.showMsg(msg);
    }
    PO.on($('#list'), 'click', '[data-edit]', function (e, t) { edit(list.find(function (a) { return a.id === t.dataset.edit; })); form.scrollIntoView({ behavior: 'smooth' }); });
    PO.on($('#list'), 'click', '[data-del]', async function (e, t) {
      if (!confirm('이 배송지를 삭제할까요?')) return;
      await sb.from('shipping_addresses').delete().eq('id', t.dataset.del);
      PO.toast('배송지를 삭제했습니다.');
      load();
    });
    $('#cancel-edit').addEventListener('click', function () { edit(null); });
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(form);
      if (!v.label || !v.recipient) return PO.showMsg(msg, 'error', '배송지 이름과 받는 사람을 입력해 주세요.');
      if (!valid.phone(v.phone)) return PO.showMsg(msg, 'error', '연락처는 숫자와 - 로 9~15자 입력해 주세요.');
      if (!valid.zip(v.zipcode) || !v.address) return PO.showMsg(msg, 'error', '주소 검색으로 주소를 입력해 주세요.');
      if (!v.id && list.length >= 20) return PO.showMsg(msg, 'error', '배송지는 20개까지 저장할 수 있습니다.');
      var row = { label: v.label.slice(0, 30), recipient: v.recipient.slice(0, 50), phone: v.phone, zipcode: v.zipcode, address: v.address, address_detail: (v.address_detail || '').slice(0, 200), is_default: form.is_default.checked };
      await PO.busy($('button[type=submit]', form), '저장 중…', async function () {
        if (row.is_default) await sb.from('shipping_addresses').update({ is_default: false }).eq('partner_id', ctx.partner.id).eq('is_default', true);
        var r = v.id && valid.uuid(v.id)
          ? await sb.from('shipping_addresses').update(row).eq('id', v.id)
          : await sb.from('shipping_addresses').insert(Object.assign({ partner_id: ctx.partner.id }, row));
        if (r.error) return PO.showMsg(msg, 'error', '배송지를 저장하지 못했습니다. 입력값을 확인해 주세요.');
        edit(null);
        PO.toast('배송지를 저장했습니다.');
        load();
      });
    });
    load();
  }, { auth: true, menu: 'mypage' });
})();
