/* =====================================================================
   마이페이지: 회원정보·비밀번호·탈퇴 (FN-04, FN-17)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;

  PO.page(async function (ctx) {
    var p = ctx.partner;
    setHtml($('#info'), html`
      <dt class="sub">거래처코드</dt><dd class="num">${p.partner_code || '-'}</dd>
      <dt class="sub">기업명</dt><dd>${p.company_name}</dd>
      <dt class="sub">사업자등록번호</dt><dd class="num">${fmt.bizNo(p.biz_no)}</dd>
      <dt class="sub">이메일 (ID)</dt><dd>${ctx.profile.email}</dd>`);
    var pf = $('#profile-form');
    PO.addressFields($('#addr'), { defaults: p });
    pf.contact_name.value = p.contact_name; pf.contact_dept.value = p.contact_dept; pf.contact_phone.value = p.contact_phone;
    pf.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(pf), m = $('#profile-msg');
      if (!valid.zip(v.zipcode) || !v.address) return PO.showMsg(m, 'error', '주소를 입력해 주세요.');
      if (!v.contact_name || !v.contact_dept) return PO.showMsg(m, 'error', '담당자 성함과 부서명을 입력해 주세요.');
      if (!valid.phone(v.contact_phone)) return PO.showMsg(m, 'error', '전화번호는 숫자와 - 로 9~15자 입력해 주세요.');
      await PO.busy($('button', pf), '저장 중…', async function () {
        var r = await sb.rpc('update_my_partner', { p: v });
        PO.showMsg(m, r.error ? 'error' : 'ok', r.error ? PO.errMsg(r.error) : '회원정보를 저장했습니다.');
      });
    });

    // 비밀번호 변경: 현재 비밀번호 확인 후 변경
    var pw = $('#pw-form');
    pw.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(pw), m = $('#pw-msg');
      var bad = valid.password(v.password);
      if (bad) return PO.showMsg(m, 'error', bad);
      if (v.password !== v.password_confirm) return PO.showMsg(m, 'error', '새 비밀번호 확인이 일치하지 않습니다.');
      await PO.busy($('button', pw), '변경 중…', async function () {
        var chk = await sb.auth.signInWithPassword({ email: ctx.profile.email, password: (v.current || '').slice(0, 72) });
        if (chk.error) return PO.showMsg(m, 'error', '현재 비밀번호가 올바르지 않습니다.');
        var r = await sb.auth.updateUser({ password: v.password });
        if (r.error) return PO.showMsg(m, 'error', '비밀번호를 변경하지 못했습니다. 이전과 다른 비밀번호를 입력해 주세요.');
        await sb.rpc('log_access', { p_event: 'password_changed' });
        pw.reset();
        PO.showMsg(m, 'ok', '비밀번호를 변경했습니다.');
      });
    });

    // 회원 탈퇴 (7.4: 발주 없으면 즉시 삭제, 있으면 5년 보관 후 삭제)
    var wf = $('#withdraw-form');
    wf.confirm.placeholder = '확인: ' + p.company_name;
    wf.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(wf), m = $('#withdraw-msg');
      if (v.confirm !== p.company_name) return PO.showMsg(m, 'error', '확인을 위해 기업명을 정확히 입력해 주세요.');
      if (!confirm('탈퇴하면 로그인할 수 없고 되돌릴 수 없습니다. 탈퇴할까요?')) return;
      await PO.busy($('button', wf), '처리 중…', async function () {
        try {
          await PO.api('withdraw', { confirm: v.confirm, password: v.password });
          await sb.auth.signOut();
          location.replace('index.html');
        } catch (err) { PO.showMsg(m, 'error', err.message); }
      });
    });
  }, { auth: true, menu: 'mypage' });
})();
