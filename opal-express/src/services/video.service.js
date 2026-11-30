const path = require("path");
const fs = require("fs");
const StorageService = require("./s3.service");
const AiService = require("./ai.service");
const NextApiService = require("./next-api.service");
const FfmpegService = require("./ffmpeg.service");
const { getTempFilePath, tempFileExists, cleanupFile } = require("../utils/file-utils");
const log = require("../utils/logger");

// In-memory status map for tracking ongoing video jobs
const videoJobs = new Map();

class VideoService {
  /**
   * Get the processing state of a video job
   */
  static getJobStatus(filename) {
    return videoJobs.get(filename) || { status: "unknown", filename };
  }

  /**
   * Set job status helper
   */
  static updateJobStatus(filename, statusData) {
    const current = videoJobs.get(filename) || {};
    videoJobs.set(filename, {
      ...current,
      ...statusData,
      updatedAt: new Date().toISOString(),
    });
  }

  /**
   * Full video processing lifecycle:
   * Next.js Placeholder -> FFmpeg Extraction -> S3 Upload -> AI STT & Summary -> Next.js Completion -> Cleanup
   */
  static async processVideo({
    filename,
    userId,
    recordingId = null,
    workspaceId = null,
    title = null,
    skipAi = false,
    onProgress = null,
  }) {
    const filePath = getTempFilePath(filename);
    const effectiveRecordingId = recordingId || filename;

    if (!tempFileExists(filename)) {
      const err = new Error(`Video file not found at: ${filePath}`);
      log.error(err.message);
      this.updateJobStatus(filename, {
        recordingId: effectiveRecordingId,
        status: "failed",
        error: err.message,
      });
      throw err;
    }

    log.info(`🎬 Starting processing workflow for video: ${filename} (RecID: ${effectiveRecordingId}, User: ${userId})`);
    this.updateJobStatus(filename, {
      filename,
      userId,
      recordingId: effectiveRecordingId,
      status: "processing",
      step: "notifying_nextjs",
    });

    let extraction = { audioPath: null, thumbnailPath: null, hasAudio: false };
    let videoId = null;

    try {
      // Step 1: Notify Next.js to create or retrieve the placeholder record
      const startRes = await NextApiService.notifyProcessingStarted(userId, filename, {
        recordingId: effectiveRecordingId,
        workspaceId,
        title,
      });

      // Capture canonical videoId assigned by Next.js / Prisma
      videoId = startRes?.videoId || startRes?.recordingId || null;
      const userPlan = startRes?.plan || "FREE";

      log.info(`[VideoID: ${videoId || "none"} | RecID: ${effectiveRecordingId}] Placeholder verified. User plan: ${userPlan}`);
      this.updateJobStatus(filename, {
        videoId,
        plan: userPlan,
        step: "plan_enforcement",
      });

      // Plan Restriction Check: Duration & Resolution
      if (FfmpegService.isAvailable()) {
        try {
          const probeData = await FfmpegService.probe(filePath);

          // 1. Duration validation for Free plan (300 seconds max with 5s container tolerance)
          if (userPlan === "FREE" && probeData.duration > 305) {
            const durationError =
              "You've reached the 5-minute recording limit on the Free plan. Upgrade to Pro for unlimited recording.";
            log.error(
              `[Plan Restriction Exceeded] Free user recording duration (${probeData.duration.toFixed(1)}s) exceeds 300s limit.`
            );

            this.updateJobStatus(filename, {
              status: "failed",
              error: durationError,
            });

            cleanupFile(filePath);

            await NextApiService.notifyProcessingComplete(userId, {
              videoId,
              recordingId: effectiveRecordingId,
              filename,
              description: `Processing failed: ${durationError}`,
            });

            throw new Error(durationError);
          }

          // 2. Resolution validation & auto-downscale (720p for Free, 1080p for Pro)
          const targetRes = userPlan === "PRO" ? "1080p" : "720p";
          await FfmpegService.ensureResolutionLimit(filePath, targetRes);
        } catch (planErr) {
          if (planErr.message && planErr.message.includes("5-minute recording limit")) {
            throw planErr;
          }
          log.warn(`[VideoID: ${videoId || "none"}] Plan check warning:`, planErr.message);
        }
      }

      this.updateJobStatus(filename, {
        step: "extracting_media",
        progress: 50,
      });
      if (typeof onProgress === "function") {
        onProgress("extracting_media", 50, "Extracting audio and thumbnail with noise suppression...");
      }

      // Step 2: Extract MP3 audio and JPEG thumbnail using FFmpeg
      try {
        if (FfmpegService.isAvailable()) {
          log.info(`[VideoID: ${videoId || "none"}] 🎞️ Starting FFmpeg audio & thumbnail extraction...`);
          extraction = await FfmpegService.extractAudioAndThumbnail(filePath);
          log.info(
            `[VideoID: ${videoId || "none"}] 🎬 FFmpeg extraction completed: audio=${extraction.audioPath ? path.basename(extraction.audioPath) : "none"}, thumb=${extraction.thumbnailPath ? path.basename(extraction.thumbnailPath) : "none"}`
          );
        } else {
          log.warn("FFmpeg is not available on host. Proceeding with video fallback without local extraction.");
        }
      } catch (extractErr) {
        log.warn(`[VideoID: ${videoId || "none"}] FFmpeg media extraction error (non-fatal, continuing pipeline):`, extractErr.message);
      }

      // Step 3: Upload to Cloud Storage (AWS S3 with CloudFront CDN or Cloudinary)
      this.updateJobStatus(filename, { step: "uploading_storage" });
      log.info(`[VideoID: ${videoId || "none"}] ☁️ Uploading media to storage provider...`);
      const storageResult = await StorageService.uploadVideo(filePath, filename, {
        thumbnailPath: extraction.thumbnailPath,
      });
      log.info(`[VideoID: ${videoId || "none"}] Storage upload complete. URL: ${storageResult.cloudFrontUrl}`);

      // Step 4: Run AI Pipeline (Local faster-whisper STT on extracted MP3 + Ollama/Local Summary)
      let aiResult = {
        transcript: null,
        title: null,
        summary: null,
      };

      if (!skipAi) {
        this.updateJobStatus(filename, { step: "generating_ai", progress: 75 });
        if (typeof onProgress === "function") {
          onProgress("generating_ai", 75, "Generating AI transcription and summary...");
        }
        try {
          // Pass the extracted MP3 audio file path directly to AI transcription
          const mediaForAi = extraction.audioPath;
          log.info(`[VideoID: ${videoId || "none"}] 🤖 Processing AI metadata (speech-to-text & summary)...`);
          aiResult = await AiService.processVideoWithAi(mediaForAi, filename, {
            hasAudio: extraction.hasAudio,
          });
        } catch (aiErr) {
          log.warn(`[VideoID: ${videoId || "none"}] AI processing error (non-fatal, preserving video):`, aiErr.message);
        }
      }

      // Step 5: Notify Next.js with the finalized metadata to update the placeholder
      this.updateJobStatus(filename, { step: "finalizing_db", progress: 90 });
      if (typeof onProgress === "function") {
        onProgress("finalizing_db", 90, "Finalizing database records and video publishing...");
      }
      const completePayload = {
        videoId, // CANONICAL VIDEO ID FROM NEXT.JS PLACEHOLDER
        recordingId: effectiveRecordingId,
        filename,
        workspaceId: workspaceId || undefined,
        cloudFrontUrl: storageResult.videoUrl || storageResult.cloudFrontUrl,
        thumbnail: storageResult.thumbnailUrl,
        transcript: aiResult.transcript,
        summary: aiResult.summary,
        description: aiResult.summary || (aiResult.title ? `Video recording: ${aiResult.title}` : "Recorded with Opal Video Studio"),
        title: aiResult.title || title || undefined,
        status: "COMPLETED",
      };

      log.info(`[VideoID: ${videoId || "none"}] 💾 Synchronizing final metadata with Next.js database...`);
      const completeRes = await NextApiService.notifyProcessingComplete(userId, completePayload);
      log.info(`[VideoID: ${videoId || "none"}] Next.js database sync response:`, completeRes);

      // Step 6: Clean up temporary extraction files and staged original video
      if (extraction.audioPath) await cleanupFile(extraction.audioPath);
      if (extraction.thumbnailPath) await cleanupFile(extraction.thumbnailPath);
      // Only delete original video if safely uploaded to remote storage; preserve if served via LOCAL_DEV
      if (storageResult.provider !== "LOCAL_DEV") {
        await cleanupFile(filePath);
      }

      // Resolve the canonical video ID from Next.js response if placeholder was created during complete call
      const resolvedVideoId =
        completeRes?.videoId ||
        completeRes?.video?.id ||
        completeRes?.video?.data?.id ||
        videoId ||
        null;

      this.updateJobStatus(filename, {
        status: "completed",
        step: "completed",
        progress: 100,
        videoId: resolvedVideoId,
        recordingId: effectiveRecordingId,
        result: completePayload,
      });

      if (typeof onProgress === "function") {
        onProgress("completed", 100, "Video processing completed successfully!", {
          videoId: resolvedVideoId,
          recordingId: effectiveRecordingId,
          cloudFrontUrl: storageResult.videoUrl || storageResult.cloudFrontUrl,
        });
      }

      const resolvedWorkspaceId =
        completeRes?.video?.workSpaceId ||
        workspaceId ||
        null;

      return {
        success: true,
        videoId: resolvedVideoId,
        recordingId: effectiveRecordingId,
        filename,
        workspaceId: resolvedWorkspaceId,
        cloudFrontUrl: storageResult.cloudFrontUrl,
        metadata: completePayload,
      };
    } catch (error) {
      log.error(`🔴 Fatal error processing video [${filename} | VideoID: ${videoId || "none"}]:`, error.message);
      
      this.updateJobStatus(filename, {
        status: "failed",
        videoId,
        recordingId: effectiveRecordingId,
        error: error.message,
      });

      // Notify Next.js of processing failure so database status is updated safely
      if (videoId || filename) {
        try {
          await NextApiService.notifyProcessingComplete(userId, {
            videoId,
            recordingId: effectiveRecordingId,
            filename,
            status: "FAILED",
            error: error.message,
          });
        } catch (failNotifyErr) {
          log.warn(`Failed to notify Next.js of error state: ${failNotifyErr.message}`);
        }
      }

      // Ensure temp file cleanup even on failure
      if (extraction?.audioPath) await cleanupFile(extraction.audioPath);
      if (extraction?.thumbnailPath) await cleanupFile(extraction.thumbnailPath);
      await cleanupFile(filePath);
      throw error;
    }
  }
}

module.exports = VideoService;
