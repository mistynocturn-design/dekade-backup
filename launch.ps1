# DKade 읽기 전용 백업 사이트 만들기



# 하는 일: (1) 나루에서 받은 전체 백업(.json)을 data/backup.json 으로 정리 (2) 나루에서 화면 파일(css·js·assets)을 내려받기 (3) 한 군데 패치



# 사용법: PowerShell 에서 이 폴더로 이동한 뒤  .\launch.ps1



#   · 백업 파일은 사이트 오너 화면의 [백업] → [전체 백업 (.json)] 으로 받아 둔 것을 씁니다.



#     (다운로드 폴더의 가장 최근 dkade-backup-*.json 을 자동으로 찾습니다. 다른 곳에 있으면  .\launch.ps1 -Json "경로\파일.json" )



#   · 끝나면 GitHub Desktop 에서 Commit → Push 하면 https://mistynocturn-design.github.io/dekade-backup/ 에 열립니다.



param([string]$Json = "")



$ErrorActionPreference = "Stop"



$base = "https://mistynocturn.naru.pub"



$root = $PSScriptRoot



[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12







# 0. 필요한 파일이 있는지



foreach ($need in @("index.html", "shim/naru-static.js")) {



  if (-not (Test-Path (Join-Path $root $need))) { Write-Host "$need 가 없어요. Claude가 넣어 준 파일이 이 폴더에 있는지 확인해 주세요." -ForegroundColor Red; exit 1 }



}







# 1. 데이터



if (-not $Json) {



  # 이 폴더(깃헙 폴더)와 다운로드 폴더에서 가장 최근의 dkade-backup-*.json 을 찾는다.



  $dirs = @($root, (Join-Path $env:USERPROFILE "Downloads"))



  $found = $dirs | ForEach-Object { Get-ChildItem $_ -Filter "dkade-backup-*.json" -ErrorAction SilentlyContinue } | Sort-Object LastWriteTime -Descending | Select-Object -First 1



  if ($found) { $Json = $found.FullName }



}



if (-not $Json -or -not (Test-Path $Json)) {



  Write-Host "백업 파일(dkade-backup-*.json)을 찾지 못했어요." -ForegroundColor Red



  Write-Host "사이트에 오너로 접속해 [백업] → [전체 백업 (.json)] 으로 받은 파일을 이 폴더(dekade-backup)에 저장한 뒤 다시 실행해 주세요."



  exit 1



}



Write-Host "백업 파일: $Json"



$text = [IO.File]::ReadAllText($Json, [Text.Encoding]::UTF8)



if ($text -notmatch '"app"\s*:\s*"dkade"') { Write-Host "DKade 백업 파일이 아닌 것 같아요." -ForegroundColor Red; exit 1 }



$docs = ([regex]::Matches($text, '"section"\s*:')).Count



if ($docs -lt 1) { Write-Host "백업 파일에 문서가 하나도 없어요. 다시 받아 주세요." -ForegroundColor Red; exit 1 }



# 문서별 열람 비밀번호의 해시는 공개 저장소에 올리지 않도록 비운다. (백업 사이트는 비밀번호 없이 모두 열립니다)



$text = [regex]::Replace($text, '("lock_hash"\s*:\s*)"[^"]*"', '$1""')



$dataDir = Join-Path $root "data"



New-Item -ItemType Directory -Force -Path $dataDir | Out-Null



[IO.File]::WriteAllText((Join-Path $dataDir "backup.json"), $text, (New-Object Text.UTF8Encoding($false)))



Write-Host ("OK   data/backup.json  (문서 {0}개, {1:N0} KB)" -f $docs, ($text.Length / 1KB)) -ForegroundColor Green







# 2. 화면 파일 (파일 크기가 나루의 최신 파일과 다르면 알려 줍니다)



$files = [ordered]@{



  "css/bgm.css" = 8822

  "css/bottomback.css" = 243



  "css/bgmmin.css" = 1183



  "css/buttons.css" = 4140



  "css/char-narrow.css" = 74



  "css/char-theme.css" = 74



  "css/char.css" = 17061



  "css/characters.css" = 94



  "css/chat.css" = 6753



  "css/chatmemo.css" = 837



  "css/chatpager.css" = 1284



  "css/cover.css" = 1017



  "css/edit.css" = 5665



  "css/gallery.css" = 3650



  "css/gap.css" = 139



  "css/intro.css" = 5605



  "css/lists.css" = 6186



  "css/mobile.css" = 2125



  "css/pairchk.css" = 4844



  "css/paper.css" = 5497



  "css/roleplay.css" = 5775



  "css/stamps.css" = 296



  "css/style.css" = 19971



  "css/trpg.css" = 11243



  "css/trpgedit.css" = 4317



  "css/trpgfold.css" = 712



  "css/trpgfont.css" = 1070



  "css/trpgseries.css" = 6451



  "css/tweaks.css" = 279



  "css/wfix.css" = 692



  "css/world.css" = 6052



  "css/world2.css" = 7971



  "css/writings-tweaks.css" = 548



  "css/writings.css" = 11799



  "assets/clip.webp" = 3252



  "assets/coffee.jpg" = 6573



  "js/app.js" = 74981



  "js/bgm.js" = 23826

  "js/bottomback.js" = 2004



  "js/bgmmin.js" = 2249



  "js/characters.js" = 24661



  "js/chat.js" = 25603



  "js/chatpager.js" = 1673



  "js/checks.js" = 15628



  "js/fonts.js" = 718



  "js/gallery.js" = 7724



  "js/ghpicker.js" = 16381



  "js/imgsource.js" = 4286



  "js/intro.js" = 11222



  "js/mobile.js" = 1663



  "js/paperpw.js" = 3678



  "js/roleplay.js" = 27870



  "js/scroll.js" = 492



  "js/trpg.js" = 27845



  "js/trpgedit.js" = 37043



  "js/trpgfold.js" = 3265



  "js/trpgparse.js" = 2644



  "js/trpgseries.js" = 6732



  "js/upload.js" = 3725



  "js/util.js" = 5310



  "js/wlist.js" = 5677



  "js/world.js" = 33489



  "js/writings.js" = 36986



}



$ticks = [DateTime]::UtcNow.Ticks



$fail = 0; $warn = 0



foreach ($f in $files.Keys) {



  $dest = Join-Path $root $f



  New-Item -ItemType Directory -Force -Path (Split-Path $dest) | Out-Null



  try {



    Invoke-WebRequest -Uri "$base/${f}?nocache=$ticks" -OutFile $dest -UseBasicParsing



    $size = (Get-Item $dest).Length



    if ($size -ne $files[$f]) { Write-Host "WARN $f  (받은 크기 $size, 기대 크기 $($files[$f]) - 나루에서 고친 뒤라면 정상일 수 있어요)" -ForegroundColor Yellow; $warn++ }



  } catch {



    Write-Host "FAIL $f  ($($_.Exception.Message))" -ForegroundColor Red



    $fail++



  }



}



if ($fail -gt 0) { Write-Host "`n$fail 개를 받지 못했어요. 인터넷 연결을 확인하고 다시 실행해 주세요." -ForegroundColor Red; exit 1 }



Write-Host ("OK   화면 파일 {0}개" -f $files.Count) -ForegroundColor Green







# 3. 패치: 갤러리 목록에서 비밀번호 글의 썸네일도 가리지 않고 보여 주기



$app = Join-Path $root "js/app.js"



$js = [IO.File]::ReadAllText($app, [Text.Encoding]::UTF8)



$old = 'e.visibility === "locked" && !state.owner'



if ($js.Contains($old)) {



  $js = $js.Replace($old, 'false')



  [IO.File]::WriteAllText($app, $js, (New-Object Text.UTF8Encoding($false)))



  Write-Host "OK   js/app.js 패치 완료" -ForegroundColor Green



} else {



  Write-Host "WARN js/app.js 에서 패치할 줄을 못 찾았어요. 갤러리의 비밀번호 글 썸네일이 자물쇠로만 보일 수 있어요." -ForegroundColor Yellow



}







Write-Host "`n끝! 이제 GitHub Desktop 에서 Commit → Push 하세요." -ForegroundColor Cyan



Write-Host "열리는 주소: https://mistynocturn-design.github.io/dekade-backup/"



