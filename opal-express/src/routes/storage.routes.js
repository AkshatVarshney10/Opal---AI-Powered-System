const express = require("express");
const router = express.Router();
const storageController = require("../controllers/storage.controller");

// Upload a staged file to cloud storage
router.post("/upload", storageController.uploadToStorage);

// Get CloudFront CDN URL for a key
router.get("/url/:key(*)", storageController.getCdnUrl);

module.exports = router;

