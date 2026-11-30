const express = require("express");
const cors = require("cors");
const path = require("path");
const routes = require("./routes");
const loggerMiddleware = require("./middlewares/logger.middleware");
const { notFoundHandler, errorHandler } = require("./middlewares/error.middleware");
const { UPLOAD_DIR, ensureUploadDir } = require("./utils/file-utils");

const app = express();

// Initialize upload directory
ensureUploadDir();

// CORS configuration (allow desktop app, web app, and external origins)
app.use(cors({
  origin: "*",
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: [
    "Content-Type",
    "Authorization",
    "x-filename",
    "x-userid",
    "x-recordingid",
    "x-workspaceid",
    "x-title",
  ],
}));

// Request logger
app.use(loggerMiddleware);

// Body parsers: JSON and Raw binary
app.use(express.json({ limit: "50mb" }));
app.use(express.urlencoded({ extended: true, limit: "50mb" }));

// Enable raw binary streaming for video uploads (Content-Type: video/* or application/octet-stream)
app.use(express.raw({
  type: ["video/webm", "video/mp4", "application/octet-stream"],
  limit: "500mb",
}));

// Expose static temp_upload directory for local dev video previews
app.use("/temp_upload", express.static(UPLOAD_DIR));

// Direct health check
app.get("/health", (req, res) => {
  res.status(200).json({ status: "OK", timestamp: new Date().toISOString() });
});

// API Routes
app.use("/api/v1", routes);

// 404 & Error Middlewares
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;

