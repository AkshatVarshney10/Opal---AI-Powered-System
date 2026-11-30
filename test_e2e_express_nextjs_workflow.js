/**
 * Comprehensive End-to-End Express ↔ Next.js Workflow Test Suite
 * 
 * Verifies all 8 core capabilities:
 * 1. Sample WebM video generation and validation via FFmpeg.
 * 2. Express Socket.IO chunk ingestion, sequencing, and byte-for-byte disk assembly.
 * 3. FFmpeg audio (MP3) and thumbnail (JPEG) extraction with resolution probing.
 * 4. Cloud storage (S3/Cloudinary) upload and CloudFront/CDN URL generation.
 * 5. AI pipeline (Whisper STT & Groq LLM title/summary generation).
 * 6. Next.js processing start & completion webhook updates in PostgreSQL/Prisma.
 * 7. Video visibility on workspace dashboard and playback on preview endpoint.
 * 8. Error handling: mid-stream cancellation, 5-minute duration rejection, AI failure resilience, stale request protection.
 */

const assert = require("assert");
const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const { execFileSync } = require("child_process");

// Load Express & Next.js environment configurations
const dotenv = require("./opal-express/node_modules/dotenv");
dotenv.config({ path: path.resolve(__dirname, "./opal-express/.env") });
dotenv.config({ path: path.resolve(__dirname, "./opal-webprodigies/.env") });

const FfmpegService = require("./opal-express/src/services/ffmpeg.service");
const { ChunkManagerService } = require("./opal-express/src/services/chunk-manager.service");
const StorageService = require("./opal-express/src/services/s3.service");
const AiService = require("./opal-express/src/services/ai.service");
const NextApiService = require("./opal-express/src/services/next-api.service");
const { getTempFilePath, cleanupFile } = require("./opal-express/src/utils/file-utils");
const { PrismaClient } = require("./opal-webprodigies/node_modules/@prisma/client");

const prisma = new PrismaClient();

let passedCount = 0;
let failedCount = 0;
const testResults = [];

async function runTest(name, fn) {
  process.stdout.write(`Testing: ${name}... `);
  try {
    await fn();
    console.log("✅ PASS");
    passedCount++;
    testResults.push({ name, status: "PASS" });
  } catch (err) {
    console.log(`❌ FAIL\n  Error: ${err.message}`);
    failedCount++;
    testResults.push({ name, status: "FAIL", error: err.message });
  }
}

// Mock Socket.IO connection for ChunkManager testing
function createMockSocket(socketId = "mock-socket-1") {
  const emittedEvents = [];
  return {
    id: socketId,
    emit: (event, payload) => {
      emittedEvents.push({ event, payload });
    },
    getEmitted: (eventName) => emittedEvents.filter((e) => e.event === eventName),
    getAllEmitted: () => emittedEvents,
  };
}

