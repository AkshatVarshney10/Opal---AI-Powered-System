const fs = require("fs");
const path = require("path");
const axios = require("axios");
const WhisperService = require("./whisper.service");
const OllamaService = require("./ollama.service");
const { getOpenAIClient, whisperModel, chatModel } = require("../config/openai.config");
const env = require("../config/env.config");
const log = require("../utils/logger");

class FreeAiService {
  /**
   * Transcribe and analyze audio using Groq / OpenAI API with Free Open-Source fallbacks:
   * 1. Speech-to-Text: Groq Whisper API (whisper-large-v3) -> local faster-whisper
   * 2. Title & Summary: Groq Chat Completion (llama / gpt-oss) -> local Ollama LLM -> Gemini -> Smart Local Content Analyzer
   */
  static async processVideoWithAi(audioOrVideoPath, filename = "", options = {}) {
    log.info(`🤖 Starting Opal Free AI Pipeline for: ${filename || path.basename(audioOrVideoPath || "input")}`);

    let transcript = null;
    let language = "en";
    let hasSpeech = false;

    // Step 1: Speech-to-Text via Groq/OpenAI Whisper or local faster-whisper
    if (audioOrVideoPath && fs.existsSync(audioOrVideoPath) && options.hasAudio !== false) {
      // 1a. Try Groq / OpenAI Whisper first
      const openaiRes = await this.transcribeWithOpenAi(audioOrVideoPath);
      if (openaiRes && openaiRes.success) {
        transcript = openaiRes.transcript;
        language = openaiRes.language || "en";
        hasSpeech = Boolean(openaiRes.hasSpeech);
      } else {
        // 1b. Fallback to local faster-whisper
        try {
          const whisperRes = await WhisperService.transcribe(audioOrVideoPath, options.whisper);
          if (whisperRes && whisperRes.success) {
            transcript = whisperRes.transcript;
            language = whisperRes.language || "en";
            hasSpeech = Boolean(whisperRes.hasSpeech);
          } else if (whisperRes?.error) {
            log.warn("Local faster-whisper reported error:", whisperRes.error);
          }
        } catch (whisperErr) {
          log.warn("faster-whisper execution failed (continuing pipeline):", whisperErr.message);
        }
      }
    } else {
      log.info("ℹ️  No audio track available or audio file missing. Skipping speech transcription.");
    }

    // Step 2: Title and Summary generation based on the real transcript
    const metadata = await this.generateTitleAndSummary(transcript, {
      filename,
      language,
      hasSpeech,
      ...options,
    });

    return {
      transcript: transcript || null,
      title: metadata.title,
      summary: metadata.summary,
      language,
      hasSpeech,
    };
  }

  /**
   * Transcribe audio using Groq / OpenAI Whisper API
   */
  static async transcribeWithOpenAi(audioPath) {
    const client = getOpenAIClient();
    if (!client || !audioPath || !fs.existsSync(audioPath)) {
      return null;
    }

    const stats = fs.statSync(audioPath);
    if (stats.size === 0) {
      return null;
    }

    try {
      const model = whisperModel || "whisper-large-v3";
      log.info(`🎙️  Transcribing audio with Groq/OpenAI Whisper [model=${model}]: ${path.basename(audioPath)}`);

      const res = await client.audio.transcriptions.create({
        file: fs.createReadStream(audioPath),
        model,
        response_format: "verbose_json",
      });

      if (res && typeof res.text === "string") {
        const text = res.text.trim();
        log.info(`✅ Groq/OpenAI Whisper transcription completed (${text.length} chars)`);
        return {
          success: true,
          transcript: text || null,
          hasSpeech: Boolean(text.length > 0),
          language: res.language || "en",
          duration: res.duration || 0,
        };
      }
      return null;
    } catch (err) {
      log.warn("Groq/OpenAI Whisper transcription failed, trying local fallback:", err.message);
      return null;
    }
  }

