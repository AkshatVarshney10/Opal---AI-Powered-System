const StorageService = require("../services/cloudinary.service");
const { getTempFilePath, tempFileExists } = require("../utils/file-utils");
const env = require("../config/env.config");
const ApiResponse = require("../utils/api-response");

/**
 * Upload a file from temp_upload to Cloudinary
 */
exports.uploadToStorage = async (req, res) => {
  try {
    const { filename } = req.body;

    if (!filename || !tempFileExists(filename)) {
      return ApiResponse.notFound(res, `File "${filename}" not found in temp storage`);
    }

    const filePath = getTempFilePath(filename);
    const result = await StorageService.uploadVideo(filePath, filename);

    return ApiResponse.success(res, result, "File uploaded to Cloudinary successfully");
  } catch (error) {
    return ApiResponse.error(res, error.message, 500);
  }
};

/**
 * Get Cloudinary playback and thumbnail URL for a key / publicId
 */
exports.getCdnUrl = (req, res) => {
  const { key } = req.params;

  if (!key) {
    return ApiResponse.badRequest(res, "Missing key parameter");
  }

  const cloudName = env.CLOUDINARY.CLOUD_NAME || "opal";
  const videoUrl = `https://res.cloudinary.com/${cloudName}/video/upload/${key}.webm`;
  const thumbnailUrl = `https://res.cloudinary.com/${cloudName}/video/upload/so_1,w_640,h_360,c_fill/${key}.jpg`;

  return ApiResponse.success(res, { key, videoUrl, thumbnailUrl });
};

