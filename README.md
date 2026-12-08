# DKade 백업

나루(https://mistynocturn.naru.pub)에 만든 비공개 OC 아카이브의 백업입니다.

- `site/` : 사이트 코드. `_naru/` 는 서버 코드(DB 구조, 저장·조회 로직), 나머지는 화면 파일입니다.
- `media/` : 사이트가 쓰는 이미지 보관함. 사이트의 [깃헙에서 선택하기]가 이 폴더를 읽습니다. 자세한 규칙은 `media/README.md`.
- `fetch-site.ps1` : 나루에서 화면 파일을 내려받아 `site/` 를 최신으로 갱신합니다.
- 글과 설정(데이터)은 사이트의 백업 창에서 받은 `.json` 으로 따로 보관하세요. 코드에는 들어 있지 않습니다.

## 갱신 방법
1. PowerShell에서 이 폴더로 이동해 `.\fetch-site.ps1` 실행
2. GitHub Desktop(또는 git)에서 Commit → Push

## 주의
데이터 `.json` 에는 비밀 글과 잠금 글이 들어 있으니, 저장소가 공개(Public)라면 올리지 마세요.
`media/` 의 이미지도 공개 주소로 보이니, 숨겨야 할 이미지는 올리지 마세요.
