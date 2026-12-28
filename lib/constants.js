const SUPPORTED_LANGUAGES = ['ko', 'en', 'zh', 'ja'];
const LANGUAGE_COOKIE_NAME = 'lang';
const LANGUAGE_FLAGS = {
  ko: { src: '/images/flags/flag-ko.webp', alt: '한국어' },
  en: { src: '/images/flags/flag-us.svg', alt: 'English' },
  zh: { src: '/images/flags/flag-cn.svg', alt: '中文' },
  ja: { src: '/images/flags/flag-jp.svg', alt: '日本語' },
};
const LANGUAGE_LOCALES = {
  ko: 'ko-KR',
  en: 'en-US',
  zh: 'zh-CN',
  ja: 'ja-JP',
};
const DEFAULT_LANGUAGE = 'ko';
const AREA_FILTER_DEFAULTS = {
  all: '전체',
  nationwide: '전국',
};

module.exports = {
  SUPPORTED_LANGUAGES,
  LANGUAGE_FLAGS,
  LANGUAGE_LOCALES,
  DEFAULT_LANGUAGE,
  LANGUAGE_COOKIE_NAME,
  AREA_FILTER_DEFAULTS,
};
