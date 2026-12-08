-- 큰 문서(대화 기록 등)는 요청 하나에 다 담을 수 없어, 조각으로 나눠 올린 뒤 저장할 때 합친다.
CREATE TABLE IF NOT EXISTS entry_staging (
  upload TEXT NOT NULL,
  idx INTEGER NOT NULL,
  part TEXT NOT NULL,
  created_at INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (upload, idx)
);
