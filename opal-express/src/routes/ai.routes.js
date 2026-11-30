const express = require("express");
const router = express.Router();
const aiController = require("../controllers/ai.controller");

// Transcribe an audio/video file
router.post("/transcribe", aiController.transcribeVideo);

// Generate title and summary from transcript
router.post("/generate-metadata", aiController.generateMetadata);

// Run full pipeline (transcribe + summarize)
router.post("/process", aiController.processAiPipeline);

module.exports = router;

