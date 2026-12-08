-- 게시판 안의 소분류(카테고리). 문서 하나에 하나.
ALTER TABLE entries ADD COLUMN category TEXT NOT NULL DEFAULT '';

-- 이미 들어 있는 문서는 태그/정보 항목을 보고 채운다. (나중에 수정 화면에서 바꿀 수 있다)
UPDATE entries SET category = CASE
  WHEN tags LIKE 'DM%' THEN 'DM'
  WHEN tags LIKE 'IF%' THEN 'IF'
  WHEN tags LIKE 'AU%' THEN 'AU'
  ELSE 'ETC' END
WHERE section = 'archive';

UPDATE entries SET category = CASE
  WHEN tags LIKE 'NOCTEA%' THEN 'NOCTEA'
  WHEN tags LIKE 'BINI%' THEN 'BINI'
  WHEN tags LIKE 'PICREW & NEKA%' THEN 'PICREW & NEKA'
  WHEN tags LIKE 'COMMISSION%' THEN 'COMMISSION'
  WHEN tags LIKE 'GIVEN%' THEN 'GIVEN'
  ELSE 'ETC' END
WHERE section = 'gallery';

UPDATE entries SET category = CASE
  WHEN fields LIKE '분류: SERIES%' THEN 'SERIES'
  WHEN fields LIKE '분류: SHORT%' THEN 'SHORT'
  WHEN fields LIKE '분류: SETTING%' THEN 'SETTING'
  ELSE 'ETC' END
WHERE section = 'writings';

UPDATE entries SET category = CASE
  WHEN fields LIKE '유형: PERSONAL%' THEN 'Checklist'
  ELSE 'Pair template' END
WHERE section = 'checklist';
