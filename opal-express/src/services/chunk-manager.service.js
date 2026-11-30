const fs = require("fs");
const path = require("path");
const VideoService = require("./video.service");
const NextApiService = require("./next-api.service");
const { getTempFilePath, cleanupFile } = require("../utils/file-utils");
const log = require("../utils/logger");

const DEFAULT_CONFIG = {
  MAX_PENDING_CHUNKS: 50, // Max out-of-order chunks held in memory per session
  CHUNK_TIMEOUT_MS: 5000, // Timeout before re-requesting missing chunks
  SESSION_TIMEOUT_MS: 60000, // Timeout before cleaning up abandoned sessions
  MAX_RECORDING_SIZE_BYTES: 500 * 1024 * 1024, // 500MB maximum file size
};

class ChunkManagerService {
  constructor(config = {}) {
    this.config = { ...DEFAULT_CONFIG, ...config };
    this.sessions = new Map(); // sessionId / filename -> SessionState
    this.socketSessions = new Map(); // socketId -> Set<sessionId>
    this.cancelledSessionIds = new Set(); // Track recently cancelled sessions to reject late chunks
    this.io = null; // Socket.IO server reference for broadcasting progress
  }

  /**
   * Set Socket.IO server instance for progress broadcasts
   */
  setIo(ioInstance) {
    this.io = ioInstance;
  }

  /**
   * Retrieves or initializes a recording session
   */
  getOrCreateSession(sessionId, filename, socket = null) {
    const key = sessionId || filename;
    if (!key) return null;

    if (this.cancelledSessionIds.has(key) || (filename && this.cancelledSessionIds.has(filename))) {
      return {
        isCancelled: true,
        sessionId: key,
        filename: filename || key,
        filePath: getTempFilePath(filename || key),
      };
    }

    let session = this.sessions.get(key);
    if (!session) {
      const targetFilename = filename || key;
      const filePath = getTempFilePath(targetFilename);

      session = {
        sessionId: key,
        filename: targetFilename,
        filePath,
        userId: "anonymous",
        nextExpectedSeq: 0,
        receivedSeqIds: new Set(),
        pendingChunks: new Map(), // sequenceId -> Buffer
        isWriting: false,
        writeQueue: [],
        totalBytesWritten: 0,
        isCancelled: false,
        isCompleted: false,
        totalExpectedChunks: null,
        finalSequenceId: null,
        completionDeferred: null,
        missingRequestTimer: null,
        abandonTimer: null,
        socket: socket || null,
        createdAt: Date.now(),
        startedAt: Date.now(),
        firstChunkAt: null,
        plan: "FREE",
        maxDurationSeconds: 300,
        planResolved: false,
        lastActivityAt: Date.now(),
      };

      this.sessions.set(key, session);
      // Map filename alias as well if different
      if (filename && filename !== key) {
        this.sessions.set(filename, session);
      }
    } else if (socket) {
      session.socket = socket;
      if (session.abandonTimer) {
        clearTimeout(session.abandonTimer);
        session.abandonTimer = null;
      }
    }

    if (socket) {
      let set = this.socketSessions.get(socket.id);
      if (!set) {
        set = new Set();
        this.socketSessions.set(socket.id, set);
      }
      set.add(key);
    }

    session.lastActivityAt = Date.now();
    return session;
  }

  /**
   * Safely queues a disk append to ensure chunks are written strictly one at a time in order
   */
  async _writeChunkToDisk(session, buffer) {
    return new Promise((resolve, reject) => {
      session.writeQueue.push({ buffer, resolve, reject });
      this._drainWriteQueue(session);
    });
  }

  async _drainWriteQueue(session) {
    if (session.isWriting || session.writeQueue.length === 0) return;
    if (session.isCancelled) {
      // Drain remaining with rejection
      while (session.writeQueue.length > 0) {
        const item = session.writeQueue.shift();
        item.reject(new Error("Recording session was cancelled"));
      }
      return;
    }

    session.isWriting = true;
    const { buffer, resolve, reject } = session.writeQueue.shift();

    fs.appendFile(session.filePath, buffer, (err) => {
      session.isWriting = false;
      if (err) {
        log.error(`🔴 Disk append error for ${session.filename}:`, err.message);
        reject(err);
      } else {
        session.totalBytesWritten += buffer.length;
        resolve(buffer.length);
      }
      // Continue draining next item in queue
      this._drainWriteQueue(session);
    });
  }

