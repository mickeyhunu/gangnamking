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
  const NAME_VISIBLE_LEVEL = 4;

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
      link.appendChild(createElement('strong', '', getName(card)));
      link.appendChild(createElement('span', 'shop-card__category', card.dataset.category));
      card.querySelectorAll('[data-shop-hours], [data-shop-status]').forEach((element) => {
        link.appendChild(element.cloneNode(true));
      });
      panel.appendChild(link);
    });
  }

  function updatePins() {
    places.forEach((place) => {
      const visible = getVisibleCards(place);
      place.overlay.setMap(visible.length ? map : null);

      if (!visible.length) {
        return;
      }

      const name = visible.map(getName).join(', ');
      place.pin.querySelector('.shop-pin__icon').textContent = visible.length > 1
        ? String(visible.length)
        : visible[0].dataset.emoji || '●';
      place.pin.querySelector('.shop-pin__name').textContent = name;
      place.pin.setAttribute('aria-label', name);
      const isOpen = visible.some((card) => card.dataset.open === 'true');
      const isSelected = place === selectedPlace;
      place.pin.classList.toggle('shop-pin--open', isOpen);
      place.pin.classList.toggle('shop-pin--selected', isSelected);
      // 핀이 겹치면 선택한 가게, 영업 중인 가게 순으로 위에 보입니다.
      place.overlay.setZIndex(isSelected ? 3 : isOpen ? 2 : 1);
    });

    renderPanel();
  }

  function fitToVisiblePins() {
    const bounds = new window.kakao.maps.LatLngBounds();
    const visible = places.filter((place) => getVisibleCards(place).length);

    if (visible.length) {
      visible.forEach((place) => bounds.extend(place.position));
      map.setBounds(bounds);
    }
  }

  function createPin(place) {
    const pin = createElement('button', 'shop-pin');
    pin.type = 'button';
    pin.appendChild(createElement('span', 'shop-pin__icon'));
    pin.appendChild(createElement('span', 'shop-pin__name'));
    pin.addEventListener('click', () => {
      selectedPlace = place;
      updatePins();
      map.panTo(place.position);
    });

    place.pin = pin;
    place.position = new window.kakao.maps.LatLng(place.lat, place.lng);
    place.overlay = new window.kakao.maps.CustomOverlay({
      position: place.position,
      content: pin,
      yAnchor: 0.5,
      clickable: true,
    });
  }

  function updateNameVisibility() {
    canvas.classList.toggle('shop-map-view__canvas--names', map.getLevel() <= NAME_VISIBLE_LEVEL);
  }

  async function initializeMap() {
    setMessage(section.dataset.loadingText);
    await loadSdk();

    const kakaoMaps = window.kakao.maps;
    map = new kakaoMaps.Map(canvas, { center: new kakaoMaps.LatLng(37.5045, 127.037), level: 6 });
    map.addControl(new kakaoMaps.ZoomControl(), kakaoMaps.ControlPosition.RIGHT);
    kakaoMaps.event.addListener(map, 'zoom_changed', updateNameVisibility);
    kakaoMaps.event.addListener(map, 'click', () => {
      selectedPlace = null;
      updatePins();
    });

    places = await resolveCoordinates(groupByAddress());
    places.forEach(createPin);
    updatePins();
    fitToVisiblePins();
    updateNameVisibility();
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
