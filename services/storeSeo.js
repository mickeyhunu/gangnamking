// 소개글(검색 결과·공유 미리보기)과 검색 키워드를 가게 정보로 만듭니다.
// INFO_STORE나 요금이 바뀌면 다음 새로고침(60초) 때 함께 바뀝니다.

// 가게 정보로는 만들 수 없는 키워드 (예전 상호의 다른 표기, 담당자 이름 등). storeNo별로 추가합니다.
const EXTRA_KEYWORDS = {
  1: [
    '달리는 토끼',
    '강남달리는 토끼',
    '달토하대표',
    '달토소지섭',
    '달토진솔',
    '달토우지호',
    '달토안수정',
    '달토강동원',
  ],
  2: [
    '사라있네기명',
    '사라있네바다',
    '사라있네홍탁',
    '사라있네진우',
    '엘리트기명',
    '엘리트바다',
    '엘리트홍탁',
    '엘리트진우',
  ],
  4: [
    '유엔미',
    '강남유엔미',
    '유앤미권지용',
    '유엔미권지용',
    '유앤미강인한',
    '유앤엔미강인한',
  ],
  5: [
    '도파민유호',
    '도파민정훈',
    '도파민이서진',
  ],
};

const CITY = { en: 'Seoul', zh: '首爾', ja: 'ソウル' };

const PRICE_TEXT = {
  fixed: {
    ko: '정해진 가격으로 운영하는 정찰제입니다.',
    en: 'It operates on a fixed-price basis.',
    zh: '採明碼定價方式經營。',
    ja: '決まった価格で営業する定額制です。',
  },
  membership: {
    ko: '멤버십으로 운영되며, 이용 안내와 예약은 담당자에게 문의해 주세요.',
    en: 'It is run on a membership basis; please contact our representative for details and reservations.',
    zh: '採會員制經營，使用說明與預約請洽負責人。',
    ja: '会員制で運営しており、ご利用案内とご予約は担当者へお問い合わせください。',
  },
  inquiry: {
    ko: '주대와 TC를 확인할 수 있으며, 자세한 요금은 문의로 안내해 드립니다.',
    en: 'Base prices and TC are listed; please contact us for full pricing.',
    zh: '可查看酒水費用與TC，詳細費用請洽詢。',
    ja: '酒代とTCを確認でき、詳しい料金はお問い合わせにてご案内します。',
  },
  rotation: {
    ko: '첫병·뒷병 주대를 확인할 수 있으며, TC는 로테이션에 따라 달라져 문의가 필요합니다.',
    en: 'First-bottle and additional-bottle prices are listed; TC varies by rotation, so please inquire.',
    zh: '可查看首瓶與加點酒水費用，TC依輪替而異，請洽詢。',
    ja: '1本目・2本目以降の酒代を確認でき、TCはローテーションにより異なるためお問い合わせください。',
  },
  bottles: {
    ko: '첫병·뒷병 주대와 TC, 인원별 요금을 미리 확인하고 예약 상담을 받을 수 있습니다.',
    en: 'Check first-bottle and additional-bottle prices, TC and rates by group size before you book.',
    zh: '可事先查看首瓶、加點酒水、TC及各人數費用並洽詢預約。',
    ja: '1本目・2本目以降の酒代、TC、人数別料金を事前に確認し、予約相談ができます。',
  },
  guests: {
    ko: '1인부터 4인까지 인원별 요금을 미리 확인하고 예약 상담을 받을 수 있습니다.',
    en: 'Check rates for one to four guests in advance and ask us about reservations.',
    zh: '可事先查看1至4人的費用並洽詢預約。',
    ja: '1名から4名までの人数別料金を事前に確認し、予約相談ができます。',
  },
  contact: {
    ko: '요금과 예약은 담당자에게 문의해 주세요.',
    en: 'Please contact our representative for pricing and reservations.',
    zh: '費用與預約請洽負責人。',
    ja: '料金とご予約は担当者へお問い合わせください。',
  },
};

