-- 웹사이트 전용 가게 정보. 기본 정보(상호, 주소, 영업시간 등)는 INFO_STORE에 있습니다.

-- INFO_STORE에 추가한 컬럼 (이미 있으면 실행하지 않습니다)
ALTER TABLE chatBot_DB.INFO_STORE
  ADD COLUMN officialHomepage VARCHAR(255) NULL COMMENT '공식 홈페이지';

CREATE TABLE IF NOT EXISTS chatBot_DB.INFO_STORE_PRICE (
  storeNo   INT          NOT NULL COMMENT 'INFO_STORE.storeNo',
  sortOrder INT          NOT NULL COMMENT '표시 순서 (첫 번째가 대표 요금)',
  timeLabel VARCHAR(50)  NOT NULL COMMENT '시간대 예: 오후 9시 이전',
  basePrice DECIMAL(6,1) NOT NULL COMMENT '주대 (만원). 뒷병이 있으면 첫병 가격',
  extraBottlePrice DECIMAL(6,1) NULL COMMENT '뒷병 주대 (만원, 구분이 없으면 NULL)',
  tc        DECIMAL(6,1) NULL COMMENT 'TC (만원, NULL이면 "로테이션 문의"로 표시)',
  rt        DECIMAL(6,1) NULL COMMENT 'RT (만원, 없으면 NULL)',
  wt        DECIMAL(6,1) NULL COMMENT 'WT (만원, 없으면 NULL)',
  PRIMARY KEY (storeNo, sortOrder)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '웹사이트 가게 요금';

CREATE TABLE IF NOT EXISTS chatBot_DB.INFO_STORE_IMAGE (
  storeNo   INT          NOT NULL COMMENT 'INFO_STORE.storeNo',
  fileName  VARCHAR(100) NOT NULL COMMENT '사진 이름 (main.*가 대표 이미지, 나머지는 이름 순서로 표시)',
  image     MEDIUMBLOB   NOT NULL COMMENT '사진 파일 (최대 16MB)',
  updatedAt TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),
  PRIMARY KEY (storeNo, fileName)
) DEFAULT CHARSET = utf8mb4 COLLATE = utf8mb4_0900_ai_ci COMMENT = '웹사이트 가게 사진';
