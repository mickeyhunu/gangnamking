# Gangnam King

프리미엄 강남 유흥 업소를 소개하는 간단한 노드 기반 웹사이트입니다. 업소 정보는 모두 DB(`chatBot_DB`)에서 읽습니다.

## 설치 및 실행

```bash
npm install
npm run dev
```

> ⚠️ 만약 패키지 설치가 제한된 환경이라면 `express`와 `ejs`를 수동으로 설치하거나, 패키지 설치가 허용된 환경에서 실행해주세요.

서버는 기본적으로 `http://localhost:3000` 에서 실행됩니다.

## 지도 설정

- 지도는 카카오맵을 사용하며 가게 주소로 위치를 찾습니다(좌표를 따로 저장하지 않음). 환경 변수 `KAKAO_MAP_APP_KEY`가 필요합니다.

## Cloudflare Bot 차단

- Cloudflare Bot Management(또는 Super Bot Fight Mode)에서 전달되는 헤더를 기반으로 봇 요청을 차단합니다.
- 기본 동작:
  - `cf-verified-bot: true` 는 허용합니다(검색 엔진 등).
  - `cf-client-bot: true` 이거나 `cf-bot-score`가 임계값 이하이면 403으로 차단합니다.
- 환경 변수:
  - `CF_BOT_BLOCK_ENABLED=true|false` (기본값: true)
  - `CF_BOT_ALLOW_VERIFIED=true|false` (기본값: true)
  - `CF_BOT_SCORE_THRESHOLD=숫자` (기본값: 30)

## 보호된 출근부 API

- `GET /shops/:id/entries.json` 엔드포인트는 토큰·세션 기반 인증이 필요합니다. `PROTECTED_ENTRY_TOKENS` 환경 변수에 콤마로 구분된 토큰 목록을 설정하고,
  클라이언트는 `Authorization: Bearer <token>` 헤더(또는 `token` 쿼리 파라미터, `SESSION_COOKIE_NAME` 쿠키)를 포함해야 합니다.
- 허용되지 않은 요청은 401(미인증) 또는 403(권한 없음) 상태 코드로 거부되며 JSON 본문을 반환하지 않습니다.
- 토큰을 하나도 설정하지 않으면 기본적으로 로컬/사설망(127.0.0.1, 10.x, 192.168.x, 172.16–31)에서 들어오는 요청만 통과합니다.
  외부 공개가 필요하면 토큰을 설정하거나, 환경 변수 `PROTECTED_ENTRY_ALLOW_LOCAL_BYPASS=false`로 로컬 우회를 차단하세요.
- `config/reverse-proxy.conf` 파일에는 Nginx/Apache에서 동일 경로를 차단하는 2중 방어 예시가 포함되어 있습니다.

## 데이터 구조

| 테이블 | 항목 |
| --- | --- |
| `INFO_STORE` | 상호, 이전 상호, 업종, 지번/도로명 주소, 영업시간, 휴무일, 룸 수, 이모지, 공식 홈페이지 |
| `INFO_STORE_PRICE` | 시간대별 주대(첫병)·뒷병·TC·RT·WT (만원 단위, 시간대마다 한 행) |
| `INFO_STORE_IMAGE` | 가게 사진 (사진마다 한 행) |

- 세 테이블은 `storeNo`로 연결합니다. 테이블 정의와 컬럼 설명은 `db/store-details.sql`에 있습니다.
- 서버 시작 시와 이후 60초마다 다시 읽습니다. 읽기에 실패하면 마지막으로 읽은 데이터를 유지합니다.
- `클럽`은 웹사이트에 표시하지 않습니다. 가라오케·퍼블릭은 "정찰제", 텐프로·일프로·정빠는 "멤버십 문의", 호빠는 요금과 "문의" 안내를 표시합니다(`services/storeRepository.js` 위쪽에서 설정).
- 출근부 현황은 `ENTRY_TODAY`에 데이터가 있는 가게만 표시합니다.
- 사진이나 요금 정보가 없는 가게는 이모지와 "요금은 문의해 주세요"로 표시됩니다.
- 사진은 `npm run upload-images -- <storeNo> <사진 폴더 또는 파일>`로 DB에 올립니다. `main.*` 파일이 대표 이미지이고, 나머지는 이름 순서로 갤러리에 표시됩니다. 같은 이름으로 다시 올리면 바뀝니다. 사진은 자동으로 WebP로 변환되고, 긴 변이 1600px보다 크면 1600px로 줄어듭니다.
- `profile.*` 파일은 mnms-prod에서 쓰는 가게 프로필(로고)입니다. 이 사이트에는 나오지 않고, 사진 관리 페이지에서 올리고 지울 수 있습니다.
- 상호를 바꾸면 자동 생성된 페이지 주소도 바뀝니다. 예전 주소를 `services/storeRepository.js`의 `OLD_SLUGS`에 넣으면 새 주소로 이동합니다.
- 담당자는 모든 가게가 같으며 같은 파일의 `MANAGER`에서 바꿉니다.
- 소개글과 검색 키워드는 DB에 저장하지 않고 `services/storeSeo.js`가 상호·주소·업종·이전 상호·요금으로 만듭니다. 가게 정보로 만들 수 없는 키워드는 같은 파일의 `EXTRA_KEYWORDS`에 추가합니다.

## 가게 사진 관리 페이지

- 주소는 `/admin`입니다. 가게별로 사진을 올리고, 순서와 대표 사진을 바꾸고, 삭제할 수 있습니다. 바꾼 내용은 사이트에 바로 반영됩니다.
- `INFO_STORE`의 모든 가게가 나옵니다. 사이트에 올리지 않는 업종(클럽)은 "사이트에 없음"으로 표시합니다.
- 프로필(로고)은 가게마다 한 장이며 512×512 정사각형으로 잘라 `profile.webp`로 저장합니다. 바꾸거나 지우면 mnms-prod에도 반영됩니다.
- `.env`에 `ADMIN_PASSWORD`를 10자 이상으로 넣어야 로그인할 수 있습니다. 비밀번호를 바꾼 뒤에는 서버를 재시작합니다.
- 로그인은 12시간 동안 유지되고, 서버를 재시작하면 다시 로그인해야 합니다. 같은 곳에서 10번 틀리면 15분 동안 막힙니다.
- nginx에서 `proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;`를 설정해야 접속한 사람별로 로그인 실패를 셉니다.

## 번역

- 버튼·제목 같은 고정 문구는 `data/translations.json`에 있습니다.
- 상호, 업종, 주소, 담당자, 요금 시간대 같은 가게 정보는 DB에서 읽은 한국어를 자동 번역합니다. 새 문구는 1분 안에 번역되며, 그 전에는 한국어로 표시합니다.
- 자동 번역은 `@vitalets/google-translate-api`(Google 번역의 비공식 무료 모듈, 키 불필요)를 사용합니다. 실패하면 10분 뒤 다시 시도합니다.
- 자동 번역 결과는 `data/translation-cache.json`에 저장해 재시작 후에도 다시 요청하지 않습니다. 서버가 만드는 파일이라 git에 올리지 않으며, 지우면 다시 번역합니다.
- 번역이 어색하면 `data/store-translations.json`의 `terms`에 `"한국어": { "en": "", "zh": "", "ja": "" }`를 추가합니다. 자동 번역보다 우선합니다.
- 같은 파일의 `stores`는 가게 하나에만 쓰는 상호·키워드 번역입니다. 함께 적힌 한국어 `name`이 DB와 같을 때만 쓰고, DB가 바뀌면 자동 번역을 씁니다.
