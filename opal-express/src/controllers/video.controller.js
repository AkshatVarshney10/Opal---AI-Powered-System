const fs = require("fs");
const path = require("path");
const VideoService = require("../services/video.service");
const FfmpegService = require("../services/ffmpeg.service");
const { getTempFilePath, UPLOAD_DIR, tempFileExists } = require("../utils/file-utils");
const ApiResponse = require("../utils/api-response");
const log = require("../utils/logger");

/**
 * Handle direct raw video upload via HTTP POST
 */
exports.uploadRawVideo = async (req, res) => {
  try {
    const filename = req.headers["x-filename"] || req.query.filename || `upload-${Date.now()}.webm`;
    const userId = req.headers["x-userid"] || req.query.userId || "anonymous";
    const recordingId = req.headers["x-recordingid"] || req.query.recordingId || filename;
    const workspaceId = req.headers["x-workspaceid"] || req.query.workspaceId || null;
    const title = req.headers["x-title"] || req.query.title || null;
    const autoProcess = req.query.process === "true";

    const targetPath = getTempFilePath(filename);

    const handleUploadComplete = async () => {
      log.info(`Raw video uploaded successfully to: ${filename}`);

      if (autoProcess) {
        try {
          const result = await VideoService.processVideo({ filename, userId, recordingId, workspaceId, title });
          return ApiResponse.success(res, result, "Video uploaded and processed successfully", 201);
        } catch (procErr) {
          return ApiResponse.error(res, "Video uploaded but processing failed: " + procErr.message, 500);
        }
      }

      return ApiResponse.created(res, {
        filename,
        recordingId,
        sizeBytes: fs.statSync(targetPath).size,
        path: targetPath,
        nextStep: `Trigger processing via POST /api/v1/videos/process with { filename: "${filename}", userId: "${userId}" }`,
      }, "Video uploaded to staging spool. Ready for processing.");
    };

    if (Buffer.isBuffer(req.body) && req.body.length > 0) {
      fs.writeFileSync(targetPath, req.body);
      await handleUploadComplete();
    } else {
      const writeStream = fs.createWriteStream(targetPath);
      req.pipe(writeStream);

      writeStream.on("finish", async () => {
        await handleUploadComplete();
      });

      writeStream.on("error", (err) => {
        log.error("Error writing raw video:", err);
        return ApiResponse.error(res, "Failed to write video file: " + err.message, 500);
      });
    }
  } catch (error) {
    return ApiResponse.error(res, error.message, 500);
  }
};

/**
 * Trigger processing of an already uploaded video file
 */
exports.triggerProcessVideo = async (req, res) => {
  try {
    const { filename, userId, recordingId, workspaceId, title, skipAi } = req.body;

    if (!filename || !userId) {
      return ApiResponse.badRequest(res, "Missing required fields: filename, userId");
    }

    if (!tempFileExists(filename)) {
      return ApiResponse.notFound(res, `Video file "${filename}" not found in temp storage`);
    }

    // Process asynchronously or synchronously based on query param
    const isAsync = req.query.async === "true";
    const io = req.app.get("io");
    const onProgress = (step, progress, message, extra = {}) => {
      const payload = {
        step,
        progress,
        filename,
        recordingId: recordingId || filename,
        message,
        ...extra,
      };
      if (io) {
        io.emit("processing-progress", payload);
        if (payload.videoId) {
          io.to(`video:${payload.videoId}`).emit("processing-progress", payload);
        }
      }
    };

    if (isAsync) {
      VideoService.processVideo({
        filename,
        userId,
        recordingId,
        workspaceId,
        title,
        skipAi: Boolean(skipAi),
        onProgress,
      }).catch((err) => {
        log.error("Background video processing error:", err.message);
      });

      return ApiResponse.success(res, {
        filename,
        userId,
        recordingId: recordingId || filename,
        status: "processing",
        statusEndpoint: `/api/v1/videos/${filename}/status`,
      }, "Video processing initiated in background", 202);
    }

    const result = await VideoService.processVideo({
      filename,
      userId,
      recordingId,
      workspaceId,
      title,
      skipAi: Boolean(skipAi),
      onProgress,
    });
    return ApiResponse.success(res, result, "Video processed and synced successfully");
  } catch (error) {
    return ApiResponse.error(res, error.message, 500);
  }
};

/**
 * Check the status of a video job
 */
exports.getVideoStatus = (req, res) => {
  const { filename } = req.params;
  const status = VideoService.getJobStatus(filename);
  return ApiResponse.success(res, status);
};

/**
 * Extract audio and thumbnail from a staged video file on demand
 */
exports.extractVideoMedia = async (req, res) => {
  try {
    const { filename, timestamp } = req.body;

    if (!filename) {
      return ApiResponse.badRequest(res, "Missing required field: filename");
    }

    if (!tempFileExists(filename)) {
      return ApiResponse.notFound(res, `Video file "${filename}" not found in temp storage`);
    }

    const filePath = getTempFilePath(filename);

    if (!FfmpegService.isAvailable()) {
      return ApiResponse.error(res, "FFmpeg is not installed or cannot be located on the server.", 503);
    }

    const extraction = await FfmpegService.extractAudioAndThumbnail(filePath, {
      thumbnail: { timestamp: timestamp !== undefined ? Number(timestamp) : undefined },
    });

    return ApiResponse.success(res, {
      filename,
      audioPath: extraction.audioPath,
      thumbnailPath: extraction.thumbnailPath,
      hasAudio: extraction.hasAudio,
      duration: extraction.duration,
      audioFilename: extraction.audioPath ? path.basename(extraction.audioPath) : null,
      thumbnailFilename: extraction.thumbnailPath ? path.basename(extraction.thumbnailPath) : null,
    }, "Audio and thumbnail extracted successfully");
  } catch (error) {
    log.error("Error in extractVideoMedia:", error.message);
    return ApiResponse.error(res, error.message, 500);
  }
};

/**
 * List files currently staging in temp_upload
 */
exports.listTempFiles = (req, res) => {
  try {
    if (!fs.existsSync(UPLOAD_DIR)) {
      return ApiResponse.success(res, []);
    }
    const files = fs.readdirSync(UPLOAD_DIR).map((name) => {
      const stats = fs.statSync(path.join(UPLOAD_DIR, name));
      return {
        filename: name,
        sizeBytes: stats.size,
        modifiedAt: stats.mtime,
      };
    });
    return ApiResponse.success(res, files);
  } catch (error) {
    return ApiResponse.error(res, error.message, 500);
  }
};

