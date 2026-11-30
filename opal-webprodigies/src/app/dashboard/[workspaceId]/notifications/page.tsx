"use client";

import React, { useState } from "react";
import {
  getNotifications,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  dismissNotification,
  clearAllNotifications,
} from "@/actions/user";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useQueryData } from "@/hooks/useQueryData";
import { useQueryClient } from "@tanstack/react-query";
import { useParams, useRouter } from "next/navigation";
import {
  Bell,
  Check,
  CheckCheck,
  Trash2,
  X,
  Eye,
  UserPlus,
  MessageSquare,
  Sparkles,
  Loader2,
  Inbox,
  Filter,
} from "lucide-react";
import { toast } from "sonner";

type NotificationItem = {
  id: string;
  userId: string | null;
  content: string;
  read?: boolean;
  createdAt?: string | Date;
};

export default function NotificationsPage() {
  const params = useParams();
  const router = useRouter();
  const workspaceId = (params?.workspaceId as string) || "";
  const queryClient = useQueryClient();

  const [filter, setFilter] = useState<"all" | "unread">("all");
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [isClearingAll, setIsClearingAll] = useState(false);
  const [pendingIds, setPendingIds] = useState<Set<string>>(new Set());

  const { data: notificationsData, isPending } = useQueryData(
    ["user-notifications"],
    getNotifications
  );

  const notificationsPayload = (notificationsData || {}) as {
    status?: number;
    data?: {
      notification?: NotificationItem[];
      _count?: { notification: number };
      unreadCount?: number;
    };
  };

  const notificationList: NotificationItem[] =
    notificationsPayload?.data?.notification || [];
  const unreadCount: number =
    notificationsPayload?.data?.unreadCount ??
    notificationList.filter((n) => !n.read).length;

  const filteredList =
    filter === "unread"
      ? notificationList.filter((n) => !n.read)
      : notificationList;

  // Mark single notification as read
  const handleMarkAsRead = async (
    e: React.MouseEvent,
    notificationId: string
  ) => {
    e.stopPropagation();
    setPendingIds((prev) => new Set(prev).add(notificationId));

    try {
      const res = await markNotificationAsRead(notificationId);
      if (res.status === 200) {
        toast.success("Notification marked as read");
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] });
      } else {
        toast.error(res.message || "Failed to mark as read");
      }
    } catch {
      toast.error("Could not update notification");
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(notificationId);
        return next;
      });
    }
  };

  // Mark all notifications as read
  const handleMarkAllAsRead = async () => {
    if (unreadCount === 0) return;
    setIsMarkingAll(true);
    try {
      const res = await markAllNotificationsAsRead();
      if (res.status === 200) {
        toast.success("All notifications marked as read");
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] });
      } else {
        toast.error(res.message || "Failed to mark all as read");
      }
    } catch {
      toast.error("Could not mark all as read");
    } finally {
      setIsMarkingAll(false);
    }
  };

  // Dismiss / delete single notification
  const handleDismiss = async (e: React.MouseEvent, notificationId: string) => {
    e.stopPropagation();
    setPendingIds((prev) => new Set(prev).add(notificationId));

    try {
      const res = await dismissNotification(notificationId);
      if (res.status === 200) {
        toast.success("Notification dismissed");
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] });
      } else {
        toast.error(res.message || "Failed to dismiss notification");
      }
    } catch {
      toast.error("Could not dismiss notification");
    } finally {
      setPendingIds((prev) => {
        const next = new Set(prev);
        next.delete(notificationId);
        return next;
      });
    }
  };

  // Clear all notifications
  const handleClearAll = async () => {
    if (notificationList.length === 0) return;
    setIsClearingAll(true);
    try {
      const res = await clearAllNotifications();
      if (res.status === 200) {
        toast.success("All notifications cleared");
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] });
      } else {
        toast.error(res.message || "Failed to clear notifications");
      }
    } catch {
      toast.error("Could not clear notifications");
    } finally {
      setIsClearingAll(false);
    }
  };

  // Click on a notification card: mark as read and navigate if link is detected
  const handleCardClick = async (n: NotificationItem) => {
    if (!n.read) {
      markNotificationAsRead(n.id).then(() => {
        queryClient.invalidateQueries({ queryKey: ["user-notifications"] });
      });
    }

    // Smart link routing based on notification content
    const content = n.content.toLowerCase();
    if (content.includes("video") || content.includes("watched")) {
      router.push(`/dashboard/${workspaceId}`);
    } else if (content.includes("invite") || content.includes("workspace")) {
      router.push(`/dashboard/${workspaceId}/settings`);
    }
  };

  // Format relative timestamp
  const formatTimestamp = (dateInput?: string | Date) => {
    if (!dateInput) return "Recently";
    const date = new Date(dateInput);
    const now = new Date();
    const diffMs = now.getTime() - date.getTime();
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

    if (diffMins < 1) return "Just now";
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays === 1) return "Yesterday";
    return `${diffDays}d ago`;
  };

  // Get notification icon & color based on content
  const getNotificationIcon = (content: string) => {
    const text = content.toLowerCase();
    if (text.includes("watched") || text.includes("view")) {
      return {
        icon: <Eye size={16} className="text-purple-400" />,
        bg: "bg-purple-950/50 border-purple-800/40",
      };
    }
    if (text.includes("invite") || text.includes("member")) {
      return {
        icon: <UserPlus size={16} className="text-blue-400" />,
        bg: "bg-blue-950/50 border-blue-800/40",
      };
    }
    if (text.includes("comment")) {
      return {
        icon: <MessageSquare size={16} className="text-emerald-400" />,
        bg: "bg-emerald-950/50 border-emerald-800/40",
      };
    }
    return {
      icon: <Bell size={16} className="text-amber-400" />,
      bg: "bg-amber-950/50 border-amber-800/40",
    };
  };

  return (
    <div className="flex flex-col gap-6 max-w-4xl pb-16">
      {/* Header Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#141414] border border-[#262626] p-5 rounded-2xl shadow-xl">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-[#7928CA]">
            <Bell size={20} />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-2">
              <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
                Notifications Center
              </h2>
              {unreadCount > 0 && (
                <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-gradient-to-r from-purple-600 to-pink-600 text-white shadow-sm">
                  {unreadCount} new
                </span>
              )}
            </div>
            <p className="text-xs sm:text-sm text-neutral-400 mt-0.5">
              Stay updated on video views, team activity, and workspace invitations.
            </p>
          </div>
        </div>

        {/* Global Action Buttons */}
        <div className="flex items-center gap-2 w-full sm:w-auto">
          {unreadCount > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={isMarkingAll}
              onClick={handleMarkAllAsRead}
              className="text-xs font-semibold border-[#333] bg-[#1c1c1f] hover:bg-[#25252a] text-neutral-200 flex items-center gap-1.5 h-8 rounded-xl transition-colors"
            >
              {isMarkingAll ? (
                <Loader2 size={13} className="animate-spin text-purple-400" />
              ) : (
                <CheckCheck size={14} className="text-purple-400" />
              )}
              <span>Mark all as read</span>
            </Button>
          )}

          {notificationList.length > 0 && (
            <Button
              variant="outline"
              size="sm"
              disabled={isClearingAll}
              onClick={handleClearAll}
              className="text-xs font-semibold border-[#333] bg-[#1c1c1f] hover:bg-red-950/30 hover:border-red-900/50 text-neutral-400 hover:text-red-400 flex items-center gap-1.5 h-8 rounded-xl transition-colors"
            >
              {isClearingAll ? (
                <Loader2 size={13} className="animate-spin text-red-400" />
              ) : (
                <Trash2 size={13} />
              )}
              <span>Clear all</span>
            </Button>
          )}
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex items-center gap-2 border-b border-[#262626] pb-3">
        <button
          onClick={() => setFilter("all")}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
            filter === "all"
              ? "bg-[#252528] text-white"
              : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          <span>All</span>
          <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-[#18181a] border border-[#333]">
            {notificationList.length}
          </span>
        </button>

        <button
          onClick={() => setFilter("unread")}
          className={`text-xs font-semibold px-3 py-1.5 rounded-lg transition-colors flex items-center gap-1.5 ${
            filter === "unread"
              ? "bg-[#252528] text-white"
              : "text-neutral-400 hover:text-neutral-200"
          }`}
        >
          <span>Unread</span>
          {unreadCount > 0 && (
            <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-purple-600/30 text-purple-300 border border-purple-500/40 font-bold">
              {unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Notifications List */}
      {isPending ? (
        <div className="py-20 flex flex-col items-center justify-center gap-3 text-neutral-400">
          <Loader2 size={24} className="animate-spin text-[#7928CA]" />
          <p className="text-xs">Loading notifications...</p>
        </div>
      ) : filteredList.length === 0 ? (
        <div className="border border-dashed border-[#2f2f35] rounded-2xl p-16 flex flex-col items-center justify-center text-center gap-3 bg-[#121214]">
          <div className="w-14 h-14 rounded-full bg-[#1c1c20] flex items-center justify-center text-neutral-500">
            <Inbox size={26} className="text-neutral-500" />
          </div>
          <h4 className="text-base font-semibold text-white">
            {filter === "unread" ? "No unread notifications" : "No notifications yet"}
          </h4>
          <p className="text-xs text-neutral-400 max-w-sm">
            {filter === "unread"
              ? "You've read all your notifications. Switch to 'All' to review previous updates."
              : "When someone watches your videos, invites you to a workspace, or comments, you'll see it here."}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          {filteredList.map((n) => {
            const isUnread = !n.read;
            const isPendingAction = pendingIds.has(n.id);
            const { icon, bg } = getNotificationIcon(n.content);

            return (
              <div
                key={n.id}
                onClick={() => handleCardClick(n)}
                className={`group border rounded-2xl p-4 flex items-center justify-between gap-4 cursor-pointer transition-all duration-200 ${
                  isUnread
                    ? "bg-[#18181c] border-[#7928CA]/40 hover:border-[#7928CA] shadow-md shadow-purple-950/10"
                    : "bg-[#141416] border-[#242428] hover:border-[#38383e] opacity-80 hover:opacity-100"
                }`}
              >
                {/* Left: Icon & Content */}
                <div className="flex items-start gap-3.5 min-w-0 flex-1">
                  {/* Status Indicator Dot */}
                  <div className="pt-2">
                    {isUnread ? (
                      <span className="block w-2 h-2 rounded-full bg-purple-500 shadow-[0_0_8px_#7928CA]" />
                    ) : (
                      <span className="block w-2 h-2 rounded-full bg-transparent" />
                    )}
                  </div>

                  {/* Icon Badge */}
                  <div
                    className={`w-9 h-9 rounded-xl border flex items-center justify-center shrink-0 mt-0.5 ${bg}`}
                  >
                    {icon}
                  </div>

                  {/* Text Details */}
                  <div className="flex flex-col min-w-0 flex-1">
                    <p
                      className={`text-sm leading-relaxed ${
                        isUnread
                          ? "text-white font-semibold"
                          : "text-neutral-300 font-normal"
                      }`}
                    >
                      {n.content}
                    </p>
                    <span className="text-[11px] text-neutral-500 mt-1 flex items-center gap-1.5">
                      <span>{formatTimestamp(n.createdAt)}</span>
                      <span>•</span>
                      <span className="text-neutral-400 group-hover:text-[#7928CA] transition-colors">
                        Click to view
                      </span>
                    </span>
                  </div>
                </div>

                {/* Right: Actions */}
                <div className="flex items-center gap-1.5 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                  {isUnread && (
                    <button
                      type="button"
                      disabled={isPendingAction}
                      onClick={(e) => handleMarkAsRead(e, n.id)}
                      title="Mark as read"
                      className="p-2 rounded-lg hover:bg-[#25252a] text-neutral-400 hover:text-emerald-400 transition-colors"
                    >
                      {isPendingAction ? (
                        <Loader2 size={15} className="animate-spin text-purple-400" />
                      ) : (
                        <Check size={15} />
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isPendingAction}
                    onClick={(e) => handleDismiss(e, n.id)}
                    title="Dismiss notification"
                    className="p-2 rounded-lg hover:bg-red-950/40 text-neutral-400 hover:text-red-400 transition-colors"
                  >
                    <X size={15} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
