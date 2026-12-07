# CG MBASE 발주시스템 (거래처 사이트)

거래 중인 파트너사가 가입 신청 후 승인을 받아 웹 발주서를 작성하는 사이트입니다.

- 거래처 사이트: (배포 후 주소 기입) — 홈페이지 MBASE-10 "발주" 링크가 이 주소로 연결
- 관리자 페이지: (배포 후 주소 기입) — 별도 저장소 `cgmbase-po-admin`
- 데이터: Supabase / 메일·엑셀: Supabase Edge Function `po-api`
- 배포: GitHub Pages (이 저장소에 올리면 1~2분 뒤 자동 반영)

## 폴더 구조

메뉴 1개 = HTML 1개 + JS 1개 입니다. 빌드 과정 없이 이 폴더 그대로 배포됩니다 (Node.js 불필요).

```
cgmbase-po/
├─ index.html              로그인 (FN-02)
├─ signup.html             거래처 가입 신청 (FN-01)
├─ find-account.html       ID·비밀번호 찾기 (FN-03)
├─ reset-password.html     새 비밀번호 설정 (재설정·초대 메일 링크)
├─ order.html              발주서 작성 (FN-05 ~ 13), 재발주 (?from=) (FN-16)
├─ order-complete.html     제출 완료 (FN-13)
├─ orders.html             발주내역 목록 (FN-14)
├─ order-detail.html       발주 상세·변경 이력 (?id=) (FN-15)
├─ mypage.html             회원정보·비밀번호 변경·탈퇴 (FN-04, 17)
├─ addresses.html          배송지 관리 (FN-18)
├─ terms.html              이용약관 (FN-CM-04, 문안 교체 필요)
├─ privacy.html            개인정보처리방침 (FN-CM-04, 문안 교체 필요)
├─ 404.html
├─ assets/
│  ├─ css/site.css         공통 스타일 (CG 색상표)
│  ├─ fonts/               Pretendard (저장소 안에 고정)
│  └─ js/
│     ├─ config.example.js 설정 예시 → 처음 한 번 config.js 로 복사해 값 입력
│     ├─ config.js         Supabase 주소·anon 키 (저장소에만 있음. 업데이트 때 덮어쓰지 않음)
│     ├─ core.js           공통: 권한 확인, 상단 메뉴·Footer, 자동 로그아웃, 화면 출력
│     └─ pages/            메뉴별 스크립트 (파일명 = HTML 이름, index.html 은 login.js, 약관 2종은 policy.js)
├─ vendor/                 Supabase 라이브러리 (버전 고정)
├─ _headers                보안 헤더 (Cloudflare Pages / Netlify 용)
├─ robots.txt              검색 노출 차단
└─ .gitignore
```

## 설정 (assets/js/config.js)

처음 설치할 때 `config.example.js` 를 복사해 `config.js` 로 저장하고 값을 넣습니다.

| 항목 | 값 |
| --- | --- |
| SUPABASE_URL | Supabase → Project Settings → API 의 Project URL |
| SUPABASE_ANON_KEY | 같은 화면의 anon public 키 |
| SITE_URL | 이 거래처 사이트 주소 (끝에 / 없이) |

- anon 키만 넣습니다. service_role 키는 절대 넣지 않습니다.
- 배포 파일(zip)에는 `config.js` 가 들어 있지 않으므로 업데이트할 때 덮어쓸 걱정이 없습니다.

## 업데이트 방법

1. 받은 `cgmbase-po.zip` 압축을 풉니다.
2. GitHub 저장소 → Add file → Upload files 에 폴더 **안의 내용물 전체**를 끌어다 놓습니다.
3. Commit changes 후 Actions 탭에서 배포가 초록색 체크인지 확인합니다.
4. 시크릿 창(Ctrl+Shift+N)으로 열어 확인합니다.

## 화면이 안 바뀔 때 (캐시)

파일을 고쳤다면 모든 HTML 의 `?v=20261207c` 숫자를 새 날짜로 바꿔 주세요. 급하게 확인할 때는 시크릿 창으로 엽니다.

## 메뉴 추가 방법 (개발자용)

1. 기존 메뉴를 참고해 새 HTML 과 `assets/js/pages/` 의 JS 를 한 쌍 만듭니다.
2. 로그인이 필요한 화면이면 `PO.page(fn, { auth: true, menu: '...' })` 로 시작하고, 상단 메뉴에 넣을 때는 `core.js` 의 `MENU` 에 등록합니다.
3. 데이터 접근 규칙은 Supabase 의 RLS 정책으로 정합니다. 화면에서만 막는 것은 보안이 아닙니다.

## 보안 원칙

- 외부 CDN 스크립트와 인라인 스크립트를 쓰지 않습니다 (라이브러리는 `vendor/` 에 고정, 주소 검색만 Daum).
- 화면에 표시하는 모든 값은 `html``…`` 도우미로 글자로 바꿔 출력합니다.
- 거래처는 자기 회사 데이터만 볼 수 있고(RLS), 발주 생성은 DB 함수(`create_order`)에서 MOQ·주문 단위·선택 목록을 다시 검사합니다.
- 관리자 계정은 이 사이트에서 로그인할 수 없습니다 (관리자 페이지 이용).
- 권한 확인이 끝나기 전에는 화면을 숨기고(`body.guarding`), 30분 동안 활동이 없으면 자동 로그아웃됩니다.

## 변경 이력

| 버전 | 날짜 | 내용 |
| --- | --- | --- |
| v1.1 | 2026-12-07 | GitHub Pages 같은 주소 아래 배포 지원 (로그인 저장 분리), 캐시 표시 20261207c |
| v1 | 2026-12-07 | 최초 배포. 기능정의서(2026-11-05) FN-01 ~ FN-18 |