  /**
   * Process a chunk for a given recording session
   */
  async handleChunk(socket, data) {
    if (!data) {
      log.warn("handleChunk received empty data from socket:", socket?.id);
      return;
    }

    const { filename, recordingId, chunks, sequenceId } = data;
    const id = recordingId || filename;

    if (!id) {
      socket?.emit("upload-error", { message: "Missing required 'recordingId' or 'filename' in chunk" });
      return;
    }

    // Validate sequenceId
    if (sequenceId === undefined || sequenceId === null || typeof sequenceId !== "number" || !Number.isInteger(sequenceId) || sequenceId < 0) {
      log.warn(`Invalid sequenceId [${sequenceId}] received for ${id}`);
      socket?.emit("chunk-rejected", {
        recordingId: id,
        sequenceId,
        reason: "Invalid sequenceId: must be a non-negative integer starting from 0",
      });
      return;
    }

    const session = this.getOrCreateSession(id, filename, socket);
    if (!session) return;

    if (session.isCancelled) {
      log.warn(`Late chunk #${sequenceId} ignored for cancelled recording: ${id}`);
      socket?.emit("chunk-rejected", {
        recordingId: id,
        sequenceId,
        reason: "Recording session was cancelled",
      });
      return;
    }

    if (session.isCompleted) {
      log.warn(`Late chunk #${sequenceId} received after recording completion: ${id}`);
      socket?.emit("chunk-rejected", {
        recordingId: id,
        sequenceId,
        reason: "Recording has already been completed and processed",
      });
      return;
    }

    // Associate userId if provided in chunk
    if (data.userId && (session.userId === "anonymous" || !session.userId)) {
      session.userId = data.userId;
    }

    // Resolve plan asynchronously if not yet resolved
    if (session.userId && session.userId !== "anonymous" && !session.planResolved) {
      session.planResolved = true;
      NextApiService.getUserPlan(session.userId)
        .then((planData) => {
          if (planData && planData.plan === "PRO") {
            session.plan = "PRO";
            session.maxDurationSeconds = Infinity;
            log.info(`[Plan Enforcement] Session ${id} identified as PRO plan.`);
          } else {
            session.plan = "FREE";
            session.maxDurationSeconds = 300;
            log.info(`[Plan Enforcement] Session ${id} identified as FREE plan.`);
          }
        })
        .catch(() => {
          session.plan = "FREE";
        });
    }

    if (!session.firstChunkAt) {
      session.firstChunkAt = Date.now();
    }

    // Free plan real-time duration enforcement
    if (session.plan === "FREE") {
      const elapsedSeconds = (Date.now() - (session.firstChunkAt || session.createdAt)) / 1000;
      if (elapsedSeconds > 305 || sequenceId > 305) {
        log.warn(
          `[Duration Limit Exceeded] Free recording ${id} exceeded 300s (elapsed: ${elapsedSeconds.toFixed(1)}s, seq: #${sequenceId})`
        );

        socket?.emit("duration-limit-exceeded", {
          recordingId: id,
          sequenceId,
          maxDurationSeconds: 300,
          message: "You've reached the 5-minute recording limit on the Free plan. Upgrade to Pro for unlimited recording.",
        });

        socket?.emit("chunk-rejected", {
          recordingId: id,
          sequenceId,
          reason: "You've reached the 5-minute recording limit on the Free plan. Upgrade to Pro for unlimited recording.",
        });

        return;
      }
    }

    // Handle raw ArrayBuffer, Buffer, or Blob
    let buffer;
    try {
      if (Buffer.isBuffer(chunks)) {
        buffer = chunks;
      } else if (chunks instanceof ArrayBuffer) {
        buffer = Buffer.from(chunks);
      } else if (chunks && typeof chunks.arrayBuffer === "function") {
        buffer = Buffer.from(await chunks.arrayBuffer());
      } else {
        buffer = Buffer.from(chunks);
      }
    } catch (bufErr) {
      log.error(`Failed to parse chunk buffer for ${id} seq #${sequenceId}:`, bufErr.message);
      socket?.emit("upload-error", { recordingId: id, sequenceId, message: "Invalid binary chunk format" });
      return;
    }

    if (!buffer || buffer.length === 0) {
      log.warn(`Empty buffer (0 bytes) received for ${id} seq #${sequenceId}`);
      return;
    }

    // Check maximum recording file size
    if (session.totalBytesWritten + buffer.length > this.config.MAX_RECORDING_SIZE_BYTES) {
      const sizeErr = `Recording exceeded maximum permitted size of ${this.config.MAX_RECORDING_SIZE_BYTES} bytes`;
      log.error(sizeErr);
      socket?.emit("upload-error", { recordingId: id, sequenceId, message: sizeErr });
      await this.handleCancel(socket, { recordingId: id, filename });
      return;
    }

    // 1. DUPLICATE CHUNK DETECTION
    if (sequenceId < session.nextExpectedSeq || session.receivedSeqIds.has(sequenceId)) {
      log.debug(`🔁 Duplicate chunk received: ${id} seq #${sequenceId} (already processed)`);
      socket?.emit("chunk-ack", {
        recordingId: id,
        sequenceId,
        status: "duplicate",
        message: "Duplicate chunk already written to disk",
        nextExpectedSeq: session.nextExpectedSeq,
      });
      return;
    }

    // 2. IN-ORDER EXPECTED CHUNK
    if (sequenceId === session.nextExpectedSeq) {
      try {
        await this._writeChunkToDisk(session, buffer);
        session.receivedSeqIds.add(sequenceId);
        session.nextExpectedSeq++;

        socket?.emit("chunk-ack", {
          recordingId: id,
          sequenceId,
          status: "saved",
          bytes: buffer.length,
          totalBytes: session.totalBytesWritten,
          nextExpectedSeq: session.nextExpectedSeq,
        });

        // Also emit legacy event for backward compatibility
        socket?.emit("chunk-saved", { filename: session.filename, size: buffer.length });

        // 3. FLUSH ANY SUBSEQUENT CONSECUTIVE PENDING CHUNKS
        while (session.pendingChunks.has(session.nextExpectedSeq)) {
          const nextSeq = session.nextExpectedSeq;
          const nextBuf = session.pendingChunks.get(nextSeq);
          session.pendingChunks.delete(nextSeq);

          await this._writeChunkToDisk(session, nextBuf);
          session.receivedSeqIds.add(nextSeq);
          session.nextExpectedSeq++;

          socket?.emit("chunk-ack", {
            recordingId: id,
            sequenceId: nextSeq,
            status: "saved",
            bytes: nextBuf.length,
            totalBytes: session.totalBytesWritten,
            nextExpectedSeq: session.nextExpectedSeq,
          });
          socket?.emit("chunk-saved", { filename: session.filename, size: nextBuf.length });
        }

        // If a completion request is waiting for all chunks, check if complete
        this._checkCompletionDeferred(session);

      } catch (writeErr) {
        log.error(`Failed writing chunk #${sequenceId} for ${id}:`, writeErr.message);
        socket?.emit("upload-error", { recordingId: id, sequenceId, message: writeErr.message });
      }
      return;
    }

    // 4. OUT-OF-ORDER CHUNK (GAP DETECTED)
    if (sequenceId > session.nextExpectedSeq) {
      if (session.pendingChunks.size >= this.config.MAX_PENDING_CHUNKS) {
        log.error(`Pending out-of-order buffer limit exceeded (${this.config.MAX_PENDING_CHUNKS}) for ${id}`);
        socket?.emit("upload-error", {
          recordingId: id,
          sequenceId,
          message: "Pending buffer overflow: too many out-of-order chunks",
        });
        return;
      }

      log.warn(
        `⚠️ Out-of-order chunk received for ${id}: got #${sequenceId}, expected #${session.nextExpectedSeq}. Holding in pending buffer.`
      );
      session.pendingChunks.set(sequenceId, buffer);

      socket?.emit("chunk-ack", {
        recordingId: id,
        sequenceId,
        status: "buffered",
        message: "Out-of-order chunk buffered waiting for earlier sequence",
        nextExpectedSeq: session.nextExpectedSeq,
      });

      // Compute missing sequence IDs
      const missingIds = [];
      for (let i = session.nextExpectedSeq; i < sequenceId; i++) {
        if (!session.pendingChunks.has(i)) {
          missingIds.push(i);
        }
      }

      if (missingIds.length > 0) {
        this._scheduleMissingChunkRequest(session, socket, missingIds);
      }
    }
  }

