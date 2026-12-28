(function () {
  const DAY_MINUTES = 24 * 60;
  const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

  function toMinutes(time) {
    const [hours, minutes] = String(time || '').split(':').map(Number);
    return Number.isFinite(hours) && Number.isFinite(minutes) ? hours * 60 + minutes : NaN;
  }

  /**
   * 한국 시간 기준 영업 여부. 영업시간을 모르면 null을 반환합니다.
   * 자정을 넘기는 영업은 문을 연 요일의 영업으로 봅니다 (일요일 휴무면 월요일 새벽도 영업 종료).
   */
  function isShopOpen(schedule) {
    if (!schedule) {
      return null;
    }

    const kst = new Date(Date.now() + KST_OFFSET_MS);
    const today = kst.getUTCDay();
    const yesterday = (today + 6) % 7;
    const minutes = kst.getUTCHours() * 60 + kst.getUTCMinutes();
    const closedDays = schedule.closedDays || [];
    const worksOn = (day) => !closedDays.includes(day);

    if (schedule.is24h) {
      return worksOn(today);
    }

    const open = toMinutes(schedule.open);
    const close = toMinutes(schedule.close);

    if (Number.isNaN(open) || Number.isNaN(close)) {
      return null;
    }

    const end = close <= open ? close + DAY_MINUTES : close;

    return (worksOn(today) && minutes >= open && minutes < end)
      || (worksOn(yesterday) && minutes + DAY_MINUTES < end);
  }

  function parseSchedule(card) {
    try {
      return JSON.parse(card.dataset.schedule || 'null');
    } catch (error) {
      return null;
    }
  }

  function updateStatuses() {
    document.querySelectorAll('.shop-card[data-schedule]').forEach((card) => {
      const status = card.querySelector('[data-shop-status]');
      const open = isShopOpen(parseSchedule(card));

      if (!status || open === null) {
        return;
      }

      card.dataset.open = String(open);
      status.classList.toggle('shop-status--open', open);
      status.querySelector('[data-shop-status-text]').textContent = open
        ? status.dataset.openLabel
        : status.dataset.closedLabel;
      status.hidden = false;
    });

    document.dispatchEvent(new CustomEvent('shops:statusChange'));
  }

  updateStatuses();
  window.setInterval(updateStatuses, 30 * 1000);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) {
      updateStatuses();
    }
  });
})();
