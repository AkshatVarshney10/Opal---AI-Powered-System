const AiService = require("../services/ai.service");
const FfmpegService = require("../services/ffmpeg.service");
const { getTempFilePath, tempFileExists, cleanupFile } = require("../utils/file-utils");
const ApiResponse = require("../utils/api-response");

/**
 * Transcribe a staged video or audio file
 */
exports.transcribeVideo = async (req, res) => {
  let tempAudioToClean = null;
  try {
    const { filename } = req.body;

    if (!filename) {
      return ApiResponse.badRequest(res, "Missing 'filename' parameter in request body");
    }

    if (!tempFileExists(filename)) {
      return ApiResponse.notFound(res, `File "${filename}" not found in temp storage`);
    }

    let targetPath = getTempFilePath(filename);

    // If source is a video, attempt MP3 audio extraction first
    if ((filename.endsWith(".webm") || filename.endsWith(".mp4")) && FfmpegService.isAvailable()) {
      try {
        const audioExtraction = await FfmpegService.extractAudio(targetPath);
        if (audioExtraction?.audioPath) {
          targetPath = audioExtraction.audioPath;
          tempAudioToClean = audioExtraction.audioPath;
        }
      } catch (extractErr) {
        // Fallback gracefully without failing the HTTP request
      }
    }

    const transcript = await AiService.transcribeAudio(targetPath);

    return ApiResponse.success(res, { filename, transcript: transcript || "" }, "Transcription generated successfully");
  } catch (error) {
    return ApiResponse.error(res, error.message, 500);
  } finally {
    if (tempAudioToClean) {
      await cleanupFile(tempAudioToClean);
    }
  }
};

/**
 * Generate title and summary from an existing transcript text
 */
exports.generateMetadata = async (req, res) => {
  try {
    const { transcript } = req.body;

    if (!transcript) {
      return ApiResponse.badRequest(res, "Missing 'transcript' string in request body");
    }

    const metadata = await AiService.generateTitleAndSummary(transcript);
    return ApiResponse.success(res, metadata, "AI title and summary generated successfully");
  } catch (error) {
    return ApiResponse.error(res, error.message, 500);
  }
};

/**
 * Run full AI pipeline (transcribe + summarize) on a file
 */
exports.processAiPipeline = async (req, res) => {
  let tempAudioToClean = null;
  try {
    const { filename } = req.body;

    if (!filename || !tempFileExists(filename)) {
      return ApiResponse.notFound(res, `File "${filename}" not found in temp storage`);
    }

    let targetPath = getTempFilePath(filename);
    let hasAudio = true;

    // If source is a video, extract MP3 audio first
    if ((filename.endsWith(".webm") || filename.endsWith(".mp4")) && FfmpegService.isAvailable()) {
      try {
        const audioExtraction = await FfmpegService.extractAudio(targetPath);
        if (audioExtraction?.audioPath) {
          targetPath = audioExtraction.audioPath;
          tempAudioToClean = audioExtraction.audioPath;
        } else {
          hasAudio = false;
        }
      } catch (extractErr) {
        hasAudio = false;
      }
    }

    const aiResult = await AiService.processVideoWithAi(targetPath, filename, { hasAudio });

    return ApiResponse.success(res, aiResult, "AI pipeline completed successfully");
  } catch (error) {
    return ApiResponse.error(res, error.message, 500);
  } finally {
    if (tempAudioToClean) {
      await cleanupFile(tempAudioToClean);
    }
  }
};

