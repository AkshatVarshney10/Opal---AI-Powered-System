/**
 * Opal Express - Task 3 AI Pipeline Test Suite
 * Validates faster-whisper STT, Ollama / Free fallbacks, error handling, and concurrency.
 */

const fs = require("fs");
const path = require("path");
const { execFileSync } = require("child_process");
const WhisperService = require("./src/services/whisper.service");
const OllamaService = require("./src/services/ollama.service");
const AiService = require("./src/services/ai.service");
const FfmpegService = require("./src/services/ffmpeg.service");
const VideoService = require("./src/services/video.service");
const { getTempFilePath, cleanupFile, ensureProcessingDir } = require("./src/utils/file-utils");

function generateTestSpeechAudio(outputPath, textToSpeak) {
  const tempWav = outputPath.replace(/\.mp3$/, ".wav");
  const psCommand = `Add-Type -AssemblyName System.Speech; $synth = New-Object System.Speech.Synthesis.SpeechSynthesizer; $synth.SetOutputToWaveFile('${tempWav}'); $synth.Speak('${textToSpeak.replace(/'/g, "''")}'); $synth.Dispose();`;

  execFileSync("powershell", ["-NoProfile", "-Command", psCommand], { stdio: ["ignore", "ignore", "ignore"] });

  const ffmpegBin = FfmpegService.getFfmpegPath();
  execFileSync(
    ffmpegBin,
    ["-y", "-i", tempWav, "-vn", "-c:a", "libmp3lame", "-ar", "16000", "-ac", "1", outputPath],
    { stdio: ["ignore", "ignore", "ignore"] }
  );

  if (fs.existsSync(tempWav)) fs.unlinkSync(tempWav);
}

function generateSilentAudio(outputPath, durationSeconds = 1.0) {
  const ffmpegBin = FfmpegService.getFfmpegPath();
  execFileSync(
    ffmpegBin,
    ["-y", "-f", "lavfi", "-i", "anullsrc=r=16000:cl=mono", "-t", String(durationSeconds), "-c:a", "libmp3lame", outputPath],
    { stdio: ["ignore", "ignore", "ignore"] }
  );
}

function generateWebmWithSpeech(outputPath, textToSpeak) {
  const tempAudio = outputPath.replace(/\.webm$/, "-audio.mp3");
  generateTestSpeechAudio(tempAudio, textToSpeak);

  const ffmpegBin = FfmpegService.getFfmpegPath();
  execFileSync(
    ffmpegBin,
    [
      "-y",
      "-f", "lavfi", "-i", "testsrc=duration=4:size=320x240:rate=30",
      "-i", tempAudio,
      "-c:v", "libvpx",
      "-c:a", "libvorbis",
      "-shortest",
      outputPath,
    ],
    { stdio: ["ignore", "ignore", "ignore"] }
  );

  if (fs.existsSync(tempAudio)) fs.unlinkSync(tempAudio);
}

