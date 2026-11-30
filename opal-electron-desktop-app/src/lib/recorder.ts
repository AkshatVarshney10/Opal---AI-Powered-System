import React from "react";
import { hidePluginWindow } from "./utils";
import { v4 as uuid } from "uuid";
import io from "socket.io-client";
import { toast } from "sonner";

// Global recording session state
let videoTransferFileName: string | undefined;
let mediaRecorder: MediaRecorder | null = null;
let userId: string;
let sequenceId = 0;
let isRecordingActive = false;
let activeAudioTracks: MediaStreamTrack[] = [];
let isMicMuted = false;

export const toggleMicrophoneMute = (): { muted: boolean; success: boolean } => {
    if (!activeAudioTracks || activeAudioTracks.length === 0) {
        return { muted: false, success: false };
    }
    isMicMuted = !isMicMuted;
    activeAudioTracks.forEach((track) => {
        track.enabled = !isMicMuted;
    });
    console.log(`🎤 Microphone ${isMicMuted ? "muted" : "unmuted"}`);
    return { muted: isMicMuted, success: true };
};

export const getMicrophoneMuteState = (): boolean => isMicMuted;
export let activeRecordingSources: {
    screen: string;
    audio?: string;
    id: string;
    preset?: "HD" | "SD";
} | null = null;

export const getRecordingStatus = () => ({
    isRecording: isRecordingActive,
    sessionId: videoTransferFileName,
    sources: activeRecordingSources,
});

// Bounded in-memory chunk cache for retransmission handling
const MAX_LOCAL_CACHE = 50;
const sentChunksCache = new Map<number, Blob>();

export type ProcessingProgressPayload = {
    step: "uploading" | "extracting_media" | "generating_ai" | "finalizing_db" | "completed" | string;
    progress: number;
    filename?: string;
    recordingId?: string;
    message?: string;
    videoId?: string;
    workspaceId?: string;
    videoUrl?: string;
};

type ProgressSubscriber = (data: ProcessingProgressPayload) => void;
const progressSubscribers = new Set<ProgressSubscriber>();

export const subscribeProcessingProgress = (callback: ProgressSubscriber) => {
    progressSubscribers.add(callback);
    return () => {
        progressSubscribers.delete(callback);
    };
};

// Socket connection
const socket = io(import.meta.env.VITE_SOCKET_URL as string);

// Register reliable upload listeners on the socket
socket.on("connect", () => {
    console.log("📡 Connected to Opal media socket server:", socket.id);
});

socket.on("connect_error", (err) => {
    console.warn("⚠️ Cannot connect to Opal media server on port 5000:", err.message);
});

socket.on("processing-started", (data: { message?: string }) => {
    console.log("🎬 Processing started:", data?.message);
    toast.info("Recording uploaded! Processing video and AI summaries...");
});

// Stepped Processing Progress listener
socket.on("processing-progress", (data: ProcessingProgressPayload) => {
    console.log(`📊 Processing progress [${data.progress}%]: ${data.step} - ${data.message}`);
    progressSubscribers.forEach((cb) => cb(data));

    const stepLabels: Record<string, string> = {
        uploading: "Uploading chunks",
        extracting_media: "Extracting media & noise filter",
        generating_ai: "Transcribing with AI",
        finalizing_db: "Publishing to workspace",
        completed: "Complete",
    };
    const stepLabel = stepLabels[data.step] || data.step.replace(/_/g, " ");

    if (data.progress < 100) {
        toast.loading(`Processing ${data.progress}%: ${stepLabel}`, {
            id: "video-processing-progress",
            description: data.message,
        });
    } else {
        toast.dismiss("video-processing-progress");
    }
});

