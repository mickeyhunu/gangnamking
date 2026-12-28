const fs = require('fs');
const path = require('path');
const { fetchStores } = require('./storeRepository');
const { translateMissing } = require('./translationService');

const translationsPath = path.join(__dirname, '..', 'data', 'translations.json');
const REFRESH_INTERVAL_MS = 60 * 1000;
const RETRY_INTERVAL_MS = 5 * 1000;

let shops = [];
let unlistedStores = [];
let translations = {};
let isWatching = false;
let missingTranslations = null;

function loadTranslations() {
  try {
    translations = JSON.parse(fs.readFileSync(translationsPath, 'utf-8'));
  } catch (error) {
    console.error('[dataStore] Failed to read translations.json:', error.message);
  }
}

async function loadShops() {
  try {
    const { shops: nextShops, unlistedStores: nextUnlistedStores, missing } = await fetchStores();

    if (nextShops.length) {
      shops = nextShops;
      unlistedStores = nextUnlistedStores;
      missingTranslations = missing;
    } else {
      console.error('[dataStore] INFO_STORE returned no stores; keeping previous data.');
    }
  } catch (error) {
    console.error('[dataStore] Failed to load stores; keeping previous data:', error.message);
  }
}

// 동시에 요청해도 차례대로 읽어 오래된 데이터가 새 데이터를 덮지 않게 합니다.
let lastRefresh = Promise.resolve();

function refreshShops() {
  lastRefresh = lastRefresh.then(loadShops);
  return lastRefresh;
}

async function translateNewTexts() {
  if (missingTranslations && await translateMissing(missingTranslations)) {
    await refreshShops();
  }
}

function scheduleRefresh() {
  // 아직 한 번도 읽지 못했다면 더 자주 다시 시도합니다.
  setTimeout(async () => {
    await refreshShops();
    await translateNewTexts();
    scheduleRefresh();
  }, shops.length ? REFRESH_INTERVAL_MS : RETRY_INTERVAL_MS).unref();
}

async function initializeDataStore() {
  loadTranslations();
  await refreshShops();

  if (!isWatching) {
    fs.watchFile(translationsPath, { interval: 1000 }, loadTranslations);
    isWatching = true;
    // 번역을 기다리지 않고 서버를 먼저 시작합니다.
    translateNewTexts().finally(scheduleRefresh);
  }
}

function getShops() {
  return shops;
}

/** 웹사이트에 올리지 않는 가게 (사진 관리 페이지용) */
function getUnlistedStores() {
  return unlistedStores;
}

/** 상호가 바뀐 가게의 예전 주소(id)로 들어온 경우 현재 가게를 찾습니다. */
function findRedirectShop(identifier) {
  return shops.find((shop) => shop.oldSlugs.includes(identifier)) || null;
}

function getTranslations() {
  return translations;
}

module.exports = {
  initializeDataStore,
  refreshShops,
  getShops,
  getUnlistedStores,
  findRedirectShop,
  getTranslations,
};
