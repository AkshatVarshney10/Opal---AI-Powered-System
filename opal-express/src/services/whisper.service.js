const fs = require("fs");
const path = require("path");
const { execFile, execFileSync } = require("child_process");
const env = require("../config/env.config");
const log = require("../utils/logger");

const TRANSCRIBE_SCRIPT_PATH = path.resolve(__dirname, "transcribe.py");

class WhisperService {
  constructor() {
    this._pythonPath = null;
    this._isAvailable = null;
  }

  /**
   * Resolves the Python executable path supporting faster-whisper.
   */
  getPythonPath() {
    if (this._pythonPath && fs.existsSync(this._pythonPath)) {
      return this._pythonPath;
    }

    // 1. Configured path from env.config / process.env
    const configured = env.WHISPER?.PYTHON_PATH || process.env.WHISPER_PYTHON_PATH;
    if (configured && fs.existsSync(configured)) {
      this._pythonPath = configured;
      return this._pythonPath;
    }

    // 2. Common Windows Python installations
    if (process.platform === "win32") {
      const candidates = [
        "C:\\Users\\HP\\AppData\\Local\\Programs\\Python\\Python311\\python.exe",
        "C:\\Python311\\python.exe",
        "C:\\Python312\\python.exe",
        path.join(process.env.LOCALAPPDATA || "", "Programs", "Python", "Python311", "python.exe"),
      ];
      for (const p of candidates) {
        if (p && fs.existsSync(p)) {
          this._pythonPath = p;
          return this._pythonPath;
        }
      }
    }

    // 3. Fallback to system python
    const probeCmd = process.platform === "win32" ? "where.exe" : "which";
    for (const bin of ["python3", "python"]) {
      try {
        const out = execFileSync(probeCmd, [bin], { encoding: "utf8", stdio: ["pipe", "pipe", "ignore"] });
        const first = out.split(/\r?\n/)[0].trim();
        if (first && fs.existsSync(first)) {
          this._pythonPath = first;
          return this._pythonPath;
        }
      } catch (_) {}
    }

    return "python";
  }

  /**
   * Checks whether Python and faster-whisper are installed and ready.
   */
  isAvailable() {
    if (this._isAvailable !== null) {
      return this._isAvailable;
    }

    const py = this.getPythonPath();
    try {
      execFileSync(py, ["-c", "from faster_whisper import WhisperModel"], {
        stdio: ["ignore", "pipe", "ignore"],
        timeout: 10000,
      });
      this._isAvailable = true;
      return true;
    } catch (err) {
      log.warn(`faster-whisper is not available in Python runtime [${py}]:`, err.message);
      this._isAvailable = false;
      return false;
    }
  }

  /**
   * Transcribes an extracted audio file using local faster-whisper.
   *
   * @param {string} audioPath - Absolute path to extracted MP3/WAV file
   * @param {object} options - Optional overrides (model, device, computeType, language)
   * @returns {Promise<{ success: boolean, transcript: string|null, hasSpeech: boolean, language?: string, duration?: number, error?: string }>}
   */
  async transcribe(audioPath, options = {}) {
    if (!audioPath || !fs.existsSync(audioPath)) {
      throw new Error(`Audio file not found for transcription: ${audioPath}`);
    }

    const stats = fs.statSync(audioPath);
    if (stats.size === 0) {
      log.warn(`Audio file is 0 bytes: ${path.basename(audioPath)}`);
      return {
        success: false,
        transcript: null,
        hasSpeech: false,
        error: "Audio file is 0 bytes (empty audio)",
      };
    }

    if (!this.isAvailable()) {
      log.warn("Local faster-whisper is not available on this host. Skipping local speech-to-text.");
      return {
        success: false,
        transcript: null,
        hasSpeech: false,
        error: "faster-whisper runtime not available",
      };
    }

    const pythonBin = this.getPythonPath();
    const model = options.model || env.WHISPER?.MODEL || "tiny";
    const device = options.device || env.WHISPER?.DEVICE || "cpu";
    const computeType = options.computeType || env.WHISPER?.COMPUTE_TYPE || "int8";

    const args = [
      TRANSCRIBE_SCRIPT_PATH,
      path.resolve(audioPath),
      "--model", model,
      "--device", device,
      "--compute_type", computeType,
    ];

    if (options.language) {
      args.push("--language", options.language);
    }

    log.info(`🎙️  Transcribing audio with faster-whisper [model=${model}, device=${device}]: ${path.basename(audioPath)}`);

    return new Promise((resolve, reject) => {
      const timeoutMs = options.timeoutMs || 60000;

      execFile(
        pythonBin,
        args,
        {
          timeout: timeoutMs,
          maxBuffer: 10 * 1024 * 1024,
          shell: false,
        },
        (error, stdout, stderr) => {
          if (error) {
            log.error(`🔴 Python faster-whisper execution error:`, error.message);
            return resolve({
              success: false,
              transcript: null,
              hasSpeech: false,
              error: error.message,
            });
          }

          try {
            const trimmed = (stdout || "").trim();
            // Locate JSON payload in output
            const jsonStart = trimmed.indexOf("{");
            const jsonEnd = trimmed.lastIndexOf("}");
            if (jsonStart !== -1 && jsonEnd !== -1) {
              const jsonStr = trimmed.slice(jsonStart, jsonEnd + 1);
              const data = JSON.parse(jsonStr);

              if (data.success) {
                log.info(
                  `✅ Local transcription complete: ${data.has_speech ? data.transcript.slice(0, 60) + "..." : "[No speech detected]"} (lang=${data.language}, dur=${data.duration}s)`
                );
                return resolve({
                  success: true,
                  transcript: data.transcript || null,
                  hasSpeech: Boolean(data.has_speech),
                  language: data.language,
                  languageProbability: data.language_probability,
                  duration: data.duration,
                  segments: data.segments || [],
                });
              } else {
                log.warn(`faster-whisper reported error:`, data.error);
                return resolve({
                  success: false,
                  transcript: null,
                  hasSpeech: false,
                  error: data.error,
                });
              }
            } else {
              log.warn("Unparseable output from transcribe.py:", stdout);
              return resolve({
                success: false,
                transcript: null,
                hasSpeech: false,
                error: "Invalid JSON output from transcription runner",
              });
            }
          } catch (parseErr) {
            log.error("Failed to parse transcribe.py JSON output:", parseErr.message);
            return resolve({
              success: false,
              transcript: null,
              hasSpeech: false,
              error: parseErr.message,
            });
          }
        }
      );
    });
  }
}

const whisperServiceInstance = new WhisperService();
module.exports = whisperServiceInstance;
module.exports.WhisperService = WhisperService;