socket.on("processing-complete", (data: {
    filename?: string;
    videoId?: string;
    workspaceId?: string;
    videoUrl?: string;
    message?: string;
}) => {
    console.log("✅ Processing complete:", data);
    toast.dismiss("video-processing-progress");

    const hostUrl = import.meta.env.VITE_APP_URL || "http://localhost:3000";
    const targetUrl =
        data.videoUrl ||
        (data.workspaceId && data.videoId
            ? `${hostUrl}/dashboard/${data.workspaceId}/video/${data.videoId}`
            : data.videoId
            ? `${hostUrl}/preview/${data.videoId}`
            : hostUrl);

    // Check if auto-open setting is enabled (defaults to true)
    const shouldAutoOpen = localStorage.getItem("opal_auto_open_video") !== "false";

    if (shouldAutoOpen && targetUrl) {
        try {
            //@ts-ignore
            window.ipcRenderer?.invoke("open-external-url", targetUrl);
        } catch (err) {
            console.warn("Could not auto-open browser URL:", err);
        }
    }

    // Rich interactive completion notification with actions
    toast.success("Video processed & published!", {
        description: "Your recording is live with transcription and AI summary.",
        duration: 12000,
        action: {
            label: "Open Video",
            onClick: () => {
                //@ts-ignore
                window.ipcRenderer?.invoke("open-external-url", targetUrl);
            },
        },
        cancel: {
            label: "Copy Link",
            onClick: () => {
                navigator.clipboard.writeText(targetUrl);
                toast.info("Video link copied to clipboard!");
            },
        },
    });
});

socket.on("upload-error", (data: { message?: string }) => {
    toast.dismiss("video-processing-progress");
    console.error("❌ Upload error:", data?.message);
    toast.error(data?.message || "Failed to process video");
});

// Retransmission request listener: server detected a gap in sequence
socket.on("request-missing-chunks", (data: {
    recordingId: string;
    filename: string;
    missingSequenceIds: number[];
}) => {
    if (!data || !Array.isArray(data.missingSequenceIds)) return;
    if (data.recordingId !== videoTransferFileName && data.filename !== videoTransferFileName) return;

    console.warn(`🔄 Server requested retransmission of missing chunks: [${data.missingSequenceIds.join(", ")}]`);

    for (const seq of data.missingSequenceIds) {
        const chunkBlob = sentChunksCache.get(seq);
        if (chunkBlob) {
            console.log(`📤 Resending missing chunk #${seq} (${chunkBlob.size} bytes)`);
            socket.emit("video-chunks", {
                recordingId: videoTransferFileName,
                filename: videoTransferFileName,
                sequenceId: seq,
                chunks: chunkBlob,
                isRetransmission: true,
            });
        } else {
            console.error(`❌ Missing chunk #${seq} is not in local retransmission buffer`);
        }
    }
});

// Chunk acknowledgement listener
socket.on("chunk-ack", (ack: {
    recordingId: string;
    sequenceId: number;
    status: "saved" | "duplicate" | "buffered";
    nextExpectedSeq?: number;
}) => {
    if (ack.status === "saved") {
        // Evict acknowledged chunk from retransmission cache
        sentChunksCache.delete(ack.sequenceId);

        // Keep buffer bounded
        if (sentChunksCache.size > MAX_LOCAL_CACHE) {
            const oldest = Math.min(...Array.from(sentChunksCache.keys()));
            sentChunksCache.delete(oldest);
        }
    }
});

// Server plan duration limit exceeded listener
socket.on("duration-limit-exceeded", (data: { message?: string }) => {
    console.warn("⚠️ Recording stopped by server plan limit:", data?.message);
    onStopRecording();
});

