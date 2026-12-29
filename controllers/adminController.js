const { isAdminConfigured, isLoggedIn, logIn, logOut } = require('../middleware/adminAuth');
const { getShops, getUnlistedStores, refreshShops } = require('../services/dataStore');
const {
  ImageEditError,
  addImage,
  reorderImages,
  deleteImage,
  saveProfile,
  deleteProfile,
} = require('../services/storeImageEditor');

const LOGIN_ERRORS = {
  wrong: [401, '비밀번호가 맞지 않습니다.'],
  blocked: [429, '로그인을 여러 번 실패했습니다. 15분 뒤에 다시 시도해 주세요.'],
};

/** INFO_STORE의 모든 가게. 웹사이트에 올리지 않는 가게는 pageUrl이 없습니다. */
function getAdminStores() {
  return [
    ...getShops().map((shop) => toAdminStore(shop, `/shops/${encodeURIComponent(shop.id)}`)),
    ...getUnlistedStores().map((store) => toAdminStore(store, null)),
  ].sort((a, b) => a.storeNo - b.storeNo);
}

function toAdminStore(shop, pageUrl) {
  return {
    storeNo: shop.storeNo,
    name: shop.name,
    district: shop.district,
    category: shop.category,
    pageUrl,
    profileImage: shop.profileImage,
    images: shop.images.map((url) => ({
      url,
      fileName: decodeURIComponent(url.split('?')[0].split('/').pop()),
    })),
  };
}

function findStore(storeNo) {
  return getAdminStores().find((store) => store.storeNo === Number(storeNo));
}

function renderLogin(res, status = 200, error = '') {
  res.status(status).render('admin-login', { isConfigured: isAdminConfigured(), error });
}

function renderAdmin(req, res) {
  if (!isLoggedIn(req)) {
    return renderLogin(res);
  }

  res.render('admin-images');
}

function handleLogin(req, res) {
  const { password } = req.body || {};
  const result = logIn(req, res, typeof password === 'string' ? password : '');

  if (result !== 'ok') {
    return renderLogin(res, ...LOGIN_ERRORS[result]);
  }

  res.redirect(303, '/admin');
}

function handleLogout(req, res) {
  logOut(req, res);
  res.json({ ok: true });
}

async function listStores(req, res) {
  await refreshShops();
  res.json({ stores: getAdminStores() });
}

/** 사진을 바꾼 뒤 사이트에 바로 반영하고 바뀐 가게 정보를 돌려줍니다. */
function handleEdit(edit) {
  return async (req, res, next) => {
    const store = findStore(req.params.storeNo);

    if (!store) {
      return res.status(404).json({ error: '가게를 찾을 수 없습니다.' });
    }

    try {
      await edit(store, req);
      await refreshShops();
      res.json({ store: findStore(store.storeNo) || store });
    } catch (error) {
      if (error instanceof ImageEditError) {
        return res.status(error.status).json({ error: error.message });
      }
      next(error);
    }
  };
}

function getUploadedFile(req) {
  if (!Buffer.isBuffer(req.body) || !req.body.length) {
    throw new ImageEditError('사진 파일이 없습니다.');
  }

  return req.body;
}

const uploadImage = handleEdit((store, req) => addImage(store.storeNo, getUploadedFile(req)));

const uploadProfile = handleEdit((store, req) => saveProfile(store.storeNo, getUploadedFile(req)));

const removeProfile = handleEdit((store) => deleteProfile(store.storeNo));

const saveImageOrder = handleEdit((store, req) => {
  const { fileNames } = req.body || {};

  if (!Array.isArray(fileNames) || !fileNames.every((name) => typeof name === 'string')) {
    throw new ImageEditError('사진 순서가 올바르지 않습니다.');
  }

  return reorderImages(store.storeNo, fileNames);
});

const removeImage = handleEdit((store, req) => deleteImage(
  store.storeNo,
  store.images.map((image) => image.fileName),
  req.params.fileName
));

function handleAdminError(error, req, res, next) {
  if (res.headersSent) {
    return next(error);
  }

  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: '사진 파일이 너무 큽니다.' });
  }

  console.error(`[admin] ${req.method} ${req.originalUrl}:`, error.message);
  res.status(500).json({ error: '처리하지 못했습니다. 잠시 후 다시 시도해 주세요.' });
}

module.exports = {
  renderAdmin,
  handleLogin,
  handleLogout,
  listStores,
  uploadImage,
  saveImageOrder,
  removeImage,
  uploadProfile,
  removeProfile,
  handleAdminError,
};
