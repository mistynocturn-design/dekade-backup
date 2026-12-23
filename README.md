# DKade Archive — 읽기 전용 백업 사이트

나루(https://mistynocturn.naru.pub)의 사이트를 그대로 옮겨 둔 **읽기 전용 정적 백업**입니다.
열리는 주소: https://mistynocturn-design.github.io/dekade-backup/

## 구조

- `index.html` — 나루 사이트와 같은 화면. 나루 SDK 주소만 `shim/naru-static.js` 로 바꿔 끼웠습니다.
- `shim/naru-static.js` — 서버 대신 `data/backup.json` 을 읽어 주는 대체품. 보기 전용이라 저장·수정은 모두 막혀 있습니다.
- `data/backup.json` — 사이트의 [백업] → [전체 백업 (.json)] 파일 (모든 글·설정·롤플레이 기록).
- `css/`, `js/`, `assets/` — 나루에서 받아 온 화면 파일 (`launch.ps1` 이 채웁니다).
- `media/` — 이미지·글꼴·음악 파일.
- `site/` — 예전 코드 복사본 (참고용, 나루 서버 코드 `_naru/` 포함). `fetch-site.ps1` 은 옛 도구입니다.

## 새로 고치는 법

1. 나루 사이트에 오너로 들어가 [백업] → [전체 백업 (.json)] 을 눌러 파일을 받습니다. (다운로드 폴더에 `dkade-backup-날짜.json`)
2. PowerShell 에서 이 폴더로 이동해 `.\launch.ps1` 실행. (파일이 다른 곳에 있으면 `.\launch.ps1 -Json "경로\파일.json"`)
3. GitHub Desktop 에서 Commit → Push.

## 주의

- **공개 저장소입니다.** `data/backup.json` 에는 비밀(SECRET) 글과 비밀번호 글이 모두 그대로 들어 있어 누구든 볼 수 있습니다. (문서별 비밀번호 해시는 `launch.ps1` 이 비웁니다.) 다시 감추고 싶으면 저장소를 Private 으로 바꾸거나 `data/backup.json` 을 지우세요.
- 원본 `.json` 은 올리지 않도록 `.gitignore` 에 넣어 두었습니다.
