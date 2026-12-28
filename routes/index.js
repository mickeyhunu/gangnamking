const express = require('express');
const {
  renderIndex,
  renderShopDetail,
} = require('../controllers/shopController');

const router = express.Router();

router.get('/', renderIndex);
router.get('/shops/:id', renderShopDetail);

module.exports = router;
