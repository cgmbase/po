/* =====================================================================
   거래처 사이트 설정
   처음 설치할 때 이 파일을 복사해 같은 폴더에 config.js 로 저장하고 값을 입력하세요.
   - anon 키는 공개되어도 되는 키입니다 (권한은 DB 의 RLS 규칙으로 통제).
   - service_role 키는 절대 넣지 마세요. 넣으면 모든 데이터가 노출됩니다.
   ===================================================================== */
window.PO_CONFIG = Object.freeze({
  SUPABASE_URL: 'https://bqwzhleoaoxybxfozfzo.supabase.co',
  SUPABASE_ANON_KEY: 'sb_publishable_g-r46k29s7tw6BerKQprjw_EwGJV8q0',
  SITE_URL: 'https://cgmbase.github.io/po',   // 이 거래처 사이트 주소 (끝에 / 없이)
  FUNCTION_NAME: 'po-api',
  IDLE_MINUTES: 30,                        // 활동이 없으면 자동 로그아웃 (분)
});
