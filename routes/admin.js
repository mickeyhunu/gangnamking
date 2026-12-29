const express = require('express');
const { requireAdmin } = require('../middleware/adminAuth');
const { MAX_IMAGE_BYTES } = require('../services/storeImageEditor');
const {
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
} = require('../controllers/adminController');

const router = express.Router();
const readImageFile = express.raw({ type: 'image/*', limit: MAX_IMAGE_BYTES });

router.use((req, res, next) => {
  res.set({
    'Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, nofollow',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
  });
  next();
});

router.get('/', renderAdmin);
router.post('/login', handleLogin);

router.use('/api', requireAdmin);
router.post('/api/logout', handleLogout);
router.get('/api/stores', (req, res, next) => listStores(req, res).catch(next));
router.post('/api/stores/:storeNo/images', readImageFile, uploadImage);
router.put('/api/stores/:storeNo/images', saveImageOrder);
router.delete('/api/stores/:storeNo/images/:fileName', removeImage);
router.put('/api/stores/:storeNo/profile', readImageFile, uploadProfile);
router.delete('/api/stores/:storeNo/profile', removeProfile);

router.use(handleAdminError);

module.exports = router;
