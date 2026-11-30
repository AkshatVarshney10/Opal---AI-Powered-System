const express = require("express");
const router = express.Router();
const videoController = require("../controllers/video.controller");

// Raw stream upload (for direct HTTP recording or browser fallback)
router.post("/upload", videoController.uploadRawVideo);

// Trigger processing on an uploaded file
router.post("/process", videoController.triggerProcessVideo);

// Trigger audio and thumbnail extraction on an uploaded file
router.post("/extract", videoController.extractVideoMedia);

// Check video processing status
router.get("/:filename/status", videoController.getVideoStatus);

// List temporary files in spool
router.get("/temp", videoController.listTempFiles);

module.exports = router;

