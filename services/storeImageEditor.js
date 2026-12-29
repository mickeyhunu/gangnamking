const path = require('path');
const sharp = require('sharp');
const { pool } = require('../config/db');
const { PROFILE_CONDITION, STORE_PHOTO_CONDITION } = require('./storeImageService');

const ALLOWED_FORMATS = ['jpeg', 'png', 'webp', 'gif', 'heif'];
const MAX_IMAGE_BYTES = 16 * 1024 * 1024 - 1;
const MAX_DIMENSION = 1600;
const PROFILE_SIZE = 512;
const MAX_IMAGES_PER_STORE = 60;
const WEBP_QUALITY = 82;

/** 관리 페이지에 그대로 보여줄 수 있는 오류 */
class ImageEditError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

async function readMetadata(original) {
  let metadata;

  try {
    metadata = await sharp(original).metadata();
  } catch (error) {
    throw new ImageEditError('사진 파일을 열 수 없습니다.');
  }

  if (!ALLOWED_FORMATS.includes(metadata.format)) {
    throw new ImageEditError('JPG, PNG, WebP, GIF, AVIF 사진만 올릴 수 있습니다.');
  }

  return metadata;
}

async function convertToWebp(original) {
  const { format, width, height, pages = 1, pageHeight = height } = await readMetadata(original);

  // 이미 WebP인 사진을 다시 압축하면 화질만 떨어집니다.
  if (format === 'webp' && Math.max(width, pageHeight) <= MAX_DIMENSION) {
    return original;
  }

  let converted;

  try {
    const image = sharp(original, { animated: pages > 1 });

    // 휴대폰 사진의 회전 정보를 실제 방향으로 적용합니다. 움직이는 이미지에는 회전 정보가 없습니다.
    converted = await (pages > 1 ? image : image.rotate())
      .resize({ width: MAX_DIMENSION, height: MAX_DIMENSION, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch (error) {
    throw new ImageEditError('사진을 변환할 수 없습니다. 파일이 손상되었을 수 있습니다.');
  }

  if (converted.length > MAX_IMAGE_BYTES) {
    throw new ImageEditError('16MB보다 큰 사진은 저장할 수 없습니다.');
  }

  return converted;
}

/** 프로필은 가운데를 정사각형으로 잘라 저장합니다. */
async function convertToProfile(original) {
  await readMetadata(original);

  try {
    return await sharp(original)
      .rotate()
      .resize({ width: PROFILE_SIZE, height: PROFILE_SIZE, fit: 'cover' })
      .webp({ quality: WEBP_QUALITY })
      .toBuffer();
  } catch (error) {
    throw new ImageEditError('사진을 변환할 수 없습니다. 파일이 손상되었을 수 있습니다.');
  }
}

// 같은 가게의 변경은 한 번에 하나씩 처리합니다.
const queues = new Map();

function runInOrder(storeNo, task) {
  const result = (queues.get(storeNo) || Promise.resolve()).then(task);
  const settled = result.catch(() => {}).then(() => {
    if (queues.get(storeNo) === settled) {
      queues.delete(storeNo);
    }
  });
  queues.set(storeNo, settled);
  return result;
}

function runTransaction(storeNo, edit) {
  return runInOrder(storeNo, async () => {
    const connection = await pool.getConnection();

    try {
      await connection.beginTransaction();
      await edit(connection);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  });
}

function editImages(storeNo, edit) {
  return runTransaction(storeNo, async (connection) => {
    const [rows] = await connection.query(
      `SELECT fileName FROM chatBot_DB.INFO_STORE_IMAGE WHERE storeNo = ? AND ${STORE_PHOTO_CONDITION} FOR UPDATE`,
      [storeNo]
    );
    await edit(connection, rows.map((row) => row.fileName));
  });
}

function getOrderedName(index, extension = '.webp') {
  return `${index === 0 ? 'main' : String(index).padStart(2, '0')}${extension}`;
}

/** 순서대로 main, 01, 02 …로 이름을 바꿉니다. 첫 번째가 대표 사진이 됩니다. */
async function renameInOrder(connection, storeNo, fileNames) {
  const moves = fileNames
    .map((from, index) => ({ from, temporary: `~${index}`, to: getOrderedName(index, path.extname(from)) }))
    .filter(({ from, to }) => from !== to);
  const rename = (from, to) => connection.query(
    'UPDATE chatBot_DB.INFO_STORE_IMAGE SET fileName = ? WHERE storeNo = ? AND fileName = ?',
    [to, storeNo, from]
  );

  // 서로 이름이 겹치지 않게 임시 이름을 거칩니다.
  for (const { from, temporary } of moves) {
    await rename(from, temporary);
  }
  for (const { temporary, to } of moves) {
    await rename(temporary, to);
  }
}

/** 맨 뒤에 추가합니다. 첫 사진이면 대표 사진이 됩니다. */
async function addImage(storeNo, original) {
  const image = await convertToWebp(original);

  await editImages(storeNo, async (connection, fileNames) => {
    if (fileNames.length >= MAX_IMAGES_PER_STORE) {
      throw new ImageEditError(`사진은 가게마다 ${MAX_IMAGES_PER_STORE}장까지 올릴 수 있습니다.`);
    }

    const lastNumber = Math.max(0, ...fileNames.map((name) => parseInt(name, 10) || 0));
    const fileName = getOrderedName(fileNames.length ? lastNumber + 1 : 0);

    await connection.query(
      'INSERT INTO chatBot_DB.INFO_STORE_IMAGE (storeNo, fileName, image) VALUES (?, ?, ?)',
      [storeNo, fileName, image]
    );
  });
}

async function reorderImages(storeNo, orderedNames) {
  await editImages(storeNo, async (connection, fileNames) => {
    const isSameSet = orderedNames.length === fileNames.length
      && new Set(orderedNames).size === fileNames.length
      && fileNames.every((name) => orderedNames.includes(name));

    if (!isSameSet) {
      throw new ImageEditError('다른 곳에서 사진이 바뀌었습니다. 새로고침한 뒤 다시 해 주세요.', 409);
    }

    await renameInOrder(connection, storeNo, orderedNames);
  });
}

async function deleteImage(storeNo, orderedNames, fileName) {
  await editImages(storeNo, async (connection, fileNames) => {
    if (!fileNames.includes(fileName)) {
      throw new ImageEditError('이미 삭제된 사진입니다. 새로고침해 주세요.', 409);
    }

    await connection.query(
      'DELETE FROM chatBot_DB.INFO_STORE_IMAGE WHERE storeNo = ? AND fileName = ?',
      [storeNo, fileName]
    );

    // 대표 사진을 지우면 다음 사진이 대표가 됩니다.
    const remaining = orderedNames.filter((name) => name !== fileName && fileNames.includes(name));

    if (remaining.length === fileNames.length - 1) {
      await renameInOrder(connection, storeNo, remaining);
    }
  });
}

async function removeProfile(connection, storeNo) {
  const [result] = await connection.query(
    `DELETE FROM chatBot_DB.INFO_STORE_IMAGE WHERE storeNo = ? AND ${PROFILE_CONDITION}`,
    [storeNo]
  );
  return result.affectedRows;
}

/** 프로필은 가게마다 한 장이라 새로 올리면 바뀝니다. */
async function saveProfile(storeNo, original) {
  const image = await convertToProfile(original);

  await runTransaction(storeNo, async (connection) => {
    await removeProfile(connection, storeNo);
    await connection.query(
      'INSERT INTO chatBot_DB.INFO_STORE_IMAGE (storeNo, fileName, image) VALUES (?, ?, ?)',
      [storeNo, 'profile.webp', image]
    );
  });
}

async function deleteProfile(storeNo) {
  await runTransaction(storeNo, async (connection) => {
    if (!await removeProfile(connection, storeNo)) {
      throw new ImageEditError('이미 삭제된 프로필입니다. 새로고침해 주세요.', 409);
    }
  });
}

module.exports = {
  ImageEditError,
  MAX_IMAGE_BYTES,
  convertToWebp,
  addImage,
  reorderImages,
  deleteImage,
  saveProfile,
  deleteProfile,
};
