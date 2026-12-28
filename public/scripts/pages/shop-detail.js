(function () {
  const sliders = Array.from(document.querySelectorAll('[data-slider]'));
  if (sliders.length) {
    sliders.forEach((slider) => {
      const track = slider.querySelector('[data-slider-track]');
      if (!track) {
        return;
      }

      const slides = Array.from(track.children);
      if (!slides.length) {
        return;
      }

      const prev = slider.querySelector('[data-slider-prev]');
      const next = slider.querySelector('[data-slider-next]');
      const dotsHost = slider.querySelector('[data-slider-dots]');
      const dotLabelTemplate = slider.dataset.dotLabel || 'View image {{index}}';
      // 사진 위에 정보 카드가 겹쳐 있어, 카드 위에서도 밀 수 있게 사진을 감싼 영역 전체에서 받습니다.
      const swipeArea = slider.parentElement;
      let index = 0;
      let timer;

      function getDotLabel(dotIndex) {
        return dotLabelTemplate.replace('{{index}}', dotIndex + 1);
      }

      function updateTransform() {
        track.style.transform = `translateX(-${index * 100}%)`;
        // 옆 사진을 미리 불러와 밀 때 빈 화면이 보이지 않게 합니다.
        [index - 1, index + 1].forEach((nearIndex) => {
          const image = slides[nearIndex] && slides[nearIndex].querySelector('img');
          if (image) {
            image.loading = 'eager';
          }
        });
        if (dotsHost) {
          const dots = dotsHost.querySelectorAll('.detail-gallery__dot');
          dots.forEach((dot, dotIndex) => {
            dot.setAttribute('aria-current', dotIndex === index ? 'true' : 'false');
          });
        }
      }

      function goToSlide(newIndex) {
        const total = slides.length;
        if (!total) {
          return;
        }
        index = (newIndex + total) % total;
        updateTransform();
      }

      function startAuto() {
        if (timer || slides.length < 2) {
          return;
        }
        timer = window.setInterval(() => {
          goToSlide(index + 1);
        }, 6000);
      }

      function stopAuto() {
        if (timer) {
          window.clearInterval(timer);
          timer = undefined;
        }
      }

      function goToNearSlide(step) {
        goToSlide(Math.min(Math.max(index + step, 0), slides.length - 1));
      }

      function enableDrag() {
        let drag = null;

        function endDrag(event, isCancelled) {
          if (!drag || event.pointerId !== drag.id) {
            return;
          }

          const { isMoving, distance, startedAt } = drag;
          drag = null;
          track.style.transition = '';
          swipeArea.classList.remove('is-swiping');

          if (isMoving) {
            const isFlick = Math.abs(distance) > 30 && Date.now() - startedAt < 300;
            const isFar = Math.abs(distance) > slider.clientWidth * 0.2;
            goToNearSlide(!isCancelled && (isFlick || isFar) ? -Math.sign(distance) : 0);
          }

          // 마우스는 사진 밖으로 나갈 때 자동 넘김을 다시 시작합니다.
          if (event.pointerType !== 'mouse') {
            startAuto();
          }
        }

        swipeArea.addEventListener('pointerdown', (event) => {
          if (!event.isPrimary || event.button !== 0 || event.target.closest('a, button')) {
            return;
          }
          stopAuto();
          drag = {
            id: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            startedAt: Date.now(),
            distance: 0,
            isMoving: false,
          };
        });

        swipeArea.addEventListener('pointermove', (event) => {
          if (!drag || event.pointerId !== drag.id) {
            return;
          }

          const distance = event.clientX - drag.startX;

          if (!drag.isMoving) {
            if (Math.abs(distance) < 8 || Math.abs(distance) < Math.abs(event.clientY - drag.startY)) {
              return;
            }
            drag.isMoving = true;
            swipeArea.setPointerCapture(event.pointerId);
            swipeArea.classList.add('is-swiping');
            track.style.transition = 'none';
          }

          drag.distance = distance;
          // 처음과 마지막 사진에서는 덜 움직여 끝이라는 것을 알 수 있게 합니다.
          const isEdge = distance > 0 ? index === 0 : index === slides.length - 1;
          track.style.transform = `translateX(calc(-${index * 100}% + ${isEdge ? distance / 4 : distance}px))`;
        });

        swipeArea.addEventListener('pointerup', (event) => endDrag(event, false));
        swipeArea.addEventListener('pointercancel', (event) => endDrag(event, true));
        swipeArea.addEventListener('dragstart', (event) => event.preventDefault());
      }

      /** 트랙패드의 좌우 스크롤이나 Shift+휠. 한 번 밀 때 한 장씩 넘깁니다. */
      function enableWheel() {
        let total = 0;
        let hasMoved = false;
        let idleTimer;

        swipeArea.addEventListener('wheel', (event) => {
          const deltaX = event.shiftKey && !event.deltaX ? event.deltaY : event.deltaX;

          if (Math.abs(deltaX) <= Math.abs(event.shiftKey ? 0 : event.deltaY)) {
            return;
          }

          event.preventDefault();
          total += deltaX;
          window.clearTimeout(idleTimer);
          idleTimer = window.setTimeout(() => {
            total = 0;
            hasMoved = false;
          }, 150);

          if (!hasMoved && Math.abs(total) > 30) {
            hasMoved = true;
            goToNearSlide(Math.sign(total));
          }
        }, { passive: false });
      }

      if (dotsHost && slides.length > 1) {
        const fragment = document.createDocumentFragment();
        slides.forEach((_, dotIndex) => {
          const dot = document.createElement('button');
          dot.type = 'button';
          dot.className = 'detail-gallery__dot';
          dot.setAttribute('aria-label', getDotLabel(dotIndex));
          dot.addEventListener('click', () => {
            goToSlide(dotIndex);
            stopAuto();
            startAuto();
          });
          fragment.appendChild(dot);
        });
        dotsHost.appendChild(fragment);
      }

      if (prev) {
        prev.addEventListener('click', () => {
          goToSlide(index - 1);
          stopAuto();
          startAuto();
        });
      }

      if (next) {
        next.addEventListener('click', () => {
          goToSlide(index + 1);
          stopAuto();
          startAuto();
        });
      }

      if (slides.length > 1) {
        swipeArea.classList.add('is-swipeable');
        swipeArea.addEventListener('mouseenter', stopAuto);
        swipeArea.addEventListener('mouseleave', startAuto);
        enableDrag();
        enableWheel();
      }

      updateTransform();
      startAuto();
    });
  }

  const mapHost = document.querySelector('[data-shop-map]');
  if (mapHost) {
    const mapContainer = mapHost.querySelector('[data-map-region]');
    const address = (mapHost.dataset.shopAddress || '').trim();
    const searchAddress = (mapHost.dataset.shopSearchAddress || address).trim();
    const district = (mapHost.dataset.shopDistrict || '').trim();
    const region = (mapHost.dataset.shopRegion || '').trim();
    const venueName = (mapHost.dataset.shopName || '').trim();
    let lat = NaN;
    let lng = NaN;

    function hasCoordinates() {
      return Number.isFinite(lat) && Number.isFinite(lng);
    }

    function setMapState(state) {
      if (state) {
        mapHost.dataset.mapState = state;
      } else {
        delete mapHost.dataset.mapState;
      }
    }

    function renderMapFallback() {
      if (!mapContainer) {
        return;
      }

      const fallback = document.createElement('div');
      fallback.className = 'business-profile-mini-map__fallback';
      fallback.textContent = address || district || region || '지도를 불러올 수 없습니다.';

      mapContainer.innerHTML = '';
      mapContainer.appendChild(fallback);
      setMapState('fallback');
    }

    function renderKakaoMap() {
      if (!mapContainer || !hasCoordinates() || !window.kakao || !window.kakao.maps) {
        return false;
      }

      const kakaoMaps = window.kakao.maps;
      const position = new kakaoMaps.LatLng(lat, lng);
      mapContainer.innerHTML = '';

      const map = new kakaoMaps.Map(mapContainer, {
        center: position,
        level: 3,
        draggable: true,
        scrollwheel: true,
        disableDoubleClick: false,
        disableDoubleClickZoom: false,
      });

      const mapMarker = new kakaoMaps.Marker({
        map,
        position,
      });

      if (venueName || address) {
        mapMarker.setTitle(venueName || address);
      }

      if (typeof kakaoMaps.ZoomControl === 'function') {
        map.addControl(new kakaoMaps.ZoomControl(), kakaoMaps.ControlPosition.RIGHT);
      }

      window.setTimeout(() => {
        map.relayout();
        map.setCenter(position);
      }, 0);

      setMapState('ready');
      return true;
    }

    function resolveCoordinatesWithKakaoMaps(callback) {
      if (hasCoordinates() || !searchAddress || !window.kakao || !window.kakao.maps || !window.kakao.maps.services) {
        callback();
        return;
      }

      const geocoder = new window.kakao.maps.services.Geocoder();
      geocoder.addressSearch(searchAddress, (results, status) => {
        if (status === window.kakao.maps.services.Status.OK && Array.isArray(results) && results[0]) {
          const resolvedLat = Number.parseFloat(results[0].y);
          const resolvedLng = Number.parseFloat(results[0].x);

          if (Number.isFinite(resolvedLat) && Number.isFinite(resolvedLng)) {
            lat = resolvedLat;
            lng = resolvedLng;
          }
        }

        callback();
      });
    }

    function initializeKakaoMiniMap() {
      resolveCoordinatesWithKakaoMaps(() => {
        if (!renderKakaoMap()) {
          renderMapFallback();
        }
      });
    }

    if (window.kakao && window.kakao.maps && typeof window.kakao.maps.load === 'function') {
      window.kakao.maps.load(initializeKakaoMiniMap);
    } else {
      initializeKakaoMiniMap();
    }
  }

  const sectionNav = document.querySelector('[data-section-nav]');
  if (sectionNav) {
    const navLinks = Array.from(sectionNav.querySelectorAll('[data-section-nav-link]'));
    const sections = [];

    navLinks.forEach((link) => {
      const href = link.getAttribute('href');
      if (!href || href.charAt(0) !== '#') {
        return;
      }

      const target = document.querySelector(href);
      if (!target) {
        return;
      }

      sections.push({ link, target });
    });

    const count = sections.length;

    if (!count) {
      return;
    }

    let activeIndex = -1;
    let scrollUpdateHandle = null;
    const requestFrame = (window.requestAnimationFrame && window.requestAnimationFrame.bind(window)) ||
      ((callback) => window.setTimeout(callback, 16));

    function setActive(index) {
      if (index < 0 || index >= count || index === activeIndex) {
        return;
      }

      activeIndex = index;

      sections.forEach((item, itemIndex) => {
        const isActive = itemIndex === index;
        item.link.classList.toggle('section-progress-nav__link--active', isActive);
        if (isActive) {
          item.link.setAttribute('aria-current', 'true');
        } else {
          item.link.removeAttribute('aria-current');
        }
      });
    }

    function updateActiveFromScrollPosition() {
      scrollUpdateHandle = null;

      const doc = document.documentElement;
      const docHeight = doc ? doc.scrollHeight : 0;
      const scrollBottom = window.scrollY + window.innerHeight;

      if (docHeight && scrollBottom >= docHeight - 1) {
        setActive(count - 1);
        return;
      }

      const activationLine = Math.min(window.innerHeight * 0.35, 280);
      let targetIndex = 0;

      for (let index = 0; index < count; index += 1) {
        const { target } = sections[index];
        const rect = target.getBoundingClientRect();
        const top = rect.top;
        const bottom = rect.bottom;

        if (top <= activationLine && bottom > activationLine) {
          targetIndex = index;
          break;
        }

        if (top > activationLine) {
          targetIndex = index;
          break;
        }

        targetIndex = index;
      }

      setActive(targetIndex);
    }

    function scheduleScrollUpdate() {
      if (scrollUpdateHandle !== null) {
        return;
      }

      scrollUpdateHandle = requestFrame(updateActiveFromScrollPosition);
    }

    sections.forEach((item, index) => {
      item.link.addEventListener('click', (event) => {
        event.preventDefault();
        const hash = item.link.hash;

        item.target.scrollIntoView({ behavior: 'smooth', block: 'start' });
        setActive(index);
        scheduleScrollUpdate();

        if (hash && typeof window.history.replaceState === 'function') {
          try {
            window.history.replaceState(null, '', hash);
          } catch (error) {
            // Ignore history errors silently.
          }
        }
      });
    });

    function handleHashChange() {
      if (!window.location.hash) {
        return;
      }

      const index = sections.findIndex((item) => item.link.hash === window.location.hash);
      if (index >= 0) {
        setActive(index);
        scheduleScrollUpdate();
      }
    }

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('scroll', scheduleScrollUpdate, { passive: true });
    window.addEventListener('resize', scheduleScrollUpdate);

    const initialHash = window.location.hash;
    if (initialHash) {
      const initialIndex = sections.findIndex((item) => item.link.hash === initialHash);
      if (initialIndex >= 0) {
        setActive(initialIndex);
      } else {
        setActive(0);
      }
    } else {
      setActive(0);
    }

    scheduleScrollUpdate();
    window.setTimeout(scheduleScrollUpdate, 200);
  }
})();
