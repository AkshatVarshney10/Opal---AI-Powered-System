const cloudinary = require("cloudinary").v2;
const env = require("./env.config");
const log = require("../utils/logger");

let isCloudinaryConfigured = false;

if (env.CLOUDINARY.isConfigured()) {
  try {
    cloudinary.config({
      cloud_name: env.CLOUDINARY.CLOUD_NAME,
      api_key: env.CLOUDINARY.API_KEY,
      api_secret: env.CLOUDINARY.API_SECRET,
      secure: true,
    });
    isCloudinaryConfigured = true;
    log.info(`Cloudinary initialized as primary cloud storage (Cloud Name: ${env.CLOUDINARY.CLOUD_NAME})`);
  } catch (err) {
    log.error("Failed to initialize Cloudinary:", err.message);
  }
} else {
  log.warn("Cloudinary credentials missing in .env. Running in local storage fallback mode.");
}

module.exports = {
  cloudinary,
  isCloudinaryConfigured: () => isCloudinaryConfigured,
  cloudName: env.CLOUDINARY.CLOUD_NAME,
};

