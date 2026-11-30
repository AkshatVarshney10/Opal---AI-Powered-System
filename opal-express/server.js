/**
 * Opal Media & Sockets Server
 * Entry point for real-time video chunk ingestion and AI processing
 */

const http = require("http");
const app = require("./src/app");
const initializeSockets = require("./src/sockets");
const env = require("./src/config/env.config");
const log = require("./src/utils/logger");

// Create HTTP server
const server = http.createServer(app);

// Initialize Socket.io
const io = initializeSockets(server);

// Global unhandled error handlers
process.on("unhandledRejection", (error) => {
  log.error("Unhandled Rejection:", error);
});

process.on("uncaughtException", (error) => {
  log.error("Uncaught Exception:", error);
});

// Start listening
const PORT = env.PORT;
server.listen(PORT, () => {
  log.info(`===============================================`);
  log.info(`🚀 Opal Media Server is running on port: ${PORT}`);
  log.info(`📡 Socket.io ingest ready on: ws://localhost:${PORT}`);
  log.info(`🩺 Health check at: http://localhost:${PORT}/api/v1/health`);
  log.info(`⚙️  Environment: ${env.NODE_ENV}`);
  log.info(`===============================================`);
});

module.exports = { app, server, io };
