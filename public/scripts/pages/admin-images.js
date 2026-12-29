(() => {
  const MAX_DIMENSION = 1600;
  // nginx 기본 업로드 한도(1MB)보다 작게 줄여서 보냅니다.
  const MAX_UPLOAD_BYTES = 900 * 1024;

  const find = (name) => document.querySelector(`[data-${name}]`);
  const layout = find('layout');
  const editor = find('editor');
  const storeList = find('store-list');
  const search = find('search');
  const onlyEmpty = find('only-empty');
  const placeholder = find('placeholder');
  const panel = find('store-panel');
  const photos = find('photos');
  const dropzone = find('dropzone');
  const fileInput = find('file-input');
  const profile = find('profile');
  const profileInput = find('profile-input');
  const status = find('status');

  let stores = [];
  let selectedNo = null;
  let isBusy = false;
  let draggedName = null;
  let statusTimer = null;

  const getSelected = () => stores.find((store) => store.storeNo === selectedNo);

  function create(tag, className, text) {
    const element = document.createElement(tag);
    if (className) {
      element.className = className;
    }
    if (text !== undefined) {
      element.textContent = text;
    }
    return element;
  }

  function showStatus(message, { isError = false, keep = false } = {}) {
    clearTimeout(statusTimer);
    status.textContent = message;
    status.classList.toggle('status--error', isError);
    status.hidden = false;

    if (!keep) {
      statusTimer = setTimeout(() => { status.hidden = true; }, isError ? 8000 : 3000);
    }
  }

  async function request(path, options = {}) {
    let response;

    try {
      response = await fetch(`/admin/api${path}`, {
        ...options,
        headers: { ...options.headers, 'X-Admin-Request': '1' },
      });
    } catch (error) {
      throw new Error('서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.');
    }

    if (response.status === 401) {
      window.location.reload();
      throw new Error('로그인이 끝났습니다. 다시 로그인해 주세요.');
    }

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      throw new Error(data.error || `처리하지 못했습니다. (${response.status})`);
    }

    return data;
  }

  function setBusy(value) {
    isBusy = value;
    editor.classList.toggle('busy', value);
  }

  function replaceStore(store) {
    stores = stores.map((item) => (item.storeNo === store.storeNo ? store : item));
    render();
  }

  async function runEdit(task, doneMessage) {
    if (isBusy) {
      return;
    }

    setBusy(true);

    try {
      replaceStore((await task()).store);
      showStatus(doneMessage);
    } catch (error) {
      showStatus(error.message, { isError: true });
      await loadStores().catch(() => {});
    } finally {
      setBusy(false);
    }
  }

  function renderStoreList() {
    const keyword = search.value.trim().toLowerCase();
    const emptyCount = stores.filter((store) => !store.images.length).length;
    find('only-empty-label').textContent = `사진 없는 가게만 (${emptyCount}곳)`;

    const visible = stores.filter((store) => (
      `${store.name} ${store.category}`.toLowerCase().includes(keyword)
      && (!onlyEmpty.checked || !store.images.length)
    ));

    storeList.replaceChildren(...visible.map((store) => {
      const item = create('li');
      const button = create('button', 'store');
      const thumb = create(store.images.length ? 'img' : 'span', 'store__thumb');
      const text = create('span', 'store__text');
      const count = store.images.length;

      if (count) {
        thumb.src = store.images[0].url;
        thumb.alt = '';
        thumb.loading = 'lazy';
      }

      text.append(
        create('span', 'store__name', store.name),
        create('span', 'muted', `${store.district} · ${store.category}${store.pageUrl ? '' : ' · 사이트에 없음'}`)
      );
      button.type = 'button';
      button.setAttribute('aria-current', String(store.storeNo === selectedNo));
      button.append(
        thumb,
        text,
        create('span', `store__count${count ? '' : ' store__count--none'}`, count ? `${count}장` : '없음')
      );
      button.addEventListener('click', () => selectStore(store.storeNo));
      item.append(button);
      return item;
    }));

    if (!visible.length) {
      storeList.append(create('li', 'empty', '맞는 가게가 없습니다.'));
    }
  }

  function saveOrder(fileNames, message) {
    const storeNo = selectedNo;
    runEdit(() => request(`/stores/${storeNo}/images`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ fileNames }),
    }), message);
  }

  function movePhoto(fileName, toIndex) {
    const names = getSelected().images.map((image) => image.fileName);
    const fromIndex = names.indexOf(fileName);

    if (fromIndex < 0 || fromIndex === toIndex) {
      return;
    }

    names.splice(fromIndex, 1);
    names.splice(toIndex, 0, fileName);
    saveOrder(names, toIndex === 0 ? '대표 사진을 바꿨습니다.' : '순서를 바꿨습니다.');
  }

  function deletePhoto(store, image, index) {
    if (!window.confirm(`${store.name}의 ${index + 1}번째 사진을 삭제할까요?\n삭제하면 되돌릴 수 없습니다.`)) {
      return;
    }

    runEdit(() => request(
      `/stores/${store.storeNo}/images/${encodeURIComponent(image.fileName)}`,
      { method: 'DELETE' }
    ), '사진을 삭제했습니다.');
  }

  function createAction(label, description, onClick, { className = '', disabled = false } = {}) {
    const button = create('button', `button ${className}`.trim(), label);
    button.type = 'button';
    button.title = description;
    button.setAttribute('aria-label', description);
    button.disabled = disabled;
    button.addEventListener('click', onClick);
    return button;
  }

  function createPhoto(store, image, index) {
    const item = create('li', 'photo');
    const picture = create('img', 'photo__image');
    const actions = create('div', 'photo__actions');
    const lastIndex = store.images.length - 1;

    picture.src = image.url;
    picture.alt = `${store.name} 사진 ${index + 1}`;
    picture.loading = 'lazy';
    item.append(picture);

    if (index === 0) {
      item.append(create('span', 'photo__badge', '대표'));
    }

    actions.append(
      createAction('←', '앞으로 옮기기', () => movePhoto(image.fileName, index - 1), { disabled: index === 0 }),
      createAction('→', '뒤로 옮기기', () => movePhoto(image.fileName, index + 1), { disabled: index === lastIndex })
    );
    if (index > 0) {
      actions.append(createAction('대표로', '대표 사진으로 지정', () => movePhoto(image.fileName, 0)));
    }
    actions.append(createAction('삭제', '사진 삭제', () => deletePhoto(store, image, index), { className: 'button--danger' }));
    item.append(actions);

    item.draggable = true;
    item.addEventListener('dragstart', (event) => {
      draggedName = image.fileName;
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', image.fileName);
      item.classList.add('photo--dragging');
    });
    item.addEventListener('dragend', () => {
      draggedName = null;
      item.classList.remove('photo--dragging');
    });
    item.addEventListener('dragover', (event) => {
      if (draggedName && draggedName !== image.fileName) {
        event.preventDefault();
        item.classList.add('photo--target');
      }
    });
    item.addEventListener('dragleave', () => item.classList.remove('photo--target'));
    item.addEventListener('drop', (event) => {
      item.classList.remove('photo--target');
      if (draggedName) {
        event.preventDefault();
        movePhoto(draggedName, index);
      }
    });

    return item;
  }

  function renderProfile(store) {
    const hasProfile = Boolean(store.profileImage);
    const image = find('profile-image');
    image.hidden = !hasProfile;
    image.alt = `${store.name} 프로필`;
    if (hasProfile) {
      image.src = store.profileImage;
    }
    find('profile-empty').hidden = hasProfile;
    find('profile-upload').textContent = hasProfile ? '바꾸기' : '올리기';
    find('profile-delete').hidden = !hasProfile;
  }

  function uploadProfile(file) {
    const storeNo = selectedNo;

    if (!file || storeNo === null) {
      return;
    }

    runEdit(async () => {
      const photo = await shrinkPhoto(file);
      return request(`/stores/${storeNo}/profile`, {
        method: 'PUT',
        headers: { 'Content-Type': photo.type },
        body: photo,
      });
    }, '프로필을 저장했습니다.');
  }

  function deleteProfile() {
    const store = getSelected();

    if (window.confirm(`${store.name}의 프로필을 삭제할까요?\n미드나잇맨즈에서도 사라지고, 삭제하면 되돌릴 수 없습니다.`)) {
      runEdit(() => request(`/stores/${store.storeNo}/profile`, { method: 'DELETE' }), '프로필을 삭제했습니다.');
    }
  }

  function renderPanel() {
    const store = getSelected();
    panel.hidden = !store;
    placeholder.hidden = Boolean(store);
    layout.classList.toggle('layout--editing', Boolean(store));

    if (!store) {
      placeholder.textContent = '사진을 관리할 가게를 골라 주세요.';
      return;
    }

    find('store-name').textContent = store.name;
    find('store-info').textContent = `${store.district} · ${store.category} · 사진 ${store.images.length}장${store.pageUrl ? '' : ' · 사이트에 올리지 않는 업종'}`;
    find('store-link').hidden = !store.pageUrl;
    find('store-link').href = store.pageUrl || '';
    find('help').hidden = !store.images.length;
    renderProfile(store);
    photos.replaceChildren(...store.images.map((image, index) => createPhoto(store, image, index)));
  }

  function render() {
    renderStoreList();
    renderPanel();
  }

  function selectStore(storeNo) {
    if (isBusy) {
      showStatus('작업이 끝난 뒤에 다른 가게를 고를 수 있습니다.');
      return;
    }

    selectedNo = storeNo;
    render();
    editor.scrollTop = 0;
    if (storeNo !== null) {
      window.scrollTo(0, 0);
    }
  }

  async function loadStores() {
    stores = (await request('/stores')).stores;
    render();
  }

  function toBlob(canvas, type, quality) {
    return new Promise((resolve) => { canvas.toBlob(resolve, type, quality); });
  }

  /** 큰 사진은 브라우저에서 먼저 줄여 빠르게 올립니다. */
  async function shrinkPhoto(file) {
    let bitmap;

    try {
      bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
    } catch (error) {
      throw new Error('이 브라우저에서 열 수 없는 파일입니다. JPG나 PNG로 바꿔 주세요.');
    }

    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));

    if (scale === 1 && file.type === 'image/webp' && file.size <= MAX_UPLOAD_BYTES) {
      bitmap.close();
      return file;
    }

    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();

    for (const quality of [0.85, 0.75, 0.6, 0.45]) {
      let blob = await toBlob(canvas, 'image/webp', quality);

      // Safari는 WebP로 저장하지 못해 JPG로 보냅니다. 서버에서 WebP로 바꿉니다.
      if (!blob || blob.type !== 'image/webp') {
        context.globalCompositeOperation = 'destination-over';
        context.fillStyle = '#fff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        blob = await toBlob(canvas, 'image/jpeg', quality);
      }

      if (blob && blob.size <= MAX_UPLOAD_BYTES) {
        return blob;
      }
    }

    throw new Error('사진을 충분히 줄일 수 없습니다.');
  }

  async function uploadFiles(fileList) {
    const files = [...fileList];

    if (!files.length || isBusy || !getSelected()) {
      return;
    }

    const storeNo = selectedNo;
    const failures = [];
    setBusy(true);

    for (const [index, file] of files.entries()) {
      showStatus(`사진 올리는 중 (${index + 1}/${files.length})`, { keep: true });

      try {
        const photo = await shrinkPhoto(file);
        const { store } = await request(`/stores/${storeNo}/images`, {
          method: 'POST',
          headers: { 'Content-Type': photo.type },
          body: photo,
        });
        replaceStore(store);
      } catch (error) {
        failures.push(`${file.name}: ${error.message}`);
      }
    }

    setBusy(false);

    if (failures.length) {
      const doneCount = files.length - failures.length;
      showStatus(`${doneCount}장을 올렸고 ${failures.length}장은 올리지 못했습니다.\n${failures.slice(0, 5).join('\n')}`, { isError: true });
    } else {
      showStatus(`사진 ${files.length}장을 올렸습니다.`);
    }
  }

  search.addEventListener('input', renderStoreList);
  onlyEmpty.addEventListener('change', renderStoreList);
  find('back').addEventListener('click', () => selectStore(null));
  find('logout').addEventListener('click', async () => {
    await request('/logout', { method: 'POST' }).catch(() => {});
    window.location.reload();
  });

  fileInput.addEventListener('change', () => {
    uploadFiles(fileInput.files);
    fileInput.value = '';
  });

  find('profile-upload').addEventListener('click', () => profileInput.click());
  find('profile-delete').addEventListener('click', deleteProfile);
  profileInput.addEventListener('change', () => {
    uploadProfile(profileInput.files[0]);
    profileInput.value = '';
  });

  // 파일을 빈 곳에 놓아도 브라우저가 사진을 열어 페이지를 벗어나지 않게 합니다.
  const hasFiles = (event) => event.dataTransfer && [...event.dataTransfer.types].includes('Files');
  const showDropTarget = (target) => {
    const isProfile = profile.contains(target);
    profile.classList.toggle('profile--over', isProfile);
    dropzone.classList.toggle('dropzone--over', !isProfile && editor.contains(target));
  };
  document.addEventListener('dragover', (event) => {
    if (hasFiles(event)) {
      event.preventDefault();
      showDropTarget(event.target);
    }
  });
  document.addEventListener('dragleave', (event) => {
    if (!event.relatedTarget) {
      showDropTarget(null);
    }
  });
  document.addEventListener('drop', (event) => {
    showDropTarget(null);
    if (hasFiles(event)) {
      event.preventDefault();
      if (profile.contains(event.target)) {
        uploadProfile(event.dataTransfer.files[0]);
      } else if (editor.contains(event.target)) {
        uploadFiles(event.dataTransfer.files);
      }
    }
  });
  window.addEventListener('beforeunload', (event) => {
    if (isBusy) {
      event.preventDefault();
    }
  });

  loadStores().catch((error) => {
    placeholder.textContent = error.message;
  });
})();
