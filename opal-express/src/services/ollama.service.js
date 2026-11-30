const axios = require("axios");
const env = require("../config/env.config");
const log = require("../utils/logger");

class OllamaService {
  constructor() {
    this._host = env.OLLAMA?.HOST || "http://127.0.0.1:11434";
    this._model = env.OLLAMA?.MODEL || "llama2:latest";
    this._timeout = env.OLLAMA?.TIMEOUT_MS || 30000;
  }

  getHost() {
    return env.OLLAMA?.HOST || this._host;
  }

  getModel() {
    return env.OLLAMA?.MODEL || this._model;
  }

  getTimeout() {
    return env.OLLAMA?.TIMEOUT_MS || this._timeout;
  }

  /**
   * Quick check if Ollama server is up and reachable
   */
  async isAvailable() {
    try {
      const res = await axios.get(`${this.getHost()}/api/tags`, {
        timeout: 4000,
      });
      return res.status === 200 && Array.isArray(res.data?.models);
    } catch (_) {
      return false;
    }
  }

  /**
   * Generates a title and summary from transcript text using local Ollama LLM
   */
  async generateTitleAndSummary(transcriptText, options = {}) {
    if (!transcriptText || !transcriptText.trim()) {
      return {
        title: "Screen Recording (Silent)",
        summary: "This recording capture contains display activity with no detected spoken audio.",
      };
    }

    const host = options.host || this.getHost();
    const model = options.model || this.getModel();
    const timeout = options.timeoutMs || this.getTimeout();

    const prompt = `You are an AI video title and summary generator for Opal, a Loom-like video platform.
Analyze the following video transcript. Generate an engaging, meaningful title (max 8 words, avoid generic titles like "New Video" or "Video Recording") and an executive summary (2 to 4 concise sentences).
Respond ONLY with a valid JSON object in this exact schema:
{
  "title": "Specific Contextual Title",
  "summary": "Detailed summary describing the concepts or steps shown."
}

Transcript:
"""
${transcriptText.slice(0, 6000)}
"""`;

    log.info(`🦙 Generating Title & Summary with local Ollama [model=${model}]...`);

    const response = await axios.post(
      `${host}/api/generate`,
      {
        model,
        prompt,
        stream: false,
        format: "json",
      },
      {
        headers: { "Content-Type": "application/json" },
        timeout,
      }
    );

    const rawResponse = response.data?.response;
    if (!rawResponse) {
      throw new Error("Empty response received from Ollama model");
    }

    try {
      const parsed = JSON.parse(rawResponse);
      if (parsed.title && parsed.summary) {
        log.info(`✅ Ollama metadata generated: "${parsed.title}"`);
        return {
          title: parsed.title.trim(),
          summary: parsed.summary.trim(),
        };
      }
    } catch (parseErr) {
      log.warn("Ollama raw response was not strictly JSON, attempting regex extraction:", parseErr.message);
      const titleMatch = rawResponse.match(/"title"\s*:\s*"([^"]+)"/);
      const summaryMatch = rawResponse.match(/"summary"\s*:\s*"([^"]+)"/);
      if (titleMatch && summaryMatch) {
        return {
          title: titleMatch[1].trim(),
          summary: summaryMatch[1].trim(),
        };
      }
    }

    throw new Error("Ollama output could not be parsed into title and summary");
  }
}

const ollamaServiceInstance = new OllamaService();
module.exports = ollamaServiceInstance;
module.exports.OllamaService = OllamaService;

