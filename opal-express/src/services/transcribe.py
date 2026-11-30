#!/usr/bin/env python3
"""
Opal Free Speech-to-Text Transcriber (faster-whisper)
Invoked by Node.js via child_process.execFile.
Accepts an audio file path (e.g. extracted MP3), transcribes with faster-whisper,
and outputs structured JSON to stdout.
"""

import sys
import os
import json
import argparse
import warnings

# Suppress Hugging Face symlink and other non-critical warnings on Windows
warnings.filterwarnings("ignore")
os.environ["HF_HUB_DISABLE_SYMLINKS_WARNING"] = "1"

def parse_args():
    parser = argparse.ArgumentParser(description="Opal Speech-to-Text using faster-whisper")
    parser.add_argument("audio_path", help="Absolute or relative path to the audio file (MP3/WAV)")
    parser.add_argument("--model", default=os.getenv("WHISPER_MODEL", "tiny"), help="Whisper model size (tiny, base, small, medium, large-v3)")
    parser.add_argument("--device", default=os.getenv("WHISPER_DEVICE", "cpu"), help="Device to run inference on (cpu, cuda)")
    parser.add_argument("--compute_type", default=os.getenv("WHISPER_COMPUTE_TYPE", "int8"), help="Compute precision (int8, float16, float32)")
    parser.add_argument("--language", default=None, help="Optional language code (e.g. en, es, fr)")
    return parser.parse_args()

def main():
    args = parse_args()

    audio_path = os.path.abspath(args.audio_path)

    if not os.path.exists(audio_path):
        print(json.dumps({
            "success": False,
            "error": f"Audio file not found: {audio_path}"
        }))
        sys.exit(0)

    if os.path.getsize(audio_path) == 0:
        print(json.dumps({
            "success": False,
            "error": "Audio file is 0 bytes (empty audio)"
        }))
        sys.exit(0)

    try:
        from faster_whisper import WhisperModel
    except ImportError as e:
        print(json.dumps({
            "success": False,
            "error": f"faster-whisper package is not installed: {str(e)}"
        }))
        sys.exit(0)

    try:
        # Load local cached model
        model = WhisperModel(
            args.model,
            device=args.device,
            compute_type=args.compute_type
        )

        transcribe_kwargs = {
            "beam_size": 5,
            "vad_filter": True,
            "vad_parameters": dict(min_silence_duration_ms=500),
        }
        if args.language:
            transcribe_kwargs["language"] = args.language

        segments, info = model.transcribe(audio_path, **transcribe_kwargs)

        segment_list = []
        transcript_parts = []

        for segment in segments:
            text = segment.text.strip()
            if text:
                transcript_parts.append(text)
                segment_list.append({
                    "start": round(segment.start, 2),
                    "end": round(segment.end, 2),
                    "text": text,
                })

        full_transcript = " ".join(transcript_parts).strip()
        has_speech = len(full_transcript) > 0

        result = {
            "success": True,
            "transcript": full_transcript if has_speech else None,
            "has_speech": has_speech,
            "language": getattr(info, "language", "en"),
            "language_probability": round(float(getattr(info, "language_probability", 1.0)), 4),
            "duration": round(float(getattr(info, "duration", 0.0)), 2),
            "segments": segment_list,
        }

        print(json.dumps(result))

    except Exception as exc:
        print(json.dumps({
            "success": False,
            "error": f"Transcription error: {str(exc)}"
        }))

if __name__ == "__main__":
    main()

