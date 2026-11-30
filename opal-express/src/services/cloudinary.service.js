const fs = require("fs");
const path = require("path");
const { cloudinary, isCloudinaryConfigured, cloudName } = require("../config/storage.config");
const env = require("../config/env.config");
const log = require("../utils/logger");

class CloudinaryStorageService {
  /**
   * Upload video file to Cloudinary (Primary Free Cloud Storage)
   * Automatically derives video playback URL and video thumbnail URL.
   * Optionally accepts a locally extracted FFmpeg thumbnail to upload as dedicated poster image.
   */
  static async uploadVideo(filePath, filename, options = {}) {
    const rawName = path.parse(filename).name;

    if (isCloudinaryConfigured()) {
      log.info(`☁️  Uploading video [${filename}] to Cloudinary (Folder: opal)...`);
      try {
        const uploadResult = await new Promise((resolve, reject) => {
          const uploadStream = cloudinary.uploader.upload_stream(
            {
              resource_type: "video",
              folder: "opal",
              public_id: rawName,
              overwrite: true,
            },
            (error, result) => {
              if (error) return reject(error);
              resolve(result);
            }
          );

          fs.createReadStream(filePath).pipe(uploadStream);
        });

        log.info(`✅ Cloudinary video upload successful: ${uploadResult.secure_url}`);

        // Base thumbnail: Cloudinary automatic video snapshot at 1s
        let thumbnailUrl = cloudinary.url(uploadResult.public_id, {
          resource_type: "video",
          format: "jpg",
          start_offset: "1",
          transformation: [
            { width: 640, height: 360, crop: "fill" },
            { quality: "auto" },
          ],
          secure: true,
        });

        // If a customized or local JPEG thumbnail was extracted via FFmpeg, upload it as dedicated image asset
        if (options.thumbnailPath && fs.existsSync(options.thumbnailPath)) {
          try {
            log.info(`☁️  Uploading extracted thumbnail [${path.basename(options.thumbnailPath)}] to Cloudinary...`);
            const thumbUpload = await new Promise((resolve, reject) => {
              const stream = cloudinary.uploader.upload_stream(
                {
                  resource_type: "image",
                  folder: "opal/thumbnails",
                  public_id: `${rawName}-thumb`,
                  overwrite: true,
                },
                (err, res) => (err ? reject(err) : resolve(res))
              );
              fs.createReadStream(options.thumbnailPath).pipe(stream);
            });
            thumbnailUrl = thumbUpload.secure_url;
            log.info(`✅ Custom thumbnail uploaded to Cloudinary: ${thumbnailUrl}`);
          } catch (thumbErr) {
            log.warn("Custom thumbnail Cloudinary upload failed, using video transformation fallback:", thumbErr.message);
          }
        }

        log.info(`🖼️  Thumbnail URL: ${thumbnailUrl}`);

        return {
          provider: "CLOUDINARY",
          publicId: uploadResult.public_id,
          videoUrl: uploadResult.secure_url,
          cloudFrontUrl: uploadResult.secure_url, // Maps to playback URL field in DB
          thumbnailUrl: thumbnailUrl,
          duration: uploadResult.duration || 0,
          format: uploadResult.format,
          bytes: uploadResult.bytes,
        };
      } catch (cloudErr) {
        log.warn("Cloudinary upload failed (offline or network error). Using local fallback:", cloudErr.message);
      }
    }

    // Local Development Fallback (When offline or developing without network)
    log.info(`Using local storage fallback for video: ${filename}`);
    const localVideoUrl = `http://localhost:${env.PORT}/temp_upload/${filename}`;
    let localThumbnailUrl = `https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=60`;

    if (options.thumbnailPath && fs.existsSync(options.thumbnailPath)) {
      const relPath = path.relative(path.resolve(__dirname, "../../temp_upload"), options.thumbnailPath).replace(/\\/g, "/");
      localThumbnailUrl = `http://localhost:${env.PORT}/temp_upload/${relPath}`;
    }

    return {
      provider: "LOCAL_DEV",
      publicId: rawName,
      videoUrl: localVideoUrl,
      cloudFrontUrl: localVideoUrl,
      thumbnailUrl: localThumbnailUrl,
      duration: 0,
      format: "webm",
      bytes: fs.existsSync(filePath) ? fs.statSync(filePath).size : 0,
    };
  }

  /**
   * Upload an isolated thumbnail image to Cloudinary
   */
  static async uploadThumbnail(thumbnailPath, filename) {
    const rawName = path.parse(filename).name;

    if (isCloudinaryConfigured() && fs.existsSync(thumbnailPath)) {
      try {
        const thumbUpload = await new Promise((resolve, reject) => {
          const stream = cloudinary.uploader.upload_stream(
            {
              resource_type: "image",
              folder: "opal/thumbnails",
              public_id: `${rawName}-thumb`,
              overwrite: true,
            },
            (err, res) => (err ? reject(err) : resolve(res))
          );
          fs.createReadStream(thumbnailPath).pipe(stream);
        });
        return {
          provider: "CLOUDINARY",
          thumbnailUrl: thumbUpload.secure_url,
        };
      } catch (err) {
        log.warn("Cloudinary thumbnail upload error:", err.message);
      }
    }

    const relPath = path.relative(path.resolve(__dirname, "../../temp_upload"), thumbnailPath).replace(/\\/g, "/");
    return {
      provider: "LOCAL_DEV",
      thumbnailUrl: `http://localhost:${env.PORT}/temp_upload/${relPath}`,
    };
  }

  /**
   * Helper to generate a thumbnail URL for any existing Cloudinary video publicId
   */
  static getThumbnailUrl(publicId) {
    if (!cloudName) {
      return `https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?w=800&auto=format&fit=crop&q=60`;
    }
    return cloudinary.url(publicId, {
      resource_type: "video",
      format: "jpg",
      start_offset: "1",
      secure: true,
    });
  }
}

module.exports = CloudinaryStorageService;