  /**
   * Speech-to-text helper for a specific audio file.
   */
  static async transcribeAudio(audioPath, options = {}) {
    if (!audioPath || !fs.existsSync(audioPath)) {
      log.warn(`transcribeAudio called with non-existent path: ${audioPath}`);
      return null;
    }

    const groqRes = await this.transcribeWithOpenAi(audioPath);
    if (groqRes && groqRes.success && groqRes.transcript) {
      return groqRes.transcript;
    }

    try {
      const res = await WhisperService.transcribe(audioPath, options);
      if (res && res.success) {
        return res.transcript || null;
      }
      return null;
    } catch (err) {
      log.warn("transcribeAudio error:", err.message);
      return null;
    }
  }

  /**
   * Generates title and summary from transcript text.
   * Priority: Groq/OpenAI LLM -> Ollama (local) -> Gemini (free tier) -> Smart Local Content Analyzer
   */
  static async generateTitleAndSummary(transcriptText, options = {}) {
    // 1. Primary: Groq / OpenAI Chat Completion
    const openaiMeta = await this.generateWithOpenAi(transcriptText, options);
    if (openaiMeta && openaiMeta.title && openaiMeta.summary) {
      return openaiMeta;
    }

    // 2. Secondary: Local Ollama LLM
    try {
      const isOllamaUp = await OllamaService.isAvailable();
      if (isOllamaUp) {
        log.info("Using local Ollama LLM for Title and Summary generation...");
        const result = await OllamaService.generateTitleAndSummary(transcriptText, options.ollama);
        if (result && result.title && result.summary) {
          return result;
        }
      } else {
        log.info("Ollama is not reachable on configured host. Proceeding to free fallback...");
      }
    } catch (ollamaErr) {
      log.warn("Ollama generation failed, trying next free fallback:", ollamaErr.message);
    }

    // 3. Fallback: Google Gemini 1.5 Flash (Free tier via Google AI Studio)
    const geminiKey = process.env.GEMINI_API_KEY;
    if (geminiKey) {
      try {
        log.info("Using Free Google Gemini 1.5 Flash for title & summary...");
        const result = await this.callGeminiFreeApi(transcriptText, geminiKey);
        if (result && result.title && result.summary) {
          return result;
        }
      } catch (geminiErr) {
        log.warn("Gemini Free API call failed, falling back to local analyzer:", geminiErr.message);
      }
    }

    // 4. Fallback: 100% Free Smart Local Content Analyzer (Zero cost, offline)
    log.info("Using Free Built-in Smart Content Analyzer (offline, zero external API)...");
    return this.generateSmartLocalAnalysis(transcriptText, options.filename || "");
  }

  /**
   * Title and summary generation using Groq / OpenAI Chat Completion
   */
  static async generateWithOpenAi(transcriptText, options = {}) {
    const client = getOpenAIClient();
    if (!client) {
      return null;
    }

    const modelsToTry = [
      chatModel,
      "openai/gpt-oss-20b",
      "llama-3.1-8b-instant",
      "qwen/qwen3.8-27b",
    ].filter(Boolean);

    const hasTranscript = transcriptText && transcriptText.trim().length > 10;
    const dateStr = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const filenameClean = options.filename ? path.parse(options.filename).name.replace(/[-_]/g, " ") : "";

    const userPrompt = hasTranscript
      ? `Transcript: """${transcriptText.trim().slice(0, 8000)}"""`
      : `This video is a visual screen recording captured with Opal Video Studio (source: "${filenameClean || "screen capture"}"). There is no spoken voice on the audio track. Generate a concise, engaging title (max 7 words, e.g. "Screen Walkthrough - ${dateStr}" or "Application Walkthrough") and a 2 to 3 sentence executive summary explaining that this visual recording captures active screen workflow, window interactions, and platform features.`;

    for (const model of modelsToTry) {
      try {
        log.info(`Generating title & summary with Groq/OpenAI [model=${model}]...`);
        const completion = await client.chat.completions.create({
          model,
          messages: [
            {
              role: "system",
              content:
                'You are an AI assistant for Opal video studio. Analyze the video and respond ONLY with a valid JSON object with keys "title" (concise, max 8 words) and "summary" (2 to 4 sentences).',
            },
            {
              role: "user",
              content: userPrompt,
            },
          ],
          response_format: { type: "json_object" },
          temperature: 0.3,
        });

        const raw = completion.choices?.[0]?.message?.content;
        if (raw) {
          const parsed = JSON.parse(raw);
          if (parsed.title && parsed.summary) {
            let finalTitle = parsed.title;
            let finalSummary = parsed.summary;

            // Sanitize negative "empty transcript" messages
            const summaryLower = finalSummary.toLowerCase();
            if (
              summaryLower.includes("no text") ||
              summaryLower.includes("nothing to summarize") ||
              summaryLower.includes("empty transcript") ||
              summaryLower.includes("transcript contains no")
            ) {
              finalSummary = "This screen recording captures visual workflows and activity on your display. Processed and saved to your Opal workspace library.";
            }

            const titleLower = finalTitle.toLowerCase();
            if (
              titleLower.includes("empty transcript") ||
              titleLower.includes("untitled") ||
              titleLower === "recording"
            ) {
              finalTitle = `Screen Walkthrough - ${dateStr}`;
            }

            log.info(`✅ Groq/OpenAI title & summary generated successfully: "${finalTitle}"`);
            return {
              title: finalTitle,
              summary: finalSummary,
            };
          }
        }
      } catch (err) {
        log.warn(`Groq/OpenAI model ${model} failed, trying next option:`, err.message);
      }
    }

    return null;
  }

