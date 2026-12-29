const { pool } = require('../config/db');
const { fetchStoreImageUrls } = require('./storeImageService');
const {
  buildDescription,
  buildForeignDescription,
  buildKeywords,
  getDong,
  getStreet,
} = require('./storeSeo');
const { FOREIGN_LANGUAGES, createTranslator } = require('./translationService');

const STORE_QUERY = `
  SELECT storeNo, location, storeName, storeOldName, industryCode, roomCount,
         storeAddress, storeNewAddress, storeEmoji, is24h, openTime, closeTime, closedDays,
         officialHomepage
    FROM chatBot_DB.INFO_STORE
   ORDER BY storeNo ASC`;
const PRICE_QUERY = 'SELECT * FROM chatBot_DB.INFO_STORE_PRICE ORDER BY storeNo ASC, sortOrder ASC';

// INFO_STORE에는 있지만 웹사이트에는 올리지 않는 업종. 사진 관리 페이지에는 나옵니다.
const EXCLUDED_CATEGORIES = ['클럽'];

// 업종별 요금 안내 문구 (translations.json의 shop.pricing.notes). 등록된 요금이 있으면 함께 보여줍니다.
const CATEGORY_PRICE_NOTES = {
  가라오케: 'fixed',
  퍼블릭: 'fixed',
  호빠: 'inquiry',
  정빠: 'membership',
  텐프로: 'membership',
  일프로: 'membership',
};

// 모든 가게에 공통으로 표시하는 담당자
const MANAGER = { name: '지우 대표', phone: '010-5733-8710', kakao: '@gangnamking98' };

// 검색엔진이나 공유 링크에 남아 있는 예전 상세 페이지 주소. 들어오면 storeNo 가게의 현재 주소로 이동합니다.
const OLD_SLUGS = {
  1: ['강남-달리는토끼-하이퍼블릭'],
  2: ['강남-엘리트(사라있네)-하이퍼블릭'],
  101: [
    '강남-디저트(퍼펙트)-하이퍼블릭',
    'gangnam-desert-karaoke-hyperpublic',
    '江南-DESERT-卡拉OK-超級公關',
    '江南-デザート-カラオケ-ハイパーパブリック',
  ],
};

const REGION = { ko: '서울', en: 'Seoul', zh: '首爾', ja: 'ソウル' };

// 새로운 동의 가게가 추가되면 여기에 등록합니다. 없는 동은 LOCATION_DISTRICTS로 구를 추정합니다.
const DONG_DISTRICTS = {
  역삼동: '강남구',
  논현동: '강남구',
  삼성동: '강남구',
  대치동: '강남구',
  신사동: '강남구',
  청담동: '강남구',
  잠원동: '서초구',
  석촌동: '송파구',
};

const LOCATION_DISTRICTS = { 강남: '강남구', 잠실: '송파구' };

const DAYS = {
  월: { en: 'Mon', zh: '週一', ja: '月' },
  화: { en: 'Tue', zh: '週二', ja: '火' },
  수: { en: 'Wed', zh: '週三', ja: '水' },
  목: { en: 'Thu', zh: '週四', ja: '木' },
  금: { en: 'Fri', zh: '週五', ja: '金' },
  토: { en: 'Sat', zh: '週六', ja: '土' },
  일: { en: 'Sun', zh: '週日', ja: '日' },
};

const HOURS_TEXT = {
  ko: { allDay: '24시간', nextDay: '익일 ' },
  en: { allDay: 'Open 24 hours', nextDay: 'next day ' },
  zh: { allDay: '24 小時營業', nextDay: '次日 ' },
  ja: { allDay: '24時間営業', nextDay: '翌日 ' },
};

