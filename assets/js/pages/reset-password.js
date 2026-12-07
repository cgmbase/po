/* =====================================================================
   새 비밀번호 설정 (재설정·초대 메일 링크)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;
  function fieldError(form, msgEl, text, name) {
    $$('.invalid', form).forEach(function (el) { el.classList.remove('invalid'); });
    if (name && form.elements[name]) { form.elements[name].classList.add('invalid'); form.elements[name].focus(); }
    PO.showMsg(msgEl, 'error', text);
  }

  PO.page(async function () {
    PO.renderAuthSide();
    var form = $('#pw-form'), msg = $('#pw-msg');
    var hash = q('token_hash'), type = q('type');
    if (hash && (type === 'recovery' || type === 'invite')) {
      var vr = await sb.auth.verifyOtp({ token_hash: hash, type: type });
      history.replaceState(null, '', location.pathname);   // 주소창에서 토큰 제거
      if (vr.error) return location.replace('index.html?error=link');
      if (type === 'invite') $('#pw-title').textContent = '비밀번호 설정';
    }
    var u = await sb.auth.getUser();
    if (!u.data.user) return location.replace('index.html?error=link');
    $('#pw-email').textContent = u.data.user.email + ' 계정의 비밀번호를 설정합니다.';
    form.hidden = false;
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(form);
      var bad = valid.password(v.password);
      if (bad) return fieldError(form, msg, bad, 'password');
      if (v.password !== v.password_confirm) return fieldError(form, msg, '비밀번호 확인이 일치하지 않습니다.', 'password_confirm');
      await PO.busy($('button', form), '저장 중…', async function () {
        var r = await sb.auth.updateUser({ password: v.password });
        if (r.error) return PO.showMsg(msg, 'error', '비밀번호를 변경하지 못했습니다. 이전과 다른 비밀번호를 입력해 주세요.');
        await sb.rpc('log_access', { p_event: 'password_changed' });
        await sb.auth.signOut();
        location.replace('index.html?reset=1');
      });
    });
  });
})();
