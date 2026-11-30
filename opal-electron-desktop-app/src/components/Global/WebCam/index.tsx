import { useEffect, useRef, useState } from "react";
import {
  Circle,
  FlipHorizontal,
  Maximize2,
  Square,
  Video,
  VideoOff,
  X,
} from "lucide-react";
import { cn } from "@/lib/utils";

type CameraSize = "small" | "medium" | "large";
type CameraShape = "circle" | "rounded-rect";
type CameraBorder = "purple" | "neon-blue" | "emerald" | "none";

export interface CameraSettings {
  size: CameraSize;
  shape: CameraShape;
  mirror: boolean;
  border: CameraBorder;
}

const SIZE_DIMENSIONS: Record<CameraShape, Record<CameraSize, { width: number; height: number }>> = {
  circle: {
    small: { width: 140, height: 140 },
    medium: { width: 200, height: 200 },
    large: { width: 300, height: 300 },
  },
  "rounded-rect": {
    small: { width: 180, height: 120 },
    medium: { width: 250, height: 165 },
    large: { width: 330, height: 220 },
  },
};

const WebCam = () => {
  const camElement = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [isActive, setIsActive] = useState<boolean>(true);

  // Customization states
  const [settings, setSettings] = useState<CameraSettings>(() => {
    return {
      size: (localStorage.getItem("opal_camera_size") as CameraSize) || "medium",
      shape: (localStorage.getItem("opal_camera_shape") as CameraShape) || "circle",
      mirror: localStorage.getItem("opal_camera_mirror") !== "false",
      border: (localStorage.getItem("opal_camera_border") as CameraBorder) || "purple",
    };
  });

  // Apply window resize when size or shape changes
  useEffect(() => {
    const dim = SIZE_DIMENSIONS[settings.shape][settings.size];
    try {
      //@ts-ignore
      window.ipcRenderer?.send("resize-webcam", dim);
    } catch (err) {
      console.warn("Could not send resize-webcam IPC:", err);
    }
  }, [settings.size, settings.shape]);

  // Sync settings with localStorage and broadcast IPC
  const updateSettings = (newSettings: Partial<CameraSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      localStorage.setItem("opal_camera_size", updated.size);
      localStorage.setItem("opal_camera_shape", updated.shape);
      localStorage.setItem("opal_camera_mirror", String(updated.mirror));
      localStorage.setItem("opal_camera_border", updated.border);

      try {
        //@ts-ignore
        window.ipcRenderer?.send("update-webcam-settings", updated);
      } catch {}

      return updated;
    });
  };

  // Listen for settings update from MediaConfiguration / main process
  useEffect(() => {
    const handleSettingsUpdate = (_: any, newSettings: CameraSettings) => {
      if (newSettings) {
        setSettings((prev) => ({ ...prev, ...newSettings }));
      }
    };

    //@ts-ignore
    window.ipcRenderer?.on("webcam-settings-updated", handleSettingsUpdate);
    return () => {
      //@ts-ignore
      window.ipcRenderer?.off("webcam-settings-updated", handleSettingsUpdate);
    };
  }, []);

  const startWebCam = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: "user",
        },
        audio: false,
      });

      streamRef.current = stream;

      if (camElement.current) {
        camElement.current.srcObject = stream;
        await camElement.current.play();
      }
      setIsActive(true);
    } catch (err) {
      console.warn("Could not start webcam stream:", err);
      setIsActive(false);
    }
  };

  const stopWebCam = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (camElement.current) {
      camElement.current.srcObject = null;
    }
    setIsActive(false);
  };

  const toggleCamera = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isActive) {
      stopWebCam();
    } else {
      startWebCam();
    }
  };

  const handleClose = (e: React.MouseEvent) => {
    e.stopPropagation();
    stopWebCam();
    try {
      //@ts-ignore
      window.ipcRenderer?.send("hide-webcam");
    } catch (err) {
      console.warn("Failed to notify main process to hide webcam:", err);
    }
  };

  // Quick action helpers
  const cycleSize = (e: React.MouseEvent) => {
    e.stopPropagation();
    const sizes: CameraSize[] = ["small", "medium", "large"];
    const nextIdx = (sizes.indexOf(settings.size) + 1) % sizes.length;
    updateSettings({ size: sizes[nextIdx] });
  };

  const toggleShape = (e: React.MouseEvent) => {
    e.stopPropagation();
    updateSettings({
      shape: settings.shape === "circle" ? "rounded-rect" : "circle",
    });
  };

  const toggleMirror = (e: React.MouseEvent) => {
    e.stopPropagation();
    updateSettings({ mirror: !settings.mirror });
  };

  useEffect(() => {
    startWebCam();

    const handleStop = () => stopWebCam();
    const handleStart = () => startWebCam();

    //@ts-ignore
    window.ipcRenderer?.on("stop-camera", handleStop);
    //@ts-ignore
    window.ipcRenderer?.on("start-camera", handleStart);

    return () => {
      //@ts-ignore
      window.ipcRenderer?.off("stop-camera", handleStop);
      //@ts-ignore
      window.ipcRenderer?.off("start-camera", handleStart);
      stopWebCam();
    };
  }, []);

  const getBorderClass = (border: CameraBorder) => {
    switch (border) {
      case "purple":
        return "border-2 border-purple-500 shadow-lg shadow-purple-500/30";
      case "neon-blue":
        return "border-2 border-cyan-400 shadow-lg shadow-cyan-400/30";
      case "emerald":
        return "border-2 border-emerald-400 shadow-lg shadow-emerald-400/30";
      case "none":
      default:
        return "border-0 shadow-2xl";
    }
  };

  const isCircle = settings.shape === "circle";

  return (
    <div
      className={cn(
        "relative group w-full h-full flex items-center justify-center overflow-hidden transition-all duration-200 select-none",
        isCircle ? "rounded-full" : "rounded-2xl"
      )}
    >
      {isActive ? (
        <video
          ref={camElement}
          muted
          playsInline
          style={{
            transform: settings.mirror ? "scaleX(-1)" : "none",
          }}
          className={cn(
            "w-full h-full draggable object-cover bg-black transition-transform duration-150",
            isCircle ? "rounded-full" : "rounded-2xl",
            getBorderClass(settings.border)
          )}
        />
      ) : (
        <div
          className={cn(
            "w-full h-full bg-neutral-900 border-2 border-dashed border-neutral-700 flex flex-col items-center justify-center text-neutral-400 p-2",
            isCircle ? "rounded-full" : "rounded-2xl"
          )}
        >
          <VideoOff size={24} />
          <span className="text-[10px] mt-1 text-center font-medium">Camera Off</span>
        </div>
      )}

      {/* Floating Hover Controls Overlay */}
      <div
        className={cn(
          "absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-1.5 z-50",
          isCircle ? "rounded-full" : "rounded-2xl"
        )}
      >
        {/* Toggle Size */}
        <button
          onClick={cycleSize}
          title={`Cycle Size (${settings.size.toUpperCase()})`}
          className="p-1.5 rounded-full bg-neutral-800/90 hover:bg-neutral-700 text-white border border-neutral-600 shadow transition"
        >
          <Maximize2 size={12} />
        </button>

        {/* Toggle Shape */}
        <button
          onClick={toggleShape}
          title={isCircle ? "Switch to Rounded Rect" : "Switch to Circle"}
          className="p-1.5 rounded-full bg-neutral-800/90 hover:bg-neutral-700 text-white border border-neutral-600 shadow transition"
        >
          {isCircle ? <Square size={12} /> : <Circle size={12} />}
        </button>

        {/* Toggle Mirror */}
        <button
          onClick={toggleMirror}
          title={settings.mirror ? "Mirror: ON (Click to unflip)" : "Mirror: OFF (Click to flip)"}
          className={cn(
            "p-1.5 rounded-full border shadow transition",
            settings.mirror
              ? "bg-purple-600 text-white border-purple-400"
              : "bg-neutral-800/90 hover:bg-neutral-700 text-neutral-300 border-neutral-600"
          )}
        >
          <FlipHorizontal size={12} />
        </button>

        {/* Turn Off Stream */}
        <button
          onClick={toggleCamera}
          title={isActive ? "Turn Camera Off" : "Turn Camera On"}
          className="p-1.5 rounded-full bg-neutral-800/90 hover:bg-neutral-700 text-white border border-neutral-600 shadow transition"
        >
          {isActive ? <VideoOff size={12} /> : <Video size={12} />}
        </button>

        {/* Close Bubble */}
        <button
          onClick={handleClose}
          title="Close Camera Bubble (Ctrl+Shift+C)"
          className="p-1.5 rounded-full bg-red-600/90 hover:bg-red-700 text-white border border-red-500 shadow transition"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  );
};

export default WebCam;