  /**
   * Notifies client of missing sequence IDs that need retransmission
   */
  _scheduleMissingChunkRequest(session, socket, missingIds) {
    if (session.missingRequestTimer) clearTimeout(session.missingRequestTimer);

    // Debounce missing chunk requests to avoid spamming the client
    session.missingRequestTimer = setTimeout(() => {
      if (session.isCancelled || session.isCompleted) return;
      log.info(`📡 Requesting retransmission of missing chunks for ${session.sessionId}: [${missingIds.join(", ")}]`);
      socket?.emit("request-missing-chunks", {
        recordingId: session.sessionId,
        filename: session.filename,
        missingSequenceIds: missingIds,
        nextExpectedSeq: session.nextExpectedSeq,
      });
    }, 200);
  }

  /**
   * Handle process-video event: verifies all chunks received before invoking processing
   */
  async handleProcess(socket, data) {
    const { filename, recordingId, userId, workspaceId, title, totalChunks, finalSequenceId, skipAi } = data || {};
    const id = recordingId || filename;

    if (!id) {
      socket?.emit("upload-error", { message: "Missing filename or recordingId in process-video" });
      return;
    }

    const session = this.getOrCreateSession(id, filename, socket);
    if (!session) return;

    if (session.isCancelled) {
      socket?.emit("upload-error", { message: "Cannot process a cancelled recording session" });
      return;
    }

    if (session.isCompleted) {
      log.info(`Recording ${id} is already completed.`);
      return;
    }

    if (userId) session.userId = userId;
    if (workspaceId) session.workspaceId = workspaceId;
    if (title) session.title = title;

    // Check plan from Next.js server-to-server (never trust client)
    const planData = await NextApiService.getUserPlan(session.userId);
    const userPlan = planData?.plan || session.plan || "FREE";
    session.plan = userPlan;

    // Check duration before processing
    if (userPlan === "FREE") {
      const elapsedSeconds = session.firstChunkAt ? (Date.now() - session.firstChunkAt) / 1000 : 0;
      const finalSeq =
        (typeof totalChunks === "number" ? totalChunks : 0) ||
        (typeof finalSequenceId === "number" ? finalSequenceId + 1 : 0) ||
        session.nextExpectedSeq;

      if (elapsedSeconds > 305 || finalSeq > 305) {
        const errorMsg =
          "You've reached the 5-minute recording limit on the Free plan. Upgrade to Pro for unlimited recording.";
        log.error(
          `[Plan Restriction Exceeded] Free user recording exceeded 300s during process-video (${elapsedSeconds.toFixed(1)}s, finalSeq: ${finalSeq})`
        );

        socket?.emit("upload-error", {
          recordingId: session.sessionId,
          message: errorMsg,
        });

        this.cleanupSession(session.sessionId);
        return;
      }
    }

    // Determine expected chunk count
    let expectedCount = null;
    if (typeof totalChunks === "number" && totalChunks >= 0) {
      expectedCount = totalChunks;
    } else if (typeof finalSequenceId === "number" && finalSequenceId >= 0) {
      expectedCount = finalSequenceId + 1;
    }
    session.totalExpectedChunks = expectedCount;
    session.finalSequenceId = expectedCount !== null ? expectedCount - 1 : null;

    log.info(
      `⚡ process-video received for: ${session.filename} (User: ${session.userId}, Expected chunks: ${expectedCount !== null ? expectedCount : "not specified"}, Written: ${session.nextExpectedSeq})`
    );

    // Check if all chunks have been received
    const isComplete = expectedCount !== null
      ? session.nextExpectedSeq >= expectedCount && session.pendingChunks.size === 0
      : session.pendingChunks.size === 0;

    if (!isComplete) {
      const missing = [];
      const targetMax = expectedCount !== null ? expectedCount : Math.max(session.nextExpectedSeq, ...session.pendingChunks.keys());
      for (let i = session.nextExpectedSeq; i < targetMax; i++) {
        if (!session.pendingChunks.has(i)) missing.push(i);
      }

      log.warn(`⚠️ Cannot process incomplete recording ${session.filename}: missing chunks [${missing.join(", ")}]`);
      socket?.emit("upload-incomplete", {
        recordingId: session.sessionId,
        filename: session.filename,
        missingSequenceIds: missing,
        receivedCount: session.nextExpectedSeq,
        totalExpected: expectedCount,
        message: "Upload incomplete: waiting for missing chunks",
      });

      // Request retransmission
      this._scheduleMissingChunkRequest(session, socket, missing);

      // Return and hold processing in a deferred promise waiting for missing chunks (with timeout)
      return new Promise((resolve, reject) => {
        const timeoutHandle = setTimeout(() => {
          if (!session.isCompleted) {
            log.error(`🔴 Incomplete upload timeout expired for ${session.filename}`);
            socket?.emit("upload-error", {
              recordingId: session.sessionId,
              message: `Incomplete upload: failed to receive all chunks after timeout. Missing: [${missing.join(", ")}]`,
            });
            reject(new Error(`Incomplete upload: missing chunks [${missing.join(", ")}]`));
          }
        }, 15000);

        session.completionDeferred = {
          resolve: (val) => {
            clearTimeout(timeoutHandle);
            resolve(val);
          },
          reject: (err) => {
            clearTimeout(timeoutHandle);
            reject(err);
          },
          skipAi: Boolean(skipAi),
        };
      });
    }

    // Complete! Proceed to VideoService execution
    return this._finalizeAndExecuteVideo(session, socket, Boolean(skipAi));
  }

