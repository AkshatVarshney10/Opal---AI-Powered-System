"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  UploadIcon,
  AlertCircle,
  CheckCircle2,
  Loader2,
  FileVideo,
  X,
  Server,
  Sparkles,
  ShieldAlert,
} from "lucide-react";
import PaymentButton from "@/components/global/payment-button";
import { useUser } from "@clerk/nextjs";
import { useParams, useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import axios from "axios";
import { toast } from "sonner";

type Props = {
  className?: string;
};

export default function UploadVideoModal({ className }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [plan, setPlan] = useState<"PRO" | "FREE">("FREE");
  const [file, setFile] = useState<File | null>(null);
  const [title, setTitle] = useState("");
  const [duration, setDuration] = useState<number | null>(null);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadStatus, setUploadStatus] = useState("");
  const [uploadProgress, setUploadProgress] = useState(0);
  const [uploadSuccess, setUploadSuccess] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null);

  const { user } = useUser();
  const params = useParams();
  const router = useRouter();
  const queryClient = useQueryClient();

  const workspaceId = (params?.workspaceId as string) || "";

  // Fetch plan status when opening modal
  useEffect(() => {
    const fetchPlan = async () => {
      try {
        const res = await axios.get("/api/payment/status");
        if (res.data?.status === 200) {
          setPlan(res.data.isPro ? "PRO" : "FREE");
        }
      } catch {
        setPlan("FREE");
      }
    };
    if (isOpen) {
      fetchPlan();
    }
  }, [isOpen]);

  const resetState = async () => {
    const wasSuccess = uploadSuccess;
    setFile(null);
    setTitle("");
    setDuration(null);
    setIsUploading(false);
    setUploadStatus("");
    setUploadProgress(0);
    setUploadSuccess(false);
    setUploadError(null);
    setIsDragOver(false);
    if (wasSuccess) {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["user-videos"] }),
        queryClient.refetchQueries({ queryKey: ["user-videos"] }),
        queryClient.invalidateQueries({ queryKey: ["workspace-folders"] }),
        queryClient.invalidateQueries({ queryKey: ["user-workspaces"] }),
      ]);
      router.refresh();
    }
  };

  const handleFileSelection = (selectedFile: File) => {
    if (!selectedFile) return;

    if (!selectedFile.type.startsWith("video/") && !selectedFile.name.match(/\.(mp4|webm|mov|mkv|avi)$/i)) {
      toast.error("Please select a valid video file (.mp4, .webm, .mov, etc.)");
      return;
    }

    setFile(selectedFile);
    setUploadError(null);
    setUploadSuccess(false);

    // Default title from file name without extension
    const cleanName = selectedFile.name.replace(/\.[^/.]+$/, "").replace(/[-_]/g, " ");
    setTitle(cleanName.charAt(0).toUpperCase() + cleanName.slice(1));

    // Probe duration using temporary object URL
    const probeVideo = document.createElement("video");
    probeVideo.preload = "metadata";
    probeVideo.src = URL.createObjectURL(selectedFile);
    probeVideo.onloadedmetadata = () => {
      setDuration(probeVideo.duration);
      URL.revokeObjectURL(probeVideo.src);
    };
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelection(e.dataTransfer.files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = () => {
    setIsDragOver(false);
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error("Please select a video file to upload");
      return;
    }

    // Plan duration check: Free plan max 5 minutes (300s + 5s tolerance)
    if (plan === "FREE" && duration && duration > 305) {
      setUploadError(
        "This video is longer than 5 minutes. On the Free plan, videos are limited to 5 minutes. Upgrade to Pro for unlimited length."
      );
      return;
    }

    setIsUploading(true);
    setUploadStatus("Uploading video to Opal Media Server...");
    setUploadProgress(0);
    setUploadError(null);

    const expressUrl = process.env.NEXT_PUBLIC_EXPRESS_URL || "http://localhost:5000";
    const userId = user?.id || "anonymous";
    const timestamp = Date.now();
    const cleanExt = file.name.split(".").pop() || "webm";
    const filename = `uploaded-${timestamp}-${userId.slice(0, 8)}.${cleanExt}`;
    const videoTitle = title.trim() || file.name;

    try {
      setUploadStatus("Uploading video file...");

      const response = await axios.post(
        `${expressUrl}/api/v1/videos/upload?process=true`,
        file,
        {
          headers: {
            "Content-Type": file.type || "video/webm",
            "x-filename": filename,
            "x-userid": userId,
            "x-recordingid": filename,
            "x-workspaceid": workspaceId,
            "x-title": videoTitle,
          },
          onUploadProgress: (progressEvent) => {
            if (progressEvent.total) {
              const percent = Math.round((progressEvent.loaded * 100) / progressEvent.total);
              setUploadProgress(percent);
              if (percent >= 100) {
                setUploadStatus("Processing video, generating thumbnail & AI transcript...");
              }
            }
          },
          timeout: 180000, // 3-minute timeout for processing
        }
      );

      if (response.status === 200 || response.status === 201) {
        setUploadSuccess(true);
        toast.success("Video uploaded and added to your workspace!");

        // Invalidate and immediately refetch all video queries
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
      console.warn("Upload error:", err);
      const isNetworkError =
        err?.code === "ERR_NETWORK" ||
        err?.message?.includes("Network Error") ||
        err?.message?.includes("connect ECONNREFUSED");

      if (isNetworkError) {
        setUploadError(
          "Opal Media Server is not running on http://localhost:5000. Please start Express with `npm start` in opal-express."
        );
      } else {
        setUploadError(
          err?.response?.data?.message ||
            err?.message ||
            "An error occurred while uploading. Please try again."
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
    const s = Math.floor(sec % 60)
      .toString()
      .padStart(2, "0");
    return `${m}:${s}`;
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!isUploading) {
          setIsOpen(open);
          if (!open) resetState();
        }
      }}
    >
      <DialogTrigger asChild>
        <Button
          className={`bg-[#9D9D9D] hover:bg-[#858585] text-white flex items-center gap-2 ${
            className || ""
          }`}
        >
          <UploadIcon size={20} />
          <span className="flex items-center gap-2 max-md:hidden">Upload</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-xl bg-[#141414] border border-[#2A2A2A] text-white p-6 rounded-2xl shadow-2xl">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="text-xl font-bold flex items-center gap-2">
              <span>Upload Video</span>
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
              <span>Free Plan: 5-minute video limit (720p output).</span>
            </div>
            <PaymentButton
              text="Upgrade to Pro"
              className="h-7 text-xs px-3 bg-gradient-to-r from-[#7928CA] to-[#FF0080] text-white font-semibold"
            />
          </div>
        ) : (
          <div className="bg-[#142219] border border-emerald-500/30 rounded-xl p-3 text-xs flex items-center gap-2 text-emerald-300">
            <Sparkles size={16} className="text-emerald-400" />
            <span>Pro Plan Active: Unlimited duration & 1080p full HD video uploads.</span>
          </div>
        )}

        {/* Upload State Screens */}
        {isUploading ? (
          <div className="bg-[#0A0A0A] border border-[#222] rounded-xl h-60 flex flex-col items-center justify-center p-6 text-center space-y-4">
            <Loader2 className="w-10 h-10 text-purple-500 animate-spin" />
            <div>
              <p className="text-sm font-semibold text-white">{uploadStatus}</p>
              <p className="text-xs text-[#888] mt-1">
                FFmpeg is extracting thumbnails, transcribing speech, and generating AI summaries...
              </p>
            </div>
            {uploadProgress > 0 && uploadProgress < 100 && (
              <div className="w-full max-w-xs bg-[#222] rounded-full h-2 overflow-hidden">
                <div
                  className="bg-gradient-to-r from-purple-500 to-pink-500 h-full transition-all duration-300"
                  style={{ width: `${uploadProgress}%` }}
                />
              </div>
            )}
          </div>
        ) : uploadSuccess ? (
          <div className="bg-[#0A0A0A] border border-[#222] rounded-xl h-60 flex flex-col items-center justify-center p-6 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-emerald-500/20 border border-emerald-500/40 flex items-center justify-center text-emerald-400">
              <CheckCircle2 size={28} />
            </div>
            <h3 className="text-base font-bold text-white">Video Uploaded & Processed!</h3>
            <p className="text-xs text-[#999] max-w-sm">
              Your video has been added to this workspace with AI transcription and thumbnail.
            </p>
            <div className="flex gap-2 pt-2">
              <Button
                onClick={() => setIsOpen(false)}
                className="text-xs h-8 bg-purple-600 hover:bg-purple-700 text-white px-4"
              >
                View in Workspace
              </Button>
              <Button
                variant="outline"
                onClick={resetState}
                className="text-xs h-8 border-[#333] hover:bg-[#222] text-white"
              >
                Upload Another
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Drag & Drop File Zone */}
            <div
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-xl p-6 text-center cursor-pointer transition-all ${
                isDragOver
                  ? "border-purple-500 bg-purple-500/10"
                  : file
                  ? "border-[#333] bg-[#0E0E0E]"
                  : "border-[#2A2A2A] hover:border-[#444] bg-[#0A0A0A]"
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="video/*,.mp4,.webm,.mov,.mkv"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files && e.target.files[0]) {
                    handleFileSelection(e.target.files[0]);
                  }
                }}
              />

              {file ? (
                <div className="flex flex-col items-center justify-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-purple-500/20 flex items-center justify-center text-purple-400">
                    <FileVideo size={22} />
                  </div>
                  <p className="text-sm font-semibold text-white max-w-md truncate">{file.name}</p>
                  <p className="text-xs text-[#888]">
                    {(file.size / (1024 * 1024)).toFixed(2)} MB
                    {duration !== null && ` • Duration: ${formatSeconds(duration)}`}
                  </p>
                  <p className="text-[11px] text-purple-400 font-medium">Click or drop to replace</p>
                </div>
              ) : (
                <div className="flex flex-col items-center justify-center space-y-2">
                  <div className="w-10 h-10 rounded-full bg-[#1A1A1A] flex items-center justify-center text-[#888]">
                    <UploadIcon size={22} />
                  </div>
                  <p className="text-sm font-medium text-[#D0D0D0]">
                    Drag and drop your video file here, or <span className="text-purple-400">browse</span>
                  </p>
                  <p className="text-xs text-[#666]">Supports MP4, WebM, MOV, MKV up to 500 MB</p>
                </div>
              )}
            </div>

            {/* Title Input */}
            {file && (
              <div className="space-y-1.5">
                <label className="text-xs text-[#AAA] font-medium">Video Title</label>
                <Input
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Enter video title..."
                  className="bg-[#0E0E0E] border-[#2A2A2A] text-white text-xs h-9 focus:border-purple-500"
                />
              </div>
            )}

            {/* Error Banner */}
            {uploadError && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3 text-xs text-red-300 flex items-start gap-2.5">
                <Server size={16} className="text-red-400 mt-0.5 flex-shrink-0" />
                <div className="flex-1">
                  <p className="font-semibold text-red-200">Upload Issue</p>
                  <p className="mt-0.5 text-red-300/90 leading-relaxed">{uploadError}</p>
                  {duration && duration > 300 && plan === "FREE" && (
                    <div className="mt-2">
                      <PaymentButton
                        text="Upgrade to Pro (₹499)"
                        className="h-7 text-xs px-3 bg-gradient-to-r from-[#7928CA] to-[#FF0080] text-white"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Footer Actions */}
        {!isUploading && !uploadSuccess && (
          <div className="flex justify-end gap-3 pt-2">
            <Button
              variant="outline"
              onClick={() => setIsOpen(false)}
              className="border-[#333] hover:bg-[#222] text-white text-xs h-9"
            >
              Cancel
            </Button>
            <Button
              disabled={!file}
              onClick={handleUpload}
              className="bg-gradient-to-r from-[#7928CA] to-[#FF0080] hover:opacity-90 disabled:opacity-40 text-white text-xs font-semibold h-9 flex items-center gap-1.5 px-5"
            >
              <UploadIcon size={14} />
              Upload & Process
            </Button>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

