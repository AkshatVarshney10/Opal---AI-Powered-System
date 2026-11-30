"use client";

import React, { useState, useEffect, useRef } from "react";
import { TabsContent } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import {
  Copy,
  Check,
  Search,
  FileText,
  Download,
  Edit3,
  Save,
  X,
  Loader2,
  Share2,
  Play,
  Printer,
  ChevronDown,
} from "lucide-react";
import { toast } from "sonner";
import { updateVideoTranscript } from "@/actions/workspace";
import { useQueryClient } from "@tanstack/react-query";

type Props = {
  transcript: string;
  videoId?: string;
  author?: boolean;
  videoTitle?: string;
};

// Helper to download text blob
function downloadBlob(content: string, filename: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// Convert seconds to HH:MM:SS,mmm (SRT) or HH:MM:SS.mmm (VTT)
function formatTime(seconds: number, format: "srt" | "vtt"): string {
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  const millis = Math.floor((seconds % 1) * 1000);

  const hStr = hrs.toString().padStart(2, "0");
  const mStr = mins.toString().padStart(2, "0");
  const sStr = secs.toString().padStart(2, "0");
  const msStr = millis.toString().padStart(3, "0");

  const delimiter = format === "srt" ? "," : ".";
  return `${hStr}:${mStr}:${sStr}${delimiter}${msStr}`;
}

export default function VideoTranscript({
  transcript,
  videoId,
  author = false,
  videoTitle = "Video",
}: Props) {
  const queryClient = useQueryClient();

  const [currentTranscript, setCurrentTranscript] = useState(transcript || "");
  const [searchTerm, setSearchTerm] = useState("");
  const [copiedAll, setCopiedAll] = useState(false);
  const [copiedLineIdx, setCopiedLineIdx] = useState<number | null>(null);

  // Inline editing state
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(transcript || "");
  const [isSaving, setIsSaving] = useState(false);

  // Export menu toggle state
  const [exportOpen, setExportOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setCurrentTranscript(transcript || "");
    setEditText(transcript || "");
  }, [transcript]);

  // Click outside to close export menu
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (
        exportMenuRef.current &&
        !exportMenuRef.current.contains(e.target as Node)
      ) {
        setExportOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const cleanText = isEditing ? editText : currentTranscript;
  const lines = cleanText
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const filteredLines = lines.map((line, originalIndex) => ({
    line,
    originalIndex,
  })).filter(({ line }) =>
    line.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const wordCount = cleanText ? cleanText.trim().split(/\s+/).length : 0;

  // Copy entire transcript
  const handleCopyAll = () => {
    if (!cleanText) return;
    navigator.clipboard.writeText(cleanText);
    setCopiedAll(true);
    toast.success("Transcript copied to clipboard!");
    setTimeout(() => setCopiedAll(false), 2000);
  };

  // Jump to video timestamp and copy deep-link
  const handleTimestampClick = (seconds: number, formattedTime: string, idx: number) => {
    // 1. Seek video player on the page if present
    const videoEl = document.querySelector("video");
    if (videoEl) {
      videoEl.currentTime = seconds;
      videoEl.play().catch(() => {});
    }

    // 2. Copy deep link to clipboard
    const currentUrl = window.location.href.split("#")[0];
    const deepLink = `${currentUrl}#t=${formattedTime}`;
    navigator.clipboard.writeText(deepLink);

    setCopiedLineIdx(idx);
    toast.success(`Jumped to ${formattedTime} & copied link`);
    setTimeout(() => setCopiedLineIdx(null), 2000);
  };

  // Save inline edit
  const handleSaveEdit = async () => {
    if (!videoId) {
      toast.error("Video ID is missing");
      return;
    }

    setIsSaving(true);
    try {
      const res = await updateVideoTranscript(videoId, editText);
      if (res.status === 200) {
        setCurrentTranscript(editText);
        setIsEditing(false);
        queryClient.invalidateQueries({ queryKey: ["preview-video"] });
        toast.success("Transcript updated successfully!");
      } else {
        toast.error(res.message || "Failed to update transcript");
      }
    } catch (err: any) {
      toast.error(err.message || "Failed to update transcript");
    } finally {
      setIsSaving(false);
    }
  };

  // Cancel inline edit
  const handleCancelEdit = () => {
    setEditText(currentTranscript);
    setIsEditing(false);
  };

  // Export as Plain Text (.txt)
  const handleExportTxt = () => {
    setExportOpen(false);
    const content = `Title: ${videoTitle}\nDate: ${new Date().toLocaleDateString()}\n\nFull Video Transcript:\n${"=".repeat(
      40
    )}\n\n${currentTranscript}`;
    const safeTitle = videoTitle.replace(/[^a-z0-9]/gi, "_").toLowerCase();
    downloadBlob(content, `${safeTitle}_transcript.txt`, "text/plain");
    toast.success("Downloaded transcript as .TXT");
  };

  // Export as Subtitles (.srt)
  const handleExportSrt = () => {
    setExportOpen(false);
    let srtContent = "";
    let currentTime = 0;

    lines.forEach((line, index) => {
      // Check if line contains an explicit timestamp like [01:23] or (01:23)
      const tsMatch = line.match(/[\[\(](\d{1,2}):(\d{2})[\]\)]/);
      let startTime = currentTime;
      if (tsMatch) {
        startTime = parseInt(tsMatch[1], 10) * 60 + parseInt(tsMatch[2], 10);
      }

      const duration = Math.max(3, Math.min(8, line.split(" ").length * 0.4));
      const endTime = startTime + duration;
      currentTime = endTime;

      const cleanLineText = line.replace(/[\[\(]\d{1,2}:\d{2}[\]\)]\s*/g, "");

      srtContent += `${index + 1}\n`;
      srtContent += `${formatTime(startTime, "srt")} --> ${formatTime(endTime, "srt")}\n`;
      srtContent += `${cleanLineText}\n\n`;
    });

    const safeTitle = videoTitle.replace(/[^a-z0-9]/gi, "_").toLowerCase();
    downloadBlob(srtContent, `${safeTitle}_subtitles.srt`, "text/plain");
    toast.success("Downloaded subtitles as .SRT");
  };

  // Export as WebVTT (.vtt)
  const handleExportVtt = () => {
    setExportOpen(false);
    let vttContent = `WEBVTT - ${videoTitle}\n\n`;
    let currentTime = 0;

    lines.forEach((line) => {
      const tsMatch = line.match(/[\[\(](\d{1,2}):(\d{2})[\]\)]/);
      let startTime = currentTime;
      if (tsMatch) {
        startTime = parseInt(tsMatch[1], 10) * 60 + parseInt(tsMatch[2], 10);
      }

      const duration = Math.max(3, Math.min(8, line.split(" ").length * 0.4));
      const endTime = startTime + duration;
      currentTime = endTime;

      const cleanLineText = line.replace(/[\[\(]\d{1,2}:\d{2}[\]\)]\s*/g, "");

      vttContent += `${formatTime(startTime, "vtt")} --> ${formatTime(endTime, "vtt")}\n`;
      vttContent += `${cleanLineText}\n\n`;
    });

    const safeTitle = videoTitle.replace(/[^a-z0-9]/gi, "_").toLowerCase();
    downloadBlob(vttContent, `${safeTitle}_captions.vtt`, "text/vtt");
    toast.success("Downloaded captions as .VTT");
  };

  // Export as Print / Save as PDF
  const handlePrintPdf = () => {
    setExportOpen(false);
    const printWindow = window.open("", "_blank");
    if (!printWindow) {
      toast.error("Please allow popups to print/save PDF");
      return;
    }

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
        <head>
          <title>${videoTitle} - Transcript</title>
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; line-height: 1.6; padding: 40px; color: #111; max-width: 800px; margin: 0 auto; }
            h1 { font-size: 24px; margin-bottom: 4px; }
            .meta { font-size: 13px; color: #666; margin-bottom: 24px; border-bottom: 1px solid #ddd; padding-bottom: 12px; }
            p { margin-bottom: 12px; font-size: 14px; }
          </style>
        </head>
        <body>
          <h1>${videoTitle}</h1>
          <div class="meta">Exported on ${new Date().toLocaleDateString()} • Full Video Transcript</div>
          ${lines.map((l) => `<p>${l}</p>`).join("")}
        </body>
      </html>
    `);
    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
    }, 250);
  };

  return (
    <TabsContent value="Transcript" className="mt-4">
      <div className="p-4 sm:p-5 bg-[#171717] rounded-2xl flex flex-col gap-y-4 border border-[#262626] shadow-xl">
        {/* Header Controls */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 pb-3 border-b border-[#252525]">
          <div className="flex items-center gap-2">
            <FileText className="text-[#7928CA]" size={18} />
            <h3 className="text-base font-bold text-white">Full Video Transcript</h3>
            {wordCount > 0 && (
              <span className="text-[11px] bg-[#222] text-[#aaa] px-2 py-0.5 rounded-full border border-[#333]">
                {wordCount} words
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            {/* Inline Edit Button (for owner) */}
            {author && !isEditing && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsEditing(true)}
                className="text-xs border-[#333] bg-[#1e1e1e] hover:bg-[#282828] text-neutral-300 hover:text-white flex items-center gap-1.5 h-8 rounded-xl transition-colors"
              >
                <Edit3 size={13} className="text-amber-400" />
                <span>Edit</span>
              </Button>
            )}

            {/* Export Dropdown */}
            {cleanText && !isEditing && (
              <div ref={exportMenuRef} className="relative">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setExportOpen((prev) => !prev)}
                  className="text-xs border-[#333] bg-[#1e1e1e] hover:bg-[#282828] text-neutral-300 hover:text-white flex items-center gap-1.5 h-8 rounded-xl transition-colors"
                >
                  <Download size={13} className="text-[#7928CA]" />
                  <span>Export</span>
                  <ChevronDown size={12} className="text-neutral-500" />
                </Button>

                {exportOpen && (
                  <div className="absolute right-0 top-full mt-2 w-48 bg-[#1a1a1a] border border-[#333] rounded-xl shadow-2xl overflow-hidden z-50 py-1.5 flex flex-col">
                    <button
                      onClick={handleExportSrt}
                      className="px-3 py-2 text-left text-xs text-neutral-200 hover:bg-[#262626] flex items-center justify-between transition-colors"
                    >
                      <span>Subtitles (.SRT)</span>
                      <span className="text-[10px] text-neutral-500">Video</span>
                    </button>
                    <button
                      onClick={handleExportVtt}
                      className="px-3 py-2 text-left text-xs text-neutral-200 hover:bg-[#262626] flex items-center justify-between transition-colors"
                    >
                      <span>Captions (.VTT)</span>
                      <span className="text-[10px] text-neutral-500">Web</span>
                    </button>
                    <button
                      onClick={handleExportTxt}
                      className="px-3 py-2 text-left text-xs text-neutral-200 hover:bg-[#262626] flex items-center justify-between transition-colors"
                    >
                      <span>Text File (.TXT)</span>
                      <span className="text-[10px] text-neutral-500">Plain</span>
                    </button>
                    <div className="border-t border-[#2d2d2d] my-1" />
                    <button
                      onClick={handlePrintPdf}
                      className="px-3 py-2 text-left text-xs text-neutral-200 hover:bg-[#262626] flex items-center justify-between transition-colors"
                    >
                      <span>Print / PDF Document</span>
                      <Printer size={12} className="text-neutral-500" />
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Copy Full Transcript Button */}
            {cleanText && !isEditing && (
              <Button
                variant="outline"
                size="sm"
                onClick={handleCopyAll}
                className="text-xs border-[#333] bg-[#1e1e1e] hover:bg-[#282828] text-neutral-300 hover:text-white flex items-center gap-1.5 h-8 rounded-xl transition-colors"
              >
                {copiedAll ? (
                  <Check size={13} className="text-emerald-400" />
                ) : (
                  <Copy size={13} />
                )}
                <span>{copiedAll ? "Copied!" : "Copy All"}</span>
              </Button>
            )}
          </div>
        </div>

        {/* INLINE EDITING MODE */}
        {isEditing ? (
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs text-neutral-400">
              <span>Editing transcript in place (Markdown / plain text):</span>
              <span className="text-[11px] text-amber-400 font-medium">
                Correct any misrecognized words or add timestamps
              </span>
            </div>

            <textarea
              rows={10}
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              placeholder="Paste or edit video transcript here..."
              className="w-full bg-[#121212] border border-[#333] focus:border-[#7928CA] rounded-xl p-3 text-xs text-white leading-relaxed outline-none font-mono resize-y"
            />

            <div className="flex items-center justify-end gap-2 pt-1">
              <Button
                variant="ghost"
                size="sm"
                disabled={isSaving}
                onClick={handleCancelEdit}
                className="text-xs text-neutral-400 hover:text-white h-8"
              >
                <X size={13} className="mr-1" />
                <span>Cancel</span>
              </Button>

              <Button
                size="sm"
                disabled={isSaving}
                onClick={handleSaveEdit}
                className="text-xs bg-[#7928CA] hover:bg-[#8b35e3] text-white font-semibold h-8 px-4 rounded-xl flex items-center gap-1.5 shadow-md"
              >
                {isSaving ? (
                  <Loader2 size={13} className="animate-spin" />
                ) : (
                  <Save size={13} />
                )}
                <span>Save Changes</span>
              </Button>
            </div>
          </div>
        ) : (
          /* READ & INTERACTIVE MODE */
          <>
            {/* Search Bar */}
            {lines.length > 0 && (
              <div className="relative">
                <Search
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
                  size={14}
                />
                <input
                  type="text"
                  placeholder="Filter or search in transcript text..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="w-full bg-[#121212] border border-[#2a2a2a] rounded-xl pl-9 pr-3 py-2 text-xs text-white placeholder-neutral-500 outline-none focus:border-[#7928CA]"
                />
              </div>
            )}

            {/* Transcript Lines List */}
            <div className="max-h-96 overflow-y-auto pr-2 flex flex-col gap-2 rounded-xl bg-[#121212] p-3 border border-[#242424]">
              {lines.length === 0 ? (
                <div className="py-10 text-center text-xs text-neutral-500 flex flex-col items-center justify-center gap-2">
                  <FileText size={24} className="text-neutral-600" />
                  <p>No transcript generated for this video yet.</p>
                  {author && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => setIsEditing(true)}
                      className="mt-2 text-xs border-[#333] text-neutral-300"
                    >
                      <Edit3 size={13} className="mr-1 text-amber-400" />
                      <span>Manually Add Transcript</span>
                    </Button>
                  )}
                </div>
              ) : filteredLines.length === 0 ? (
                <div className="py-8 text-center text-xs text-neutral-500">
                  No matches found for &quot;{searchTerm}&quot;
                </div>
              ) : (
                filteredLines.map(({ line, originalIndex }) => {
                  // Check if line contains a timestamp like [00:15]
                  const match = line.match(/[\[\(](\d{1,2}):(\d{2})[\]\)]/);
                  let timeFormatted = "";
                  let timeSeconds = 0;
                  let displayText = line;

                  if (match) {
                    const mins = parseInt(match[1], 10);
                    const secs = parseInt(match[2], 10);
                    timeSeconds = mins * 60 + secs;
                    timeFormatted = `${match[1].padStart(2, "0")}:${match[2].padStart(2, "0")}`;
                    displayText = line.replace(/[\[\(]\d{1,2}:\d{2}[\]\)]\s*/, "");
                  } else {
                    // Estimated incremental timestamp based on line index
                    timeSeconds = originalIndex * 8;
                    const mins = Math.floor(timeSeconds / 60);
                    const secs = timeSeconds % 60;
                    timeFormatted = `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
                  }

                  const isLineCopied = copiedLineIdx === originalIndex;

                  return (
                    <div
                      key={originalIndex}
                      className="group flex items-start justify-between gap-3 p-2 rounded-lg hover:bg-[#1a1a1e] transition-colors"
                    >
                      <div className="flex items-start gap-2.5 min-w-0 flex-1">
                        {/* Clickable timestamp badge: seeks video element & copies deep link */}
                        <button
                          type="button"
                          onClick={() =>
                            handleTimestampClick(timeSeconds, timeFormatted, originalIndex)
                          }
                          title={`Click to seek video to ${timeFormatted} and copy link`}
                          className="flex items-center gap-1 text-[11px] font-mono font-semibold bg-[#7928CA]/15 hover:bg-[#7928CA]/30 text-[#a22fe0] border border-[#7928CA]/30 px-1.5 py-0.5 rounded shrink-0 transition-colors cursor-pointer"
                        >
                          <Play size={9} fill="currentColor" />
                          <span>{timeFormatted}</span>
                        </button>

                        <p className="text-xs text-neutral-200 leading-relaxed font-normal">
                          {displayText}
                        </p>
                      </div>

                      {/* Line Deep-link copy button */}
                      <button
                        type="button"
                        onClick={() =>
                          handleTimestampClick(timeSeconds, timeFormatted, originalIndex)
                        }
                        title="Copy timestamp deep link"
                        className="opacity-0 group-hover:opacity-100 p-1 text-neutral-500 hover:text-white transition-opacity shrink-0"
                      >
                        {isLineCopied ? (
                          <Check size={12} className="text-emerald-400" />
                        ) : (
                          <Share2 size={12} />
                        )}
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}
      </div>
    </TabsContent>
  );
}
