const path = require('path');
const { pool } = require('../config/db');

const MIME_TYPES = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
};
// profile.*는 mnms-prod의 가게 프로필(로고)이라 가게 사진과 따로 다룹니다.
const PROFILE_CONDITION = "fileName LIKE 'profile.%'";
const STORE_PHOTO_CONDITION = `NOT (${PROFILE_CONDITION})`;
const LIST_QUERY = 'SELECT storeNo, fileName, updatedAt FROM chatBot_DB.INFO_STORE_IMAGE';
const IMAGE_QUERY = 'SELECT image FROM chatBot_DB.INFO_STORE_IMAGE WHERE storeNo = ? AND fileName = ?';

const MAX_CACHE_BYTES = 100 * 1024 * 1024;

// 이미지별 버전. 목록에 있는 이미지만 요청을 받습니다.
let versions = new Map();
// 한 번 읽은 이미지는 메모리에 두고 다시 사용합니다. 용량을 넘으면 먼저 읽은 것부터 지웁니다.
const cache = new Map();

function getMimeType(fileName) {
  return MIME_TYPES[path.extname(fileName).toLowerCase()] || null;
}

function isMainImage(fileName) {
  return fileName.toLowerCase().startsWith('main.');
}

function isProfileImage(fileName) {
  return fileName.toLowerCase().startsWith('profile.');
}

/** 대표 이미지(main.*)를 맨 앞에 두고 나머지는 파일 이름 순서로 정렬합니다. */
function compareImages(a, b) {
  return Number(isMainImage(b.fileName)) - Number(isMainImage(a.fileName))
    || a.fileName.localeCompare(b.fileName, undefined, { numeric: true, sensitivity: 'base' });
}

/** 가게 번호별 사진 주소 목록(photos)과 프로필 주소(profiles). 이미지 자체는 요청이 올 때만 읽습니다. */
async function fetchStoreImageUrls() {
  const [rows] = await pool.query(LIST_QUERY);
  const photos = new Map();
  const profiles = new Map();
  const nextVersions = new Map();

  rows.filter((row) => getMimeType(row.fileName)).sort(compareImages).forEach((row) => {
    // 이미지를 바꾸면 v가 달라져 브라우저가 새 이미지를 받습니다.
    const version = new Date(row.updatedAt).getTime().toString(36);
    const url = `/shop-images/${row.storeNo}/${encodeURIComponent(row.fileName)}?v=${version}`;
    nextVersions.set(`${row.storeNo}/${row.fileName}`, version);

    if (isProfileImage(row.fileName)) {
      profiles.set(row.storeNo, url);
    } else {
      photos.set(row.storeNo, [...(photos.get(row.storeNo) || []), url]);
    }
  });

  cache.forEach((image, key) => {
    if (nextVersions.get(key) !== image.version) {
      cache.delete(key);
    }
  });
  versions = nextVersions;

  return { photos, profiles };
}

function saveToCache(key, image) {
  cache.set(key, image);
  let total = 0;
  cache.forEach((item) => { total += item.data.length; });

  for (const [oldKey, item] of cache) {
    if (total <= MAX_CACHE_BYTES) {
      break;
    }
    cache.delete(oldKey);
    total -= item.data.length;
  }
}

async function fetchStoreImage(storeNo, fileName) {
  const key = `${storeNo}/${fileName}`;
  const version = versions.get(key);

  if (!version) {
    return null;
  }

  if (cache.has(key)) {
    return cache.get(key);
  }

  const [rows] = await pool.query(IMAGE_QUERY, [Number(storeNo), fileName]);

  if (!rows.length) {
    return null;
  }

  const image = { version, mimeType: getMimeType(fileName), data: rows[0].image };
  saveToCache(key, image);
  return image;
}

module.exports = {
  PROFILE_CONDITION,
  STORE_PHOTO_CONDITION,
  getMimeType,
  fetchStoreImageUrls,
  fetchStoreImage,
};
