# 나루 사이트의 화면 파일(html, js, css, 이미지)을 이 폴더의 site/ 로 내려받습니다.
# 사용법: PowerShell에서 이 폴더로 이동한 뒤  .\fetch-site.ps1
# 서버 코드(site/_naru)는 공개 주소가 없어서 따로 복사해 두었습니다. 서버 코드를 고쳤다면 Claude에게 다시 복사해 달라고 하세요.
$ErrorActionPreference = "Stop"
$base = "https://mistynocturn.naru.pub"
$root = Join-Path $PSScriptRoot "site"
$files = @(
  "index.html", "admin.html", "robots.txt", "assets/clip.webp",
  "css/bgm.css", "css/bgmmin.css", "css/char-narrow.css", "css/char-theme.css", "css/char.css",
  "css/characters.css", "css/chat.css", "css/chatpager.css", "css/edit.css", "css/intro.css",
  "css/lists.css", "css/mobile.css", "css/stamps.css", "css/style.css", "css/tweaks.css",
  "js/app.js", "js/bgm.js", "js/bgmmin.js", "js/characters.js", "js/chat.js", "js/chatpager.js",
  "js/fonts.js", "js/intro.js", "js/mobile.js", "js/scroll.js", "js/upload.js", "js/util.js"
)
$fail = 0
foreach ($f in $files) {
  $dest = Join-Path $root $f
  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null
  try {
    Invoke-WebRequest -Uri "$base/$f" -OutFile $dest -UseBasicParsing
    Write-Host "OK   $f"
  } catch {
    Write-Host "FAIL $f  ($($_.Exception.Message))" -ForegroundColor Red
    $fail++
  }
}
if ($fail -eq 0) { Write-Host "`n전부 내려받았어요 ($($files.Count)개)." -ForegroundColor Green }
else { Write-Host "`n$fail 개를 받지 못했어요. 위의 FAIL 줄을 확인해 주세요." -ForegroundColor Yellow }
