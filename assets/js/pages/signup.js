/* =====================================================================
   거래처 가입 신청 (FN-01)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;
  var SITE = (PO.config.SITE_URL || location.origin).replace(/\/$/, '');
  function fieldError(form, msgEl, text, name) {
    $$('.invalid', form).forEach(function (el) { el.classList.remove('invalid'); });
    if (name && form.elements[name]) { form.elements[name].classList.add('invalid'); form.elements[name].focus(); }
    PO.showMsg(msgEl, 'error', text);
  }

  PO.page(async function () {
    PO.renderAuthSide();
    var form = $('#signup-form'), msg = $('#signup-msg');
    PO.addressFields($('#addr'));
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(form);
      v.email = (v.email || '').toLowerCase();
      var bizNo = (v.biz_no || '').replace(/\D/g, '');
      var checks = [
        [!v.company_name, '기업명을 입력해 주세요.', 'company_name'],
        [!valid.bizNo(bizNo), '사업자등록번호 10자리를 정확히 입력해 주세요.', 'biz_no'],
        [!valid.zip(v.zipcode) || !v.address, '주소 검색으로 주소를 입력해 주세요.', null],
        [!v.contact_name, '담당자 성함을 입력해 주세요.', 'contact_name'],
        [!v.contact_dept, '부서명을 입력해 주세요.', 'contact_dept'],
        [!valid.phone(v.contact_phone), '전화번호는 숫자와 - 로 9~15자 입력해 주세요.', 'contact_phone'],
        [!valid.email(v.email), '이메일 형식이 올바르지 않습니다.', 'email'],
        [!!valid.password(v.password), valid.password(v.password), 'password'],
        [v.password !== v.password_confirm, '비밀번호 확인이 일치하지 않습니다.', 'password_confirm'],
        [v.agree_terms !== 'on', '이용약관에 동의해 주세요.', null],
        [v.agree_privacy !== 'on', '개인정보 수집·이용에 동의해 주세요.', null],
      ];
      for (var i = 0; i < checks.length; i++) if (checks[i][0]) return fieldError(form, msg, checks[i][1], checks[i][2]);

      await PO.busy($('button[type=submit]', form), '신청 중…', async function () {
        PO.showMsg(msg);
        var r = await sb.auth.signUp({
          email: v.email, password: v.password,
          options: {
            emailRedirectTo: SITE + '/index.html?confirmed=1',
            // 거래처 정보만 전달. 역할·승인 상태는 DB 에서 고정값으로 설정됨
            data: {
              signup_type: 'partner', company_name: v.company_name.slice(0, 100), biz_no: bizNo,
              zipcode: v.zipcode, address: v.address, address_detail: (v.address_detail || '').slice(0, 200),
              contact_dept: v.contact_dept.slice(0, 50), contact_name: v.contact_name.slice(0, 50), contact_phone: v.contact_phone,
            },
          },
        });
        if (r.error) {
          var m = r.error.message || '';
          return PO.showMsg(msg, 'error', /registered|exists/i.test(m) ? '이미 가입된 이메일입니다.'
            : /database error/i.test(m) ? '이미 가입 신청된 사업자등록번호이거나 입력값에 문제가 있습니다. 담당자에게 문의해 주세요.'
            : /rate|seconds/i.test(m) ? '요청이 많아 잠시 후 다시 시도해 주세요.' : '가입 신청을 처리하지 못했습니다. 입력값을 확인해 주세요.');
        }
        await sb.auth.signOut();   // 승인 전에는 로그인 상태를 유지하지 않음
        $('#done').showModal();
      });
    });
  });
})();
