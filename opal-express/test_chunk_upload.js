/**
 * Opal Express - Task 4 Real-Time Video Chunk Upload Reliability Test Suite
 * Tests sequenceId ordering, duplicate detection, gap detection, retransmission,
 * cancellation, disk-spooling safety, and concurrency.
 */

const fs = require("fs");
const path = require("path");
const { ChunkManagerService } = require("./src/services/chunk-manager.service");
const { getTempFilePath, cleanupFile } = require("./src/utils/file-utils");

function createMockSocket(id = "mock-socket-1") {
  const events = [];
  return {
    id,
    emit(event, data) {
      events.push({ event, data, timestamp: Date.now() });
    },
    getEvents(eventName) {
      return events.filter((e) => e.event === eventName);
    },
    getLastEvent(eventName) {
      const filtered = this.getEvents(eventName);
      return filtered[filtered.length - 1];
    },
    clearEvents() {
      events.length = 0;
    },
    events,
  };
}

async function runChunkUploadTestSuite() {
  console.log("=================================================");
  console.log("📦 RUNNING OPAL TASK 4 CHUNK UPLOAD TEST SUITE");
  console.log("=================================================\n");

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

  // 1. Normal Sequential Chunk Upload
  await test("1. Normal sequential chunk upload (0, 1, 2)", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-1");
    const recId = `test-rec-seq-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    const chunk0 = Buffer.from("CHUNK_00_HEADER_DATA_");
    const chunk1 = Buffer.from("CHUNK_01_BODY_DATA___");
    const chunk2 = Buffer.from("CHUNK_02_FOOTER_DATA_");

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: chunk0 });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: chunk1 });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 2, chunks: chunk2 });

    const acks = socket.getEvents("chunk-ack");
    if (acks.length !== 3) throw new Error(`Expected 3 acks, got ${acks.length}`);
    if (acks.some((a) => a.data.status !== "saved")) throw new Error("Expected all chunks to have status 'saved'");

    // Verify file on disk
    if (!fs.existsSync(targetFile)) throw new Error("Spooled file not found on disk");
    const content = fs.readFileSync(targetFile).toString();
    const expected = "CHUNK_00_HEADER_DATA_CHUNK_01_BODY_DATA___CHUNK_02_FOOTER_DATA_";
    if (content !== expected) throw new Error(`Content mismatch on disk. Got: ${content}`);

    await cleanupFile(targetFile);
    chunkMgr.cleanupSession(recId);
  });

  // 2. Chunks Arriving Out-of-Order
  await test("2. Chunks arriving out of order (0, 2, 1 -> written in 0, 1, 2)", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-2");
    const recId = `test-rec-ooo-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    const chunk0 = Buffer.from("AAA_");
    const chunk1 = Buffer.from("BBB_");
    const chunk2 = Buffer.from("CCC_");

    // Send 0, then 2 (out of order), then 1
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: chunk0 });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 2, chunks: chunk2 });

    // Chunk 2 should be buffered waiting for 1
    const ack2 = socket.getLastEvent("chunk-ack");
    if (ack2.data.status !== "buffered" || ack2.data.sequenceId !== 2) {
      throw new Error(`Expected chunk 2 to be buffered, got ${JSON.stringify(ack2.data)}`);
    }

    // Now send 1 -> should flush 1, then automatically flush 2
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: chunk1 });

    const acks = socket.getEvents("chunk-ack");
    const savedSeqIds = acks.filter((a) => a.data.status === "saved").map((a) => a.data.sequenceId);
    if (!savedSeqIds.includes(1) || !savedSeqIds.includes(2)) {
      throw new Error(`Expected chunks 1 and 2 to be saved, got: ${JSON.stringify(savedSeqIds)}`);
    }

    const content = fs.readFileSync(targetFile).toString();
    if (content !== "AAA_BBB_CCC_") {
      throw new Error(`Disk order corrupted! Expected 'AAA_BBB_CCC_', got '${content}'`);
    }

    await cleanupFile(targetFile);
    chunkMgr.cleanupSession(recId);
  });

  // 3. Duplicate Chunk Received Twice
  await test("3. Duplicate chunk received twice (written once, acked as duplicate)", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-3");
    const recId = `test-rec-dup-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    const chunk0 = Buffer.from("CHUNK0_");
    const chunk1 = Buffer.from("CHUNK1_");

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: chunk0 });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: chunk1 });
    // Send duplicate chunk 1 again
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: chunk1 });

    const acks = socket.getEvents("chunk-ack");
    const dupAck = acks.find((a) => a.data.status === "duplicate");
    if (!dupAck || dupAck.data.sequenceId !== 1) {
      throw new Error("Missing duplicate acknowledgement for chunk #1");
    }

    // Verify chunk 1 was not written twice
    const content = fs.readFileSync(targetFile).toString();
    if (content !== "CHUNK0_CHUNK1_") {
      throw new Error(`File contains duplicated chunks: ${content}`);
    }

    await cleanupFile(targetFile);
    chunkMgr.cleanupSession(recId);
  });

  // 4. Missing Chunk Followed by Successful Retransmission
  await test("4. Missing chunk triggers retransmission request and flushes correctly", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-4");
    const recId = `test-rec-gap-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    const chunk0 = Buffer.from("PART0_");
    const chunk1 = Buffer.from("PART1_");
    const chunk2 = Buffer.from("PART2_");

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: chunk0 });
    // Chunk 1 is skipped over the network!
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 2, chunks: chunk2 });

    // Wait for debounced missing chunk request
    await new Promise((resolve) => setTimeout(resolve, 250));

    const missingReq = socket.getLastEvent("request-missing-chunks");
    if (!missingReq || !missingReq.data.missingSequenceIds.includes(1)) {
      throw new Error("Server failed to emit request-missing-chunks for missing chunk #1");
    }

    // Client retransmits chunk 1
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: chunk1 });

    const content = fs.readFileSync(targetFile).toString();
    if (content !== "PART0_PART1_PART2_") {
      throw new Error(`Content mismatch after retransmission: ${content}`);
    }

    await cleanupFile(targetFile);
    chunkMgr.cleanupSession(recId);
  });

  // 5. Missing Chunk That is Never Recovered
  await test("5. Missing chunk never recovered rejects process-video as incomplete", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-5");
    const recId = `test-rec-missing-fatal-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: Buffer.from("CH0_") });
    // Chunks 1 and 2 were lost, client calls process-video claiming totalChunks: 3

    let processError = null;
    // Attach .catch handler immediately to prevent unhandled rejection during cancellation
    const processPromise = chunkMgr.handleProcess(socket, {
      recordingId: recId,
      filename,
      userId: "test-user",
      totalChunks: 3,
    }).catch((err) => {
      processError = err;
    });

    const incompleteEvt = socket.getLastEvent("upload-incomplete");
    if (!incompleteEvt || !incompleteEvt.data.missingSequenceIds.includes(1)) {
      throw new Error("Missing upload-incomplete event when chunks are absent");
    }

    // Cancel cleanly
    await chunkMgr.handleCancel(socket, { recordingId: recId, filename });
    await processPromise;

    if (!processError) {
      throw new Error("Expected incomplete upload to fail or reject");
    }

    await cleanupFile(targetFile);
  });

  // 6. Invalid or Malformed Sequence ID
  await test("6. Invalid sequence IDs are rejected safely", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-6");
    const recId = `test-rec-invalid-${Date.now()}`;
    const filename = `${recId}.webm`;

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: -1, chunks: Buffer.from("A") });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: "invalid", chunks: Buffer.from("B") });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: null, chunks: Buffer.from("C") });

    const rejected = socket.getEvents("chunk-rejected");
    if (rejected.length !== 3) {
      throw new Error(`Expected 3 rejected chunks, got ${rejected.length}`);
    }

    chunkMgr.cleanupSession(recId);
  });

  // 7. Two Recording Sessions Uploading Simultaneously (Concurrency)
  await test("7. Two concurrent recording sessions write to separate files without cross-talk", async () => {
    const chunkMgr = new ChunkManagerService();
    const socketA = createMockSocket("sock-A");
    const socketB = createMockSocket("sock-B");

    const recA = `session-A-${Date.now()}`;
    const recB = `session-B-${Date.now()}`;
    const fileA = getTempFilePath(`${recA}.webm`);
    const fileB = getTempFilePath(`${recB}.webm`);

    // Interleave chunks from both sessions
    await Promise.all([
      chunkMgr.handleChunk(socketA, { recordingId: recA, filename: `${recA}.webm`, sequenceId: 0, chunks: Buffer.from("A0_") }),
      chunkMgr.handleChunk(socketB, { recordingId: recB, filename: `${recB}.webm`, sequenceId: 0, chunks: Buffer.from("B0_") }),
    ]);
    await Promise.all([
      chunkMgr.handleChunk(socketB, { recordingId: recB, filename: `${recB}.webm`, sequenceId: 1, chunks: Buffer.from("B1_") }),
      chunkMgr.handleChunk(socketA, { recordingId: recA, filename: `${recA}.webm`, sequenceId: 1, chunks: Buffer.from("A1_") }),
    ]);

    const contentA = fs.readFileSync(fileA).toString();
    const contentB = fs.readFileSync(fileB).toString();

    if (contentA !== "A0_A1_") throw new Error(`Session A content corrupted: ${contentA}`);
    if (contentB !== "B0_B1_") throw new Error(`Session B content corrupted: ${contentB}`);

    await cleanupFile(fileA);
    await cleanupFile(fileB);
    chunkMgr.cleanupSession(recA);
    chunkMgr.cleanupSession(recB);
  });

  // 8. Disk Write Queue Resilience
  await test("8. Rapid asynchronous writes maintain strict order without corruption", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-8");
    const recId = `test-rec-rapid-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    const promises = [];
    const expectedParts = [];
    for (let i = 0; i < 20; i++) {
      const part = `CHUNK_${String(i).padStart(2, "0")}_`;
      expectedParts.push(part);
      promises.push(chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: i, chunks: Buffer.from(part) }));
    }

    await Promise.all(promises);

    const content = fs.readFileSync(targetFile).toString();
    const expected = expectedParts.join("");
    if (content !== expected) {
      throw new Error(`Order corrupted during rapid concurrent writes`);
    }

    await cleanupFile(targetFile);
    chunkMgr.cleanupSession(recId);
  });

  // 9. Recording Completion with All Chunks Received
  await test("9. Complete upload triggers video processing", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-9");
    const recId = `test-rec-complete-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    // Write a dummy webm file
    fs.writeFileSync(targetFile, "dummy video data");

    const session = chunkMgr.getOrCreateSession(recId, filename, socket);
    session.nextExpectedSeq = 3; // simulated 3 chunks written
    session.receivedSeqIds.add(0).add(1).add(2);

    let calledVideoService = false;
    const origProcess = require("./src/services/video.service").processVideo;
    require("./src/services/video.service").processVideo = async () => {
      calledVideoService = true;
      return { success: true, cloudFrontUrl: "http://example.com/test.webm", metadata: {} };
    };

    try {
      await chunkMgr.handleProcess(socket, {
        recordingId: recId,
        filename,
        userId: "test-user",
        totalChunks: 3,
        skipAi: true,
      });

      if (!calledVideoService) throw new Error("VideoService.processVideo was not invoked");
      const completeEvt = socket.getLastEvent("processing-complete");
      if (!completeEvt) throw new Error("Missing processing-complete socket event");
    } finally {
      require("./src/services/video.service").processVideo = origProcess;
      await cleanupFile(targetFile);
    }
  });

  // 10. Recording Cancellation During Active Upload
  await test("10. Recording cancellation cleans up spool and rejects further chunks", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-10");
    const recId = `test-rec-cancel-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: Buffer.from("HELLO_") });
    if (!fs.existsSync(targetFile)) throw new Error("File should exist before cancel");

    // Cancel
    await chunkMgr.handleCancel(socket, { recordingId: recId, filename });

    // File should be deleted
    if (fs.existsSync(targetFile)) throw new Error("Cancelled recording file was not deleted from disk");

    const cancelEvt = socket.getLastEvent("recording-cancelled");
    if (!cancelEvt) throw new Error("Missing recording-cancelled event");
  });

  // 11. Late Chunk Arriving After Cancellation
  await test("11. Late chunk arriving after cancellation is rejected and does not recreate file", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-11");
    const recId = `test-rec-late-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    const session = chunkMgr.getOrCreateSession(recId, filename, socket);
    await chunkMgr.handleCancel(socket, { recordingId: recId, filename });

    // Late chunk arrives
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: Buffer.from("LATE_CHUNK") });

    if (fs.existsSync(targetFile)) {
      throw new Error("Late chunk recreated deleted file after session was cancelled!");
    }
  });

  // 12. Repeated Cancellation / Idempotency
  await test("12. Repeated cancellation calls are safe and idempotent", async () => {
    const chunkMgr = new ChunkManagerService();
    const socket = createMockSocket("sock-12");
    const recId = `test-rec-idem-${Date.now()}`;
    const filename = `${recId}.webm`;

    await chunkMgr.handleCancel(socket, { recordingId: recId, filename });
    await chunkMgr.handleCancel(socket, { recordingId: recId, filename });
    // Should complete cleanly without throwing
  });

  // 13. Client Disconnect Grace Period Handling
  await test("13. Client disconnection sets grace period without immediately deleting file", async () => {
    const chunkMgr = new ChunkManagerService({ SESSION_TIMEOUT_MS: 300 });
    const socket = createMockSocket("sock-13");
    const recId = `test-rec-disc-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: Buffer.from("DATA_") });
    if (!fs.existsSync(targetFile)) throw new Error("File not created");

    // Disconnect socket
    chunkMgr.handleDisconnect(socket);

    // File should still exist immediately after disconnect (grace period)
    if (!fs.existsSync(targetFile)) throw new Error("File was deleted prematurely on disconnect");

    // Wait for session timeout to expire
    await new Promise((resolve) => setTimeout(resolve, 350));

    // Now file should be cleaned up
    if (fs.existsSync(targetFile)) {
      await cleanupFile(targetFile);
      throw new Error("Abandoned session file was not cleaned up after grace period");
    }
  });

  // 14. Bounded Memory Usage Under Gap / Out-of-Order Chunks
  await test("14. Out-of-order buffer respects MAX_PENDING_CHUNKS limit", async () => {
    const chunkMgr = new ChunkManagerService({ MAX_PENDING_CHUNKS: 3 });
    const socket = createMockSocket("sock-14");
    const recId = `test-rec-overflow-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    // Missing chunk 0, send 1, 2, 3 (hits max 3)
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: Buffer.from("1") });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 2, chunks: Buffer.from("2") });
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 3, chunks: Buffer.from("3") });

    // Send 4 (exceeds max 3 pending)
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 4, chunks: Buffer.from("4") });

    const uploadErr = socket.getLastEvent("upload-error");
    if (!uploadErr || !uploadErr.data.message.includes("Pending buffer overflow")) {
      throw new Error("Expected buffer overflow error when MAX_PENDING_CHUNKS exceeded");
    }

    await cleanupFile(targetFile);
    chunkMgr.cleanupSession(recId);
  });

  // 15. Maximum Recording Size Enforcement
  await test("15. Enforces MAX_RECORDING_SIZE_BYTES limit safely", async () => {
    const chunkMgr = new ChunkManagerService({ MAX_RECORDING_SIZE_BYTES: 100 });
    const socket = createMockSocket("sock-15");
    const recId = `test-rec-maxsize-${Date.now()}`;
    const filename = `${recId}.webm`;
    const targetFile = getTempFilePath(filename);

    const chunkSmall = Buffer.alloc(60, "a");
    const chunkLarge = Buffer.alloc(60, "b");

    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 0, chunks: chunkSmall });
    // Total is 60. Next chunk is 60 -> total 120 > limit 100
    await chunkMgr.handleChunk(socket, { recordingId: recId, filename, sequenceId: 1, chunks: chunkLarge });

    const uploadErr = socket.getLastEvent("upload-error");
    if (!uploadErr || !uploadErr.data.message.includes("maximum permitted size")) {
      throw new Error("Expected size limit exceeded error");
    }

    await cleanupFile(targetFile);
    chunkMgr.cleanupSession(recId);
  });

  console.log("\n=================================================");
  console.log(`🏁 TASK 4 CHUNK UPLOAD RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log("=================================================\n");

  if (failed > 0) process.exit(1);
}

module.exports = runChunkUploadTestSuite;

if (require.main === module) {
  runChunkUploadTestSuite().catch((err) => {
    console.error("Chunk upload test suite failed:", err);
    process.exit(1);
  });
}
