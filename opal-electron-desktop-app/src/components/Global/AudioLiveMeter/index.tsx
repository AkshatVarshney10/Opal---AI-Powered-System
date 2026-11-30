import { useEffect, useRef, useState } from "react";
import { Mic, MicOff } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  deviceId?: string | null;
};

const TOTAL_SEGMENTS = 16;

export const AudioLiveMeter = ({ deviceId }: Props) => {
  const [level, setLevel] = useState<number>(0);
  const [hasPermission, setHasPermission] = useState<boolean>(true);
  const [isCapturing, setIsCapturing] = useState<boolean>(false);

  const audioContextRef = useRef<AudioContext | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);

  useEffect(() => {
    let isCancelled = false;

    const startMeter = async () => {
      // Clean up previous context and stream if active
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        try {
          await audioContextRef.current.close();
        } catch {}
        audioContextRef.current = null;
      }

      if (!deviceId || deviceId === "none") {
        setLevel(0);
        setIsCapturing(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { deviceId: { exact: deviceId } },
          video: false,
        });

        if (isCancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        streamRef.current = stream;
        setHasPermission(true);
        setIsCapturing(true);

        const AudioContextClass =
          window.AudioContext || (window as any).webkitAudioContext;
        const audioCtx = new AudioContextClass();
        audioContextRef.current = audioCtx;

        // Resume audio context if suspended by browser autoplay policy
        if (audioCtx.state === "suspended") {
          await audioCtx.resume();
        }

        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;
        analyser.smoothingTimeConstant = 0.4;

        const source = audioCtx.createMediaStreamSource(stream);
        source.connect(analyser);

        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        const sampleAudio = () => {
          if (isCancelled) return;

          analyser.getByteFrequencyData(dataArray);

          // Calculate average intensity across voice frequency bins
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) {
            sum += dataArray[i];
          }
          const avg = sum / dataArray.length;

          // Normalize 0 - 255 to 0 - 100 with sensitivity curve
          const normalized = Math.min(
            100,
            Math.round(Math.pow(avg / 128, 1.2) * 100)
          );

          setLevel(normalized);
          animFrameRef.current = requestAnimationFrame(sampleAudio);
        };

        sampleAudio();
      } catch (err) {
        console.warn("Could not capture live audio for meter:", err);
        if (!isCancelled) {
          setHasPermission(false);
          setIsCapturing(false);
          setLevel(0);
        }
      }
    };

    startMeter();

    return () => {
      isCancelled = true;
      if (animFrameRef.current) cancelAnimationFrame(animFrameRef.current);
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        try {
          audioContextRef.current.close();
        } catch {}
        audioContextRef.current = null;
      }
    };
  }, [deviceId]);

  const activeSegments = Math.round((level / 100) * TOTAL_SEGMENTS);
  const isSpeaking = level > 6;

  return (
    <div className="flex flex-col gap-2 p-3 rounded-xl border border-neutral-800 bg-[#171717]/80">
      {/* Header: Status, Icon & Level text */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {isCapturing ? (
            <Mic
              size={16}
              className={cn(
                "transition-colors",
                isSpeaking ? "text-emerald-400" : "text-neutral-400"
              )}
            />
          ) : (
            <MicOff size={16} className="text-neutral-500" />
          )}
          <span className="text-xs font-medium text-neutral-300">
            Live Microphone Level
          </span>
        </div>

        <div className="flex items-center gap-2">
          {hasPermission && isCapturing ? (
            <span
              className={cn(
                "text-[11px] font-mono font-medium transition-colors",
                isSpeaking ? "text-emerald-400" : "text-neutral-500"
              )}
            >
              {isSpeaking ? `Input Detected (${level}%)` : "Speak to test"}
            </span>
          ) : (
            <span className="text-[11px] text-neutral-500">
              No audio stream
            </span>
          )}
        </div>
      </div>

      {/* Segmented LED VU Meter Bar */}
      <div className="flex items-center gap-1 w-full h-3.5 bg-neutral-900/90 rounded-md p-1 border border-neutral-800/80">
        {Array.from({ length: TOTAL_SEGMENTS }).map((_, idx) => {
          const isActive = idx < activeSegments;
          // Segments 0-9: Green, 10-13: Amber, 14-15: Red
          let activeColor = "bg-emerald-500 shadow-sm shadow-emerald-500/50";
          if (idx >= 10 && idx < 14) {
            activeColor = "bg-amber-400 shadow-sm shadow-amber-400/50";
          } else if (idx >= 14) {
            activeColor = "bg-rose-500 shadow-sm shadow-rose-500/50";
          }

          return (
            <div
              key={idx}
              className={cn(
                "flex-1 h-full rounded-xs transition-all duration-75",
                isActive ? activeColor : "bg-neutral-800/40"
              )}
            />
          );
        })}
      </div>
    </div>
  );
};