// Start recording function
export const StartRecording = async (onSources: {
    screen: string;
    audio?: string | null;
    id: string;
    preset?: "HD" | "SD";
}) => {
    if (!onSources || !onSources.id || !onSources.screen) {
        console.error("Invalid sources provided for recording.");
        return;
    }

    hidePluginWindow(true);

    // Initialize clean session state & sequence numbering
    sequenceId = 0;
    sentChunksCache.clear();
    isRecordingActive = true;
    userId = onSources.id;

    // Generate unique filename and session identifier for the recorded video
    videoTransferFileName = `${uuid()}-${onSources.id.slice(0, 8)}.webm`;

    // Ensure MediaRecorder is initialized
    if (!mediaRecorder || mediaRecorder.state === "inactive") {
        await selectSources(
            {
                screen: onSources.screen,
                audio: onSources.audio || "",
                id: onSources.id,
                preset: onSources.preset || "SD",
            },
            undefined
        );
    }

    // Start the MediaRecorder
    if (mediaRecorder && mediaRecorder.state !== "recording") {
        try {
            mediaRecorder.start(1000); // Collect chunks every second
            console.log(`🎬 Recording started successfully. Session ID: ${videoTransferFileName}`);
        } catch (err: any) {
            console.error("Failed to start MediaRecorder:", err);
            toast.error("Could not start screen recorder: " + (err.message || "Unknown error"));
        }
    } else {
        console.error("MediaRecorder could not be initialized.");
    }
};

// Stop recording function
export const onStopRecording = () => {
    hidePluginWindow(false);

    if (mediaRecorder && (mediaRecorder.state === "recording" || mediaRecorder.state === "paused")) {
        try {
            // Stopping mediaRecorder triggers final onDataAvailable then stopRecording
            mediaRecorder.stop();
        } catch (err) {
            console.warn("Error calling mediaRecorder.stop():", err);
        }
    } else {
        console.warn("MediaRecorder is not in active recording or paused state.");
    }
};

// Pause active recording
export const onPauseRecording = () => {
    if (mediaRecorder && mediaRecorder.state === "recording") {
        try {
            mediaRecorder.pause();
            console.log(`⏸️ MediaRecorder paused. Session ID: ${videoTransferFileName}`);
            if (videoTransferFileName) {
                socket.emit("pause-recording", {
                    recordingId: videoTransferFileName,
                    filename: videoTransferFileName,
                    sequenceId,
                });
            }
            return true;
        } catch (err: any) {
            console.error("Failed to pause MediaRecorder:", err);
            return false;
        }
    }
    return false;
};

// Resume active recording
export const onResumeRecording = () => {
    if (mediaRecorder && mediaRecorder.state === "paused") {
        try {
            mediaRecorder.resume();
            console.log(`▶️ MediaRecorder resumed. Session ID: ${videoTransferFileName}`);
            if (videoTransferFileName) {
                socket.emit("resume-recording", {
                    recordingId: videoTransferFileName,
                    filename: videoTransferFileName,
                    sequenceId,
                });
            }
            return true;
        } catch (err: any) {
            console.error("Failed to resume MediaRecorder:", err);
            return false;
        }
    }
    return false;
};

// Get current recorder state
export const getRecordingState = (): "inactive" | "recording" | "paused" => {
    if (!mediaRecorder) return "inactive";
    return mediaRecorder.state;
};

// Cancel active recording and discard buffers
export const onCancelRecording = () => {
    hidePluginWindow(false);
    isRecordingActive = false;

    if (videoTransferFileName) {
        console.warn(`🛑 Canceling active recording session: ${videoTransferFileName}`);
        socket.emit("cancel-recording", {
            recordingId: videoTransferFileName,
            filename: videoTransferFileName,
        });
    }

    if (mediaRecorder && mediaRecorder.state !== "inactive") {
        try {
            mediaRecorder.stop();
        } catch {
            // Ignore cancel stop errors
        }
    }

    sentChunksCache.clear();
    sequenceId = 0;
    videoTransferFileName = undefined;
};

// MediaRecorder stop event handler
const stopRecording = () => {
    hidePluginWindow(false);
    isRecordingActive = false;

    // Allow final dataavailable tick to complete before transmitting process-video
    setTimeout(() => {
        if (videoTransferFileName && userId) {
            const totalChunks = sequenceId;
            const finalSequenceId = sequenceId > 0 ? sequenceId - 1 : 0;

            console.log(`🏁 Finalizing recording upload: ${videoTransferFileName} (Total chunks: ${totalChunks})`);

            socket.emit("process-video", {
                recordingId: videoTransferFileName,
                filename: videoTransferFileName,
                userId,
                totalChunks,
                finalSequenceId,
            });
        } else {
            console.error("Missing video filename or user ID.");
        }
    }, 150);
};

