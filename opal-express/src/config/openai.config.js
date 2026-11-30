const { OpenAI } = require("openai");
const env = require("./env.config");
const log = require("../utils/logger");

let openaiClient = null;

if (env.OPENAI.isConfigured()) {
  try {
    const options = {
      apiKey: env.OPENAI.API_KEY,
    };
    if (env.OPENAI.BASE_URL) {
      options.baseURL = env.OPENAI.BASE_URL;
    }
    openaiClient = new OpenAI(options);
    log.info(`OpenAI Client initialized successfully${env.OPENAI.BASE_URL ? ` (Endpoint: ${env.OPENAI.BASE_URL})` : ""}`);
  } catch (err) {
    log.error("Failed to initialize OpenAI Client:", err.message);
  }
} else {
  log.warn("OPENAI_API_KEY not set. AI pipeline will run in fallback simulation mode.");
}

module.exports = {
  getOpenAIClient: () => openaiClient,
  whisperModel: env.OPENAI.WHISPER_MODEL,
  chatModel: env.OPENAI.CHAT_MODEL,
  baseURL: env.OPENAI.BASE_URL,
};

