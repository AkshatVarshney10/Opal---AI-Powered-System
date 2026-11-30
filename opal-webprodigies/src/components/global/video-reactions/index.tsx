"use client";

import React, { useState } from "react";
import { useQueryData } from "@/hooks/useQueryData";
import { getVideoReactions, toggleVideoReaction } from "@/actions/user";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { cn } from "@/lib/utils";

type Props = {
  videoId: string;
};

const EMOJIS = [
  { emoji: "👍", label: "Thumbs Up" },
  { emoji: "❤️", label: "Heart" },
  { emoji: "🎉", label: "Celebrate" },
  { emoji: "🚀", label: "Rocket" },
];

export default function VideoReactions({ videoId }: Props) {
  const queryClient = useQueryClient();
  const [animatingEmoji, setAnimatingEmoji] = useState<string | null>(null);

  const { data } = useQueryData(["video-reactions", videoId], () =>
    getVideoReactions(videoId)
  );

  const reactionsList = (data as any)?.data || [];

  const handleToggle = async (emoji: string) => {
    setAnimatingEmoji(emoji);
    setTimeout(() => setAnimatingEmoji(null), 400);

    // Optimistic update
    queryClient.setQueryData(["video-reactions", videoId], (old: any) => {
      if (!old || !old.data) return old;
      const updated = old.data.map((item: any) => {
        if (item.emoji === emoji) {
          const nextReacted = !item.userReacted;
          return {
            ...item,
            userReacted: nextReacted,
            count: nextReacted ? item.count + 1 : Math.max(0, item.count - 1),
          };
        }
        return item;
      });
      return { ...old, data: updated };
    });

    try {
      const res = await toggleVideoReaction(videoId, emoji);
      if (res.status === 401) {
        toast.error("Please sign in to react");
        queryClient.invalidateQueries({ queryKey: ["video-reactions", videoId] });
      } else if (res.status !== 200) {
        toast.error(res.data || "Failed to toggle reaction");
        queryClient.invalidateQueries({ queryKey: ["video-reactions", videoId] });
      } else {
        queryClient.invalidateQueries({ queryKey: ["video-reactions", videoId] });
      }
    } catch {
      queryClient.invalidateQueries({ queryKey: ["video-reactions", videoId] });
    }
  };

  return (
    <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap py-2 border-b border-white/10 mb-2">
      <span className="text-xs text-[#8c8c8c] font-medium mr-1 select-none">
        Reactions:
      </span>
      {EMOJIS.map(({ emoji, label }) => {
        const reactionData = reactionsList.find((r: any) => r.emoji === emoji);
        const count = reactionData ? reactionData.count : 0;
        const userReacted = reactionData ? reactionData.userReacted : false;
        const isBouncing = animatingEmoji === emoji;

        return (
          <button
            key={emoji}
            onClick={() => handleToggle(emoji)}
            title={label}
            className={cn(
              "flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs transition-all select-none border",
              userReacted
                ? "bg-purple-600/25 border-purple-500/50 text-purple-200 shadow-sm shadow-purple-500/10"
                : "bg-[#252525] border-transparent hover:border-white/15 text-[#bdbdbd] hover:bg-[#2e2e2e]",
              isBouncing && "scale-125 duration-150"
            )}
          >
            <span className="text-sm leading-none">{emoji}</span>
            <span
              className={cn(
                "font-medium",
                userReacted ? "text-purple-300" : "text-[#9e9e9e]"
              )}
            >
              {count}
            </span>
          </button>
        );
      })}
    </div>
  );
}