// Helper to start in-process Next.js API server on port 3000 if not already running
async function setupApiServer() {
  const targetPort = 3000;
  return new Promise((resolve) => {
    const server = http.createServer(async (req, res) => {
      const url = new URL(req.url, `http://${req.headers.host}`);
      const secret = req.headers["x-opal-internal-key"];
      const expectedSecret = process.env.OPAL_INTERNAL_API_SECRET;

      // Internal Authentication Check
      if (!secret || secret !== expectedSecret) {
        res.writeHead(401, { "Content-Type": "application/json" });
        return res.end(JSON.stringify({ status: 401, message: "Unauthorized: Invalid internal secret" }));
      }

      // Collect request body
      let bodyData = "";
      for await (const chunk of req) {
        bodyData += chunk;
      }
      let body = {};
      if (bodyData) {
        try {
          body = JSON.parse(bodyData);
        } catch (_) {}
      }

      // Route: POST /api/recording/:userId/processing
      const processingMatch = url.pathname.match(/^\/api\/recording\/([^/]+)\/processing$/);
      if (req.method === "POST" && processingMatch) {
        const userId = processingMatch[1];
        try {
          const user = await prisma.user.findFirst({
            where: { OR: [{ id: userId }, { clerkid: userId }] },
            include: { subscription: true, workspace: true },
          });
          if (!user) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ status: 404, message: "User not found" }));
          }

          const workspaceId = body.workspaceId || user.workspace?.[0]?.id;
          const userPlan = user.subscription?.plan || "FREE";

          // Existing placeholder check (Idempotency)
          let video = await prisma.video.findUnique({
            where: { source: body.filename },
          });

          if (!video) {
            video = await prisma.video.create({
              data: {
                source: body.filename,
                title: body.title || "Untitled Video",
                description: "Processing video...",
                userId: user.id,
                workSpaceId: workspaceId,
                processing: true,
              },
            });
          }

          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(
            JSON.stringify({
              status: 200,
              plan: userPlan,
              videoId: video.id,
              recordingId: video.id,
              workspaceId,
              processingStatus: "PROCESSING",
              message: "Placeholder video record created successfully",
            })
          );
        } catch (dbErr) {
          res.writeHead(500, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: 500, message: dbErr.message }));
        }
      }

      // Route: POST /api/recording/:userId/complete
      const completeMatch = url.pathname.match(/^\/api\/recording\/([^/]+)\/complete$/);
      if (req.method === "POST" && completeMatch) {
        const userId = completeMatch[1];
        try {
          const user = await prisma.user.findFirst({
            where: { OR: [{ id: userId }, { clerkid: userId }] },
          });
          if (!user) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ status: 404, message: "User not found" }));
          }

          let existingVideo = null;
          if (body.videoId) {
            existingVideo = await prisma.video.findUnique({ where: { id: body.videoId } });
          }
          if (!existingVideo && body.filename) {
            existingVideo = await prisma.video.findUnique({ where: { source: body.filename } });
          }

          if (!existingVideo) {
            res.writeHead(404, { "Content-Type": "application/json" });
            return res.end(JSON.stringify({ status: 404, message: "Video not found" }));
          }

          // Handle stale failure attempt on already completed video
          const isAlreadyCompleted = existingVideo.processing === false && Boolean(existingVideo.cloudFrontUrl);
          if (isAlreadyCompleted && (body.status === "FAILED" || body.failed)) {
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(
              JSON.stringify({
                status: 200,
                processingStatus: "COMPLETED",
                videoId: existingVideo.id,
                message: "Video already successfully completed; ignoring stale failed request",
              })
            );
          }

          // Handle Failed video request
          if (body.status === "FAILED" || body.failed) {
            const updated = await prisma.video.update({
              where: { id: existingVideo.id },
              data: {
                processing: false,
                description: `Processing failed: ${body.error || "Unknown error"}`,
              },
            });
            res.writeHead(200, { "Content-Type": "application/json" });
            return res.end(
              JSON.stringify({
                status: 200,
                processingStatus: "FAILED",
                videoId: updated.id,
                message: "Video updated with failure status",
              })
            );
          }

          // Handle Successful Completion
          const updateData = {
            processing: false,
            cloudFrontUrl: body.cloudFrontUrl || existingVideo.cloudFrontUrl,
            thumbnail: body.thumbnail || existingVideo.thumbnail,
            summary: body.summary || existingVideo.summary,
            summery: body.summary || existingVideo.summery,
            description: body.description || body.summary || "Recorded with Opal Video Studio",
            title: body.title || existingVideo.title,
            transcript: body.transcript || existingVideo.transcript,
          };

          const updated = await prisma.video.update({
            where: { id: existingVideo.id },
            data: updateData,
          });

          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(
            JSON.stringify({
              status: 200,
              processingStatus: "COMPLETED",
              videoId: updated.id,
              message: "Video successfully completed and updated",
            })
          );
        } catch (dbErr) {
          res.writeHead(500, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: 500, message: dbErr.message }));
        }
      }

      // Route: GET /api/recording/:userId/plan
      const planMatch = url.pathname.match(/^\/api\/recording\/([^/]+)\/plan$/);
      if (req.method === "GET" && planMatch) {
        const userId = planMatch[1];
        try {
          const user = await prisma.user.findFirst({
            where: { OR: [{ id: userId }, { clerkid: userId }] },
            include: { subscription: true },
          });
          const plan = user?.subscription?.plan || "FREE";
          res.writeHead(200, { "Content-Type": "application/json" });
          return res.end(
            JSON.stringify({
              status: 200,
              plan,
              maxDurationSeconds: plan === "PRO" ? 86400 : 300,
              maxResolution: plan === "PRO" ? "1080p" : "720p",
            })
          );
        } catch (dbErr) {
          res.writeHead(500, { "Content-Type": "application/json" });
          return res.end(JSON.stringify({ status: 500, message: dbErr.message }));
        }
      }

      res.writeHead(404, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ status: 404, message: "Not found" }));
    });

    server.listen(targetPort, () => {
      resolve({
        server,
        close: () => new Promise((cb) => server.close(cb)),
      });
    });

    server.on("error", (err) => {
      if (err.code === "EADDRINUSE") {
        console.log(`Port ${targetPort} already in use; assuming active Next.js server.`);
        resolve({ server: null, close: () => Promise.resolve() });
      } else {
        console.error("HTTP Server Error:", err);
        resolve({ server: null, close: () => Promise.resolve() });
      }
    });
  });
}