  _checkCompletionDeferred(session) {
    if (!session.completionDeferred || !session.totalExpectedChunks) return;

    if (session.nextExpectedSeq >= session.totalExpectedChunks && session.pendingChunks.size === 0) {
      const deferred = session.completionDeferred;
      session.completionDeferred = null;
      this._finalizeAndExecuteVideo(session, session.socket, deferred.skipAi)
        .then(deferred.resolve)
        .catch(deferred.reject);
    }
  }

  async _finalizeAndExecuteVideo(session, socket, skipAi) {
    session.isCompleted = true;
    log.info(`🎬 All chunks received for ${session.filename}. Triggering full processing pipeline...`);

    const emitProgress = (step, progress, message, extra = {}) => {
      const payload = {
        step,
        progress,
        filename: session.filename,
        recordingId: session.sessionId,
        message,
        ...extra,
      };
      log.info(`📊 Processing progress [${progress}%]: ${step} - ${message}`);
      socket?.emit("processing-progress", payload);
      if (this.io) {
        this.io.emit("processing-progress", payload);
      }
    };

    // Step: uploading (25%)
    emitProgress("uploading", 25, "Video chunks uploaded and verified in order.");

    socket?.emit("processing-started", {
      filename: session.filename,
      message: "All video chunks uploaded and verified in order. Processing initiated...",
    });

    try {
      const result = await VideoService.processVideo({
        filename: session.filename,
        recordingId: session.sessionId,
        userId: session.userId,
        workspaceId: session.workspaceId,
        title: session.title,
        skipAi,
        onProgress: (step, progress, message, extra) => {
          emitProgress(step, progress, message, extra);
        },
      });

      const workspaceId = result.workspaceId || result.metadata?.video?.workSpaceId;
      const hostUrl = process.env.NEXT_PUBLIC_HOST_URL || "http://localhost:3000";
      const videoUrl = workspaceId
        ? `${hostUrl}/dashboard/${workspaceId}/video/${result.videoId}`
        : `${hostUrl}/preview/${result.videoId}`;

      // Step: completed (100%)
      emitProgress("completed", 100, "Video processing completed successfully!", {
        videoId: result.videoId,
        workspaceId,
        videoUrl,
      });

      socket?.emit("processing-complete", {
        filename: session.filename,
        recordingId: session.sessionId,
        videoId: result.videoId,
        workspaceId,
        videoUrl,
        cloudFrontUrl: result.cloudFrontUrl,
        metadata: result.metadata,
        status: "COMPLETED",
        message: "Video processed and published successfully!",
      });

      if (this.io) {
        this.io.emit("processing-complete", {
          filename: session.filename,
          recordingId: session.sessionId,
          videoId: result.videoId,
          workspaceId,
          videoUrl,
        });
      }

      // Clean up session state
      this.cleanupSession(session.sessionId);
      return result;
    } catch (procErr) {
      log.error(`🔴 Processing failed for ${session.filename}:`, procErr.message);
      socket?.emit("upload-error", {
        recordingId: session.sessionId,
        filename: session.filename,
        status: "FAILED",
        message: procErr.message || "Failed to process video",
      });
      this.cleanupSession(session.sessionId);
      throw procErr;
    }
  }