function getPriceText({ priceNote, prices }, lang) {
  let type = 'guests';

  if (priceNote === 'fixed' || priceNote === 'membership') {
    type = priceNote;
  } else if (!prices.length) {
    type = 'contact';
  } else if (priceNote) {
    type = priceNote;
  } else if (prices[0].tc === null) {
    type = prices[0].extraBottle === null ? 'contact' : 'rotation';
  } else if (prices[0].extraBottle !== null) {
    type = 'bottles';
  }

  return PRICE_TEXT[type][lang];
}

/** 지번 주소의 첫 단어가 동 이름일 때만 사용합니다. 예: "논현동 18-2" → "논현동" */
function getDong(store) {
  const [first] = store.lotAddress.split(/\s+/);
  return /[동가리읍면]$/.test(first) ? first : '';
}

/** 예: "테헤란로33길 6-7" → "테헤란로33길" */
function getStreet(store) {
  const [first] = store.streetAddress.split(/\s+/);
  return /[로길]$/.test(first) ? first : '';
}

function withTopicParticle(word) {
  const code = word.charCodeAt(word.length - 1) - 0xAC00;
  const hasFinalConsonant = code >= 0 && code <= 0xD7A3 - 0xAC00 && code % 28 > 0;
  return `${word}${hasFinalConsonant ? '은' : '는'}`;
}

function buildDescription(store) {
  const area = [store.district, getDong(store), getStreet(store)].filter(Boolean).join(' ');

  return [
    `${withTopicParticle(store.name)} ${area ? `${area}에 위치한 ` : ''}${store.category} 업소입니다.`,
    store.oldNames.length ? `이전 상호는 ${store.oldNames.join(', ')}입니다.` : '',
    getPriceText(store, 'ko'),
  ].filter(Boolean).join(' ');
}

/** localized에는 번역된 name, oldNames, district, dong, street, category가 들어 있습니다. */
function buildForeignDescription(store, localized, lang) {
  const { oldNames, district, dong, street, category } = localized;
  // 상호 끝에 업종이 붙어 있으면 문장에서 업종이 두 번 나오지 않게 뺍니다.
  const name = localized.name.endsWith(category)
    ? localized.name.slice(0, -category.length).trim() || localized.name
    : localized.name;
  const city = store.isSeoul ? CITY[lang] : '';
  const priceText = getPriceText(store, lang);

  if (lang === 'en') {
    const area = [dong, district, city].filter(Boolean).join(', ');
    const article = /^[aeio]/i.test(category) ? 'an' : 'a';
    const place = `${street ? ` on ${street}` : ''}${area ? ` in ${area}` : ''}`;

    return [
      `${name} is ${article} ${category} venue${place}.`,
      oldNames.length ? `Formerly known as ${oldNames.join(', ')}.` : '',
      priceText,
    ].filter(Boolean).join(' ');
  }

  const area = [city, district, dong, street].join('');

  if (lang === 'zh') {
    return `${name}是${area ? `位於${area}的` : ''}${category.replace(/店$/, '')}店家。`
      + `${oldNames.length ? `舊名為${oldNames.join('、')}。` : ''}${priceText}`;
  }

  return `${name}は、${area ? `${area}にある` : ''}${category}の店舗です。`
    + `${oldNames.length ? `旧店名は${oldNames.join('、')}です。` : ''}${priceText}`;
}

function buildKeywords(store) {
  const { location, name, oldNames, category } = store;
  const dong = getDong(store);

  return [...new Set([
    name,
    ...oldNames,
    `${location}${name}`,
    `${name}${category}`,
    `${location}${name}${category}`,
    ...oldNames.flatMap((oldName) => [`${location}${oldName}`, `${oldName}${category}`]),
    ...(EXTRA_KEYWORDS[store.storeNo] || []),
    `${location}${category}`,
    ...(dong ? [`${dong}${category}`] : []),
  ])];
}

module.exports = {
  buildDescription,
  buildForeignDescription,
  buildKeywords,
  getDong,
  getStreet,
};