async function runAiPipelineTestSuite() {
  console.log("=================================================");
  console.log("🧠 RUNNING OPAL TASK 3 AI PIPELINE TEST SUITE");
  console.log("=================================================\n");

  ensureProcessingDir();

  let passed = 0;
  let failed = 0;

  async function test(name, fn) {
    try {
      process.stdout.write(`Testing: ${name}... `);
      await fn();
      console.log("✅ PASS");
      passed++;
    } catch (err) {
      console.log("❌ FAIL:", err.message);
      if (err.stack) {
        console.error("   Details:", err.stack.split("\n").slice(1, 4).join("\n"));
      }
      failed++;
    }
  }

  // 1. faster-whisper availability
  await test("WhisperService availability check", async () => {
    const isAvail = WhisperService.isAvailable();
    if (!isAvail) throw new Error("WhisperService is not available on host");
  });

  // 2. Real faster-whisper speech transcription on extracted MP3
  const speechMp3 = getTempFilePath(`test-speech-${Date.now()}.mp3`);
  await test("Real faster-whisper STT on speech MP3", async () => {
    generateTestSpeechAudio(speechMp3, "Welcome to Opal video demonstration.");

    const res = await WhisperService.transcribe(speechMp3);
    if (!res.success) throw new Error(`Transcription failed: ${res.error}`);
    if (!res.hasSpeech) throw new Error("Expected hasSpeech to be true");
    if (!res.transcript || typeof res.transcript !== "string") {
      throw new Error("Transcript missing from response");
    }

    // Check that keywords were recognized
    const lower = res.transcript.toLowerCase();
    if (!lower.includes("opal") && !lower.includes("welcome") && !lower.includes("video")) {
      throw new Error(`Transcript did not contain expected words: "${res.transcript}"`);
    }

    await cleanupFile(speechMp3);
  });

  // 3. Very short audio handling
  const shortMp3 = getTempFilePath(`test-short-${Date.now()}.mp3`);
  await test("Very short audio file handling", async () => {
    generateSilentAudio(shortMp3, 0.4);

    const res = await WhisperService.transcribe(shortMp3);
    // Should complete cleanly without crashing
    if (res.transcript && res.transcript.length > 50) {
      throw new Error("Unexpected long transcript from short silent audio");
    }

    await cleanupFile(shortMp3);
  });

  // 4. Invalid or corrupted MP3 handling
  const corruptMp3 = getTempFilePath(`test-corrupt-${Date.now()}.mp3`);
  await test("Corrupted MP3 transcription failure handling", async () => {
    fs.writeFileSync(corruptMp3, Buffer.from("CorruptedNonAudioPayloadHeaderBytes"));

    const res = await WhisperService.transcribe(corruptMp3);
    // Should fail safely without crashing process
    if (res.success && res.transcript) {
      throw new Error("Corrupted audio unexpectedly reported successful transcript");
    }

    await cleanupFile(corruptMp3);
  });

  // 5. Title & Summary generation with Fallback to Smart Local Content Analyzer
  await test("Smart Local Content Analyzer generates contextual title and summary", async () => {
    const sampleTranscript = "Today we are reviewing the new Opal screen recorder interface. We will explore recording controls, camera overlay settings, and instant sharing links.";
    const meta = AiService.generateSmartLocalAnalysis(sampleTranscript, "demo-session.webm");

    if (!meta.title || meta.title.toLowerCase().includes("new video")) {
      throw new Error(`Generated title is generic or missing: "${meta.title}"`);
    }
    if (!meta.summary || meta.summary.length < 20) {
      throw new Error(`Generated summary too short: "${meta.summary}"`);
    }
  });

  // 6. Silent / No-speech video metadata handling
  await test("Silent recording metadata generation (no audio / no speech)", async () => {
    const meta = AiService.generateSmartLocalAnalysis("", "silent-recording.webm");

    if (!meta.title.includes("Screen")) {
      throw new Error(`Expected context-aware screen title, got: ${meta.title}`);
    }
    if (!meta.summary.toLowerCase().includes("no spoken voice") && !meta.summary.toLowerCase().includes("no detected")) {
      throw new Error(`Expected summary to indicate absence of spoken voice, got: ${meta.summary}`);
    }
  });

  // 7. Full AI Pipeline (extract MP3 -> transcribe -> title/summary)
  const fullWebm = getTempFilePath(`test-pipeline-ai-${Date.now()}.webm`);
  await test("End-to-End: WebM with Speech -> FFmpeg Extraction -> AI Pipeline", async () => {
    generateWebmWithSpeech(fullWebm, "Hello team. This is an update on the Opal project status.");

    const extraction = await FfmpegService.extractAudioAndThumbnail(fullWebm);
    if (!extraction.audioPath) throw new Error("FFmpeg failed to extract audio path");

    const aiResult = await AiService.processVideoWithAi(extraction.audioPath, "test-pipeline-ai.webm", {
      hasAudio: extraction.hasAudio,
    });

    if (!aiResult.title || !aiResult.summary) {
      throw new Error("AI pipeline failed to generate title or summary");
    }
    if (!aiResult.transcript) {
      throw new Error("AI pipeline failed to generate transcript");
    }

    // Verify temp files cleaned up safely
    await cleanupFile(extraction.audioPath);
    await cleanupFile(extraction.thumbnailPath);
    await cleanupFile(fullWebm);
  });

  // 8. VideoService integration with AI pipeline
  const serviceWebm = getTempFilePath(`test-video-service-ai-${Date.now()}.webm`);
  await test("VideoService.processVideo runs complete pipeline with local AI", async () => {
    generateWebmWithSpeech(serviceWebm, "This test verifies full video ingest and AI sync.");

    const result = await VideoService.processVideo({
      filename: path.basename(serviceWebm),
      userId: "test-user-ai-pipeline",
      skipAi: false,
    });

    if (!result.success || !result.metadata) {
      throw new Error("VideoService processing failed");
    }
    if (!result.metadata.title || !result.metadata.summary) {
      throw new Error("Metadata missing title or summary");
    }
    if (!result.metadata.thumbnail) {
      throw new Error("Metadata missing thumbnail");
    }

    // Verify source video was cleaned up after full process
    if (fs.existsSync(serviceWebm)) {
      throw new Error("Source video was not cleaned up after completion");
    }
  });

  // 9. Concurrency test: Multiple AI transcriptions processed concurrently
  await test("Concurrent AI transcription of multiple audio streams", async () => {
    const a1 = getTempFilePath(`concurrent-speech-1-${Date.now()}.mp3`);
    const a2 = getTempFilePath(`concurrent-speech-2-${Date.now()}.mp3`);

    generateTestSpeechAudio(a1, "First concurrent video stream recording.");
    generateTestSpeechAudio(a2, "Second concurrent video stream recording.");

    const [r1, r2] = await Promise.all([
      WhisperService.transcribe(a1),
      WhisperService.transcribe(a2),
    ]);

    if (!r1.success || !r2.success) {
      throw new Error("One of the concurrent transcriptions failed");
    }
    if (!r1.transcript || !r2.transcript) {
      throw new Error("Missing transcripts from concurrent execution");
    }

    await cleanupFile(a1);
    await cleanupFile(a2);
  });

  console.log("\n=================================================");
  console.log(`🏁 TASK 3 AI PIPELINE RESULTS: ${passed} PASSED | ${failed} FAILED`);
  console.log("=================================================\n");

  if (failed > 0) process.exit(1);
}

module.exports = runAiPipelineTestSuite;

if (require.main === module) {
  runAiPipelineTestSuite().catch((err) => {
    console.error("AI pipeline test execution failed:", err);
    process.exit(1);
  });
}