  /**
   * Handle user canceling recording mid-take
   */
  async handleCancel(socket, data) {
    const id = data?.recordingId || data?.filename;
    if (!id) return;

    this.cancelledSessionIds.add(id);
    if (data?.filename) this.cancelledSessionIds.add(data.filename);
    if (data?.recordingId) this.cancelledSessionIds.add(data.recordingId);

    // Evict from cancelled set after 5 minutes
    setTimeout(() => {
      this.cancelledSessionIds.delete(id);
      if (data?.filename) this.cancelledSessionIds.delete(data.filename);
      if (data?.recordingId) this.cancelledSessionIds.delete(data.recordingId);
    }, 5 * 60 * 1000);

    const session = this.sessions.get(id);
    if (!session) {
      log.info(`Cancel request for non-existent or already cleaned session: ${id}`);
      return;
    }

    log.warn(`🛑 Recording canceled by client for: ${session.filename} (${id})`);
    session.isCancelled = true;

    // Clear pending chunks
    session.pendingChunks.clear();
    if (session.missingRequestTimer) clearTimeout(session.missingRequestTimer);
    if (session.abandonTimer) clearTimeout(session.abandonTimer);

    if (session.completionDeferred) {
      session.completionDeferred.reject(new Error("Recording was cancelled"));
      session.completionDeferred = null;
    }

    // Safely remove the temporary spooled video file from disk
    await cleanupFile(session.filePath);

    // Remove from active sessions
    this.cleanupSession(id);

    socket?.emit("recording-cancelled", {
      recordingId: id,
      filename: session.filename,
      message: "Recording session cancelled and temporary spool cleaned up",
    });
  }

