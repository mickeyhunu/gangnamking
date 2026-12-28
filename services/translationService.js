const fs = require('fs');
const path = require('path');
const { translate: requestTranslation } = require('@vitalets/google-translate-api');

const FOREIGN_LANGUAGES = ['en', 'zh', 'ja'];
const GOOGLE_LANGUAGES = { en: 'en', zh: 'zh-TW', ja: 'ja' };
const GLOSSARY_PATH = path.join(__dirname, '..', 'data', 'store-translations.json');
const CACHE_PATH = path.join(__dirname, '..', 'data', 'translation-cache.json');
const MAX_REQUEST_LENGTH = 3000;
const REQUEST_TIMEOUT_MS = 15 * 1000;
const RETRY_AFTER_FAILURE_MS = 10 * 60 * 1000;

let glossary = { terms: {}, stores: {} };
let cache = null;
let retryAt = 0;

function readJson(filePath) {
  return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
}

function loadGlossary() {
  try {
    const { terms = {}, stores = {} } = readJson(GLOSSARY_PATH);
    glossary = { terms, stores };
  } catch (error) {
    console.error('[translation] Failed to read store-translations.json; keeping previous:', error.message);
  }
}

function loadCache() {
  try {
    cache = readJson(CACHE_PATH);
  } catch (error) {
    // 파일이 없거나 깨졌으면 필요한 문구를 다시 번역합니다.
    cache = {};
  }
}

function saveCache() {
  try {
    const temporaryPath = `${CACHE_PATH}.tmp`;
    fs.writeFileSync(temporaryPath, `${JSON.stringify(cache, null, 2)}\n`);
    fs.renameSync(temporaryPath, CACHE_PATH);
  } catch (error) {
    console.error('[translation] Failed to save the cache:', error.message);
  }
}

function capitalizeWords(value) {
  return value.replace(/(^|\s)([a-z])/g, (match, space, letter) => space + letter.toUpperCase());
}

/** 용어집, 자동 번역 순서로 찾는 번역기를 만듭니다. 없는 문구는 원문을 쓰고 missing에 기록합니다. */
function createTranslator() {
  loadGlossary();

  if (!cache) {
    loadCache();
  }

  const missing = Object.fromEntries(FOREIGN_LANGUAGES.map((lang) => [lang, new Set()]));

  function findTerm(value, lang) {
    return (glossary.terms[value] || {})[lang];
  }

  function translate(value, lang) {
    if (!value || !/[가-힣]/.test(value)) {
      return value;
    }

    const translated = findTerm(value, lang) || (cache[value] || {})[lang];

    if (!translated) {
      missing[lang].add(value);
      return value;
    }

    return translated;
  }

  /** 상호와 업종은 영어 첫 글자를 대문자로 씁니다. */
  function translateTitle(value, lang) {
    const translated = translate(value, lang);
    return lang === 'en' ? capitalizeWords(translated) : translated;
  }

  /** 중국어 상호는 뜻으로 옮기지 않고 영어 상호를 대문자로 씁니다. */
  function translateName(value, lang) {
    if (lang !== 'zh' || findTerm(value, lang)) {
      return translateTitle(value, lang);
    }

    const english = translateTitle(value, 'en');
    return english === value ? value : english.toUpperCase();
  }

  /** 가게별로 직접 쓴 번역. 한국어 상호가 그때와 같을 때만 사용합니다. */
  function findStoreTranslation(store, lang) {
    const entry = glossary.stores[store.storeNo];
    return (entry && entry.name === store.name && entry[lang]) || {};
  }

  return { translate, translateTitle, translateName, findTerm, findStoreTranslation, missing };
}

async function requestText(text, lang) {
  const { text: translated } = await requestTranslation(text, {
    from: 'ko',
    to: GOOGLE_LANGUAGES[lang],
    fetchOptions: { signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS) },
  });

  return translated;
}

/** 요청 수를 줄이기 위해 짧은 문구는 줄바꿈으로 묶어 한 번에 번역합니다. */
function groupTexts(texts) {
  const groups = [];
  let group = [];
  let length = 0;

  texts.forEach((text) => {
    if (text.includes('\n')) {
      groups.push([text]);
      return;
    }

    if (group.length && length + text.length > MAX_REQUEST_LENGTH) {
      groups.push(group);
      group = [];
      length = 0;
    }

    group.push(text);
    length += text.length + 1;
  });

  return group.length ? [...groups, group] : groups;
}

async function translateGroup(group, lang) {
  if (group.length === 1) {
    return [await requestText(group[0], lang)];
  }

  const lines = (await requestText(group.join('\n'), lang)).split('\n');

  if (lines.length === group.length) {
    return lines;
  }

  // 줄 수가 달라지면 어느 문구의 번역인지 알 수 없으므로 하나씩 번역합니다.
  const results = [];
  for (const text of group) {
    results.push(await requestText(text, lang));
  }
  return results;
}

/** 번역이 없는 문구를 자동 번역해 저장합니다. 새 번역이 있으면 true를 반환합니다. */
async function translateMissing(missing) {
  if (Date.now() < retryAt) {
    return false;
  }

  let count = 0;

  try {
    for (const lang of FOREIGN_LANGUAGES) {
      for (const group of groupTexts([...missing[lang]])) {
        const translated = await translateGroup(group, lang);

        group.forEach((source, index) => {
          const value = translated[index].trim();

          if (!value) {
            throw new Error(`empty translation (${lang}): ${source}`);
          }

          cache[source] = { ...cache[source], [lang]: value };
          count += 1;
        });
      }
    }
  } catch (error) {
    retryAt = Date.now() + RETRY_AFTER_FAILURE_MS;
    console.error('[translation] Failed; retrying in 10 minutes:', error.message);
  }

  if (count) {
    saveCache();
    console.log(`[translation] Translated ${count} texts.`);
  }

  return count > 0;
}

module.exports = {
  FOREIGN_LANGUAGES,
  createTranslator,
  translateMissing,
};