// MediaRecorder data available event handler
export const onDataAvailable = (e: BlobEvent) => {
    if (e.data && e.data.size > 0 && videoTransferFileName) {
        const currentSeq = sequenceId++;

        // Store in bounded local retransmission cache
        sentChunksCache.set(currentSeq, e.data);

        // Emit chunk with monotonically increasing sequenceId
        socket.emit("video-chunks", {
            recordingId: videoTransferFileName,
            filename: videoTransferFileName,
            sequenceId: currentSeq,
            chunks: e.data,
            userId,
        });
    }
};

// Select sources for screen and audio recording
export const selectSources = async (
    onSources: {
        screen: string;
        audio?: string | null;
        id: string;
        preset?: "HD" | "SD";
    },
    videoElement?: React.RefObject<HTMLVideoElement>
) => {
    if (!onSources || !onSources.screen || !onSources.id) {
        console.error("Invalid sources provided: screen and user ID are required.");
        return;
    }

    activeRecordingSources = {
        screen: onSources.screen,
        audio: onSources.audio || undefined,
        id: onSources.id,
        preset: onSources.preset,
    };
    userId = onSources.id;

    const constraints: any = {
        audio: false,
        video: {
            mandatory: {
                chromeMediaSource: "desktop",
                chromeMediaSourceId: onSources.screen,
                minWidth: onSources.preset === "HD" ? 1920 : 1280,
                maxWidth: onSources.preset === "HD" ? 1920 : 1280,
                minHeight: onSources.preset === "HD" ? 1080 : 720,
                maxHeight: onSources.preset === "HD" ? 1080 : 720,
                frameRate: 30,
            },
        },
    };

    try {
        // Create screen video stream
        const stream = await navigator.mediaDevices.getUserMedia(constraints);

        // Safely capture audio stream if audio source was specified
        let audioTracks: MediaStreamTrack[] = [];
        if (onSources.audio && onSources.audio !== "none") {
            try {
                const audioStream = await navigator.mediaDevices.getUserMedia({
                    video: false,
                    audio: { deviceId: { exact: onSources.audio } },
                });
                audioTracks = audioStream.getAudioTracks();
            } catch (audioErr) {
                console.warn("Could not capture selected audio device, attempting default microphone:", audioErr);
                try {
                    const fallbackAudio = await navigator.mediaDevices.getUserMedia({
                        video: false,
                        audio: true,
                    });
                    audioTracks = fallbackAudio.getAudioTracks();
                } catch (fallbackErr) {
                    console.warn("No microphone available. Proceeding with video-only recording:", fallbackErr);
                }
            }
        }

        // Assign the screen video stream to the preview element if present
        if (videoElement && videoElement.current) {
            videoElement.current.srcObject = stream;
            videoElement.current.muted = true;
            try {
                await videoElement.current.play();
            } catch {
                // Ignore autoplay restrictions on muted preview
            }
        }

        // Combine video and optional audio tracks into a single MediaStream
        activeAudioTracks = audioTracks;
        isMicMuted = false;
        const combineStream = new MediaStream([
            ...stream.getTracks(),
            ...audioTracks,
        ]);

        // Select the most supported and reliable codec
        const mimeCandidates = [
            "video/webm; codecs=vp8,opus",
            "video/webm; codecs=vp9,opus",
            "video/webm; codecs=vp8",
            "video/webm",
        ];
        const selectedMime = mimeCandidates.find((mime) => MediaRecorder.isTypeSupported(mime)) || "video/webm";

        console.log(`🎬 Initialized MediaRecorder with codec [${selectedMime}]`);

        // Initialize the MediaRecorder
        mediaRecorder = new MediaRecorder(combineStream, {
            mimeType: selectedMime,
        });

        mediaRecorder.ondataavailable = onDataAvailable;
        mediaRecorder.onstop = stopRecording;
    } catch (error: any) {
        console.error("Error selecting sources:", error);
    }
};
