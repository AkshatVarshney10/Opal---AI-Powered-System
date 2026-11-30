"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import VideoRecorderIcon from "@/components/icons/video-recorder";
import {
  AlertCircle,
  Square,
  Play,
  X,
  ShieldAlert,
  Check,
  Loader2,
  Download,
  CheckCircle2,
  Server,
  RefreshCw,
  Mic,
  MicOff,
  ExternalLink,
} from "lucide-react";
import PaymentButton from "@/components/global/payment-button";
import axios from "axios";
import { useUser } from "@clerk/nextjs";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import Link from "next/link";

type Props = {
  className?: string;
};

export default function RecordVideoModal({ className }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [plan, setPlan] = useState<"PRO" | "FREE">("FREE");
  const [resolution, setResolution] = useState<"720p" | "1080p">("720p");
  const [micEnabled, setMicEnabled] = useState(true);
  const [isRecording, setIsRecording] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string>("");
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [downloadUrl, setDownloadUrl] = useState<string | null>(null);
  const [createdVideoId, setCreatedVideoId] = useState<string | null>(null);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [limitReached, setLimitReached] = useState(false);

  const { user } = useUser();
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();

  const workspaceId = (params?.workspaceId as string) || "";

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Clean up all media tracks and audio contexts
  const cleanupStreams = useCallback(() => {
    if (micStreamRef.current) {
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        if (audioContextRef.current.state !== "closed") {
          audioContextRef.current.close().catch(() => {});
        }
      } catch {}
      audioContextRef.current = null;
    }
  }, []);

  // Fetch current user subscription plan
  useEffect(() => {
    const fetchPlan = async () => {
      try {
        const res = await axios.get("/api/payment/status");
        if (res.data?.status === 200) {
          setPlan(res.data.isPro ? "PRO" : "FREE");
          if (!res.data.isPro) {
            setResolution("720p");
          }
        }
      } catch {
        setPlan("FREE");
        setResolution("720p");
      }
    };
    if (isOpen) {
      fetchPlan();
    }
  }, [isOpen]);

  // Clean up on component unmount
  useEffect(() => {
    return () => {
      cleanupStreams();
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [cleanupStreams]);

  // Handle countdown / elapsed timer
  useEffect(() => {
    if (isRecording) {
      timerRef.current = setInterval(() => {
        setElapsedSeconds((prev) => {
          const next = prev + 1;
          // Free plan 5-minute cap (300 seconds)
          if (plan === "FREE" && next >= 300) {
            stopRecording();
            setLimitReached(true);
            return 300;
          }
          return next;
        });
      }, 1000);
    } else {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [isRecording, plan]);

  const startRecording = async () => {
    setLimitReached(false);
    setElapsedSeconds(0);
    setUploadSuccess(false);
    setUploadError(null);
    setDownloadUrl(null);
    setCreatedVideoId(null);
    chunksRef.current = [];

    const maxW = resolution === "1080p" && plan === "PRO" ? 1920 : 1280;
    const maxH = resolution === "1080p" && plan === "PRO" ? 1080 : 720;

    try {
      // 1. Acquire microphone audio stream if mic is enabled
      let micStream: MediaStream | null = null;
      if (micEnabled && typeof navigator !== "undefined" && navigator.mediaDevices?.getUserMedia) {
        try {
          micStream = await navigator.mediaDevices.getUserMedia({
            audio: {
              echoCancellation: true,
              noiseSuppression: true,
              autoGainControl: true,
            },
          });
          micStreamRef.current = micStream;
        } catch (micErr: any) {
          console.warn("Microphone access could not be acquired:", micErr?.message || micErr);
          toast.info("Microphone was not granted. Recording screen with system audio.");
        }
      }

      // 2. Acquire screen/tab video & system audio stream
      const displayStream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          width: { max: maxW },
          height: { max: maxH },
          frameRate: { max: 30 },
        },
        audio: true, // Captures tab or system audio if shared by user
      });
      streamRef.current = displayStream;

      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = displayStream;
        videoPreviewRef.current.play().catch(() => {});
      }

      // If user clicks "Stop sharing" from the browser's native banner
      displayStream.getVideoTracks()[0].onended = () => {
        stopRecording();
      };

      // 3. Mix microphone and display audio into a single clean audio track using Web Audio API
      const audioTracks: MediaStreamTrack[] = [];
      const hasMic = Boolean(micStream && micStream.getAudioTracks().length > 0);
      const hasDisplayAudio = Boolean(displayStream.getAudioTracks().length > 0);

      const AudioContextClass =
        window.AudioContext || (window as any).webkitAudioContext;

      if (AudioContextClass && (hasMic || hasDisplayAudio)) {
        try {
          const audioCtx = new AudioContextClass();
          audioContextRef.current = audioCtx;
          const dest = audioCtx.createMediaStreamDestination();

          if (hasMic && micStream) {
            const micSource = audioCtx.createMediaStreamSource(micStream);
            micSource.connect(dest);
          }

          if (hasDisplayAudio) {
            const sysSource = audioCtx.createMediaStreamSource(displayStream);
            sysSource.connect(dest);
          }

          const mixedAudioTrack = dest.stream.getAudioTracks()[0];
          if (mixedAudioTrack) {
            audioTracks.push(mixedAudioTrack);
          }
        } catch (mixErr) {
          console.warn("AudioContext mixing failed, falling back to direct track combination:", mixErr);
          if (hasMic && micStream) {
            audioTracks.push(micStream.getAudioTracks()[0]);
          } else if (hasDisplayAudio) {
            audioTracks.push(displayStream.getAudioTracks()[0]);
          }
        }
      } else {
        if (hasMic && micStream) {
          audioTracks.push(micStream.getAudioTracks()[0]);
        } else if (hasDisplayAudio) {
          audioTracks.push(displayStream.getAudioTracks()[0]);
        }
      }

      // 4. Combine display video with the mixed audio track
      const combinedStream = new MediaStream([
        ...displayStream.getVideoTracks(),
        ...audioTracks,
      ]);

      // 5. Select supported mimeType with Opus audio codec for crisp sound
      const mimeTypes = [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm;codecs=h264,opus",
        "video/webm",
        "video/mp4",
      ];
      let chosenMimeType = "video/webm";
      for (const type of mimeTypes) {
        if (typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(type)) {
          chosenMimeType = type;
          break;
        }
      }

      const recorder = new MediaRecorder(combinedStream, {
        mimeType: chosenMimeType,
        audioBitsPerSecond: 128000,
        videoBitsPerSecond: resolution === "1080p" && plan === "PRO" ? 3000000 : 1500000,
      });

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onstop = async () => {
        setIsRecording(false);
        cleanupStreams();
        await handleRecordingFinished();
      };

      mediaRecorderRef.current = recorder;
      recorder.start(1000);
      setIsRecording(true);
    } catch (err: any) {
      console.error("Failed to start recording:", err);
      cleanupStreams();
      setIsRecording(false);
    }
  };

  const stopRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const cancelRecording = () => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    cleanupStreams();
    chunksRef.current = [];
    setIsRecording(false);
    setElapsedSeconds(0);
    setLimitReached(false);
    setUploadSuccess(false);
    setUploadError(null);
  };

  const handleCloseModal = async () => {
    setIsOpen(false);
    setUploadSuccess(false);
    setUploadError(null);
    setDownloadUrl(null);
    setCreatedVideoId(null);
    setElapsedSeconds(0);
    cleanupStreams();

    // Immediately invalidate and refetch queries so dashboard updates without full page refresh
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["user-videos"] }),
      queryClient.refetchQueries({ queryKey: ["user-videos"] }),
      queryClient.invalidateQueries({ queryKey: ["workspace-folders"] }),
      queryClient.invalidateQueries({ queryKey: ["user-workspaces"] }),
    ]);
    router.refresh();
  };

  const handleRecordingFinished = async () => {
    if (!chunksRef.current || chunksRef.current.length === 0) {
      toast.error("No video data was recorded.");
      return;
    }

    const recordedBlob = new Blob(chunksRef.current, { type: "video/webm" });
    const localBlobUrl = URL.createObjectURL(recordedBlob);
    setDownloadUrl(localBlobUrl);

    const expressUrl =
      process.env.NEXT_PUBLIC_EXPRESS_URL || "http://localhost:5000";
    const userId = user?.id || "anonymous";
    const timestamp = Date.now();
    const filename = `web-recording-${timestamp}-${userId.slice(0, 8)}.webm`;
    const title = `Recording ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString(
      [],
      { hour: "2-digit", minute: "2-digit" }
    )}`;

    setIsUploading(true);
    setUploadStatus("Uploading recording to Opal Media Server...");
    setUploadError(null);

    try {
      setUploadStatus("Processing video & generating AI metadata...");

      const response = await axios.post(
        `${expressUrl}/api/v1/videos/upload?process=true`,
        recordedBlob,
        {
          headers: {
            "Content-Type": "video/webm",
            "x-filename": filename,
            "x-userid": userId,
            "x-recordingid": filename,
            "x-workspaceid": workspaceId,
            "x-title": title,
          },
          timeout: 120000,
        }
      );

      if (response.status === 200 || response.status === 201) {
        setUploadSuccess(true);
        toast.success("Video processed and added to your workspace!");

        const newVideoId =
          response.data?.data?.videoId ||
          response.data?.videoId ||
          response.data?.data?.metadata?.videoId ||
          null;

        if (newVideoId) {
          setCreatedVideoId(newVideoId);
        }

        // Force immediate invalidation and refetch across queries
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["user-videos"] }),
          queryClient.refetchQueries({ queryKey: ["user-videos"] }),
          queryClient.invalidateQueries({ queryKey: ["user-archive-videos"] }),
          queryClient.invalidateQueries({ queryKey: ["workspace-folders"] }),
          queryClient.invalidateQueries({ queryKey: ["user-workspaces"] }),
          queryClient.invalidateQueries(),
        ]);
        router.refresh();
      } else {
        throw new Error(response.data?.message || "Failed to process video");
      }
    } catch (err: any) {
      console.warn("Express upload notice:", err?.message || err);
      const isNetworkError =
        err?.code === "ERR_NETWORK" ||
        err?.message?.includes("Network Error") ||
        err?.message?.includes("connect ECONNREFUSED");

      if (isNetworkError) {
        setUploadError(
          "Opal Express server is not currently running on http://localhost:5000. Start it with `npm start` in opal-express. Your recording is safely saved locally and ready to download below."
        );
      } else {
        setUploadError(
          err?.response?.data?.message ||
            err?.message ||
            "An error occurred while uploading. You can download your video below."
        );
      }
    } finally {
      setIsUploading(false);
    }
  };

  const formatSeconds = (sec: number) => {
    const m = Math.floor(sec / 60)
      .toString()
      .padStart(2, "0");
    const s = (sec % 60).toString().padStart(2, "0");
    return `${m}:${s}`;
  };

  // Remaining seconds for Free plan
  const remainingSeconds = Math.max(0, 300 - elapsedSeconds);

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!isRecording && !isUploading) {
          if (!open) {
            handleCloseModal();
          } else {
            setIsOpen(true);
          }
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          className={`bg-[#9D9D9D] hover:bg-[#858585] text-white flex items-center gap-2 ${
            className || ""
          }`}
        >
          <VideoRecorderIcon />
          <span className="flex items-center gap-2 max-md:hidden">Record</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl bg-[#141414] border border-[#2A2A2A] text-white p-6 rounded-2xl shadow-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <span>Opal Video Studio</span>
              <span
                className={`text-xs px-2.5 py-0.5 rounded-full font-bold uppercase tracking-wider ${
                  plan === "PRO"
                    ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                    : "bg-purple-500/20 text-purple-400 border border-purple-500/30"
                }`}
              >
                {plan === "PRO" ? "Pro Plan" : "Free Plan"}
              </span>
            </DialogTitle>
          </div>
        </DialogHeader>

        {/* Plan Limits Banner */}
        {plan === "FREE" ? (
          <div className="bg-[#1C1625] border border-[#7928CA]/40 rounded-xl p-3 text-xs flex items-center justify-between gap-3 text-[#D0D0D0]">
            <div className="flex items-center gap-2">
              <AlertCircle size={16} className="text-[#FF0080]" />
              <span>Free Plan: 5-minute recording limit (720p max resolution).</span>
            </div>
            <PaymentButton
              text="Upgrade to Pro"
              className="h-7 text-xs px-3 bg-gradient-to-r from-[#7928CA] to-[#FF0080] text-white font-semibold"
            />
          </div>
        ) : (
          <div className="bg-[#142219] border border-emerald-500/30 rounded-xl p-3 text-xs flex items-center gap-2 text-emerald-300">
            <Check size={16} className="text-emerald-400" />
            <span>Pro Plan Active: Unlimited duration recording up to 1080p Full HD unlocked.</span>
          </div>
        )}

        {/* Main Display: Video Preview / Uploading / Success Screen */}
        <div className="relative bg-[#0A0A0A] border border-[#222] rounded-xl h-60 flex items-center justify-center overflow-hidden">
          {isUploading ? (
            <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
              <Loader2 className="w-10 h-10 text-purple-500 animate-spin" />
              <p className="text-sm font-medium text-white">{uploadStatus}</p>
              <p className="text-xs text-[#888]">
                FFmpeg is preparing your thumbnail, speech transcription, and AI summary...
              </p>
            </div>
          ) : uploadSuccess ? (
            <div className="flex flex-col items-center justify-center p-6 text-center space-y-3">
              <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
                <CheckCircle2 size={28} />
              </div>
              <h3 className="text-base font-bold text-white">
                Recording Processed & Saved!
              </h3>
              <p className="text-xs text-[#999] max-w-sm">
                Your video has been added to this workspace with audio, AI transcription and thumbnail.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                {downloadUrl && (
                  <a
                    href={downloadUrl}
                    download={`opal-recording-${Date.now()}.webm`}
                    className="inline-flex items-center gap-1.5 text-xs bg-[#222] hover:bg-[#333] border border-[#333] text-white px-3 py-1.5 rounded-lg"
                  >
                    <Download size={13} />
                    Download WebM
                  </a>
                )}
                {createdVideoId && (
                  <Link
                    href={`/preview/${createdVideoId}`}
                    target="_blank"
                    className="inline-flex items-center gap-1 text-xs h-8 bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 rounded-lg font-medium transition"
                  >
                    <ExternalLink size={13} />
                    Watch Video
                  </Link>
                )}
                <Button
                  onClick={handleCloseModal}
                  className="text-xs h-8 bg-purple-600 hover:bg-purple-700 text-white px-4"
                >
                  View in Workspace
                </Button>
              </div>
            </div>
          ) : isRecording ? (
            <video
              ref={videoPreviewRef}
              autoPlay
              muted
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="text-center text-[#666] text-sm p-4">
              <p className="font-medium text-[#888]">Camera / Desktop Screen Preview</p>
              <p className="text-xs text-[#555] mt-1">
                Click Start Recording to select a screen, browser tab, or app window
              </p>
            </div>
          )}

          {/* Real-time Timer Badge during recording */}
          {isRecording && (
            <div className="absolute top-3 left-3 bg-black/80 backdrop-blur-md px-3 py-1 rounded-full border border-red-500/40 flex items-center gap-2 text-xs font-mono">
              <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-ping" />
              <span className="text-white">
                {plan === "FREE"
                  ? `Remaining: ${formatSeconds(remainingSeconds)}`
                  : `Elapsed: ${formatSeconds(elapsedSeconds)}`}
              </span>
              {micEnabled && (
                <span className="flex items-center gap-1 text-[10px] text-emerald-400 pl-1 border-l border-white/20">
                  <Mic size={11} />
                  Mic On
                </span>
              )}
            </div>
          )}
        </div>

        {/* Limit Reached Warning Alert */}
        {limitReached && (
          <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs text-red-300 flex items-start gap-2.5">
            <ShieldAlert size={16} className="text-red-400 mt-0.5 flex-shrink-0" />
            <div>
              <p className="font-semibold text-red-200">5-Minute Free Limit Reached</p>
              <p className="mt-0.5 text-red-300/90 leading-relaxed">
                You&apos;ve reached the 5-minute recording limit on the Free plan. Upgrade to Pro for unlimited recording.
              </p>
              <div className="mt-2.5">
                <PaymentButton
                  text="Upgrade to Pro (₹499)"
                  className="h-8 text-xs px-4 bg-gradient-to-r from-[#7928CA] to-[#FF0080] text-white"
                />
              </div>
            </div>
          </div>
        )}

        {/* Upload Warning / Error Screen if Express is offline */}
        {uploadError && !isUploading && (
          <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-3 text-xs text-amber-200 flex items-start gap-2.5">
            <Server size={18} className="text-amber-400 mt-0.5 flex-shrink-0" />
            <div className="flex-1">
              <p className="font-semibold text-amber-300">
                Opal Express Server Notice
              </p>
              <p className="mt-0.5 text-amber-200/90 leading-relaxed">
                {uploadError}
              </p>
              {downloadUrl && (
                <div className="mt-2.5 flex items-center gap-2">
                  <a
                    href={downloadUrl}
                    download={`opal-recording-${Date.now()}.webm`}
                    className="inline-flex items-center gap-1.5 text-xs bg-amber-500/20 hover:bg-amber-500/30 border border-amber-500/40 text-amber-200 px-3 py-1.5 rounded-lg font-medium"
                  >
                    <Download size={13} />
                    Download Video (.webm)
                  </a>
                  <Button
                    variant="ghost"
                    onClick={handleRecordingFinished}
                    className="h-7 text-xs text-[#AAA] hover:text-white"
                  >
                    <RefreshCw size={12} className="mr-1" />
                    Retry Upload
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Recording Settings (Microphone & Resolution) */}
        {!isRecording && !isUploading && !uploadSuccess && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs pt-2 border-t border-[#222]">
            {/* Microphone Toggle */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setMicEnabled(!micEnabled)}
                className={`px-3 py-1.5 rounded-lg border font-medium flex items-center gap-1.5 transition ${
                  micEnabled
                    ? "bg-purple-950/60 border-purple-500/50 text-purple-200"
                    : "bg-transparent border-[#333] text-[#777] hover:text-white"
                }`}
                title={micEnabled ? "Microphone audio enabled" : "Microphone audio muted"}
              >
                {micEnabled ? (
                  <Mic size={14} className="text-emerald-400" />
                ) : (
                  <MicOff size={14} className="text-red-400" />
                )}
                <span>Mic: {micEnabled ? "Enabled" : "Muted"}</span>
              </button>
            </div>

            {/* Resolution Selector */}
            <div className="flex items-center gap-2">
              <span className="text-[#888]">Quality:</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setResolution("720p")}
                  className={`px-2.5 py-1 rounded-lg border font-medium ${
                    resolution === "720p"
                      ? "bg-[#252525] border-purple-500 text-white"
                      : "bg-transparent border-[#333] text-[#777]"
                  }`}
                >
                  720p
                </button>
                <button
                  type="button"
                  disabled={plan === "FREE"}
                  onClick={() => plan === "PRO" && setResolution("1080p")}
                  className={`px-2.5 py-1 rounded-lg border font-medium ${
                    resolution === "1080p"
                      ? "bg-[#252525] border-purple-500 text-white"
                      : plan === "FREE"
                      ? "opacity-40 cursor-not-allowed border-[#222] text-[#555]"
                      : "bg-transparent border-[#333] text-[#777]"
                  }`}
                >
                  1080p {plan === "FREE" && "(Pro)"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Action Controls */}
        <div className="flex justify-end gap-3 pt-2">
          {isRecording ? (
            <>
              <Button
                variant="outline"
                onClick={cancelRecording}
                className="border-[#333] hover:bg-[#222] text-white text-xs h-9"
              >
                <X size={14} className="mr-1.5" />
                Cancel
              </Button>
              <Button
                onClick={stopRecording}
                className="bg-red-600 hover:bg-red-700 text-white text-xs h-9 flex items-center gap-1.5"
              >
                <Square size={14} />
                Stop Recording
              </Button>
            </>
          ) : uploadSuccess ? (
            <div className="flex items-center gap-2">
              <Button
                onClick={() => {
                  setUploadSuccess(false);
                  setDownloadUrl(null);
                  setCreatedVideoId(null);
                  setElapsedSeconds(0);
                }}
                className="bg-[#222] hover:bg-[#333] text-white text-xs h-9"
              >
                Record Another
              </Button>
              <Button
                onClick={handleCloseModal}
                className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-9"
              >
                Done
              </Button>
            </div>
          ) : (
            <Button
              disabled={isUploading}
              onClick={startRecording}
              className="bg-gradient-to-r from-[#7928CA] to-[#FF0080] hover:opacity-90 text-white text-xs font-semibold h-9 flex items-center gap-1.5 px-5"
            >
              <Play size={14} />
              Start Recording
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
