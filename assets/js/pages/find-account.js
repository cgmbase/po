/* =====================================================================
   ID·비밀번호 찾기 (FN-03)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;
  var SITE = (PO.config.SITE_URL || location.origin).replace(/\/$/, '');

  PO.page(async function () {
    PO.renderAuthSide();
    var f1 = $('#find-id'), m1 = $('#find-id-msg'), f2 = $('#reset-req'), m2 = $('#reset-req-msg');
    f1.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(f1);
      if (!valid.bizNo(v.biz_no) || !v.contact_name) return PO.showMsg(m1, 'error', '사업자등록번호와 담당자 성함을 확인해 주세요.');
      await PO.busy($('button', f1), '조회 중…', async function () {
        var r = await sb.rpc('find_my_email', { p_biz_no: v.biz_no, p_name: v.contact_name.slice(0, 50) });
        if (r.error) return PO.showMsg(m1, 'error', PO.errMsg(r.error));
        if (!r.data) return PO.showMsg(m1, 'error', '입력한 정보와 일치하는 계정이 없습니다.');
        PO.showMsg(m1, 'ok', '가입된 이메일(ID): ' + r.data);
      });
    });
    f2.addEventListener('submit', async function (e) {
      e.preventDefault();
      var email = (PO.formValues(f2).email || '').toLowerCase();
      if (!valid.email(email)) return PO.showMsg(m2, 'error', '이메일 형식이 올바르지 않습니다.');
      await PO.busy($('button', f2), '보내는 중…', async function () {
        await sb.rpc('log_public_event', { p_event: 'password_reset_request', p_email: email });
        await sb.auth.resetPasswordForEmail(email, { redirectTo: SITE + '/reset-password.html' });
        // 가입 여부가 드러나지 않도록 항상 같은 안내
        PO.showMsg(m2, 'ok', '가입된 이메일이라면 비밀번호 재설정 링크를 보냈습니다. 메일함을 확인해 주세요.');
      });
    });
  });
})();
