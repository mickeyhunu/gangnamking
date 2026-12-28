const { fetchStoreImage } = require('../services/storeImageService');

async function sendStoreImage(req, res, next) {
  try {
    const image = await fetchStoreImage(req.params.storeNo, req.params.fileName);

    if (!image) {
      return res.status(404).end();
    }

    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.set('X-Content-Type-Options', 'nosniff');
    res.type(image.mimeType).send(image.data);
  } catch (error) {
    next(error);
  }
}

module.exports = {
  sendStoreImage,
};
