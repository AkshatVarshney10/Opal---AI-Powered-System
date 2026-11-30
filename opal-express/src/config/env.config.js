const dotenv = require("dotenv");
const path = require("path");

dotenv.config({ path: path.resolve(__dirname, "../../.env") });

const env = {
  PORT: parseInt(process.env.PORT || "5000", 10),
  NODE_ENV: process.env.NODE_ENV || "development",
  
  // Next.js API Base URL
  NEXT_API_HOST: process.env.NEXT_API_HOST || "http://localhost:3000/api/",
  
  // AWS S3 & CloudFront Configuration
  AWS: {
    ACCESS_KEY_ID: process.env.AWS_ACCESS_KEY_ID || "",
    SECRET_ACCESS_KEY: process.env.AWS_SECRET_ACCESS_KEY || "",
    REGION: process.env.AWS_REGION || "us-east-1",
    BUCKET_NAME: process.env.AWS_BUCKET_NAME || "",
    CLOUDFRONT_DOMAIN: process.env.CLOUDFRONT_DOMAIN || "",
    isConfigured: () => Boolean(process.env.AWS_ACCESS_KEY_ID && process.env.AWS_BUCKET_NAME),
  },

  // Cloudinary Configuration (Fallback)
  CLOUDINARY: {
    CLOUD_NAME: process.env.CLOUDINARY_CLOUD_NAME || "",
    API_KEY: process.env.CLOUDINARY_API_KEY || "",
    API_SECRET: process.env.CLOUDINARY_API_SECRET || "",
    isConfigured: () => Boolean(process.env.CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY),
  },

  // OpenAI / Groq Configuration (Whisper + Chat)
  OPENAI: {
    API_KEY: process.env.OPENAI_API_KEY || "",
    BASE_URL: process.env.OPENAI_BASE_URL || "",
    WHISPER_MODEL: process.env.OPENAI_WHISPER_MODEL || "whisper-large-v3",
    CHAT_MODEL: process.env.OPENAI_CHAT_MODEL || "llama-3.1-8b-instant",
    isConfigured: () => Boolean(process.env.OPENAI_API_KEY),
  },

  // FFmpeg Configuration (Audio & Thumbnail extraction)
  FFMPEG: {
    PATH: process.env.FFMPEG_PATH || "",
    FFPROBE_PATH: process.env.FFPROBE_PATH || "",
    PROCESSING_DIR: process.env.FFMPEG_PROCESSING_DIR || "",
    AUDIO_FILTER: process.env.FFMPEG_AUDIO_FILTER || "loudnorm,highpass=f=200,lowpass=f=3000",
  },

  // Whisper Configuration (Free Local faster-whisper)
  WHISPER: {
    PYTHON_PATH: process.env.WHISPER_PYTHON_PATH || "",
    MODEL: process.env.WHISPER_MODEL || "tiny",
    DEVICE: process.env.WHISPER_DEVICE || "cpu",
    COMPUTE_TYPE: process.env.WHISPER_COMPUTE_TYPE || "int8",
  },

  // Ollama Configuration (Free Local LLM for Title & Summary)
  OLLAMA: {
    HOST: process.env.OLLAMA_HOST || "http://127.0.0.1:11434",
    MODEL: process.env.OLLAMA_MODEL || "llama2:latest",
    TIMEOUT_MS: parseInt(process.env.AI_TIMEOUT_MS || "30000", 10),
  },

  // Server-to-Server Internal API Secret (Clerk middleware bypass authentication)
  OPAL_INTERNAL_API_SECRET: process.env.OPAL_INTERNAL_API_SECRET || "",
};

module.exports = env;

