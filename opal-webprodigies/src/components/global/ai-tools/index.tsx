"use client";

import { Button } from "@/components/ui/button";
import { TabsContent } from "@/components/ui/tabs";
import { Bot, Pencil, Sparkles, Copy, Check, Send, Loader2 } from "lucide-react";
import React, { useState } from "react";
import Loader from "../loader";
import { generateAiForVideo, askOpalAiAgent } from "@/actions/workspace";
import { toast } from "sonner";
import { useSubscription } from "@/hooks/useSubscription";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";

type Props = {
  videoId: string;
  trial: boolean;
  plan: "PRO" | "FREE";
  summary?: string | null;
  transcript?: string | null;
};

const AiTools = ({ videoId, trial, plan, summary: initialSummary, transcript }: Props) => {
  const [summary, setSummary] = useState<string | null>(initialSummary || null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isAgentThinking, setIsAgentThinking] = useState(false);
  const [copied, setCopied] = useState(false);
  const { onSubscribe, isProcessing: isPaying } = useSubscription();

  const router = useRouter();
  const queryClient = useQueryClient();

  // AI Agent Q&A state
  const [query, setQuery] = useState("");
  const [chatLog, setChatLog] = useState<{ sender: "user" | "ai"; message: string }[]>([
    {
      sender: "ai",
      message: "Hi! I'm Opal AI Agent. Ask me anything about what was demonstrated or discussed in this recording.",
    },
  ]);

  const handleGenerateAi = async () => {
    setIsGenerating(true);
    try {
      const res = await generateAiForVideo(videoId);
      if (res.status === 200 && res.data) {
        setSummary(res.data.summary || res.data.summery || null);
        toast.success(res.message || "AI Analysis completed!");

        // Refresh preview-video query and page so new title and description appear
        queryClient.invalidateQueries({ queryKey: ["preview-video"] });
        queryClient.invalidateQueries({ queryKey: ["user-videos"] });
        router.refresh();
      } else {
        toast.error(res.message || "Could not generate AI summary.");
      }
    } catch (err: any) {
      toast.error(err.message || "An error occurred while generating AI summary");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleCopySummary = () => {
    if (!summary) return;
    navigator.clipboard.writeText(summary);
    setCopied(true);
    toast.success("Summary copied to clipboard!");
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAskAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!query.trim() || isAgentThinking) return;

    const userQuestion = query.trim();
    setQuery("");
    setIsAgentThinking(true);

    // Append user message immediately
    setChatLog((prev) => [...prev, { sender: "user", message: userQuestion }]);

    try {
      const res = await askOpalAiAgent(videoId, userQuestion);
      if (res.status === 200 && res.response) {
        setChatLog((prev) => [...prev, { sender: "ai", message: res.response }]);
      } else {
        setChatLog((prev) => [
          ...prev,
          {
            sender: "ai",
            message: res.message || "I couldn't process that question right now. Please try asking again.",
          },
        ]);
      }
    } catch {
      setChatLog((prev) => [
        ...prev,
        {
          sender: "ai",
          message: "Sorry, I ran into an issue connecting to the AI agent. Please try again.",
        },
      ]);
    } finally {
      setIsAgentThinking(false);
    }
  };

  return (
    <TabsContent value="Ai tools" className="mt-4">
      <div className="p-4 sm:p-5 bg-[#1D1D1D] rounded-xl flex flex-col gap-y-6 border border-[#2d2d2d]">
        {/* Header with Title and Action Buttons */}
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-bold text-white">AI Tools</h2>
              <span
                className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${
                  plan === "PRO"
                    ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                    : "bg-purple-500/20 text-purple-400 border border-purple-500/30"
                }`}
              >
                {plan === "PRO" ? "PRO Plan Active" : "Free Plan"}
              </span>
            </div>
            <p className="text-[#9D9D9D] text-xs sm:text-sm mt-1">
              Automated transcription, smart summaries, and interactive AI Q&A.
            </p>
          </div>

          <div className="flex flex-wrap gap-2 w-full sm:w-auto justify-start sm:justify-end">
            <Button
              className="text-xs sm:text-sm bg-[#7928CA] hover:bg-[#6821af] text-white flex items-center gap-1.5"
              onClick={handleGenerateAi}
              disabled={isGenerating}
            >
              <Loader state={isGenerating} color="#fff">
                <Sparkles size={14} />
                <span>{summary ? "Refresh AI" : "Generate AI"}</span>
              </Loader>
            </Button>

            {plan !== "PRO" && (
              <Button
                className="text-xs sm:text-sm bg-gradient-to-r from-purple-600 to-pink-600 hover:opacity-90 text-white"
                onClick={onSubscribe}
                disabled={isPaying}
              >
                <Loader state={isPaying} color="#fff">
                  Upgrade (₹499)
                </Loader>
              </Button>
            )}
          </div>
        </div>

        {/* AI Summary Section */}
        <div className="border border-[#382b40] rounded-xl p-4 bg-[#1b0f1b7f] flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-1.5 rounded-full bg-[#2b2b2b] border border-[#3d3d3d]">
                <Pencil color="#a22fe0" size={14} />
              </div>
              <h3 className="text-sm sm:text-base font-semibold text-white">Executive Summary</h3>
            </div>
            {summary && (
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs text-[#a22fe0] hover:text-white hover:bg-[#a22fe0]/20 flex items-center gap-1"
                onClick={handleCopySummary}
              >
                {copied ? <Check size={12} /> : <Copy size={12} />}
                <span>{copied ? "Copied" : "Copy"}</span>
              </Button>
            )}
          </div>

          <p className="text-xs sm:text-sm text-[#cccccc] leading-relaxed">
            {summary ||
              "No summary generated yet. Click 'Generate AI' to produce a smart summary of your recording."}
          </p>
        </div>

        {/* AI Agent Q&A Interactive Assistant */}
        <div className="border border-[#2d2d2d] rounded-xl p-4 bg-[#171717] flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <div className="p-1.5 rounded-full bg-[#2b2b2b] border border-[#3d3d3d]">
              <Bot color="#a22fe0" size={14} />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-semibold text-white">Ask Opal AI Agent</h3>
              <p className="text-xs text-[#888]">
                Ask questions about the content covered in this video
              </p>
            </div>
          </div>

          {/* Chat message stream */}
          <div className="max-h-56 overflow-y-auto flex flex-col gap-2 p-2.5 rounded-lg bg-[#121212] border border-[#222]">
            {chatLog.map((chat, idx) => (
              <div
                key={idx}
                className={`text-xs p-2.5 rounded-lg max-w-[90%] leading-relaxed ${
                  chat.sender === "user"
                    ? "bg-[#7928CA]/30 text-white self-end border border-[#7928CA]/40"
                    : "bg-[#222] text-[#ddd] self-start border border-[#333]"
                }`}
              >
                {chat.message}
              </div>
            ))}

            {isAgentThinking && (
              <div className="text-xs p-2.5 rounded-lg max-w-[90%] bg-[#222] text-[#aaa] self-start border border-[#333] flex items-center gap-2">
                <Loader2 size={13} className="animate-spin text-purple-400" />
                <span>Opal AI is analyzing video content...</span>
              </div>
            )}
          </div>

          {/* Ask Input Form */}
          <form onSubmit={handleAskAgent} className="flex gap-2">
            <input
              type="text"
              placeholder="e.g., What was demonstrated in this video?"
              value={query}
              disabled={isAgentThinking}
              onChange={(e) => setQuery(e.target.value)}
              className="flex-1 bg-[#121212] border border-[#333] rounded-lg px-3 py-1.5 text-xs text-white placeholder-[#666] outline-none focus:border-[#7928CA] disabled:opacity-50"
            />
            <Button
              type="submit"
              size="sm"
              className="bg-[#7928CA] hover:bg-[#6821af] text-white px-3"
              disabled={!query.trim() || isAgentThinking}
            >
              {isAgentThinking ? <Loader2 size={13} className="animate-spin" /> : <Send size={13} />}
            </Button>
          </form>
        </div>
      </div>
    </TabsContent>
  );
};

export default AiTools;
