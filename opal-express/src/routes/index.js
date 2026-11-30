const express = require("express");
const router = express.Router();

const healthRoutes = require("./health.routes");
const videoRoutes = require("./video.routes");
const aiRoutes = require("./ai.routes");
const storageRoutes = require("./storage.routes");

router.use("/health", healthRoutes);
router.use("/videos", videoRoutes);
router.use("/ai", aiRoutes);
router.use("/storage", storageRoutes);

module.exports = router;

