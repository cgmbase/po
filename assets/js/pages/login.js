/* =====================================================================
   로그인 (FN-02)
   ===================================================================== */
(function () {
  'use strict';
  var sb = PO.sb, html = PO.html, raw = PO.raw, setHtml = PO.setHtml, $ = PO.$, $$ = PO.$$, fmt = PO.fmt, valid = PO.valid, q = PO.q;
  var LOGIN_NOTICE = {
    inactive: '이용할 수 없는 계정입니다. 승인 상태를 확인하거나 담당자에게 문의해 주세요.',
    admin: '관리자 계정은 관리자 페이지에서 로그인해 주세요.',
    idle: '30분 동안 사용하지 않아 자동으로 로그아웃되었습니다.',
    link: '링크가 만료되었거나 올바르지 않습니다. 다시 요청해 주세요.',
  };
  var LOGIN_REASON = {
    pending: '가입 신청을 검토하고 있습니다. 관리자 승인 후 로그인할 수 있습니다.',
    rejected: '가입 신청이 반려되었습니다.',
    inactive: '사용이 중지된 계정입니다. 담당자에게 문의해 주세요.',
    no_partner: '탈퇴했거나 등록되지 않은 거래처입니다.',
  };

  PO.page(async function () {
    if (PO.forwardTokenLink()) return;   // 메일 링크가 이 화면으로 온 경우
    PO.renderAuthSide();
    var form = $('#login-form'), msg = $('#login-msg'), notice = $('#notice');
    var n = q('error') && LOGIN_NOTICE[q('error')];
    if (q('reset')) n = '비밀번호를 변경했습니다. 새 비밀번호로 로그인해 주세요.';
    if (q('confirmed') || /type=signup/.test(location.hash)) n = '이메일 인증을 마쳤습니다. 관리자 승인 후 로그인할 수 있습니다.';
    if (n) PO.showMsg(notice, 'info', n);

    // 이미 로그인한 상태면 상태 확인 후 이동
    var s = await sb.auth.getSession();
    if (s.data.session) await afterLogin(true);

    async function afterLogin(silent) {
      var r = await sb.rpc('after_login');
      var d = r.data || {};
      if (r.error || !d.ok) {
        await sb.auth.signOut();
        if (!silent) PO.showMsg(msg, 'error', (LOGIN_REASON[d.reason] || '로그인할 수 없습니다.') + (d.reason === 'rejected' && d.reject_reason ? ' 사유: ' + d.reject_reason : ''));
        else if (d.reason && !n) PO.showMsg(notice, 'info', LOGIN_REASON[d.reason] || '');
        return;
      }
      if (d.role !== 'partner') {   // 관리자 계정은 관리자 사이트에서만
        await sb.auth.signOut();
        return PO.showMsg(silent ? notice : msg, 'info', LOGIN_NOTICE.admin);
      }
      PO.markActive();
      location.replace(PO.safeNext(q('next'), 'order.html'));
    }

    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      var v = PO.formValues(form), email = (v.email || '').toLowerCase();
      if (!valid.email(email) || !v.password) return PO.showMsg(msg, 'error', '이메일과 비밀번호를 입력해 주세요.');
      await PO.busy($('button[type=submit]', form), '로그인 중…', async function () {
        PO.showMsg(msg);
        var locked = await sb.rpc('login_precheck', { p_email: email });
        if (locked.data === true) {
          await sb.rpc('log_public_event', { p_event: 'login_blocked', p_email: email });
          return PO.showMsg(msg, 'error', '로그인 실패가 반복되어 15분 동안 로그인이 제한됩니다. 비밀번호를 잊었다면 비밀번호 찾기를 이용해 주세요.');
        }
        var r = await sb.auth.signInWithPassword({ email: email, password: v.password.slice(0, 72) });
        if (r.error) {
          await sb.rpc('log_public_event', { p_event: 'login_failed', p_email: email });
          return PO.showMsg(msg, 'error', '이메일 또는 비밀번호가 올바르지 않습니다.');
        }
        await afterLogin(false);
      });
    });
  });
})();
