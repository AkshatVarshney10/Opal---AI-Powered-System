import React from "react";
import { getWorkspaceAnalyticsAndActivity } from "@/actions/workspace";
import { redirect } from "next/navigation";
import Link from "next/link";
import {
  Video as VideoIcon,
  Eye,
  Clock,
  HardDrive,
  Plus,
  ArrowRight,
  Sparkles,
  MessageSquare,
  UserPlus,
  PlayCircle,
  FolderPlus,
  Upload,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import RecordVideoModal from "@/components/global/record-video";
import UploadVideoModal from "@/components/global/upload-video";
import CreateFolderDialog from "@/components/global/create-folder-dialog";
import PaymentButton from "@/components/global/payment-button";

type Props = {
  params: { workspaceId: string } | Promise<{ workspaceId: string }>;
};

export default async function WorkspaceHomePage({ params }: Props) {
  const resolvedParams = await Promise.resolve(params);
  const workspaceId = resolvedParams.workspaceId;

  const result = await getWorkspaceAnalyticsAndActivity(workspaceId);

  if (result.status === 403) {
    redirect(`/dashboard/${workspaceId}`);
  }

  const {
    workspaceName = "Workspace",
    workspaceType = "PERSONAL",
    plan = "FREE",
    metrics = {
      totalVideos: 0,
      totalViews: 0,
      watchTime: "0 mins",
      storageUsed: "0 MB",
    },
    recentVideos = [],
    activityFeed = [],
  } = result.data || {};

  const isPro = plan === "PRO";

  return (
    <div className="flex flex-col gap-8 pb-16 max-w-7xl">
      {/* Quick Actions Header Toolbar */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-[#141414] border border-[#262626] p-5 rounded-2xl shadow-xl">
        <div className="flex flex-col">
          <div className="flex items-center gap-2">
            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Welcome back to {workspaceName}
            </h2>
            <span
              className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${
                isPro
                  ? "bg-amber-500/10 text-amber-400 border-amber-500/30"
                  : "bg-purple-500/10 text-purple-400 border-purple-500/30"
              }`}
            >
              {plan} PLAN
            </span>
          </div>
          <p className="text-xs sm:text-sm text-neutral-400 mt-1">
            Overview of your screen recordings, workspace analytics, and team collaborations.
          </p>
        </div>

        {/* Quick Action Buttons */}
        <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
          <CreateFolderDialog workspaceId={workspaceId} />
          <UploadVideoModal />
          <RecordVideoModal />
        </div>
      </div>

      {/* Key Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Metric 1: Total Recordings */}
        <div className="bg-[#171717] border border-[#27272a] hover:border-[#3f3f46] p-5 rounded-2xl transition-all shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-400">Total Recordings</span>
            <div className="w-9 h-9 rounded-xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-[#7928CA]">
              <VideoIcon size={18} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
              {metrics.totalVideos}
            </h3>
            <p className="text-xs text-neutral-500 mt-1">Videos in workspace</p>
          </div>
        </div>

        {/* Metric 2: Total Views */}
        <div className="bg-[#171717] border border-[#27272a] hover:border-[#3f3f46] p-5 rounded-2xl transition-all shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-400">Total Views</span>
            <div className="w-9 h-9 rounded-xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-blue-400">
              <Eye size={18} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
              {metrics.totalViews}
            </h3>
            <p className="text-xs text-neutral-500 mt-1">Audience view count</p>
          </div>
        </div>

        {/* Metric 3: Total Watch Time */}
        <div className="bg-[#171717] border border-[#27272a] hover:border-[#3f3f46] p-5 rounded-2xl transition-all shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-400">Est. Watch Time</span>
            <div className="w-9 h-9 rounded-xl bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
              <Clock size={18} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
              {metrics.watchTime}
            </h3>
            <p className="text-xs text-neutral-500 mt-1">Total time viewed</p>
          </div>
        </div>

        {/* Metric 4: Cloud Storage */}
        <div className="bg-[#171717] border border-[#27272a] hover:border-[#3f3f46] p-5 rounded-2xl transition-all shadow-md flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-neutral-400">Cloud Storage</span>
            <div className="w-9 h-9 rounded-xl bg-amber-500/10 border border-amber-500/20 flex items-center justify-center text-amber-400">
              <HardDrive size={18} />
            </div>
          </div>
          <div className="mt-4">
            <h3 className="text-2xl sm:text-3xl font-extrabold text-white">
              {metrics.storageUsed}
            </h3>
            <p className="text-xs text-neutral-500 mt-1">
              {isPro ? "Unlimited cloud hosting" : "Standard cloud storage"}
            </p>
          </div>
        </div>
      </div>

      {/* Main Content: Recent Videos (2 Cols) + Activity Feed (1 Col) */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Left Column: Recent Recordings Grid */}
        <div className="lg:col-span-2 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-white">Recent Recordings</h3>
              <span className="text-xs text-neutral-500 font-mono">({recentVideos.length})</span>
            </div>
            <Link
              href={`/dashboard/${workspaceId}`}
              className="text-xs font-semibold text-[#7928CA] hover:text-[#9347e3] flex items-center gap-1 transition-colors"
            >
              <span>View All Library</span>
              <ArrowRight size={14} />
            </Link>
          </div>

          {recentVideos.length === 0 ? (
            <div className="border border-dashed border-[#2f2f35] rounded-2xl p-12 flex flex-col items-center justify-center text-center gap-3 bg-[#121214]">
              <div className="w-12 h-12 rounded-full bg-[#1c1c20] flex items-center justify-center text-neutral-500">
                <VideoIcon size={24} />
              </div>
              <h4 className="text-base font-semibold text-white">No recordings published yet</h4>
              <p className="text-xs text-neutral-400 max-w-sm">
                Get started by recording your screen or uploading an existing video directly into this workspace.
              </p>
              <div className="mt-2 flex gap-3">
                <UploadVideoModal />
                <RecordVideoModal />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {recentVideos.map((video: any) => {
                const daysAgo = Math.floor(
                  (new Date().getTime() - new Date(video.createdAt).getTime()) /
                    (24 * 60 * 60 * 1000)
                );
                return (
                  <Link
                    key={video.id}
                    href={`/dashboard/${workspaceId}/video/${video.id}`}
                    className="group bg-[#171717] border border-[#27272a] hover:border-[#7928CA]/60 rounded-2xl overflow-hidden transition-all hover:shadow-xl flex flex-col"
                  >
                    {/* Thumbnail Container */}
                    <div className="relative aspect-video w-full bg-black overflow-hidden flex items-center justify-center">
                      {video.thumbnail ? (
                        <img
                          src={video.thumbnail}
                          alt={video.title || "video"}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <VideoIcon size={28} className="text-neutral-600" />
                      )}

                      {/* Overlay Play Icon */}
                      <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                        <PlayCircle size={36} className="text-white drop-shadow-lg" />
                      </div>

                      {/* Processing Badge */}
                      <div className="absolute top-2.5 left-2.5">
                        {video.processing ? (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-purple-900/80 border border-purple-500/50 text-purple-200 backdrop-blur-md">
                            Processing
                          </span>
                        ) : (
                          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-black/60 border border-white/20 text-white backdrop-blur-md">
                            Ready
                          </span>
                        )}
                      </div>

                      {/* Views Badge */}
                      <div className="absolute bottom-2.5 right-2.5 bg-black/70 backdrop-blur-md px-2 py-0.5 rounded-md text-[10px] font-medium text-neutral-200 flex items-center gap-1">
                        <Eye size={10} />
                        <span>{video.views}</span>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-4 flex flex-col flex-1 justify-between">
                      <div>
                        <h4 className="text-sm font-semibold text-white group-hover:text-[#7928CA] transition-colors line-clamp-1">
                          {video.title || "Untitled Video"}
                        </h4>
                        <p className="text-xs text-neutral-400 mt-1 line-clamp-2">
                          {video.description || "No description provided."}
                        </p>
                      </div>

                      <div className="flex items-center justify-between text-[11px] text-neutral-500 mt-3 pt-2.5 border-t border-[#262626]">
                        <span>{daysAgo === 0 ? "Today" : `${daysAgo}d ago`}</span>
                        <span className="text-neutral-400 font-medium">
                          {video.Folder?.name ? `📁 ${video.Folder.name}` : "Library Root"}
                        </span>
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        {/* Right Column: Team Activity Feed */}
        <div className="lg:col-span-1 flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <h3 className="text-lg font-bold text-white">Team Activity</h3>
              <span className="inline-block w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
            </div>
            <Link
              href={`/dashboard/${workspaceId}/notifications`}
              className="text-xs text-neutral-400 hover:text-white transition-colors"
            >
              Notifications
            </Link>
          </div>

          <div className="bg-[#171717] border border-[#27272a] rounded-2xl p-4 flex flex-col gap-3 shadow-md">
            {activityFeed.length === 0 ? (
              <div className="py-8 text-center text-neutral-500 text-xs">
                No recent activity in this workspace.
              </div>
            ) : (
              activityFeed.map((item: any) => {
                const itemDaysAgo = Math.floor(
                  (new Date().getTime() - new Date(item.createdAt).getTime()) /
                    (24 * 60 * 60 * 1000)
                );
                return (
                  <Link
                    key={item.id}
                    href={item.link || `/dashboard/${workspaceId}`}
                    className="p-3 rounded-xl bg-[#1f1f22] hover:bg-[#27272c] border border-[#2d2d32] transition-colors flex items-start gap-3 group"
                  >
                    <Avatar className="w-8 h-8 border border-[#3f3f46] shrink-0 mt-0.5">
                      <AvatarImage src={item.avatar || ""} />
                      <AvatarFallback className="bg-purple-950 text-purple-300 text-xs font-bold">
                        {item.initial}
                      </AvatarFallback>
                    </Avatar>

                    <div className="flex flex-col min-w-0 flex-1">
                      <span className="text-xs font-semibold text-white group-hover:text-[#7928CA] transition-colors line-clamp-1">
                        {item.title}
                      </span>
                      <span className="text-[11px] text-neutral-400 line-clamp-1 mt-0.5">
                        {item.subtitle}
                      </span>
                      <span className="text-[10px] text-neutral-500 mt-1">
                        {itemDaysAgo === 0 ? "Today" : `${itemDaysAgo}d ago`}
                      </span>
                    </div>
                  </Link>
                );
              })
            )}
          </div>

          {/* Pro Upgrade Callout if on Free Plan */}
          {!isPro && (
            <div className="bg-gradient-to-br from-[#1d1229] to-[#141416] border border-[#7928CA]/40 p-5 rounded-2xl flex flex-col gap-3 shadow-lg">
              <div className="flex items-center gap-2">
                <Sparkles size={18} className="text-amber-400" />
                <h4 className="text-sm font-bold text-white">Unlock Unlimited Pro</h4>
              </div>
              <p className="text-xs text-neutral-300 leading-relaxed">
                Record in 1080p Full HD without the 5-minute limit, unlock automated AI speech-to-text, and create unlimited workspaces.
              </p>
              <div className="pt-1">
                <PaymentButton
                  text="Upgrade to Pro (₹499)"
                  className="w-full text-xs font-bold py-2 bg-gradient-to-r from-[#7928CA] to-[#FF0080] hover:opacity-95 text-white shadow-md"
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
