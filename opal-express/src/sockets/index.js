const { Server } = require("socket.io");
const registerVideoHandlers = require("./video.socket");
const ChunkManagerService = require("../services/chunk-manager.service");
const log = require("../utils/logger");

const socketFilesMap = new Map();

const initializeSockets = (httpServer) => {
  const io = new Server(httpServer, {
    cors: {
      origin: "*",
      methods: ["GET", "POST"],
    },
    maxHttpBufferSize: 1e8, // 100 MB buffer for chunks
    pingTimeout: 60000,
  });

  io.on("connection", (socket) => {
    log.socket(`Client connected: ${socket.id}`);
    socket.emit("connected", { socketId: socket.id, timestamp: new Date().toISOString() });

    // Register video domain handlers
    registerVideoHandlers(io, socket, socketFilesMap);

    // Heartbeat / ping
    socket.on("ping", () => {
      socket.emit("pong", { timestamp: Date.now() });
    });

    // Disconnect handler
    socket.on("disconnect", (reason) => {
      log.socket(`Client disconnected: ${socket.id} (Reason: ${reason})`);
      ChunkManagerService.handleDisconnect(socket);
      socketFilesMap.delete(socket.id);
    });
  });

  return io;
};

module.exports = initializeSockets;

