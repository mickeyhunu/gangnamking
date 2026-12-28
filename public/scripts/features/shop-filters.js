(function () {
  const categoryButtons = Array.from(document.querySelectorAll('[data-category-option]'));
  const cards = Array.from(document.querySelectorAll('[data-grid] .shop-card'));
  const categorySections = document.querySelectorAll('[data-category-section]');
  const cityDataElement = document.getElementById('city-district-data');
  const cityFilterContainer = document.querySelector('[data-area-filter]');
  const districtBar = document.querySelector('[data-city-district-bar]');

  if (!cityFilterContainer || !districtBar) {
    return;
  }

  let cityDistrictMap = {};

  try {
    cityDistrictMap = JSON.parse(cityDataElement.textContent);
  } catch (error) {
    cityDistrictMap = {};
  }

  // 빈 값은 전국 또는 시·도 전체입니다.
  let activeCity = '';
  let activeDistrict = '';
  let activeCategory = 'all';
  let lastSelection = '';

  // 선택한 지역에 없는 업종은 숨기고, 선택 중이던 업종이 없어지면 전체로 되돌립니다.
  function updateCategoryButtons(availableCategories) {
    if (activeCategory !== 'all' && !availableCategories.has(activeCategory)) {
      activeCategory = 'all';
    }

    categoryButtons.forEach((button) => {
      const value = button.dataset.categoryOption;
      const isActive = value === activeCategory;
      button.hidden = value !== 'all' && !availableCategories.has(value);
      button.classList.toggle('is-active', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
  }

  function notifySelectionChange() {
    const selection = [activeCity, activeDistrict, activeCategory].join('|');

    if (selection !== lastSelection) {
      lastSelection = selection;
      document.dispatchEvent(new CustomEvent('filters:selectionChange'));
    }
  }

  function applyFilters() {
    const cardsInArea = new Set(cards.filter(({ dataset }) => (
      (!activeCity || dataset.region === activeCity)
      && (!activeDistrict || dataset.district === activeDistrict)
    )));

    updateCategoryButtons(new Set(Array.from(cardsInArea, (card) => card.dataset.category)));

    const visibleSections = new Set();

    cards.forEach((card) => {
      const isVisible = cardsInArea.has(card)
        && (activeCategory === 'all' || card.dataset.category === activeCategory);
      card.style.display = isVisible ? 'flex' : 'none';

      if (isVisible) {
        visibleSections.add(card.closest('[data-category-section]'));
      }
    });

    categorySections.forEach((section) => {
      section.classList.toggle('shop-category--hidden', !visibleSections.has(section));
    });

    notifySelectionChange();
  }

  function setActiveDistrict(district) {
    activeDistrict = district;
    districtBar.querySelectorAll('[data-district-option]').forEach((button) => {
      button.classList.toggle('is-active', button.dataset.districtOption === district);
    });
  }

  function renderDistrictBar() {
    const districts = cityDistrictMap[activeCity] || [];

    districtBar.innerHTML = '';
    districtBar.hidden = !districts.length;

    districts.forEach((district) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'area-filter__button area-filter__button--district';
      button.dataset.districtOption = district;
      button.textContent = district;
      districtBar.appendChild(button);
    });
  }

  cityFilterContainer.addEventListener('click', (event) => {
    const button = event.target.closest('[data-city-option]');

    if (!button) {
      return;
    }

    // 시·도를 누르면 선택한 구를 풀고 그 지역 전체를 보여줍니다.
    activeCity = button.dataset.cityOption;
    cityFilterContainer.querySelectorAll('[data-city-option]').forEach((option) => {
      option.classList.toggle('is-active', option === button);
    });
    renderDistrictBar();
    setActiveDistrict('');
    applyFilters();
  });

  districtBar.addEventListener('click', (event) => {
    const button = event.target.closest('[data-district-option]');

    if (!button) {
      return;
    }

    // 선택한 구를 다시 누르면 시·도 전체로 돌아갑니다.
    const district = button.dataset.districtOption;
    setActiveDistrict(district === activeDistrict ? '' : district);
    applyFilters();
  });

  categoryButtons.forEach((button) => {
    button.addEventListener('click', () => {
      activeCategory = button.dataset.categoryOption;
      applyFilters();
    });
  });

  applyFilters();
})();
