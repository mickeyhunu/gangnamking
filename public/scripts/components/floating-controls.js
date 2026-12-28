// 상단 바가 고정되면 떠 있는 음악·언어 버튼이 바의 버튼을 가리지 않도록 바 아래로 내립니다.
(function () {
  const subheader = document.querySelector('.site-subheader');
  const controls = Array.from(document.querySelectorAll('.bgm-toggle, .language-select--floating'));
  const GAP = 8;

  if (!subheader || !controls.length) {
    return;
  }

  let scheduled = false;

  function updatePosition() {
    scheduled = false;
    const bar = subheader.getBoundingClientRect();

    controls.forEach((control) => {
      control.style.removeProperty('top');
      const defaultTop = parseFloat(window.getComputedStyle(control).top);
      const overlaps = bar.top < defaultTop + control.offsetHeight && bar.bottom + GAP > defaultTop;

      if (overlaps) {
        control.style.top = `${bar.bottom + GAP}px`;
      }
    });
  }

  function scheduleUpdate() {
    if (!scheduled) {
      scheduled = true;
      window.requestAnimationFrame(updatePosition);
    }
  }

  window.addEventListener('scroll', scheduleUpdate, { passive: true });
  window.addEventListener('resize', scheduleUpdate);

  // 구 선택 줄이 나타나거나 사라지면 바의 높이가 바뀝니다.
  if (typeof window.ResizeObserver === 'function') {
    new window.ResizeObserver(scheduleUpdate).observe(subheader);
  }

  updatePosition();
})();
