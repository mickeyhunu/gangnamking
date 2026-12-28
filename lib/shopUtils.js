const { LANGUAGE_LOCALES, DEFAULT_LANGUAGE, AREA_FILTER_DEFAULTS } = require('./constants');
const { getShops } = require('../services/dataStore');

const SEOUL_PROXIMITY_RANK = (() => {
  const proximityGroups = [
    ['서울', '서울특별시'],
    ['경기', '경기도'],
    ['인천', '인천광역시'],
    ['강원', '강원도'],
    ['세종', '세종특별자치시'],
    ['충북', '충청북도'],
    ['충남', '충청남도'],
    ['대전', '대전광역시'],
    ['전북', '전라북도'],
    ['전남', '전라남도'],
    ['광주', '광주광역시'],
    ['경북', '경상북도'],
    ['대구', '대구광역시'],
    ['울산', '울산광역시'],
    ['경남', '경상남도'],
    ['부산', '부산광역시', '부산'],
    ['제주', '제주특별자치도', '제주도'],
  ];

  return proximityGroups.reduce((acc, names, index) => {
    names.forEach((name) => {
      acc[name] = index;
    });
    return acc;
  }, {});
})();

function getSeoulProximityRank(cityName) {
  if (typeof cityName !== 'string') {
    return Number.POSITIVE_INFINITY;
  }

  const normalized = cityName.trim();

  if (!normalized) {
    return Number.POSITIVE_INFINITY;
  }

  if (Object.prototype.hasOwnProperty.call(SEOUL_PROXIMITY_RANK, normalized)) {
    return SEOUL_PROXIMITY_RANK[normalized];
  }

  return Number.POSITIVE_INFINITY;
}

/** 시, 군, 구 순서로 정렬하기 위한 값 */
function getDistrictTypeRank(district) {
  const rank = ['시', '군', '구'].indexOf(district.slice(-1));
  return rank === -1 ? 3 : rank;
}

function buildAreaFilterConfig(translation, lang) {
  const locale = LANGUAGE_LOCALES[lang] || LANGUAGE_LOCALES[DEFAULT_LANGUAGE];
  const collator = new Intl.Collator(locale, { sensitivity: 'base' });
  const cityMap = new Map();

  // 순서는 한국어 지역명으로 정하고, 표시는 가게 카드와 같은 언어로 해야 필터가 동작합니다.
  getShops().forEach((shop) => {
    if (!shop.region) {
      return;
    }

    const localized = { ...shop, ...(shop.translations[lang] || {}) };

    if (!cityMap.has(shop.region)) {
      cityMap.set(shop.region, { label: localized.region, districts: new Map() });
    }

    if (shop.district) {
      cityMap.get(shop.region).districts.set(shop.district, localized.district);
    }
  });

  const cities = [...cityMap.entries()]
    .sort(([nameA, a], [nameB, b]) => {
      const rankA = getSeoulProximityRank(nameA);
      const rankB = getSeoulProximityRank(nameB);

      return rankA === rankB ? collator.compare(a.label, b.label) : (rankA < rankB ? -1 : 1);
    })
    .map(([, { label, districts }]) => ({
      value: label,
      label,
      districts: [...districts.entries()]
        .sort(([nameA, a], [nameB, b]) => (
          getDistrictTypeRank(nameA) - getDistrictTypeRank(nameB) || collator.compare(a, b)
        ))
        .map(([, district]) => district),
    }));

  const config = (translation && translation.quickRegions) || {};
  const heroFilters = translation && translation.hero && translation.hero.filters;
  const allLabelFromTranslation =
    heroFilters && typeof heroFilters.all === 'string'
      ? heroFilters.all.trim()
      : '';

  return {
    allLabel: allLabelFromTranslation || AREA_FILTER_DEFAULTS.all,
    nationwideLabel: config.nationwide || AREA_FILTER_DEFAULTS.nationwide,
    cities,
  };
}

function localizeShop(shop, lang) {
  if (!shop || typeof shop !== 'object') {
    return shop;
  }

  let localized = { ...shop };

  if (lang !== DEFAULT_LANGUAGE) {
    const translation = shop.translations && shop.translations[lang];

    if (translation && typeof translation === 'object') {
      localized = {
        ...localized,
        ...translation,
        manager: {
          ...(shop.manager || {}),
          ...(translation.manager || {}),
        },
      };
    }
  }

  localized.imageAlt = `${localized.name} 이미지`;
  localized.gallery = shop.images.map((src) => ({ src, alt: localized.imageAlt }));
  localized.image = shop.images[0] || null;
  // 지도 주소 검색은 언어와 관계없이 한국어 주소로 합니다.
  localized.searchAddress = shop.address;

  return localized;
}

function findShopByIdentifier(shops, identifier) {
  if (!Array.isArray(shops)) {
    return null;
  }

  const normalizedIdentifier = typeof identifier === 'string' ? identifier.trim() : '';

  if (!normalizedIdentifier) {
    return null;
  }

  for (const shop of shops) {
    if (!shop || typeof shop !== 'object') {
      continue;
    }

    if (shop.id === normalizedIdentifier) {
      return shop;
    }

    const translations = shop.translations;

    if (!translations || typeof translations !== 'object') {
      continue;
    }

    for (const translation of Object.values(translations)) {
      if (!translation || typeof translation !== 'object') {
        continue;
      }

      const translationId = typeof translation.id === 'string' ? translation.id.trim() : '';

      if (translationId && translationId === normalizedIdentifier) {
        return shop;
      }
    }
  }

  return null;
}

module.exports = {
  buildAreaFilterConfig,
  localizeShop,
  findShopByIdentifier,
};
