const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { execFile, execFileSync } = require("child_process");
const env = require("../config/env.config");
const { ensureProcessingDir, PROCESSING_DIR, cleanupFile } = require("../utils/file-utils");
const log = require("../utils/logger");

class FfmpegService {
  constructor() {
    this._ffmpegPath = null;
    this._ffprobePath = null;
    this._availabilityChecked = false;
    this._isAvailable = false;
  }

  /**
   * Resolves the executable path for FFmpeg.
   * Checks config, environment variables, PATH, and common platform locations.
   */
  getFfmpegPath() {
    if (this._ffmpegPath && fs.existsSync(this._ffmpegPath)) {
      return this._ffmpegPath;
    }

    // 1. Explicitly configured path from env.config / process.env
    const configuredPath = env.FFMPEG?.PATH || process.env.FFMPEG_PATH;
    if (configuredPath && fs.existsSync(configuredPath)) {
      this._ffmpegPath = configuredPath;
      return this._ffmpegPath;
    }

    // 2. Check if 'ffmpeg' is directly runnable in PATH
    try {
      const probeCmd = process.platform === "win32" ? "where.exe" : "which";
      const out = execFileSync(probeCmd, ["ffmpeg"], { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
      const firstLine = out.split(/\r?\n/)[0].trim();
      if (firstLine && fs.existsSync(firstLine)) {
        this._ffmpegPath = firstLine;
        return this._ffmpegPath;
      }
    } catch (_) {
      // Not in current PATH
    }

    // 3. Fallback search paths for common systems
    const candidatePaths = [];

    if (process.platform === "win32") {
      const localAppData = process.env.LOCALAPPDATA || "C:\\Users\\HP\\AppData\\Local";
      const wingetBase = path.join(localAppData, "Microsoft", "WinGet", "Packages");
      
      // Look for WinGet Gyan.FFmpeg installation
      if (fs.existsSync(wingetBase)) {
        try {
          const entries = fs.readdirSync(wingetBase);
          for (const entry of entries) {
            if (entry.toLowerCase().includes("ffmpeg")) {
              const fullBuildBin = path.join(wingetBase, entry);
              if (fs.existsSync(fullBuildBin)) {
                // Search subfolders for bin\ffmpeg.exe
                const subEntries = fs.readdirSync(fullBuildBin);
                for (const sub of subEntries) {
                  const binPath = path.join(fullBuildBin, sub, "bin", "ffmpeg.exe");
                  if (fs.existsSync(binPath)) candidatePaths.push(binPath);
                }
                const directBin = path.join(fullBuildBin, "bin", "ffmpeg.exe");
                if (fs.existsSync(directBin)) candidatePaths.push(directBin);
              }
            }
          }
        } catch (_) {}
      }

      candidatePaths.push(
        "C:\\ProgramData\\chocolatey\\bin\\ffmpeg.exe",
        "C:\\ffmpeg\\bin\\ffmpeg.exe",
        path.join(localAppData, "Microsoft", "WindowsApps", "ffmpeg.exe")
      );
    } else {
      candidatePaths.push(
        "/usr/bin/ffmpeg",
        "/usr/local/bin/ffmpeg",
        "/opt/homebrew/bin/ffmpeg"
      );
    }

    for (const p of candidatePaths) {
      if (fs.existsSync(p)) {
        this._ffmpegPath = p;
        return this._ffmpegPath;
      }
    }

    return null;
  }

  /**
   * Resolves the executable path for FFprobe.
   */
  getFfprobePath() {
    if (this._ffprobePath && fs.existsSync(this._ffprobePath)) {
      return this._ffprobePath;
    }

    const configuredPath = env.FFMPEG?.FFPROBE_PATH || process.env.FFPROBE_PATH;
    if (configuredPath && fs.existsSync(configuredPath)) {
      this._ffprobePath = configuredPath;
      return this._ffprobePath;
    }

    // Same folder as resolved FFmpeg
    const ffmpegPath = this.getFfmpegPath();
    if (ffmpegPath) {
      const probeCandidate = path.join(
        path.dirname(ffmpegPath),
        process.platform === "win32" ? "ffprobe.exe" : "ffprobe"
      );
      if (fs.existsSync(probeCandidate)) {
        this._ffprobePath = probeCandidate;
        return this._ffprobePath;
      }
    }

    try {
      const probeCmd = process.platform === "win32" ? "where.exe" : "which";
      const out = execFileSync(probeCmd, ["ffprobe"], { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
      const firstLine = out.split(/\r?\n/)[0].trim();
      if (firstLine && fs.existsSync(firstLine)) {
        this._ffprobePath = firstLine;
        return this._ffprobePath;
      }
    } catch (_) {}

    return null;
  }

  /**
   * Checks whether FFmpeg is installed and accessible.
   */
  isAvailable() {
    const bin = this.getFfmpegPath();
    if (!bin) {
      return false;
    }

    try {
      execFileSync(bin, ["-version"], { stdio: ["ignore", "pipe", "ignore"] });
      this._isAvailable = true;
      return true;
    } catch (err) {
      log.warn(`FFmpeg found at [${bin}] but execution test failed:`, err.message);
      this._isAvailable = false;
      return false;
    }
  }

  /**
   * Dedicated processing directory for temporary extracted files
   */
  getProcessingDir() {
    if (env.FFMPEG?.PROCESSING_DIR) {
      if (!fs.existsSync(env.FFMPEG.PROCESSING_DIR)) {
        fs.mkdirSync(env.FFMPEG.PROCESSING_DIR, { recursive: true });
      }
      return env.FFMPEG.PROCESSING_DIR;
    }
    return ensureProcessingDir();
  }

  /**
   * Safe asynchronous execution wrapper using execFile (zero shell interpolation).
   */
  _exec(binPath, args, options = {}) {
    return new Promise((resolve, reject) => {
      const opts = {
        timeout: options.timeout || 60000,
        maxBuffer: 15 * 1024 * 1024,
        shell: false,
        ...options,
      };

      execFile(binPath, args, opts, (error, stdout, stderr) => {
        if (error) {
          error.stdout = stdout;
          error.stderr = stderr;
          return reject(error);
        }
        resolve({ stdout, stderr });
      });
    });
  }

  /**
   * Inspects video metadata (duration, codecs, stream presence) safely.
   */
  async probe(videoPath) {
    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found for probing at: ${videoPath}`);
    }

    const stats = fs.statSync(videoPath);
    if (stats.size === 0) {
      throw new Error(`Invalid video file: "${path.basename(videoPath)}" is 0 bytes (empty file)`);
    }

    const ffprobePath = this.getFfprobePath();

    if (ffprobePath) {
      try {
        const { stdout } = await this._exec(ffprobePath, [
          "-v",
          "error",
          "-show_entries",
          "format=duration,size,bit_rate:stream=index,codec_name,codec_type,width,height,duration",
          "-of",
          "json",
          videoPath,
        ]);

        const data = JSON.parse(stdout || "{}");
        const streams = Array.isArray(data.streams) ? data.streams : [];
        const videoStreams = streams.filter((s) => s.codec_type === "video");
        const audioStreams = streams.filter((s) => s.codec_type === "audio");

        let duration = parseFloat(data.format?.duration || 0);
        if (isNaN(duration) || duration <= 0) {
          const videoDur = parseFloat(videoStreams[0]?.duration || 0);
          const audioDur = parseFloat(audioStreams[0]?.duration || 0);
          duration = Math.max(videoDur, audioDur, 0);
        }

        return {
          duration,
          width: videoStreams[0]?.width || 0,
          height: videoStreams[0]?.height || 0,
          hasVideo: videoStreams.length > 0,
          hasAudio: audioStreams.length > 0,
          videoStream: videoStreams[0] || null,
          audioStream: audioStreams[0] || null,
          format: data.format || {},
        };
      } catch (probeErr) {
        const errMsg = probeErr.stderr || probeErr.message;
        if (
          errMsg.includes("Invalid data found") ||
          errMsg.includes("EBML header") ||
          errMsg.includes("moov atom not found")
        ) {
          throw new Error(`Corrupted or invalid video file: ${errMsg.trim()}`);
        }
        log.warn("ffprobe inspection error, falling back to ffmpeg banner analysis:", probeErr.message);
      }
    }

    // Fallback: probe using ffmpeg -i
    const ffmpegPath = this.getFfmpegPath();
    if (!ffmpegPath) {
      throw new Error("Neither FFmpeg nor FFprobe could be located on this system.");
    }

    try {
      await this._exec(ffmpegPath, ["-i", videoPath]);
      return { duration: 0, hasVideo: true, hasAudio: true };
    } catch (ffmpegErr) {
      const stderr = ffmpegErr.stderr || "";

      if (
        stderr.includes("Invalid data found") ||
        stderr.includes("EBML header") ||
        stderr.includes("moov atom not found")
      ) {
        throw new Error(`Corrupted or invalid video file: ${stderr.trim()}`);
      }

      // Parse Duration: 00:01:23.45
      const durationMatch = stderr.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
      let duration = 0;
      if (durationMatch) {
        const hours = parseFloat(durationMatch[1]);
        const minutes = parseFloat(durationMatch[2]);
        const seconds = parseFloat(durationMatch[3]);
        duration = hours * 3600 + minutes * 60 + seconds;
      }

      const hasVideo = /Stream #\d+:\d+.*Video:/i.test(stderr);
      const hasAudio = /Stream #\d+:\d+.*Audio:/i.test(stderr);

      const resMatch = stderr.match(/Video:.*,\s*(\d{2,5})x(\d{2,5})/);
      const width = resMatch ? parseInt(resMatch[1], 10) : 0;
      const height = resMatch ? parseInt(resMatch[2], 10) : 0;

      return {
        duration,
        width,
        height,
        hasVideo,
        hasAudio,
      };
    }
  }

  /**
   * Enforces resolution limit on a video file.
   * - For Free plan (720p): if width > 1280 or height > 720, downscales to 1280x720 max preserving aspect ratio.
   * - For Pro plan (1080p): if width > 1920 or height > 1080, downscales to 1920x1080 max. If <= 1080p, preserves original.
   * Does NOT upscale lower resolution videos.
   */
  async ensureResolutionLimit(videoPath, maxResolution = "720p") {
    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file not found at: ${videoPath}`);
    }

    const metadata = await this.probe(videoPath);
    const width = metadata.width || metadata.videoStream?.width || 0;
    const height = metadata.height || metadata.videoStream?.height || 0;

    const maxW = maxResolution === "1080p" ? 1920 : 1280;
    const maxH = maxResolution === "1080p" ? 1080 : 720;

    // If resolution is already within limits or unknown, no downscaling needed
    if (width === 0 || height === 0 || (width <= maxW && height <= maxH)) {
      log.info(`[Plan Enforcement] Video resolution ${width}x${height} is within ${maxResolution} limit. No scaling needed.`);
      return { converted: false, width, height, targetResolution: maxResolution };
    }

    log.info(`[Plan Enforcement] Video resolution ${width}x${height} exceeds ${maxResolution} (${maxW}x${maxH}). Downscaling preserving aspect ratio...`);

    const ffmpegPath = this.getFfmpegPath();
    if (!ffmpegPath) {
      log.warn("FFmpeg not available for downscaling. Preserving original file.");
      return { converted: false, width, height, targetResolution: maxResolution };
    }

    const processingDir = this.getProcessingDir();
    const tempConvertedPath = path.join(
      processingDir,
      `downscaled-${Date.now()}-${crypto.randomUUID()}-${path.basename(videoPath)}`
    );

    // Scale filter: downscale preserving aspect ratio, ensuring even dimensions for codecs
    const scaleFilter = `scale='min(${maxW},iw)':-2`;

    const args = [
      "-y",
      "-i", videoPath,
      "-vf", scaleFilter,
      "-c:v", "libvpx-vp9",
      "-b:v", "1500k",
      "-crf", "30",
      "-c:a", "copy",
      tempConvertedPath,
    ];

    try {
      await this._exec(ffmpegPath, args, { timeout: 120000 });

      if (fs.existsSync(tempConvertedPath) && fs.statSync(tempConvertedPath).size > 0) {
        // Replace original file with downscaled version
        fs.copyFileSync(tempConvertedPath, videoPath);
        cleanupFile(tempConvertedPath);

        const newMeta = await this.probe(videoPath);
        log.info(
          `[Plan Enforcement] Downscaling complete: ${width}x${height} -> ${newMeta.width || maxW}x${newMeta.height || maxH}`
        );
        return {
          converted: true,
          originalWidth: width,
          originalHeight: height,
          finalWidth: newMeta.width,
          finalHeight: newMeta.height,
          targetResolution: maxResolution,
        };
      }
    } catch (scaleErr) {
      log.warn(`[Plan Enforcement] Downscaling failed (non-fatal, preserving original):`, scaleErr.message);
      if (fs.existsSync(tempConvertedPath)) cleanupFile(tempConvertedPath);
    }

    return { converted: false, width, height, targetResolution: maxResolution };
  }

  /**
   * Extracts audio from video and encodes to MP3 format using libmp3lame.
   *
   * @param {string} videoPath - Absolute path to input video
   * @param {object} options - Optional overrides (outputPath, sampleRate, bitRate, channels)
   * @returns {Promise<{ success: boolean, audioPath: string|null, hasAudio: boolean, sizeBytes?: number, reason?: string }>}
   */
  async extractAudio(videoPath, options = {}) {
    if (!this.isAvailable()) {
      throw new Error("FFmpeg is not installed or cannot be located on this host.");
    }

    if (!fs.existsSync(videoPath)) {
      throw new Error(`Cannot extract audio: source video does not exist at ${videoPath}`);
    }

    // Inspect file for audio stream
    const metadata = await this.probe(videoPath);
    if (!metadata.hasAudio) {
      log.info(`ℹ️  Video [${path.basename(videoPath)}] contains no audio stream. Skipping audio extraction.`);
      return {
        success: false,
        audioPath: null,
        hasAudio: false,
        reason: "Video contains no audio stream",
      };
    }

    const uniqueId = crypto.randomUUID();
    const baseName = path.parse(videoPath).name;
    const outputFilename = `audio-${baseName}-${uniqueId}.mp3`;
    const outputPath = options.outputPath || path.join(this.getProcessingDir(), outputFilename);

    const sampleRate = options.sampleRate || 44100;
    const channels = options.channels || 2;
    const bitRate = options.bitRate || "128k";

    // Audio filter chain for background noise suppression and volume normalization:
    // - loudnorm: EBU R128 loudness normalization
    // - highpass=f=200: cuts out low-frequency rumble, AC hum, mic handling noise below 200 Hz
    // - lowpass=f=3000: cuts out high-frequency hiss, fan noise, and background static above 3 kHz
    const defaultAudioFilter = env.FFMPEG?.AUDIO_FILTER || "loudnorm,highpass=f=200,lowpass=f=3000";
    const filterAudio = options.filterAudio !== false;
    const audioFilter = options.audioFilter !== undefined ? options.audioFilter : (filterAudio ? defaultAudioFilter : null);

    const ffmpegPath = this.getFfmpegPath();
    const args = [
      "-y",
      "-i",
      videoPath,
      "-vn",
      "-acodec",
      "libmp3lame",
      "-ar",
      String(sampleRate),
      "-ac",
      String(channels),
      "-b:a",
      bitRate,
    ];

    if (audioFilter) {
      args.push("-af", audioFilter);
    }

    args.push(outputPath);

    try {
      log.info(`🎵 Extracting MP3 audio with speech filters [${audioFilter || "none"}] from ${path.basename(videoPath)} -> ${outputFilename}`);
      await this._exec(ffmpegPath, args);

      // Verify output file existence and non-empty size
      if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
        if (fs.existsSync(outputPath)) fs.unlinkSync(outputPath);
        throw new Error("Audio extraction produced an empty or missing MP3 file.");
      }

      const sizeBytes = fs.statSync(outputPath).size;
      log.info(`✅ Audio extraction successful: ${outputFilename} (${sizeBytes} bytes) [filtered: ${Boolean(audioFilter)}]`);

      return {
        success: true,
        audioPath: outputPath,
        hasAudio: true,
        sizeBytes,
        filtered: Boolean(audioFilter),
      };
    } catch (error) {
      // If extraction failed with audio filter enabled, attempt graceful fallback without filter
      if (audioFilter) {
        log.warn(`Audio filtering with [-af ${audioFilter}] failed (${error.message}). Retrying extraction without filters...`);
        const fallbackArgs = [
          "-y",
          "-i",
          videoPath,
          "-vn",
          "-acodec",
          "libmp3lame",
          "-ar",
          String(sampleRate),
          "-ac",
          String(channels),
          "-b:a",
          bitRate,
          outputPath,
        ];
        try {
          await this._exec(ffmpegPath, fallbackArgs);
          if (fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
            const sizeBytes = fs.statSync(outputPath).size;
            log.info(`✅ Audio extraction fallback successful (unfiltered): ${outputFilename} (${sizeBytes} bytes)`);
            return {
              success: true,
              audioPath: outputPath,
              hasAudio: true,
              sizeBytes,
              filtered: false,
            };
          }
        } catch (fallbackErr) {
          log.error("Audio extraction fallback without filters also failed:", fallbackErr.message);
        }
      }

      // Clean up failed output if it was partially created
      if (fs.existsSync(outputPath)) {
        try {
          fs.unlinkSync(outputPath);
        } catch (_) {}
      }

      const stderr = error.stderr || error.message || "";
      if (
        stderr.includes("does not contain any stream") ||
        stderr.includes("matches no streams") ||
        stderr.includes("Output file #0 does not contain any stream")
      ) {
        log.warn(`Video [${path.basename(videoPath)}] contains no audio stream (detected during extraction).`);
        return {
          success: false,
          audioPath: null,
          hasAudio: false,
          reason: "Video contains no audio stream",
        };
      }

      log.error(`🔴 Audio extraction failed for ${path.basename(videoPath)}:`, error.message);
      throw new Error(`Audio extraction failed: ${error.message}`);
    }
  }

  /**
   * Generates a JPEG thumbnail from the video.
   * Targets ~1 second, gracefully adjusting for videos shorter than 1 second.
   *
   * @param {string} videoPath - Absolute path to input video
   * @param {object} options - Optional overrides (outputPath, timestamp)
   * @returns {Promise<{ success: boolean, thumbnailPath: string, sizeBytes: number, timestamp: number|string }>}
   */
  async extractThumbnail(videoPath, options = {}) {
    if (!this.isAvailable()) {
      throw new Error("FFmpeg is not installed or cannot be located on this host.");
    }

    if (!fs.existsSync(videoPath)) {
      throw new Error(`Cannot extract thumbnail: source video does not exist at ${videoPath}`);
    }

    const metadata = await this.probe(videoPath);
    if (!metadata.hasVideo) {
      throw new Error(`Cannot extract thumbnail: "${path.basename(videoPath)}" contains no video stream`);
    }

    // Determine timestamp
    let targetTimestamp = options.timestamp !== undefined ? options.timestamp : 1.0;

    // Gracefully handle videos shorter than requested timestamp
    if (metadata.duration > 0 && metadata.duration <= targetTimestamp) {
      // Pick a midpoint or the very beginning for short videos
      targetTimestamp = Math.max(0, metadata.duration / 2).toFixed(3);
      log.info(
        `Video duration is ${metadata.duration.toFixed(2)}s (< 1s). Capturing frame at ${targetTimestamp}s.`
      );
    }

    const uniqueId = crypto.randomUUID();
    const baseName = path.parse(videoPath).name;
    const outputFilename = `thumb-${baseName}-${uniqueId}.jpg`;
    const outputPath = options.outputPath || path.join(this.getProcessingDir(), outputFilename);

    const ffmpegPath = this.getFfmpegPath();

    // Primary attempt at calculated timestamp
    const primaryArgs = [
      "-y",
      "-ss",
      String(targetTimestamp),
      "-i",
      videoPath,
      "-frames:v",
      "1",
      "-update",
      "1",
      "-q:v",
      "2",
      outputPath,
    ];

    try {
      log.info(`🖼️  Extracting JPEG thumbnail from ${path.basename(videoPath)} at ${targetTimestamp}s -> ${outputFilename}`);
      await this._exec(ffmpegPath, primaryArgs);

      if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
        throw new Error("Primary thumbnail capture resulted in empty file, retrying at 0s");
      }
    } catch (primaryErr) {
      log.warn(`Thumbnail capture at ${targetTimestamp}s failed, attempting fallback to frame 0:`, primaryErr.message);

      // Fallback: capture frame at exactly 00:00:00
      const fallbackArgs = [
        "-y",
        "-ss",
        "00:00:00",
        "-i",
        videoPath,
        "-frames:v",
        "1",
        "-update",
        "1",
        "-q:v",
        "2",
        outputPath,
      ];

      try {
        await this._exec(ffmpegPath, fallbackArgs);
      } catch (fallbackErr) {
        if (fs.existsSync(outputPath)) {
          try {
            fs.unlinkSync(outputPath);
          } catch (_) {}
        }
        throw new Error(`Thumbnail extraction failed: ${fallbackErr.message}`);
      }
    }

    // Verify final output
    if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
      if (fs.existsSync(outputPath)) {
        try {
          fs.unlinkSync(outputPath);
        } catch (_) {}
      }
      throw new Error("Thumbnail extraction failed: output JPEG file was empty or not generated.");
    }

