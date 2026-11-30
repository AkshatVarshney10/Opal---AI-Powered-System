/**
 * Opal Express In-Memory Controller & Service Test Suite
 */

const fs = require("fs");
const path = require("path");

// Load modules
const healthController = require("./src/controllers/health.controller");
const videoController = require("./src/controllers/video.controller");
const aiController = require("./src/controllers/ai.controller");
const storageController = require("./src/controllers/storage.controller");

const VideoService = require("./src/services/video.service");
const AiService = require("./src/services/ai.service");
const StorageService = require("./src/services/s3.service");
const { getTempFilePath, cleanupFile, UPLOAD_DIR } = require("./src/utils/file-utils");

// Helper to create mock response object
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

async function runTests() {
  console.log("=========================================");
  console.log("🧪 RUNNING OPAL EXPRESS MODULAR UNIT TESTS");
  console.log("=========================================\n");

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
      failed++;
    }
  }

  // 1. Health Controller
  await test("Health Controller (getHealth)", async () => {
    const req = {};
    const res = createMockRes();
    healthController.getHealth(req, res);

    if (res.statusCode !== 200) throw new Error(`Expected 200, got ${res.statusCode}`);
    if (res.body.data.status !== "HEALTHY") throw new Error("Expected status HEALTHY");
    if (res.body.data.service !== "opal-express-media-server") throw new Error("Invalid service name");
  });

  // 2. Storage Controller & Service (Cloudinary)
  await test("Storage Controller (getCdnUrl - Cloudinary)", async () => {
    const req = { params: { key: "opal/test-sample" } };
    const res = createMockRes();
    storageController.getCdnUrl(req, res);

    if (res.statusCode !== 200) throw new Error(`Expected 200, got ${res.statusCode}`);
    if (!res.body.data.videoUrl.includes("test-sample") || !res.body.data.thumbnailUrl) {
      throw new Error("Invalid Cloudinary video or thumbnail URL format");
    }
  });

  // 3. AI Service & Controller
  await test("AI Metadata Generation (generateMetadata)", async () => {
    const req = {
      body: {
        transcript: "Welcome to Opal. Today we demonstrate screen recording, live chunk streaming, and AI video summaries.",
      },
    };
    const res = createMockRes();
    await aiController.generateMetadata(req, res);

    if (res.statusCode !== 200) throw new Error(`Expected 200, got ${res.statusCode}`);
    if (!res.body.data.title || !res.body.data.summary) {
      throw new Error("Missing title or summary in response");
    }
  });

  // 4. File Spooling & Video Staging
  const testFilename = `unit-test-${Date.now()}.webm`;
  const testFilePath = getTempFilePath(testFilename);

  await test("File Staging & Spool Creation", async () => {
    fs.writeFileSync(testFilePath, "mock webm chunk content for testing");
    if (!fs.existsSync(testFilePath)) throw new Error("File creation failed");
  });

  await test("Video Controller (listTempFiles)", async () => {
    const req = {};
    const res = createMockRes();
    videoController.listTempFiles(req, res);

    if (res.statusCode !== 200) throw new Error(`Expected 200, got ${res.statusCode}`);
    const found = res.body.data.some((f) => f.filename === testFilename);
    if (!found) throw new Error(`File ${testFilename} not found in temp spool list`);
  });

  await test("AI Controller (transcribeVideo fallback)", async () => {
    const req = { body: { filename: testFilename } };
    const res = createMockRes();
    await aiController.transcribeVideo(req, res);

    if (res.statusCode !== 200) throw new Error(`Expected 200, got ${res.statusCode}`);
    if (typeof res.body.data.transcript !== "string") throw new Error("Invalid transcript");
  });

  await test("Video Job Status Tracker", async () => {
    VideoService.updateJobStatus(testFilename, { status: "processing", step: "testing" });
    const req = { params: { filename: testFilename } };
    const res = createMockRes();
    videoController.getVideoStatus(req, res);

    if (res.statusCode !== 200) throw new Error(`Expected 200, got ${res.statusCode}`);
    if (res.body.data.status !== "processing" || res.body.data.step !== "testing") {
      throw new Error("Job status mismatch");
    }
  });

  // 5. Video Processing Lifecycle
  await test("VideoService.processVideo (Full Ingest Pipeline with Fallbacks)", async () => {
    const pipelineFile = `pipeline-test-${Date.now()}.webm`;
    const pipelinePath = getTempFilePath(pipelineFile);
    fs.writeFileSync(pipelinePath, "mock video webm stream content");

    const result = await VideoService.processVideo({
      filename: pipelineFile,
      userId: "test-user-system",
      skipAi: false,
    });

    if (!result.success || !result.cloudFrontUrl) {
      throw new Error("Pipeline returned unsuccessful result");
    }
  });

  // 6. Cleanup
  await test("File Cleanup Helper", async () => {
    await cleanupFile(testFilePath);
    if (fs.existsSync(testFilePath)) throw new Error("Cleanup failed to delete file");
  });

  console.log("\n=========================================");
  console.log(`🏁 API CONTROLLER RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log("=========================================\n");

  if (failed > 0) process.exit(1);

  // 7. Run FFmpeg Extraction Test Suite
  const runFfmpegTestSuite = require("./test_ffmpeg");
  await runFfmpegTestSuite();

  // 8. Run Task 3 AI Pipeline Test Suite (faster-whisper + Ollama/Local metadata)
  const runAiPipelineTestSuite = require("./test_ai_pipeline");
  await runAiPipelineTestSuite();

  // 9. Run Task 4 Chunk Upload Test Suite (reliable socket chunks & sequencing)
  const runChunkUploadTestSuite = require("./test_chunk_upload");
  await runChunkUploadTestSuite();

  // 10. Run Task 5 Server-to-Server Auth Test Suite
  console.log("\n--- Task 5 Express-to-Next.js Auth Suite ---");
  const { execSync } = require("child_process");
  execSync("node test_next_api_auth.js", { stdio: "inherit", cwd: __dirname });

  console.log("\n=========================================");
  console.log("🎉 ALL OPAL BACKEND TEST SUITES COMPLETED!");
  console.log("=========================================\n");
  process.exit(0);
}

runTests().catch((err) => {
  console.error("Test execution failed:", err);
  process.exit(1);
});