function text(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function splitList(value) {
  return text(value).split(',').map((item) => item.trim()).filter(Boolean);
}

function formatHours(row, lang) {
  const labels = HOURS_TEXT[lang];

  if (Number(row.is24h) === 1) {
    return labels.allDay;
  }

  const open = text(row.openTime).slice(0, 5);
  const close = text(row.closeTime).slice(0, 5);

  if (!open || !close) {
    return '';
  }

  return `${open} ~ ${close <= open ? labels.nextDay : ''}${close}`;
}

/** 브라우저에서 영업 여부를 계산할 때 쓰는 값. closedDays는 0(일)~6(토)입니다. */
function buildSchedule(row, closedDays) {
  return {
    is24h: Number(row.is24h) === 1,
    open: text(row.openTime).slice(0, 5),
    close: text(row.closeTime).slice(0, 5),
    closedDays: closedDays.map((day) => '일월화수목금토'.indexOf(day)).filter((day) => day >= 0),
  };
}

function formatClosedDays(days, lang) {
  if (lang === 'ko') {
    return days.length ? `매주 ${days.join('·')}요일` : '';
  }

  return days.map((day) => (DAYS[day] ? DAYS[day][lang] : day)).join(', ');
}

function formatForeignAddress(lang, district, street, number) {
  if (lang === 'en') {
    return `${number} ${street}, ${district}, Seoul`;
  }

  return lang === 'zh'
    ? `首爾市${district}${street} ${number}`
    : `ソウル特別市 ${district} ${street} ${number}`;
}

function translateLotAddress(store, lang, { translate }) {
  const match = store.lotAddress.match(/^(\S+)\s+(\S+)$/);

  return match && store.isSeoul
    ? formatForeignAddress(lang, translate(store.district, lang), translate(match[1], lang), match[2])
    : translate(store.address, lang);
}

/** 예: "테헤란로70길" → "Teheran-ro 70-gil". 용어집에 없는 도로명은 뜻으로 옮겨지므로 빈 값을 반환합니다. */
function translateStreet(street, lang, { findTerm }) {
  const match = street.match(/^(\S*?로)(?:(\d+)길)?$/);
  const road = match && findTerm(match[1], lang);

  if (!road) {
    return '';
  }

  const branch = match[2];
  return `${road}${branch ? { en: ` ${branch}-gil`, zh: `${branch}街`, ja: `${branch}キル` }[lang] : ''}`;
}

function translateRoadAddress(store, lang, translator) {
  // 예: "테헤란로70길 16" → 도로명 "테헤란로70길", 건물 번호 16
  const match = store.streetAddress.match(/^(\S+)\s+(\S+)$/);
  const street = match && translateStreet(match[1], lang, translator);

  if (!street || !store.isSeoul) {
    return translator.translate(store.roadAddress, lang);
  }

  return formatForeignAddress(lang, translator.translate(store.district, lang), street, match[2]);
}

/** INFO_STORE 한 행을 화면에서 사용하는 가게 객체로 변환합니다. */
function mapStoreRow(row) {
  const storeNo = Number(row.storeNo);
  const name = text(row.storeName);

  const category = text(row.industryCode);

  if (!Number.isInteger(storeNo) || storeNo <= 0 || !name) {
    return null;
  }

  const location = text(row.location);
  const lotAddress = text(row.storeAddress);
  const streetAddress = text(row.storeNewAddress);
  const knownDistrict = DONG_DISTRICTS[lotAddress.split(/\s+/)[0]] || LOCATION_DISTRICTS[location];
  const district = knownDistrict || location;
  const addressPrefix = knownDistrict ? `서울특별시 ${knownDistrict} ` : '';
  const closedDays = splitList(row.closedDays);
  const roomCount = Number(row.roomCount);

  return {
    id: [location, name, category].filter(Boolean).join('-').replace(/[\s/?#%]+/g, '-'),
    storeNo,
    location,
    name,
    oldNames: splitList(row.storeOldName),
    region: REGION.ko,
    district,
    category,
    priceNote: CATEGORY_PRICE_NOTES[category] || null,
    isSeoul: Boolean(knownDistrict),
    lotAddress,
    streetAddress,
    address: lotAddress ? `${addressPrefix}${lotAddress}` : '',
    roadAddress: streetAddress ? `${addressPrefix}${streetAddress}` : '',
    emoji: text(row.storeEmoji),
    officialHomepage: text(row.officialHomepage),
    roomCount: roomCount > 0 ? roomCount : null,
    schedule: buildSchedule(row, closedDays),
    hours: formatHours(row, 'ko'),
    closedDays: formatClosedDays(closedDays, 'ko'),
    foreignSchedule: Object.fromEntries(FOREIGN_LANGUAGES.map((lang) => [
      lang, { hours: formatHours(row, lang), closedDays: formatClosedDays(closedDays, lang) },
    ])),
  };
}

function toPrice(value) {
  return value === null ? null : Number(value);
}

function mapPrices(priceRows) {
  return priceRows.map((row) => ({
    label: row.timeLabel,
    base: Number(row.basePrice),
    extraBottle: toPrice(row.extraBottlePrice),
    tc: toPrice(row.tc),
    rt: toPrice(row.rt),
    wt: toPrice(row.wt),
  }));
}

/** 언어별 가게 정보를 만듭니다. 용어집에 가게별로 직접 쓴 번역이 우선합니다. */
function buildTranslations(store, translator) {
  const { translate, translateTitle, translateName } = translator;

  return Object.fromEntries(FOREIGN_LANGUAGES.map((lang) => {
    const custom = translator.findStoreTranslation(store, lang);
    const name = custom.name || translateName(store.name, lang);
    const oldNames = store.oldNames.map((oldName) => translateName(oldName, lang));
    const district = translate(store.district, lang);
    const category = translateTitle(store.category, lang);

    return [lang, {
      ...custom,
      ...store.foreignSchedule[lang],
      name,
      oldNames,
      region: REGION[lang],
      district,
      category,
      address: translateLotAddress(store, lang, translator),
      roadAddress: translateRoadAddress(store, lang, translator),
      seoKeywords: custom.seoKeywords || [name, ...oldNames],
      description: buildForeignDescription(store, {
        name,
        oldNames,
        district,
        dong: translate(getDong(store), lang),
        street: translateStreet(getStreet(store), lang, translator),
        category,
      }, lang),
      manager: { name: translate(store.manager.name, lang) },
      prices: store.prices.map((price) => ({ ...price, label: translate(price.label, lang) })),
    }];
  }));
}

/** INFO_STORE 기본 정보에 웹사이트 전용 정보를 합칩니다. */
function mergeStoreDetail(store, priceRows, images) {
  const merged = {
    ...store,
    oldSlugs: OLD_SLUGS[store.storeNo] || [],
    manager: MANAGER,
    ...images,
    prices: mapPrices(priceRows),
  };

  return {
    ...merged,
    description: buildDescription(merged),
    seoKeywords: buildKeywords(merged),
  };
}

/** shops는 웹사이트에 올리는 가게, unlistedStores는 사진 관리 페이지에만 나오는 가게입니다. */
async function fetchStores() {
  const [[storeRows], [priceRows], { photos, profiles }] = await Promise.all([
    pool.query(STORE_QUERY),
    pool.query(PRICE_QUERY),
    fetchStoreImageUrls(),
  ]);
  const translator = createTranslator();

  const stores = storeRows.map(mapStoreRow).filter(Boolean);
  const isListed = (store) => !EXCLUDED_CATEGORIES.includes(store.category);

  const getImages = ({ storeNo }) => ({
    images: photos.get(storeNo) || [],
    profileImage: profiles.get(storeNo) || null,
  });

  const shops = stores.filter(isListed).map((store) => {
    const shop = mergeStoreDetail(
      store,
      priceRows.filter((row) => row.storeNo === store.storeNo),
      getImages(store)
    );

    return { ...shop, translations: buildTranslations(shop, translator) };
  });

  const unlistedStores = stores.filter((store) => !isListed(store)).map((store) => ({
    ...store,
    ...getImages(store),
  }));

  return { shops, unlistedStores, missing: translator.missing };
}

module.exports = {
  fetchStores,
};
