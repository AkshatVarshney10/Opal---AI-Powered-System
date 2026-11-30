const env = require("../config/env.config");
const ApiResponse = require("../utils/api-response");

exports.getHealth = (req, res) => {
  const memoryUsage = process.memoryUsage();
  
  return ApiResponse.success(res, {
    status: "HEALTHY",
    uptimeSeconds: Math.floor(process.uptime()),
    service: "opal-express-media-server",
    timestamp: new Date().toISOString(),
    config: {
      port: env.PORT,
      nextApiHost: env.NEXT_API_HOST,
      primaryStorage: "Cloudinary (100% Free Tier)",
      cloudinaryConfigured: env.CLOUDINARY.isConfigured(),
      cloudinaryCloudName: env.CLOUDINARY.CLOUD_NAME || "(not set)",
      freeAiEngine: "Google Gemini 1.5 Flash + Local Smart Fallback",
      geminiKeyConfigured: Boolean(process.env.GEMINI_API_KEY),
      openAiConfigured: env.OPENAI.isConfigured(),
    },
    memory: {
      heapUsedMB: Math.round(memoryUsage.heapUsed / 1024 / 1024),
      heapTotalMB: Math.round(memoryUsage.heapTotal / 1024 / 1024),
      rssMB: Math.round(memoryUsage.rss / 1024 / 1024),
    },
  }, "Media server is online and operational");
};

