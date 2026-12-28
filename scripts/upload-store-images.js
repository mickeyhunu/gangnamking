// 사용법: npm run upload-images -- <storeNo> <사진 폴더 또는 파일>
// 사진은 WebP로 바꿔 저장합니다(1.jpg → 1.webp). 같은 이름의 사진은 바꾸고, 새 이름은 추가합니다.
// main.* 파일이 대표 이미지입니다.
const fs = require('fs');
const path = require('path');
const { pool } = require('../config/db');
const { getMimeType } = require('../services/storeImageService');
const { convertToWebp } = require('../services/storeImageEditor');

function findImageFiles(source) {
  const files = fs.statSync(source).isDirectory()
    ? fs.readdirSync(source).map((name) => path.join(source, name))
    : [source];

  return files.filter((file) => getMimeType(file) && fs.statSync(file).isFile());
}

function toWebpName(file) {
  return `${path.parse(file).name}.webp`;
}

function findDuplicateName(files) {
  const names = files.map((file) => toWebpName(file).toLowerCase());
  return names.find((name, index) => names.indexOf(name) !== index);
}

function toKilobytes(bytes) {
  return `${Math.ceil(bytes / 1024)}KB`;
}

async function uploadImages(storeNo, source) {
  const [[store]] = await pool.query(
    'SELECT storeName FROM chatBot_DB.INFO_STORE WHERE storeNo = ?',
    [storeNo]
  );

  if (!store) {
    throw new Error(`INFO_STORE에 storeNo ${storeNo} 가게가 없습니다.`);
  }

  const files = findImageFiles(source);
  const duplicateName = findDuplicateName(files);

  if (!files.length) {
    throw new Error(`올릴 사진이 없습니다: ${source}`);
  }

  if (duplicateName) {
    throw new Error(`확장자만 다른 같은 이름의 사진이 있습니다. 이름을 바꿔 주세요: ${duplicateName}`);
  }

  for (const file of files) {
    const image = await convertToWebp(fs.readFileSync(file)).catch((error) => {
      throw new Error(`${error.message} (${file})`);
    });

    await pool.query(
      `INSERT INTO chatBot_DB.INFO_STORE_IMAGE (storeNo, fileName, image) VALUES (?, ?, ?) AS new
       ON DUPLICATE KEY UPDATE image = new.image`,
      [storeNo, toWebpName(file), image]
    );
    console.log(
      `${store.storeName}: ${path.basename(file)} → ${toWebpName(file)}`
      + ` (${toKilobytes(fs.statSync(file).size)} → ${toKilobytes(image.length)})`
    );
  }
}

const [storeNo, source] = process.argv.slice(2);

if (!/^\d+$/.test(storeNo || '') || !source) {
  console.error('사용법: npm run upload-images -- <storeNo> <사진 폴더 또는 파일>');
  process.exitCode = 1;
  pool.end();
} else {
  uploadImages(Number(storeNo), source)
    .catch((error) => {
      console.error(error.message);
      process.exitCode = 1;
    })
    .finally(() => pool.end());
}