    const sizeBytes = fs.statSync(outputPath).size;
    log.info(`✅ Thumbnail extraction successful: ${outputFilename} (${sizeBytes} bytes)`);

    return {
      success: true,
      thumbnailPath: outputPath,
      sizeBytes,
      timestamp: targetTimestamp,
    };
  }

  /**
   * Combined high-level extractor: extracts both audio and thumbnail.
   * Original video file is untouched.
   *
   * @param {string} videoPath - Absolute path to input video
   * @param {object} options - Extraction options
   * @returns {Promise<{ success: boolean, audioPath: string|null, thumbnailPath: string, hasAudio: boolean, duration: number, metadata: object }>}
   */
  async extractAudioAndThumbnail(videoPath, options = {}) {
    if (!fs.existsSync(videoPath)) {
      throw new Error(`Video file does not exist: ${videoPath}`);
    }

    log.info(`🎞️  Starting FFmpeg extraction pipeline for: ${path.basename(videoPath)}`);

    // Probe video first for duration and stream layout
    const metadata = await this.probe(videoPath);

    let audioResult = { success: false, audioPath: null, hasAudio: false };
    let thumbResult = null;

    try {
      // 1. Extract thumbnail first (works whether audio exists or not)
      thumbResult = await this.extractThumbnail(videoPath, {
        ...options.thumbnail,
      });

      // 2. Extract audio if present
      if (metadata.hasAudio) {
        audioResult = await this.extractAudio(videoPath, {
          ...options.audio,
        });
      } else {
        log.info(`ℹ️  Skipping audio extraction: video contains no audio track.`);
      }

      return {
        success: true,
        audioPath: audioResult.audioPath || null,
        thumbnailPath: thumbResult.thumbnailPath,
        hasAudio: Boolean(audioResult.hasAudio),
        duration: metadata.duration || 0,
        metadata,
      };
    } catch (pipelineErr) {
      // Clean up any partially extracted files on fatal failure
      if (audioResult?.audioPath) {
        await cleanupFile(audioResult.audioPath);
      }
      if (thumbResult?.thumbnailPath) {
        await cleanupFile(thumbResult.thumbnailPath);
      }
      throw pipelineErr;
    }
  }

  /**
   * Safe cleanup helper for temporary extracted files.
   * Does not fail caller if file deletion fails.
   */
  async cleanupTempFiles(filePaths = []) {
    const list = Array.isArray(filePaths) ? filePaths : [filePaths];
    const results = [];

    for (const p of list) {
      if (!p) continue;
      try {
        const deleted = await cleanupFile(p);
        results.push({ path: p, deleted });
      } catch (err) {
        log.warn(`Failed to clean up temporary file [${p}]:`, err.message);
        results.push({ path: p, deleted: false, error: err.message });
      }
    }

    return results;
  }
}

// Export singleton instance and class definition
const ffmpegServiceInstance = new FfmpegService();
module.exports = ffmpegServiceInstance;
module.exports.FfmpegService = FfmpegService;

