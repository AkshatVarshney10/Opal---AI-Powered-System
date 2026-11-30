import { SourceDeviceStateProps } from "@/hooks/useMediaSources";
import { useStudioSettings } from "@/hooks/useStudioSettings";
import { Loader } from "../Loader";
import { AudioLiveMeter } from "../AudioLiveMeter";
import { Camera, ExternalLink, FlipHorizontal, Headphones, Monitor, Settings2, Video, VideoOff } from "lucide-react";
import { useEffect, useState } from "react";

type Props = {
  state: SourceDeviceStateProps;
  user:
    | ({
        subscription: {
          plan: "PRO" | "FREE";
        } | null;
        studio: {
          id: string;
          screen: string | null;
          camera: string | null;
          mic: string | null;
          plan: "PRO" | "FREE";
          preset: "HD" | "SD";
          userId: string;
        } | null;
      } & {
        id: string;
        email: string;
        firstName: string | null;
        lastName: string | null;
        createdAt: Date;
        clerkId: string;
      })
    | null;
};

const MediaConfiguration = ({ state, user }: Props) => {
  const [isCameraActive, setIsCameraActive] = useState(true);
  const [autoOpenVideo, setAutoOpenVideo] = useState(() => {
    return localStorage.getItem("opal_auto_open_video") !== "false";
  });

  const [cameraSettings, setCameraSettings] = useState(() => {
    return {
      size: localStorage.getItem("opal_camera_size") || "medium",
      shape: localStorage.getItem("opal_camera_shape") || "circle",
      mirror: localStorage.getItem("opal_camera_mirror") !== "false",
      border: localStorage.getItem("opal_camera_border") || "purple",
    };
  });

  const updateCameraSetting = (key: string, value: any) => {
    setCameraSettings((prev) => {
      const next = { ...prev, [key]: value };
      localStorage.setItem("opal_camera_size", next.size);
      localStorage.setItem("opal_camera_shape", next.shape);
      localStorage.setItem("opal_camera_mirror", String(next.mirror));
      localStorage.setItem("opal_camera_border", next.border);

      try {
        //@ts-ignore
        window.ipcRenderer?.send("update-webcam-settings", next);
      } catch {}

      return next;
    });
  };

  const handleToggleAutoOpen = (checked: boolean) => {
    setAutoOpenVideo(checked);
    localStorage.setItem("opal_auto_open_video", String(checked));
  };

  useEffect(() => {
    const handleSettingsUpdate = (_: any, newSettings: any) => {
      if (newSettings) {
        setCameraSettings((prev) => ({ ...prev, ...newSettings }));
      }
    };
    //@ts-ignore
    window.ipcRenderer?.on("webcam-settings-updated", handleSettingsUpdate);
    return () => {
      //@ts-ignore
      window.ipcRenderer?.off("webcam-settings-updated", handleSettingsUpdate);
    };
  }, []);

  useEffect(() => {
    const handleCameraState = (_: any, payload: { active: boolean }) => {
      setIsCameraActive(payload.active);
    };
    //@ts-ignore
    window.ipcRenderer?.on("camera-state", handleCameraState);
    return () => {
      //@ts-ignore
      window.ipcRenderer?.off("camera-state", handleCameraState);
    };
  }, []);

  const activeScreen = state.displays?.find(
    (screen) => screen.id === user?.studio?.screen
  );
  const activeAudio = state.audioInput?.find(
    (audio) => audio.deviceId === user?.studio?.mic
  );
  const { isPending, register, onPresent, watch } = useStudioSettings(
    user?.id || "",
    activeScreen?.id || state.displays?.[0]?.id || null,
    activeAudio?.deviceId || state.audioInput?.[0]?.deviceId || null,
    user?.studio?.preset || undefined,
    user?.subscription?.plan || undefined
  );

  const selectedAudioId = watch("audio") || activeAudio?.deviceId || state.audioInput?.[0]?.deviceId || null;

  return (
    <form className="flex h-full relative w-full flex-col gap-y-5">
      {isPending && (
        <div
          className="fixed z-50 w-full top-0
      left-0 right-0 bottom-0 rounded-2xl h-full bg-black/80 flex
      justify-center items-center"
        >
          <Loader />
        </div>
      )}
      <div className="flex gap-x-5 justify-center items-center">
        <Monitor fill="#575655" color="#57555" size={36} />
        <select
          {...register("screen")}
          className="outline-none cursor-pointer px-5 py-2 rounded-xl border-2 text-white border-[#575655] bg-transparent w-full"
        >
          {state.displays?.map((display) => (
            <option
              selected={activeScreen && activeScreen.id === display.id}
              key={display.id}
              value={display.id}
              className="bg-[#171717] cursor-pointer"
            >
              {display.name}
            </option>
          ))}
        </select>
      </div>
      <div className="flex gap-x-5 justify-center items-center">
        <Headphones color="#575655" size={36} />
        <select
          {...register("audio")}
          className="outline-none cursor-pointer px-5 py-2 rounded-xl border-2 text-white border-[#575655] bg-transparent w-full"
        >
          {state.audioInput?.map((audio) => (
            <option
              selected={activeAudio && activeAudio.deviceId === audio.deviceId}
              key={audio.deviceId}
              value={audio.deviceId}
              className="bg-[#171717] cursor-pointer"
            >
              {audio.label}
            </option>
          ))}
        </select>
      </div>
      <AudioLiveMeter deviceId={selectedAudioId} />
      <div className="flex gap-x-5 justify-center items-center">
        <Settings2 color="#575655" size={36} />
        <select
          {...register("preset")}
          className="outline-none cursor-pointer px-5 py-2 rounded-xl border-2 text-white border-[#575655] bg-transparent w-full"
        >
          <option
            disabled={user?.subscription?.plan === "FREE"}
            selected={onPresent === "HD" || user?.studio?.preset === "HD"}
            value={"HD"}
            className="bg-[#171717] cursor-pointer"
          >
            1080p {user?.subscription?.plan === "FREE" && "(upgrade to PRO plan)"}
          </option>
          <option
            disabled={user?.subscription?.plan === "FREE"}
            selected={onPresent === "SD" || user?.studio?.preset === "SD"}
            value={"SD"}
            className="bg-[#171717] cursor-pointer"
          >
            720p
          </option>
        </select>
      </div>
      <div className="flex gap-x-4 justify-between items-center px-3 py-3 rounded-xl border border-neutral-800 bg-[#171717]/80">
        <div className="flex items-center gap-3">
          {isCameraActive ? (
            <Video className="text-emerald-400" size={24} />
          ) : (
            <VideoOff className="text-neutral-500" size={24} />
          )}
          <div className="flex flex-col">
            <span className="text-sm font-medium text-neutral-200">Camera Feed</span>
            <span className="text-xs text-neutral-400">
              {isCameraActive ? "Camera is turned ON" : "Camera is turned OFF"}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            //@ts-ignore
            window.ipcRenderer?.send("toggle-webcam");
          }}
          className={`text-xs px-3.5 py-1.5 rounded-lg border font-medium transition-colors cursor-pointer ${
            isCameraActive
              ? "bg-red-950/40 border-red-800/80 text-red-300 hover:bg-red-900/60"
              : "bg-emerald-950/40 border-emerald-800/80 text-emerald-300 hover:bg-emerald-900/60"
          }`}
        >
          {isCameraActive ? "Turn Off Camera" : "Turn On Camera"}
        </button>
      </div>
      <div className="flex flex-col gap-3 p-3.5 rounded-xl border border-neutral-800 bg-[#171717]/80">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Camera className="text-purple-400" size={18} />
            <span className="text-xs font-semibold text-neutral-300 uppercase tracking-wider">
              Floating Camera Bubble
            </span>
          </div>
          <span className="text-[11px] text-neutral-400">
            {cameraSettings.size.toUpperCase()} • {cameraSettings.shape === "circle" ? "Circle" : "Rect"}
          </span>
        </div>

        {/* Size Presets */}
        <div className="flex items-center justify-between text-xs text-neutral-300">
          <span>Bubble Size:</span>
          <div className="flex items-center gap-1.5">
            {(["small", "medium", "large"] as const).map((sz) => (
              <button
                key={sz}
                type="button"
                onClick={() => updateCameraSetting("size", sz)}
                className={`px-2.5 py-1 rounded text-xs font-medium transition cursor-pointer border ${
                  cameraSettings.size === sz
                    ? "bg-purple-600 text-white border-purple-500 shadow-sm shadow-purple-600/30"
                    : "bg-neutral-900/80 text-neutral-400 border-neutral-800 hover:text-white"
                }`}
              >
                {sz === "small" ? "Small (140px)" : sz === "medium" ? "Medium (200px)" : "Large (300px)"}
              </button>
            ))}
          </div>
        </div>

        {/* Shape Presets */}
        <div className="flex items-center justify-between text-xs text-neutral-300">
          <span>Shape:</span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateCameraSetting("shape", "circle")}
              className={`px-3 py-1 rounded text-xs font-medium transition cursor-pointer border ${
                cameraSettings.shape === "circle"
                  ? "bg-purple-600 text-white border-purple-500 shadow-sm shadow-purple-600/30"
                  : "bg-neutral-900/80 text-neutral-400 border-neutral-800 hover:text-white"
              }`}
            >
              Circle (1:1)
            </button>
            <button
              type="button"
              onClick={() => updateCameraSetting("shape", "rounded-rect")}
              className={`px-3 py-1 rounded text-xs font-medium transition cursor-pointer border ${
                cameraSettings.shape === "rounded-rect"
                  ? "bg-purple-600 text-white border-purple-500 shadow-sm shadow-purple-600/30"
                  : "bg-neutral-900/80 text-neutral-400 border-neutral-800 hover:text-white"
              }`}
            >
              Rounded Rectangle (3:2)
            </button>
          </div>
        </div>

        {/* Mirror Mode & Border Styling */}
        <div className="flex items-center justify-between pt-1 border-t border-neutral-800/80 text-xs text-neutral-300">
          <div className="flex items-center gap-2">
            <FlipHorizontal size={14} className="text-neutral-400" />
            <span>Mirror Video:</span>
            <input
              type="checkbox"
              checked={cameraSettings.mirror}
              onChange={(e) => updateCameraSetting("mirror", e.target.checked)}
              className="w-3.5 h-3.5 rounded cursor-pointer accent-purple-600"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-neutral-400">Accent Ring:</span>
            <div className="flex items-center gap-1.5">
              {[
                { id: "purple", color: "bg-purple-500 border-purple-400", label: "Purple" },
                { id: "neon-blue", color: "bg-cyan-400 border-cyan-300", label: "Neon Blue" },
                { id: "emerald", color: "bg-emerald-400 border-emerald-300", label: "Emerald" },
                { id: "none", color: "bg-neutral-800 border-neutral-700", label: "None" },
              ].map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => updateCameraSetting("border", b.id)}
                  title={b.label}
                  className={`w-4 h-4 rounded-full border-2 transition cursor-pointer ${b.color} ${
                    cameraSettings.border === b.id ? "scale-125 ring-2 ring-white/50" : "opacity-60 hover:opacity-100"
                  }`}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="flex gap-x-4 justify-between items-center px-3 py-3 rounded-xl border border-neutral-800 bg-[#171717]/80">
        <div className="flex items-center gap-3">
          <ExternalLink className="text-purple-400" size={24} />
          <div className="flex flex-col">
            <span className="text-sm font-medium text-neutral-200">
              Browser Launch
            </span>
            <span className="text-xs text-neutral-400">
              Automatically open video in browser upon completion
            </span>
          </div>
        </div>
        <input
          type="checkbox"
          checked={autoOpenVideo}
          onChange={(e) => handleToggleAutoOpen(e.target.checked)}
          className="w-4 h-4 rounded cursor-pointer accent-purple-600 bg-neutral-900 border-neutral-700"
          title="Toggle auto-open in browser"
        />
      </div>
      <div className="flex flex-col gap-2 p-3 rounded-xl border border-neutral-800 bg-[#171717]/80">
        <span className="text-xs font-semibold text-neutral-300 uppercase tracking-wider">
          Global Keyboard Shortcuts
        </span>
        <div className="grid grid-cols-2 gap-2 text-xs text-neutral-400">
          <div className="flex items-center justify-between p-1.5 rounded bg-neutral-900/60 border border-neutral-800/80">
            <span>Start / Stop</span>
            <kbd className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200 font-mono text-[10px]">Ctrl+Shift+R</kbd>
          </div>
          <div className="flex items-center justify-between p-1.5 rounded bg-neutral-900/60 border border-neutral-800/80">
            <span>Pause / Resume</span>
            <kbd className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200 font-mono text-[10px]">Ctrl+Shift+P</kbd>
          </div>
          <div className="flex items-center justify-between p-1.5 rounded bg-neutral-900/60 border border-neutral-800/80">
            <span>Toggle Camera</span>
            <kbd className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200 font-mono text-[10px]">Ctrl+Shift+C</kbd>
          </div>
          <div className="flex items-center justify-between p-1.5 rounded bg-neutral-900/60 border border-neutral-800/80">
            <span>Mute / Unmute</span>
            <kbd className="px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-200 font-mono text-[10px]">Ctrl+Shift+M</kbd>
          </div>
        </div>
      </div>
    </form>
  );
};

export default MediaConfiguration;
