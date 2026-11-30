import {
  onStopRecording,
  onPauseRecording,
  onResumeRecording,
  selectSources,
  StartRecording,
  toggleMicrophoneMute,
  getMicrophoneMuteState,
  subscribeProcessingProgress,
} from "@/lib/recorder";
import { cn, videoRecordingTime } from "@/lib/utils";
import {
  Cast,
  Mic,
  MicOff,
  Pause,
  Play,
  Square,
  Video,
  VideoOff,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

const StudioTray = () => {
  const videoElement = useRef<HTMLVideoElement | null>(null);

  const [preview, setPreview] = useState(false);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isMicMuted, setIsMicMuted] = useState(false);
  const [onTimer, setOnTimer] = useState<string>("00:00:00");
  const [elapsedMs, setElapsedMs] = useState<number>(0);
  const [recording, setRecording] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const [processingState, setProcessingState] = useState<{
    isProcessing: boolean;
    step: string;
    progress: number;
    message: string;
  } | null>(null);
  const [onSources, setOnSources] = useState<
    | {
        screen: string;
        id: string;
        audio: string;
        preset: "HD" | "SD";
        plan: "PRO" | "FREE";
      }
    | undefined
  >(undefined);

  // References to keep latest states accessible inside IPC hotkey handlers
  const recordingRef = useRef(recording);
  const isPausedRef = useRef(isPaused);
  const onSourcesRef = useRef(onSources);

  useEffect(() => {
    recordingRef.current = recording;
  }, [recording]);

  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  useEffect(() => {
    onSourcesRef.current = onSources;
  }, [onSources]);

  // Subscribe to real-time stepped video processing progress events
  useEffect(() => {
    const unsubscribe = subscribeProcessingProgress((data) => {
      if (data.progress < 100) {
        setProcessingState({
          isProcessing: true,
          step: data.step,
          progress: data.progress,
          message: data.message || "",
        });
      } else {
        setProcessingState({
          isProcessing: true,
          step: "completed",
          progress: 100,
          message: "Processing completed!",
        });
        const timer = setTimeout(() => {
          setProcessingState(null);
        }, 2500);
        return () => clearTimeout(timer);
      }
    });

    return () => {
      unsubscribe();
    };
  }, []);

  // Listen for camera state from main process
  useEffect(() => {
    const handleCameraState = (_: any, payload: { active: boolean }) => {
      setIsCameraOn(payload.active);
    };
    //@ts-ignore
    window.ipcRenderer?.on("camera-state", handleCameraState);
    return () => {
      //@ts-ignore
      window.ipcRenderer?.off("camera-state", handleCameraState);
    };
  }, []);

  const toggleCamera = () => {
    //@ts-ignore
    window.ipcRenderer?.send("toggle-webcam");
  };

  // Toggle mic mute
  const handleToggleMic = () => {
    const res = toggleMicrophoneMute();
    if (res.success) {
      setIsMicMuted(res.muted);
      toast.info(res.muted ? "🔇 Microphone muted" : "🎙️ Microphone unmuted");
    } else {
      toast.warning("No active microphone in this recording session");
    }
  };

  // Start recording
  const handleStartRecording = () => {
    const sources = onSourcesRef.current;
    if (!sources) return;
    setRecording(true);
    setIsPaused(false);
    setElapsedMs(0);
    setOnTimer("00:00:00");
    setIsMicMuted(getMicrophoneMuteState());
    StartRecording({
      audio: sources.audio,
      id: sources.id,
      screen: sources.screen,
      preset: sources.preset,
    });
  };

  // Toggle pause / resume
  const handleTogglePause = () => {
    if (!recordingRef.current) return;

    if (isPausedRef.current) {
      // Resume
      const ok = onResumeRecording();
      if (ok) {
        setIsPaused(false);
        toast.info("Recording resumed");
      }
    } else {
      // Pause
      const ok = onPauseRecording();
      if (ok) {
        setIsPaused(true);
        toast.info("Recording paused");
      }
    }
  };

  // Stop recording
  const handleStopRecording = () => {
    setRecording(false);
    setIsPaused(false);
    setElapsedMs(0);
    setOnTimer("00:00:00");
    onStopRecording();
  };

  // Register Global Hotkey IPC listeners from Main Process
  useEffect(() => {
    const handleHotkeyRecording = () => {
      if (recordingRef.current) {
        handleStopRecording();
        toast.info("Recording stopped (Ctrl+Shift+R)");
      } else {
        handleStartRecording();
        toast.info("Recording started (Ctrl+Shift+R)");
      }
    };

    const handleHotkeyPause = () => {
      if (recordingRef.current) {
        handleTogglePause();
      } else {
        toast.info("Start recording first to pause (Ctrl+Shift+R)");
      }
    };

    const handleHotkeyMute = () => {
      handleToggleMic();
    };

    //@ts-ignore
    window.ipcRenderer?.on("hotkey-toggle-recording", handleHotkeyRecording);
    //@ts-ignore
    window.ipcRenderer?.on("hotkey-toggle-pause", handleHotkeyPause);
    //@ts-ignore
    window.ipcRenderer?.on("hotkey-toggle-mute", handleHotkeyMute);

    return () => {
      //@ts-ignore
      window.ipcRenderer?.off("hotkey-toggle-recording", handleHotkeyRecording);
      //@ts-ignore
      window.ipcRenderer?.off("hotkey-toggle-pause", handleHotkeyPause);
      //@ts-ignore
      window.ipcRenderer?.off("hotkey-toggle-mute", handleHotkeyMute);
    };
  }, []);

  // Listen for profile data and request cached sources on mount
  useEffect(() => {
    const handleProfile = (_: any, payload: any) => {
      console.log("StudioTray received sources profile:", payload);
      setOnSources(payload);
    };

    //@ts-ignore
    window.ipcRenderer?.on("profile-received", handleProfile);
    //@ts-ignore
    window.ipcRenderer?.send("request-sources");

    return () => {
      //@ts-ignore
      window.ipcRenderer?.off("profile-received", handleProfile);
    };
  }, []);

  // Set up media sources for the preview
  useEffect(() => {
    if (onSources && onSources.screen) selectSources(onSources, videoElement);
  }, [onSources, preview]);

  // Accurate timer management: ticks only while recording and NOT paused
  useEffect(() => {
    if (!recording || isPaused) return;

    const interval = setInterval(() => {
      setElapsedMs((prev) => {
        const next = prev + 1000;
        const formatted = videoRecordingTime(next);

        // Plan restriction check (5 min on Free)
        if (onSources?.plan === "FREE" && formatted.minute === "05") {
          setRecording(false);
          setIsPaused(false);
          setElapsedMs(0);
          setOnTimer("00:00:00");
          onStopRecording();
          toast.warning(
            "You've reached the 5-minute recording limit on the Free plan. Upgrade to Pro for unlimited recording."
          );
        }

        setOnTimer(formatted.length);
        return next;
      });
    }, 1000);

    return () => clearInterval(interval);
  }, [recording, isPaused, onSources?.plan]);

  // UI Rendering
  return !onSources ? (
    <div className="text-xs text-white/50 p-2 text-center">Loading sources...</div>
  ) : (
    <div className="flex flex-col justify-end gap-y-3 draggable select-none">
      {preview && (
        <video
          autoPlay
          ref={videoElement}
          className={cn("w-6/12 border-2 self-end rounded-lg overflow-hidden")}
        />
      )}
      <div className="rounded-full flex justify-between items-center px-4 h-16 w-full border border-white/20 bg-[#171717]/95 backdrop-blur-md draggable shadow-xl">
        {/* Record trigger / Status indicator with timer OR live processing progress bar */}
        <div className="flex items-center gap-2 non-draggable min-w-[150px]">
          {processingState?.isProcessing ? (
            <div className="flex flex-col gap-1 w-full max-w-[190px]">
              <div className="flex items-center justify-between text-[11px] font-semibold">
                <span className="flex items-center gap-1.5 text-purple-400 capitalize truncate">
                  <span className="h-1.5 w-1.5 rounded-full bg-purple-400 animate-pulse" />
                  {processingState.step.replace(/_/g, " ")}
                </span>
                <span className="font-mono text-white text-xs">{processingState.progress}%</span>
              </div>
              <div className="w-full h-1.5 bg-neutral-800 rounded-full overflow-hidden border border-white/10">
                <div
                  className="h-full bg-gradient-to-r from-blue-500 via-purple-500 to-emerald-400 rounded-full transition-all duration-300 ease-out"
                  style={{ width: `${processingState.progress}%` }}
                />
              </div>
            </div>
          ) : !recording ? (
            <button
              type="button"
              onClick={handleStartRecording}
              title="Start Recording (Ctrl+Shift+R)"
              className="w-7 h-7 rounded-full bg-red-500 hover:bg-red-400 hover:scale-105 transition-all flex items-center justify-center cursor-pointer shadow-md shadow-red-500/30"
            />
          ) : (
            <div className="flex items-center gap-1.5" data-elapsed={elapsedMs}>
              <span
                className={cn(
                  "w-3 h-3 rounded-full",
                  isPaused
                    ? "bg-amber-400"
                    : "bg-red-500 animate-pulse shadow-sm shadow-red-500"
                )}
              />
              <span
                className={cn(
                  "text-xs font-mono font-semibold",
                  isPaused ? "text-amber-300" : "text-white"
                )}
              >
                {onTimer}
                {isPaused && (
                  <span className="text-[10px] uppercase ml-1 opacity-80">
                    [Paused]
                  </span>
                )}
              </span>
            </div>
          )}
        </div>

        {/* Action controls */}
        <div className="flex items-center gap-3 non-draggable">
          {/* Pause / Resume button */}
          {recording ? (
            <button
              type="button"
              onClick={handleTogglePause}
              title={isPaused ? "Resume Recording (Ctrl+Shift+P)" : "Pause Recording (Ctrl+Shift+P)"}
              className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer flex items-center justify-center"
            >
              {isPaused ? (
                <Play
                  size={24}
                  className="text-green-400 fill-green-400 hover:scale-110 transition"
                />
              ) : (
                <Pause
                  size={24}
                  className="text-amber-400 fill-amber-400 hover:scale-110 transition"
                />
              )}
            </button>
          ) : (
            <button
              type="button"
              disabled
              title="Pause (start recording first)"
              className="p-1 opacity-30 cursor-not-allowed"
            >
              <Pause size={24} className="text-neutral-500 fill-neutral-500" />
            </button>
          )}

          {/* Stop Button */}
          {recording && (
            <button
              type="button"
              onClick={handleStopRecording}
              title="Stop & Save Recording (Ctrl+Shift+R)"
              className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer flex items-center justify-center"
            >
              <Square
                size={22}
                className="text-red-500 fill-red-500 hover:scale-110 transition"
              />
            </button>
          )}

          {/* Microphone Mute / Unmute Toggle */}
          <button
            type="button"
            onClick={handleToggleMic}
            title={isMicMuted ? "Unmute Microphone (Ctrl+Shift+M)" : "Mute Microphone (Ctrl+Shift+M)"}
            className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer flex items-center justify-center"
          >
            {isMicMuted ? (
              <MicOff size={22} className="text-amber-400 hover:scale-110 transition" />
            ) : (
              <Mic size={22} className="text-neutral-400 hover:text-white transition" />
            )}
          </button>

          {/* Preview Toggle */}
          <button
            type="button"
            onClick={() => setPreview((prev) => !prev)}
            title="Toggle Recording Preview"
            className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer flex items-center justify-center"
          >
            <Cast
              size={22}
              className={cn(
                "transition",
                preview ? "text-purple-400" : "text-neutral-400 hover:text-white"
              )}
            />
          </button>

          {/* Webcam Toggle */}
          <button
            type="button"
            onClick={toggleCamera}
            title={isCameraOn ? "Turn Camera Off (Ctrl+Shift+C)" : "Turn Camera On (Ctrl+Shift+C)"}
            className="p-1 rounded-full hover:bg-white/10 transition cursor-pointer flex items-center justify-center"
          >
            {isCameraOn ? (
              <Video
                size={22}
                className="text-white hover:text-red-400 transition"
              />
            ) : (
              <VideoOff
                size={22}
                className="text-neutral-500 hover:text-white transition"
              />
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default StudioTray;
