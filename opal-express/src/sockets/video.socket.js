const ChunkManagerService = require("../services/chunk-manager.service");
const log = require("../utils/logger");

/**
 * Register video streaming & processing event handlers on a socket connection
 */
const registerVideoHandlers = (io, socket, socketFilesMap) => {
  ChunkManagerService.setIo(io);
  /**
   * Handle incoming binary chunks during live recording with sequenceId validation and ordering
   */
  socket.on("video-chunks", async (data) => {
    try {
      await ChunkManagerService.handleChunk(socket, data);
    } catch (error) {
      log.error("Exception processing video-chunks:", error.message);
      socket.emit("upload-error", { message: "Error processing video chunk: " + error.message });
    }
  });

  /**
   * Handle recording stop & trigger full processing with completeness verification
   */
  socket.on("process-video", async (data) => {
    try {
      await ChunkManagerService.handleProcess(socket, data);
    } catch (error) {
      log.error("Error in socket process-video:", error.message);
      socket.emit("upload-error", {
        message: error.message || "Failed to process video",
      });
    }
  });

  /**
   * Handle user canceling recording mid-take with safe cleanup
   */
  socket.on("cancel-recording", async (data) => {
    try {
      await ChunkManagerService.handleCancel(socket, data);
    } catch (err) {
      log.error("Error canceling recording:", err.message);
    }
  });

  /**
   * Handle recording pause event
   */
  socket.on("pause-recording", async (data) => {
    try {
      log.info(`⏸️ Recording paused: ${data?.filename || data?.recordingId} (seq: ${data?.sequenceId})`);
      socket.emit("recording-paused", { status: "paused", sequenceId: data?.sequenceId });
    } catch (err) {
      log.error("Error in pause-recording:", err.message);
    }
  });

  /**
   * Handle recording resume event
   */
  socket.on("resume-recording", async (data) => {
    try {
      log.info(`▶️ Recording resumed: ${data?.filename || data?.recordingId} (seq: ${data?.sequenceId})`);
      socket.emit("recording-resumed", { status: "recording", sequenceId: data?.sequenceId });
    } catch (err) {
      log.error("Error in resume-recording:", err.message);
    }
  });
};

module.exports = registerVideoHandlers;