  /**
   * Handle client socket disconnection
   */
  handleDisconnect(socket) {
    const sessionIds = this.socketSessions.get(socket.id);
    if (!sessionIds) return;

    for (const id of sessionIds) {
      const session = this.sessions.get(id);
      if (session && !session.isCompleted && !session.isCancelled) {
        log.warn(`Client disconnected with active session ${id}. Scheduling abandoned session cleanup.`);
        // Set grace period to allow client to reconnect
        if (!session.abandonTimer) {
          session.abandonTimer = setTimeout(async () => {
            if (this.sessions.has(id)) {
              log.warn(`⏱️ Abandoned session timeout expired for ${id}. Cleaning up spool.`);
              await cleanupFile(session.filePath);
              this.cleanupSession(id);
            }
          }, this.config.SESSION_TIMEOUT_MS);
        }
      }
    }

    this.socketSessions.delete(socket.id);
  }

  /**
   * Clean up in-memory session metadata
   */
  cleanupSession(sessionId) {
    const session = this.sessions.get(sessionId);
    if (session) {
      if (session.missingRequestTimer) clearTimeout(session.missingRequestTimer);
      if (session.abandonTimer) clearTimeout(session.abandonTimer);
      session.pendingChunks.clear();
      this.sessions.delete(session.sessionId);
      if (session.filename && session.filename !== session.sessionId) {
        this.sessions.delete(session.filename);
      }
    }
  }
}

const chunkManagerInstance = new ChunkManagerService();
module.exports = chunkManagerInstance;
module.exports.ChunkManagerService = ChunkManagerService;

