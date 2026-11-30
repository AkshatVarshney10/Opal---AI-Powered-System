/**
 * Opal Express - FFmpeg Audio & Thumbnail Extraction Test Suite
 * Validates real FFmpeg extraction, edge cases, error handling, and concurrency.
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const FfmpegService = require("./src/services/ffmpeg.service");
const VideoService = require("./src/services/video.service");
const videoController = require("./src/controllers/video.controller");
const { getTempFilePath, cleanupFile, ensureProcessingDir, PROCESSING_DIR } = require("./src/utils/file-utils");

function createMockRes() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(data) {
      this.body = data;
      return this;
    },
  };
}

// Helper to create synthetic WebM videos using FFmpeg for testing
function generateTestWebm(outputPath, options = {}) {
  const duration = options.duration || 3.0;
  const withAudio = options.withAudio !== false;
  const ffmpegBin = FfmpegService.getFfmpegPath();

  if (!ffmpegBin) {
    throw new Error("Cannot generate test WebM: FFmpeg executable not located.");
  }

  const args = [
    "-y",
    "-f", "lavfi",
    "-i", `testsrc=duration=${duration}:size=320x240:rate=30`,
  ];

  if (withAudio) {
    args.push("-f", "lavfi", "-i", `sine=frequency=1000:duration=${duration}`);
    args.push("-c:v", "libvpx", "-c:a", "libvorbis");
  } else {
    args.push("-c:v", "libvpx", "-an");
  }

  args.push(outputPath);

  execFileSync(ffmpegBin, args, { stdio: ["ignore", "ignore", "ignore"] });
  if (!fs.existsSync(outputPath) || fs.statSync(outputPath).size === 0) {
    throw new Error(`Failed to generate test WebM at ${outputPath}`);
  }
}

async function runFfmpegTestSuite() {
  console.log("=================================================");
  console.log("🎞️  RUNNING OPAL FFMPEG EXTRACTION TEST SUITE");
  console.log("=================================================\n");

  ensureProcessingDir();

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      process.stdout.write(`Testing: ${name}... `);
      await fn();
      console.log("✅ PASS");
      passed++;
    } catch (err) {
      console.log("❌ FAIL:", err.message);
      if (err.stack) {
        console.error("   Details:", err.stack.split("\n").slice(1, 4).join("\n"));
      }
      failed++;
    }
  }

  // 1. Binary Discovery & Availability
  await test("FFmpeg & FFprobe binary availability", async () => {
    const isAvail = FfmpegService.isAvailable();
    if (!isAvail) throw new Error("FFmpeg service reported as not available");

    const ffmpegPath = FfmpegService.getFfmpegPath();
    const ffprobePath = FfmpegService.getFfprobePath();

    if (!ffmpegPath || !fs.existsSync(ffmpegPath)) {
      throw new Error(`Resolved FFmpeg path does not exist: ${ffmpegPath}`);
    }
    if (!ffprobePath || !fs.existsSync(ffprobePath)) {
      throw new Error(`Resolved FFprobe path does not exist: ${ffprobePath}`);
    }
  });

  // 2. Valid WebM with Audio (duration 3s)
  const validFile = getTempFilePath(`test-valid-${Date.now()}.webm`);
  let validExtraction = null;

  await test("Valid WebM video with audio (MP3 + JPEG thumbnail extraction)", async () => {
    generateTestWebm(validFile, { duration: 3.0, withAudio: true });
    const originalSize = fs.statSync(validFile).size;

    validExtraction = await FfmpegService.extractAudioAndThumbnail(validFile);

    if (!validExtraction.success) throw new Error("Extraction returned success: false");
    if (!validExtraction.hasAudio) throw new Error("Expected hasAudio to be true");
    if (!validExtraction.audioPath || !fs.existsSync(validExtraction.audioPath)) {
      throw new Error("Extracted MP3 file does not exist on disk");
    }
    if (fs.statSync(validExtraction.audioPath).size === 0) {
      throw new Error("Extracted MP3 file is empty (0 bytes)");
    }
    if (!validExtraction.thumbnailPath || !fs.existsSync(validExtraction.thumbnailPath)) {
      throw new Error("Extracted thumbnail JPEG does not exist on disk");
    }
    if (fs.statSync(validExtraction.thumbnailPath).size === 0) {
      throw new Error("Extracted thumbnail JPEG is empty (0 bytes)");
    }

    // Verify JPEG Magic Bytes (0xFF, 0xD8, 0xFF)
    const thumbBuffer = fs.readFileSync(validExtraction.thumbnailPath);
    if (thumbBuffer[0] !== 0xff || thumbBuffer[1] !== 0xd8 || thumbBuffer[2] !== 0xff) {
      throw new Error("Thumbnail file does not have valid JPEG header magic bytes");
    }

    // Verify original video file remained intact
    if (!fs.existsSync(validFile) || fs.statSync(validFile).size !== originalSize) {
      throw new Error("Original uploaded video file was modified or deleted during extraction");
    }
  });

  // 3. Temporary Extraction File Cleanup
  await test("Temporary extraction file cleanup helper", async () => {
    if (!validExtraction) throw new Error("Previous test extraction missing");

    await FfmpegService.cleanupTempFiles([validExtraction.audioPath, validExtraction.thumbnailPath]);

    if (fs.existsSync(validExtraction.audioPath)) {
      throw new Error("Audio file was not cleaned up");
    }
    if (fs.existsSync(validExtraction.thumbnailPath)) {
      throw new Error("Thumbnail file was not cleaned up");
    }

    // Original video remains untouched
    if (!fs.existsSync(validFile)) {
      throw new Error("Original video was deleted during temp file cleanup");
    }
    await cleanupFile(validFile);
  });

  // 4. Very Short Video (< 1.0 second, e.g. 0.4s)
  const shortFile = getTempFilePath(`test-short-${Date.now()}.webm`);

  await test("Very short video (< 1s, duration 0.4s) graceful handling", async () => {
    generateTestWebm(shortFile, { duration: 0.4, withAudio: true });

    const extraction = await FfmpegService.extractAudioAndThumbnail(shortFile);

    if (!extraction.success) throw new Error("Short video extraction failed");
    if (!extraction.thumbnailPath || !fs.existsSync(extraction.thumbnailPath)) {
      throw new Error("Failed to extract thumbnail for short video");
    }
    if (fs.statSync(extraction.thumbnailPath).size === 0) {
      throw new Error("Extracted thumbnail is empty");
    }

    await FfmpegService.cleanupTempFiles([extraction.audioPath, extraction.thumbnailPath]);
    await cleanupFile(shortFile);
  });

  // 5. Video Without Audio Stream
  const noAudioFile = getTempFilePath(`test-noaudio-${Date.now()}.webm`);

  await test("Video without audio stream (audio handled gracefully, thumbnail succeeds)", async () => {
    generateTestWebm(noAudioFile, { duration: 2.0, withAudio: false });

    // Test direct extractAudio
    const audioRes = await FfmpegService.extractAudio(noAudioFile);
    if (audioRes.hasAudio !== false || audioRes.audioPath !== null) {
      throw new Error("Expected extractAudio to report hasAudio: false and audioPath: null");
    }

    // Test combined extraction
    const combinedRes = await FfmpegService.extractAudioAndThumbnail(noAudioFile);
    if (combinedRes.hasAudio !== false || combinedRes.audioPath !== null) {
      throw new Error("Expected combined extraction to report hasAudio: false and audioPath: null");
    }
    if (!combinedRes.thumbnailPath || !fs.existsSync(combinedRes.thumbnailPath)) {
      throw new Error("Thumbnail extraction failed on video without audio");
    }
    if (fs.statSync(combinedRes.thumbnailPath).size === 0) {
      throw new Error("Thumbnail file is 0 bytes");
    }

    await FfmpegService.cleanupTempFiles([combinedRes.thumbnailPath]);
    await cleanupFile(noAudioFile);
  });

  // 6. Invalid / Corrupted Video File
  const corruptFile = getTempFilePath(`test-corrupt-${Date.now()}.webm`);

  await test("Invalid / corrupted video file error handling", async () => {
    fs.writeFileSync(corruptFile, Buffer.from("CorruptedWebmFileHeaderGarbagePayloadData\x00\xFF\xAA\xBB"));

    let threw = false;
    try {
      await FfmpegService.extractAudioAndThumbnail(corruptFile);
    } catch (err) {
      threw = true;
      if (!err.message.toLowerCase().includes("corrupted") && !err.message.toLowerCase().includes("invalid")) {
        throw new Error(`Expected corrupted video error message, got: ${err.message}`);
      }
    }

    if (!threw) {
      throw new Error("Expected corrupted video extraction to throw an error, but it succeeded");
    }

    // Original file remains intact
    if (!fs.existsSync(corruptFile)) {
      throw new Error("Corrupted file was prematurely removed by extraction failure");
    }
    await cleanupFile(corruptFile);
  });

  // 7. Concurrent Multi-Video Processing
  await test("Concurrent processing of multiple simultaneous videos", async () => {
    const file1 = getTempFilePath(`test-concurrent-1-${Date.now()}.webm`);
    const file2 = getTempFilePath(`test-concurrent-2-${Date.now()}.webm`);
    const file3 = getTempFilePath(`test-concurrent-3-${Date.now()}.webm`);

    generateTestWebm(file1, { duration: 1.5, withAudio: true });
    generateTestWebm(file2, { duration: 2.0, withAudio: true });
    generateTestWebm(file3, { duration: 1.2, withAudio: true });

    const [res1, res2, res3] = await Promise.all([
      FfmpegService.extractAudioAndThumbnail(file1),
      FfmpegService.extractAudioAndThumbnail(file2),
      FfmpegService.extractAudioAndThumbnail(file3),
    ]);

    // Ensure all completed successfully
    if (!res1.success || !res2.success || !res3.success) {
      throw new Error("One or more concurrent extractions failed");
    }

    // Verify all generated filenames are completely unique (no collision)
    const audioPaths = new Set([res1.audioPath, res2.audioPath, res3.audioPath]);
    const thumbPaths = new Set([res1.thumbnailPath, res2.thumbnailPath, res3.thumbnailPath]);

    if (audioPaths.size !== 3) throw new Error("Collision in generated audio paths");
    if (thumbPaths.size !== 3) throw new Error("Collision in generated thumbnail paths");

    // Clean up
    await FfmpegService.cleanupTempFiles([...audioPaths, ...thumbPaths]);
    await cleanupFile(file1);
    await cleanupFile(file2);
    await cleanupFile(file3);
  });

  // 8. Integration: On-Demand HTTP Controller Extraction
  await test("Video Controller (extractVideoMedia HTTP API)", async () => {
    const apiFile = `test-api-extract-${Date.now()}.webm`;
    const apiFilePath = getTempFilePath(apiFile);
    generateTestWebm(apiFilePath, { duration: 2.0, withAudio: true });

    const req = { body: { filename: apiFile } };
    const res = createMockRes();

    await videoController.extractVideoMedia(req, res);

    if (res.statusCode !== 200) throw new Error(`Expected 200, got ${res.statusCode}: ${JSON.stringify(res.body)}`);
    if (!res.body.data.audioPath || !res.body.data.thumbnailPath) {
      throw new Error("Missing audioPath or thumbnailPath in controller response");
    }
    if (!res.body.data.hasAudio) {
      throw new Error("Expected hasAudio: true");
    }

    await FfmpegService.cleanupTempFiles([res.body.data.audioPath, res.body.data.thumbnailPath]);
    await cleanupFile(apiFilePath);
  });

  // 9. Integration: Full VideoService.processVideo Pipeline with FFmpeg
  await test("VideoService.processVideo pipeline with FFmpeg extraction", async () => {
    const pipelineFile = `pipeline-ffmpeg-${Date.now()}.webm`;
    const pipelinePath = getTempFilePath(pipelineFile);
    generateTestWebm(pipelinePath, { duration: 2.0, withAudio: true });

    const result = await VideoService.processVideo({
      filename: pipelineFile,
      userId: "test-user-ffmpeg",
      skipAi: false,
    });

    if (!result.success || !result.metadata) {
      throw new Error("Pipeline returned unsuccessful result");
    }
    if (!result.metadata.thumbnail) {
      throw new Error("Missing thumbnail in metadata payload");
    }

    // Verify temp file cleaned up
    if (fs.existsSync(pipelinePath)) {
      throw new Error("Pipeline did not clean up source video file after processing");
    }
  });

  console.log("\n=================================================");
  console.log(`🏁 FFMPEG SUITE RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log("=================================================\n");

  if (failed > 0) process.exit(1);
}

module.exports = runFfmpegTestSuite;

if (require.main === module) {
  runFfmpegTestSuite().catch((err) => {
    console.error("FFmpeg test execution failed:", err);
    process.exit(1);
  });
}

