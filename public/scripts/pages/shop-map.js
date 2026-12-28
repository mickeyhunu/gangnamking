(function () {
  const section = document.querySelector('[data-shop-map-view]');
  const list = document.querySelector('[data-shop-list-view]');
  const buttons = Array.from(document.querySelectorAll('[data-view-option]'));

  if (!section || !list || !buttons.length) {
    return;
  }

  const canvas = section.querySelector('[data-shop-map-canvas]');
  const message = section.querySelector('[data-shop-map-message]');
  const panel = section.querySelector('[data-shop-map-panel]');
  const cards = Array.from(document.querySelectorAll('[data-grid] .shop-card'));
  const CACHE_KEY = 'shopCoordinates';
  const LARGE_PIN_LEVEL = 4;
  const FAR_DISTANCE_KM = 4;
  // 핀끼리 살짝 겹치는 것은 허용해 더 많은 가게를 보여줍니다.
  const PIN_SPACING = 0.8;

  let map = null;
  let loading = null;
  let places = [];
  let selectedPlace = null;

  function setMessage(text) {
    message.textContent = text || '';
    message.hidden = !text;
  }

  function loadSdk() {
    return new Promise((resolve, reject) => {
      const key = section.dataset.kakaoKey;

      if (!key) {
        reject(new Error('Kakao map key is missing'));
        return;
      }

      const script = document.createElement('script');
      script.src = `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(key)}&autoload=false&libraries=services`;
      script.onload = () => window.kakao.maps.load(resolve);
      script.onerror = () => {
        script.remove();
        reject(new Error('Failed to load Kakao map'));
      };
      document.head.appendChild(script);
    });
  }

  function readCache() {
    try {
      return JSON.parse(window.localStorage.getItem(CACHE_KEY)) || {};
    } catch (error) {
      return {};
    }
  }

  function writeCache(cache) {
    try {
      window.localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (error) {
      // 저장할 수 없으면 다음 방문 때 다시 검색합니다.
    }
  }

  // 같은 주소의 가게는 핀 하나로 묶습니다.
  function groupByAddress() {
    const groups = new Map();

    cards.forEach((card) => {
      const address = card.dataset.address;
      if (!address) {
        return;
      }
      if (!groups.has(address)) {
        groups.set(address, { address, cards: [], lat: NaN, lng: NaN });
      }
      groups.get(address).cards.push(card);
    });

    return Array.from(groups.values());
  }

  function resolveCoordinates(groups) {
    const { services } = window.kakao.maps;
    const geocoder = new services.Geocoder();
    const cache = readCache();

    return Promise.all(groups.map((group) => new Promise((resolve) => {
      const cached = cache[group.address];
      if (Array.isArray(cached)) {
        [group.lat, group.lng] = cached;
        resolve(group);
        return;
      }

      geocoder.addressSearch(group.address, (results, status) => {
        if (status !== services.Status.OK || !results[0]) {
          resolve(null);
          return;
        }
        group.lat = Number(results[0].y);
        group.lng = Number(results[0].x);
        cache[group.address] = [group.lat, group.lng];
        resolve(group);
      });
    }))).then((resolved) => {
      writeCache(cache);
      return resolved.filter(Boolean);
    });
  }

  function createElement(tag, className, text) {
    const element = document.createElement(tag);
    element.className = className;
    if (text) {
      element.textContent = text;
    }
    return element;
  }

  function getName(card) {
    return card.querySelector('.shop-card__name').textContent.trim();
  }

  /** 대표 이미지. 사진이 없으면 이모지를 보여줍니다. */
  function createPicture(card, className) {
    const picture = createElement('span', className);
    const source = card.querySelector('.shop-card__image img');

    if (source) {
      const image = document.createElement('img');
      image.src = source.getAttribute('src');
      image.alt = '';
      image.decoding = 'async';
      picture.appendChild(image);
    } else {
      picture.textContent = card.dataset.emoji || '●';
    }

    return picture;
  }

  function getVisibleCards(place) {
    return place.cards.filter((card) => card.style.display !== 'none');
  }

  function renderPanel() {
    const visible = selectedPlace ? getVisibleCards(selectedPlace) : [];
    panel.innerHTML = '';
    panel.hidden = !visible.length;

    visible.forEach((card) => {
      const link = createElement('a', 'shop-map-view__shop');
      link.href = card.href;
      const info = createElement('span', 'shop-map-view__shop-info');
      info.appendChild(createElement('strong', '', getName(card)));
      info.appendChild(createElement('span', 'shop-card__category', card.dataset.category));
      card.querySelectorAll('[data-shop-hours], [data-shop-status]').forEach((element) => {
        info.appendChild(element.cloneNode(true));
      });
      link.appendChild(createPicture(card, 'shop-map-view__shop-image'));
      link.appendChild(info);
      panel.appendChild(link);
    });
  }

  function renderPin(place, visible) {
    const key = visible.map((card) => card.href).join();

    // 보이는 가게가 그대로면 이미지를 다시 만들지 않습니다.
    if (place.renderedKey === key) {
      return;
    }

    place.renderedKey = key;
    const [first] = visible;
    const extraCount = visible.length - 1;
    const picture = createElement('span', 'shop-pin__picture');
    picture.appendChild(createPicture(first, 'shop-pin__image'));

    if (extraCount) {
      picture.appendChild(createElement('span', 'shop-pin__count', `+${extraCount}`));
    }

    const name = createElement('span', 'shop-pin__name');
    name.append(createElement('span', 'shop-pin__category', first.dataset.category), ` ${getName(first)}`);
    place.pin.replaceChildren(picture, name);
    const names = visible.map((card) => `${card.dataset.category} ${getName(card)}`).join(', ');
    place.pin.setAttribute('aria-label', names);
    place.pin.title = names;
  }

  function updatePins() {
    places.forEach((place) => {
      const visible = getVisibleCards(place);
      place.overlay.setMap(visible.length ? map : null);

      if (!visible.length) {
        return;
      }

      renderPin(place, visible);
      const isOpen = visible.some((card) => card.dataset.open === 'true');
      const isSelected = place === selectedPlace;
      place.pin.classList.toggle('shop-pin--open', isOpen);
      place.pin.classList.toggle('shop-pin--selected', isSelected);
      // 핀이 겹치면 선택한 가게, 영업 중인 가게 순으로 먼저 보여줍니다.
      place.priority = isSelected ? 3 : isOpen ? 2 : 1;
    });

    arrangePins();
    renderPanel();
  }

  /** 겹치는 핀은 작은 점으로 줄입니다. 지도를 확대해 자리가 생기면 다시 펼칩니다. */
  function arrangePins() {
    const projection = map.getProjection();
    const visible = places.filter((place) => getVisibleCards(place).length);

    visible.forEach((place) => place.pin.classList.remove('shop-pin--dot'));

    const boxes = visible.map((place) => {
      const point = projection.containerPointFromCoords(place.position);
      return {
        place,
        x: point.x,
        y: point.y,
        width: place.pin.offsetWidth,
        height: place.pin.offsetHeight,
      };
    });
    const shown = [];

    boxes.sort((a, b) => b.place.priority - a.place.priority).forEach((box) => {
      const isBlocked = shown.some((other) => (
        Math.abs(other.x - box.x) < ((other.width + box.width) / 2) * PIN_SPACING
        && Math.abs(other.y - box.y) < ((other.height + box.height) / 2) * PIN_SPACING
      ));

      box.place.pin.classList.toggle('shop-pin--dot', isBlocked);
      box.place.overlay.setZIndex(isBlocked ? 0 : box.place.priority);

      if (!isBlocked) {
        shown.push(box);
      }
    });
  }

  function getMedian(values) {
    return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
  }

  /** 멀리 떨어진 몇 곳 때문에 지도가 너무 넓어지지 않게, 가게가 모인 지역만 고릅니다. */
  function getMainArea(visible) {
    const lat = getMedian(visible.map((place) => place.lat));
    const lng = getMedian(visible.map((place) => place.lng));
    const near = visible.filter((place) => (
      Math.hypot((place.lat - lat) * 111, (place.lng - lng) * 88) <= FAR_DISTANCE_KM
    ));
    return near.length >= visible.length * 0.9 ? near : visible;
  }

  function fitToVisiblePins() {
    const bounds = new window.kakao.maps.LatLngBounds();
    const visible = places.filter((place) => getVisibleCards(place).length);

    if (visible.length) {
      getMainArea(visible).forEach((place) => bounds.extend(place.position));
      map.setBounds(bounds);
    }
  }

  function createPin(place) {
    const pin = createElement('button', 'shop-pin');
    pin.type = 'button';
    pin.addEventListener('click', () => {
      selectedPlace = place;
      updatePins();
      map.panTo(place.position);
    });

    // 핀 크기가 바뀌어도 가운데가 항상 가게 위치에 오게 합니다.
    const anchor = createElement('div', 'shop-pin-anchor');
    anchor.appendChild(pin);

    place.pin = pin;
    place.position = new window.kakao.maps.LatLng(place.lat, place.lng);
    place.overlay = new window.kakao.maps.CustomOverlay({
      position: place.position,
      content: anchor,
      xAnchor: 0,
      yAnchor: 0,
      clickable: true,
    });
  }

  function updatePinSize() {
    canvas.classList.toggle('shop-map-view__canvas--large', map.getLevel() <= LARGE_PIN_LEVEL);
  }

  async function initializeMap() {
    setMessage(section.dataset.loadingText);
    await loadSdk();

    const kakaoMaps = window.kakao.maps;
    map = new kakaoMaps.Map(canvas, { center: new kakaoMaps.LatLng(37.5045, 127.037), level: 6 });
    map.addControl(new kakaoMaps.ZoomControl(), kakaoMaps.ControlPosition.RIGHT);
    kakaoMaps.event.addListener(map, 'zoom_changed', updatePinSize);
    kakaoMaps.event.addListener(map, 'click', () => {
      selectedPlace = null;
      updatePins();
    });

    places = await resolveCoordinates(groupByAddress());
    places.forEach(createPin);
    updatePins();
    fitToVisiblePins();
    updatePinSize();
    arrangePins();
    kakaoMaps.event.addListener(map, 'idle', arrangePins);
    setMessage('');
  }

  function showView(view) {
    const isMap = view === 'map';
    section.hidden = !isMap;
    list.hidden = isMap;
    buttons.forEach((button) => {
      button.setAttribute('aria-pressed', String(button.dataset.viewOption === view));
    });

    if (!isMap) {
      return;
    }

    if (!loading) {
      loading = initializeMap().catch(() => {
        loading = null; // 다시 누르면 재시도합니다.
        setMessage(section.dataset.errorText);
      });
    } else if (places.length) {
      map.relayout();
      fitToVisiblePins();
    }
  }

  buttons.forEach((button) => {
    button.addEventListener('click', () => showView(button.dataset.viewOption));
  });

  document.addEventListener('filters:selectionChange', () => {
    if (places.length) {
      updatePins();
      if (!section.hidden) {
        fitToVisiblePins();
      }
    }
  });

  document.addEventListener('shops:statusChange', () => {
    if (places.length) {
      updatePins();
    }
  });
})();
