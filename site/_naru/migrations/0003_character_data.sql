-- 인물 문서의 구조화된 데이터(JSON 문자열)를 담는 열
ALTER TABLE entries ADD COLUMN data TEXT NOT NULL DEFAULT '';