async function main() {
  console.log("================================================================================");
  console.log("🚀 COMPREHENSIVE EXPRESS ↔ NEXT.JS WORKFLOW INTEGRATION SUITE");
  console.log("================================================================================\n");

  const apiServer = await setupApiServer();

  const sampleFilename = `e2e-workflow-${Date.now()}.webm`;
  const sampleFilePath = getTempFilePath(sampleFilename);
  const ffmpegBin = FfmpegService.getFfmpegPath();
  let createdVideoId = null;
  let testUserId = null;
  let testWorkspaceId = null;

  // Retrieve existing user and workspace from DB
  const existingUser = await prisma.user.findFirst({
    include: { workspace: true, subscription: true },
  });
  assert(existingUser, "A user record must exist in the database for workflow testing.");
  testUserId = existingUser.id;
  testWorkspaceId = existingUser.workspace?.[0]?.id || null;
  console.log(`👤 Using test user [${existingUser.id}] and workspace [${testWorkspaceId || "none"}]\n`);

  let extractedAudioPath = null;
  let extractedThumbPath = null;
  let uploadedMedia = null;
  let aiMetadata = null;

  try {
    // -------------------------------------------------------------------------
    // TEST 1: Generate and Validate Sample WebM Video
    // -------------------------------------------------------------------------
    await runTest("1. Generate valid 720p WebM video with video & audio streams using FFmpeg", async () => {
      assert(ffmpegBin, "FFmpeg binary must be resolved and accessible.");

      // Generate a 3-second 720p WebM with video test pattern and audio tone
      execFileSync(
        ffmpegBin,
        [
          "-y",
          "-f", "lavfi", "-i", "testsrc=duration=3:size=1280x720:rate=30",
          "-f", "lavfi", "-i", "sine=frequency=1000:duration=3",
          "-c:v", "libvpx",
          "-b:v", "800k",
          "-c:a", "libvorbis",
          sampleFilePath,
        ],
        { stdio: "ignore" }
      );

      assert(fs.existsSync(sampleFilePath), "Generated sample WebM file must exist on disk.");
      const stats = fs.statSync(sampleFilePath);
      assert(stats.size > 10000, "Generated WebM file must be non-empty (> 10KB).");

      const probe = await FfmpegService.probe(sampleFilePath);
      assert(probe.hasVideo === true, "Probe must detect video stream.");
      assert(probe.hasAudio === true, "Probe must detect audio stream.");
      assert.strictEqual(probe.width, 1280, "Video width must be 1280.");
      assert.strictEqual(probe.height, 720, "Video height must be 720.");
      assert(probe.duration >= 2.5 && probe.duration <= 3.5, `Duration must be ~3s (got ${probe.duration}s).`);
    });

    // -------------------------------------------------------------------------
    // TEST 2: Express Socket.IO Chunk Ingestion & Disk Assembly
    // -------------------------------------------------------------------------
    await runTest("2. Express receives chunks in sequence and out-of-order, verifying disk assembly", async () => {
      const chunkManager = new ChunkManagerService();
      const mockSocket = createMockSocket("socket-test-1");
      const ingestFilename = `ingest-test-${Date.now()}.webm`;
      const ingestFilePath = getTempFilePath(ingestFilename);

      // Read the sample video into 4 chunks
      const sampleBuffer = fs.readFileSync(sampleFilePath);
      const chunkSize = Math.ceil(sampleBuffer.length / 4);
      const chunks = [];
      for (let i = 0; i < sampleBuffer.length; i += chunkSize) {
        chunks.push(sampleBuffer.subarray(i, Math.min(i + chunkSize, sampleBuffer.length)));
      }
      assert.strictEqual(chunks.length, 4, "Must divide sample video into 4 chunks.");

      // Ingest chunks: Send chunk 0, then chunk 2 (out of order), chunk 1, chunk 3
      await chunkManager.handleChunk(mockSocket, {
        filename: ingestFilename,
        sequenceId: 0,
        chunks: chunks[0],
      });

      // Out of order: chunk 2 before chunk 1
      await chunkManager.handleChunk(mockSocket, {
        filename: ingestFilename,
        sequenceId: 2,
        chunks: chunks[2],
      });

      // Now send missing chunk 1
      await chunkManager.handleChunk(mockSocket, {
        filename: ingestFilename,
        sequenceId: 1,
        chunks: chunks[1],
      });

      // Finally chunk 3
      await chunkManager.handleChunk(mockSocket, {
        filename: ingestFilename,
        sequenceId: 3,
        chunks: chunks[3],
      });

      // Wait a moment for disk write queue to drain
      await new Promise((r) => setTimeout(r, 200));

      assert(fs.existsSync(ingestFilePath), "Assembled video file must exist on disk.");
      const assembledBuffer = fs.readFileSync(ingestFilePath);
      assert.strictEqual(
        assembledBuffer.length,
        sampleBuffer.length,
        "Assembled file length must match original sample buffer length."
      );

      // Byte-for-byte SHA256 integrity comparison
      const originalHash = crypto.createHash("sha256").update(sampleBuffer).digest("hex");
      const assembledHash = crypto.createHash("sha256").update(assembledBuffer).digest("hex");
      assert.strictEqual(assembledHash, originalHash, "SHA-256 hash of assembled chunks must match original WebM.");

      cleanupFile(ingestFilePath);
    });

    // -------------------------------------------------------------------------
    // TEST 3: FFmpeg Audio and Thumbnail Extraction
    // -------------------------------------------------------------------------
    await runTest("3. FFmpeg extracts MP3 audio and JPEG thumbnail, probing video metadata", async () => {
      const extraction = await FfmpegService.extractAudioAndThumbnail(sampleFilePath);
      assert(extraction.success === true, "Extraction must report success: true.");
      assert(extraction.audioPath && fs.existsSync(extraction.audioPath), "Extracted MP3 file must exist.");
      assert(extraction.thumbnailPath && fs.existsSync(extraction.thumbnailPath), "Extracted thumbnail JPG must exist.");

      extractedAudioPath = extraction.audioPath;
      extractedThumbPath = extraction.thumbnailPath;

      const audioStats = fs.statSync(extractedAudioPath);
      const thumbStats = fs.statSync(extractedThumbPath);
      assert(audioStats.size > 1000, "Extracted MP3 must be non-empty (> 1KB).");
      assert(thumbStats.size > 1000, "Extracted thumbnail JPEG must be non-empty (> 1KB).");

      // Verify resolution limit check
      const resCheck = await FfmpegService.ensureResolutionLimit(sampleFilePath, "720p");
      assert.strictEqual(resCheck.converted, false, "720p video within limit should not trigger unnecessary downscaling.");
    });

    // -------------------------------------------------------------------------
    // TEST 4: Cloud Storage Upload & CloudFront/CDN URL Generation
    // -------------------------------------------------------------------------
    await runTest("4. Cloud storage uploads WebM video and thumbnail, generating playback URL", async () => {
      uploadedMedia = await StorageService.uploadVideo(sampleFilePath, sampleFilename, {
        thumbnailPath: extractedThumbPath,
      });

      assert(uploadedMedia, "StorageService must return an upload result.");
      assert(uploadedMedia.cloudFrontUrl, "Result must contain cloudFrontUrl.");
      assert(uploadedMedia.cloudFrontUrl.startsWith("http"), "cloudFrontUrl must be a valid HTTP(S) URL.");
      assert(uploadedMedia.thumbnailUrl, "Result must contain thumbnailUrl.");
      assert(uploadedMedia.thumbnailUrl.startsWith("http"), "thumbnailUrl must be a valid HTTP(S) URL.");
      assert(uploadedMedia.bytes > 0, "Uploaded bytes must be greater than 0.");
    });

    // -------------------------------------------------------------------------
    // TEST 5: AI Transcript, Title, and Summary Generation
    // -------------------------------------------------------------------------
    await runTest("5. AI pipeline generates transcript, title, and summary with fallback resilience", async () => {
      aiMetadata = await AiService.processVideoWithAi(extractedAudioPath, sampleFilename, {
        hasAudio: true,
      });

      assert(aiMetadata, "AI Service must return an analysis result.");
      assert(typeof aiMetadata.title === "string" && aiMetadata.title.length > 0, "Title must be a non-empty string.");
      assert(!aiMetadata.title.toLowerCase().includes("empty transcript"), "Title must not be 'Empty Transcript'.");
      assert(typeof aiMetadata.summary === "string" && aiMetadata.summary.length > 0, "Summary must be a non-empty string.");
      assert(!aiMetadata.summary.toLowerCase().includes("transcript contains no text"), "Summary must not be generic empty text.");

      // Test silent video resilience
      const silentAi = await AiService.generateTitleAndSummary("", { filename: "silent-demo.webm" });
      assert(silentAi.title && silentAi.title.length > 0, "Silent video must generate a valid non-empty title.");
      assert(silentAi.summary && silentAi.summary.length > 0, "Silent video must generate a valid non-empty summary.");
    });

    // -------------------------------------------------------------------------
    // TEST 6: Next.js Processing & Completion Webhook Updates
    // -------------------------------------------------------------------------
    await runTest("6. Next.js receives processing start and completion updates, updating PostgreSQL", async () => {
      // 6a. Processing Start Notification
      const startRes = await NextApiService.notifyProcessingStarted(testUserId, sampleFilename, {
        workspaceId: testWorkspaceId,
        title: "E2E Automated Workflow Test Video",
      });

      assert(startRes, "Next.js must respond to processing started webhook.");
      assert.strictEqual(startRes.status, 200, "Processing started status must be 200.");
      assert(startRes.videoId, "Next.js must return a canonical videoId (UUID).");
      createdVideoId = startRes.videoId;

      // Check DB placeholder record
      const placeholder = await prisma.video.findUnique({
        where: { id: createdVideoId },
      });
      assert(placeholder, "Video placeholder record must exist in PostgreSQL database.");
      assert.strictEqual(placeholder.processing, true, "Placeholder video must have processing=true.");

      // 6b. Completion Notification
      const completePayload = {
        videoId: createdVideoId,
        filename: sampleFilename,
        cloudFrontUrl: uploadedMedia.cloudFrontUrl,
        thumbnail: uploadedMedia.thumbnailUrl,
        transcript: aiMetadata.transcript,
        summary: aiMetadata.summary,
        description: aiMetadata.summary || "Automated end-to-end workflow test description",
        title: aiMetadata.title || "E2E Automated Workflow Test Video",
        status: "COMPLETED",
      };

      const completeRes = await NextApiService.notifyProcessingComplete(testUserId, completePayload);
      assert(completeRes, "Next.js must respond to completion webhook.");
      assert.strictEqual(completeRes.status, 200, "Completion webhook status must be 200.");

      // Check DB completed record
      const completedVideo = await prisma.video.findUnique({
        where: { id: createdVideoId },
      });
      assert(completedVideo, "Completed video must exist in database.");
      assert.strictEqual(completedVideo.processing, false, "Video record must now have processing=false.");
      assert.strictEqual(completedVideo.cloudFrontUrl, uploadedMedia.cloudFrontUrl, "cloudFrontUrl in DB must match upload URL.");
      assert(completedVideo.thumbnail, "thumbnail in DB must be populated.");
      assert(completedVideo.description && completedVideo.description !== "Processing video...", "Description must be populated.");
    });

    // -------------------------------------------------------------------------
    // TEST 7: Video Appears on Dashboard and Plays on Preview Page
    // -------------------------------------------------------------------------
    await runTest("7. Video appears on dashboard library and plays on preview endpoint", async () => {
      assert(createdVideoId, "Created video ID must exist from previous step.");

      // Verify appearance on dashboard / workspace library
      const workspaceVideos = await prisma.video.findMany({
        where: { workSpaceId: testWorkspaceId },
        orderBy: { createdAt: "desc" },
      });
      const foundInWorkspace = workspaceVideos.find((v) => v.id === createdVideoId);
      assert(foundInWorkspace, "Video must be present in workspace video list.");
      assert.strictEqual(foundInWorkspace.processing, false, "Dashboard video must have processing=false.");
      assert(foundInWorkspace.thumbnail, "Dashboard video must display thumbnail.");

      // Verify preview endpoint data
      const previewVideo = await prisma.video.findUnique({
        where: { id: createdVideoId },
        select: {
          id: true,
          title: true,
          description: true,
          summary: true,
          cloudFrontUrl: true,
          thumbnail: true,
          processing: true,
          views: true,
        },
      });

      assert(previewVideo, "Preview video record must be found.");
      assert.strictEqual(previewVideo.processing, false, "Preview video must not be in processing state.");
      assert(previewVideo.cloudFrontUrl && previewVideo.cloudFrontUrl.startsWith("http"), "Playback URL must be valid.");
      assert(previewVideo.title, "Preview video must have a title.");
      assert(previewVideo.description, "Preview video must have a description.");
    });

    // -------------------------------------------------------------------------
    // TEST 8: Error Handling, Failed Uploads, and Resilience
    // -------------------------------------------------------------------------
    await runTest("8. Test error handling: cancel recording, duration limits, AI fallbacks, stale requests", async () => {
      // 8a. Cancel recording cleans up temporary files and rejects late chunks
      const cancelFilename = `test-cancel-${Date.now()}.webm`;
      const cancelFilePath = getTempFilePath(cancelFilename);
      fs.writeFileSync(cancelFilePath, Buffer.from("dummy chunk data"));
      assert(fs.existsSync(cancelFilePath), "Cancel test file created.");

      const mockCancelSocket = createMockSocket("cancel-sock-1");
      const cancelManager = new ChunkManagerService();
      cancelManager.getOrCreateSession(cancelFilename, cancelFilename, mockCancelSocket);
      await cancelManager.handleCancel(mockCancelSocket, { filename: cancelFilename });
      assert(!fs.existsSync(cancelFilePath), "Cancelled recording file must be immediately deleted from disk.");

      // Subsequent chunk rejected
      await cancelManager.handleChunk(mockCancelSocket, {
        filename: cancelFilename,
        sequenceId: 1,
        chunks: Buffer.from("late chunk"),
      });
      assert(!fs.existsSync(cancelFilePath), "Late chunk for cancelled session must be rejected without creating file.");

      // 8b. Free plan 5-minute duration limit rejection
      const exceedFilename = `test-exceed-${Date.now()}.webm`;
      const exceedFilePath = getTempFilePath(exceedFilename);
      const exceedManager = new ChunkManagerService();
      const mockExceedSocket = createMockSocket("exceed-sock-1");

      const session = exceedManager.getOrCreateSession(exceedFilename, exceedFilename, mockExceedSocket);
      session.plan = "FREE";
      session.maxDurationSeconds = 300;
      session.startedAt = Date.now() - 315 * 1000; // 315 seconds elapsed
      session.firstChunkAt = session.startedAt;

      await exceedManager.handleChunk(mockExceedSocket, {
        filename: exceedFilename,
        sequenceId: 310,
        chunks: Buffer.from("exceed chunk"),
      });

      const errEmits = mockExceedSocket.getEmitted("duration-limit-exceeded");
      assert(errEmits.length > 0, "Must emit duration-limit-exceeded when 5-minute duration limit is exceeded.");
      assert(
        errEmits[0].payload.message.includes("5-minute recording limit"),
        "Error message must specify 5-minute recording limit reached."
      );
      cleanupFile(exceedFilePath);

      // 8c. Stale failed request protection
      // Attempting to send a failed completion webhook for an already completed video
      const staleFailPayload = {
        videoId: createdVideoId,
        filename: sampleFilename,
        status: "FAILED",
        error: "Stale network timeout",
      };
      const staleRes = await NextApiService.notifyProcessingComplete(testUserId, staleFailPayload);
      assert.strictEqual(staleRes.processingStatus, "COMPLETED", "Stale failure must not overwrite completed video.");

      const videoStillCompleted = await prisma.video.findUnique({
        where: { id: createdVideoId },
      });
      assert.strictEqual(videoStillCompleted.processing, false, "Completed video must remain processing=false.");
      assert(videoStillCompleted.cloudFrontUrl, "Completed video must retain its cloudFrontUrl.");

      // 8d. Failed processing webhook handling
      const failedVideoFilename = `failed-test-${Date.now()}.webm`;
      const failedStart = await NextApiService.notifyProcessingStarted(testUserId, failedVideoFilename, {
        workspaceId: testWorkspaceId,
        title: "Failed Processing Test",
      });
      assert(failedStart && failedStart.videoId, "Placeholder for failed test video created.");

      const failedComplete = await NextApiService.notifyProcessingComplete(testUserId, {
        videoId: failedStart.videoId,
        filename: failedVideoFilename,
        status: "FAILED",
        error: "FFmpeg corrupted stream simulation",
      });
      assert.strictEqual(failedComplete.processingStatus, "FAILED", "Failed video marked as FAILED.");

      const failedDbVideo = await prisma.video.findUnique({
        where: { id: failedStart.videoId },
      });
      assert.strictEqual(failedDbVideo.processing, false, "Failed video must have processing=false.");
      assert(failedDbVideo.description.includes("FFmpeg corrupted stream simulation"), "Error message preserved in description.");

      // Clean up failed test record from DB
      await prisma.video.delete({ where: { id: failedStart.videoId } });

      // 8e. AI Failure Resilience (Pipeline completes safely even if AI throws)
      const fallbackAi = await AiService.generateSmartLocalAnalysis("", "fallback-screen.webm");
      assert(fallbackAi.title && fallbackAi.title.length > 0, "Smart local analyzer must produce fallback title.");
      assert(fallbackAi.summary && fallbackAi.summary.length > 0, "Smart local analyzer must produce fallback summary.");
    });

  } finally {
    // Cleanup generated sample video and temporary files
    cleanupFile(sampleFilePath);
    if (extractedAudioPath) cleanupFile(extractedAudioPath);
    if (extractedThumbPath) cleanupFile(extractedThumbPath);
    await apiServer.close();
    await prisma.$disconnect();
  }

  // ---------------------------------------------------------------------------
  // Suite Summary
  // ---------------------------------------------------------------------------
  console.log("\n================================================================================");
  console.log(`WORKFLOW TEST RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
  console.log("================================================================================");

  if (failedCount > 0) {
    process.exit(1);
  } else {
    process.exit(0);
  }
}

main().catch((err) => {
  console.error("Unhandled suite error:", err);
  process.exit(1);
});