  /**
   * Free Google Gemini 1.5 Flash REST API Integration
   */
  static async callGeminiFreeApi(transcriptText, apiKey) {
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/gemini-1.5-flash:generateContent?key=${apiKey}`;

    const promptText = `
You are an AI assistant for Opal, a video messaging platform.
Analyze this spoken transcript and respond ONLY with a valid JSON object in this exact format:
{
  "title": "A concise, engaging title for the video (max 8 words, avoid generic titles like 'New Video')",
  "summary": "A 2 to 4 sentence executive summary describing what was shown or discussed"
}

Transcript:
"""
${(transcriptText || "").slice(0, 8000)}
"""
`;

    const requestBody = {
      contents: [
        {
          parts: [{ text: promptText }],
        },
      ],
      generationConfig: {
        responseMimeType: "application/json",
        temperature: 0.2,
      },
    };

    const response = await axios.post(endpoint, requestBody, {
      headers: { "Content-Type": "application/json" },
      timeout: 15000,
    });

    const candidate = response.data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (candidate) {
      return JSON.parse(candidate);
    }
    throw new Error("Empty response from Gemini API");
  }

  /**
   * Smart Local Content Analyzer (100% Free, Offline, Zero Dependencies).
   * Analyzes the real transcript words and structures non-generic, context-aware metadata.
   */
  static generateSmartLocalAnalysis(transcriptText, filename = "") {
    const dateStr = new Date().toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    });

    // Case 1: No spoken content / silent recording
    if (!transcriptText || !transcriptText.trim()) {
      const cleanName = filename ? path.parse(filename).name.replace(/[-_]/g, " ") : "";
      return {
        title: cleanName ? `Screen Capture - ${cleanName}` : `Screen Recording - ${dateStr}`,
        summary: `This recording capture contains display and system activity with no spoken voice detected. The video stream was assembled and published to your Opal workspace library.`,
      };
    }

    const clean = transcriptText.trim();
    // Split into sentences
    const sentences = clean
      .split(/(?<=[.?!])\s+/)
      .map((s) => s.trim())
      .filter(Boolean);

    // Derive a meaningful title from the first sentence or keywords
    let title = "";
    if (sentences.length > 0) {
      const firstSentence = sentences[0].replace(/^[A-Za-z]+,\s*/, ""); // remove greetings like "Hello,"
      const words = firstSentence.split(/\s+/).slice(0, 7);
      if (words.length >= 2) {
        title = words.join(" ").replace(/[.,;:?!]$/, "");
        // Capitalize first letter
        title = title.charAt(0).toUpperCase() + title.slice(1);
      }
    }

    if (!title || title.length < 5) {
      title = `Opal Walkthrough - ${dateStr}`;
    }

    // Build summary from available sentences
    let summary = "";
    if (sentences.length >= 2) {
      summary = sentences.slice(0, 3).join(" ");
    } else {
      summary = `The speaker presents: "${clean.slice(0, 200)}". The recording was transcribed and indexed locally for quick sharing and search.`;
    }

    return {
      title,
      summary,
    };
  }
}

module.exports = FreeAiService;
