"use client";

import React, { useState } from "react";
import { useQueryData } from "@/hooks/useQueryData";
import {
  getWorkspaceMembersAndInvites,
  updateMemberRole,
  removeMember,
  leaveWorkspace,
  cancelInvite,
} from "@/actions/workspace";
import { inviteMembers } from "@/actions/user";
import { useQueryClient } from "@tanstack/react-query";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Users,
  UserPlus,
  Mail,
  ShieldAlert,
  ShieldCheck,
  Shield,
  Eye,
  Trash2,
  LogOut,
  Copy,
  Check,
  Clock,
  Loader2,
  X,
  AlertTriangle,
} from "lucide-react";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { cn } from "@/lib/utils";

type Props = {
  workspaceId: string;
};

export default function WorkspaceMembers({ workspaceId }: Props) {
  const queryClient = useQueryClient();
  const router = useRouter();

  // Invite form state
  const [showInviteForm, setShowInviteForm] = useState(false);
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState<"ADMIN" | "MEMBER" | "VIEWER">("MEMBER");
  const [isInviting, setIsInviting] = useState(false);

  // Copied invite ID state
  const [copiedInviteId, setCopiedInviteId] = useState<string | null>(null);

  // Loading action states
  const [loadingActionId, setLoadingActionId] = useState<string | null>(null);

  const { data, isFetching } = useQueryData(
    ["workspace-members", workspaceId],
    () => getWorkspaceMembersAndInvites(workspaceId)
  );

  const workspaceData = (data as any)?.data;
  const members = workspaceData?.members || [];
  const pendingInvites = workspaceData?.pendingInvites || [];
  const owner = workspaceData?.owner;
  const canManage = workspaceData?.canManage || false;
  const isOwner = workspaceData?.isOwner || false;
  const currentUserRole = workspaceData?.currentUserRole || "MEMBER";

  // Handle invite member
  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inviteEmail || !inviteEmail.includes("@")) {
      toast.error("Please enter a valid email address");
      return;
    }

    setIsInviting(true);
    try {
      // In Opal, inviteMembers requires receiverId or will search by email
      const res = await inviteMembers(workspaceId, "", inviteEmail.trim(), inviteRole);
      if (res.status === 200) {
        toast.success(`Invitation sent to ${inviteEmail}`);
        setInviteEmail("");
        setShowInviteForm(false);
        queryClient.invalidateQueries({ queryKey: ["workspace-members", workspaceId] });
      } else {
        toast.error(res.data || "Could not send invitation");
      }
    } catch {
      toast.error("Failed to send invitation");
    } finally {
      setIsInviting(false);
    }
  };

  // Handle role change
  const handleRoleChange = async (memberId: string, newRole: "ADMIN" | "MEMBER" | "VIEWER") => {
    setLoadingActionId(memberId);
    try {
      const res = await updateMemberRole(workspaceId, memberId, newRole);
      if (res.status === 200) {
        toast.success(res.message);
        queryClient.invalidateQueries({ queryKey: ["workspace-members", workspaceId] });
      } else {
        toast.error(res.message || "Failed to update role");
      }
    } catch {
      toast.error("An error occurred while updating role");
    } finally {
      setLoadingActionId(null);
    }
  };

  // Handle remove member
  const handleRemoveMember = async (memberId: string, memberName: string) => {
    if (!window.confirm(`Are you sure you want to remove ${memberName} from this workspace?`)) {
      return;
    }
    setLoadingActionId(memberId);
    try {
      const res = await removeMember(workspaceId, memberId);
      if (res.status === 200) {
        toast.success(res.message);
        queryClient.invalidateQueries({ queryKey: ["workspace-members", workspaceId] });
      } else {
        toast.error(res.message || "Failed to remove member");
      }
    } catch {
      toast.error("An error occurred while removing member");
    } finally {
      setLoadingActionId(null);
    }
  };

  // Handle leave workspace
  const handleLeaveWorkspace = async () => {
    if (
      !window.confirm(
        "Are you sure you want to leave this workspace? You will lose access to all its videos and folders."
      )
    ) {
      return;
    }
    setLoadingActionId("leave");
    try {
      const res = await leaveWorkspace(workspaceId);
      if (res.status === 200) {
        toast.success(res.message);
        router.push("/dashboard");
      } else {
        toast.error(res.message || "Failed to leave workspace");
      }
    } catch {
      toast.error("An error occurred while leaving workspace");
    } finally {
      setLoadingActionId(null);
    }
  };

  // Handle cancel invite
  const handleCancelInvite = async (inviteId: string) => {
    setLoadingActionId(inviteId);
    try {
      const res = await cancelInvite(inviteId);
      if (res.status === 200) {
        toast.success(res.message);
        queryClient.invalidateQueries({ queryKey: ["workspace-members", workspaceId] });
      } else {
        toast.error(res.message || "Failed to cancel invitation");
      }
    } catch {
      toast.error("An error occurred while cancelling invitation");
    } finally {
      setLoadingActionId(null);
    }
  };

  // Copy invite link
  const handleCopyInviteLink = (inviteId: string) => {
    const url = `${window.location.origin}/invite/${inviteId}`;
    navigator.clipboard.writeText(url);
    setCopiedInviteId(inviteId);
    toast.success("Invite link copied to clipboard");
    setTimeout(() => setCopiedInviteId(null), 2500);
  };

  const getRoleBadge = (role: string) => {
    switch (role?.toUpperCase()) {
      case "OWNER":
        return (
          <span className="flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
            <ShieldCheck size={12} />
            Owner
          </span>
        );
      case "ADMIN":
        return (
          <span className="flex items-center gap-1 px-2.5 py-0.5 text-xs font-semibold rounded-full bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
            <Shield size={12} />
            Admin
          </span>
        );
      case "MEMBER":
        return (
          <span className="flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
            <Users size={12} />
            Member
          </span>
        );
      case "VIEWER":
      default:
        return (
          <span className="flex items-center gap-1 px-2.5 py-0.5 text-xs font-medium rounded-full bg-muted text-muted-foreground border border-border">
            <Eye size={12} />
            Viewer
          </span>
        );
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {/* Top Header Card */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl bg-card border border-border shadow-sm">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-xl font-bold text-foreground">Team Members</h2>
            {getRoleBadge(currentUserRole)}
          </div>
          <p className="text-xs sm:text-sm text-muted-foreground mt-1">
            Manage who has access to this workspace and their permission levels.
          </p>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          {canManage && (
            <Button
              onClick={() => setShowInviteForm(!showInviteForm)}
              className="bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm flex items-center gap-1.5 w-full sm:w-auto"
            >
              <UserPlus size={15} />
              {showInviteForm ? "Close Form" : "Invite Member"}
            </Button>
          )}

          {!isOwner && (
            <Button
              variant="outline"
              onClick={handleLeaveWorkspace}
              disabled={loadingActionId === "leave"}
              className="border-red-500/30 text-red-500 hover:bg-red-500/10 text-xs sm:text-sm flex items-center gap-1.5"
            >
              {loadingActionId === "leave" ? (
                <Loader2 size={14} className="animate-spin" />
              ) : (
                <LogOut size={14} />
              )}
              Leave Workspace
            </Button>
          )}
        </div>
      </div>

      {/* Invite Member Collapsible Form */}
      {showInviteForm && (
        <form
          onSubmit={handleSendInvite}
          className="p-4 rounded-xl bg-card border border-purple-500/30 shadow-sm flex flex-col sm:flex-row gap-3 items-end"
        >
          <div className="flex-1 w-full">
            <label className="text-xs text-muted-foreground mb-1 block">Email Address</label>
            <div className="relative">
              <Mail className="absolute left-3 top-2.5 text-muted-foreground" size={16} />
              <Input
                type="email"
                placeholder="colleague@company.com"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                required
                className="pl-9 bg-background border-border text-foreground text-xs sm:text-sm"
              />
            </div>
          </div>

          <div className="w-full sm:w-44">
            <label className="text-xs text-muted-foreground mb-1 block">Role</label>
            <Select
              value={inviteRole}
              onValueChange={(val: any) => setInviteRole(val)}
            >
              <SelectTrigger className="bg-background border-border text-foreground text-xs sm:text-sm">
                <SelectValue placeholder="Select role" />
              </SelectTrigger>
              <SelectContent className="bg-popover border-border text-popover-foreground">
                <SelectItem value="ADMIN">Admin (Full Control)</SelectItem>
                <SelectItem value="MEMBER">Member (Can Upload)</SelectItem>
                <SelectItem value="VIEWER">Viewer (Read Only)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            type="submit"
            disabled={isInviting}
            className="bg-purple-600 hover:bg-purple-700 text-white text-xs sm:text-sm w-full sm:w-auto"
          >
            {isInviting ? <Loader2 size={14} className="animate-spin mr-1" /> : null}
            Send Invite
          </Button>
        </form>
      )}

      {/* Active Members List */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-foreground/90 uppercase tracking-wider">
            Active Members ({1 + members.length})
          </h3>
        </div>

        <div className="bg-card rounded-xl border border-border divide-y divide-border shadow-sm">
          {/* Workspace Owner Row */}
          {owner && (
            <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <Avatar className="w-9 h-9 sm:w-10 sm:h-10 border border-purple-500/30">
                  <AvatarImage src={owner.image} alt={owner.firstname} />
                  <AvatarFallback className="bg-purple-900 text-purple-200 text-xs">
                    {`${owner.firstname?.[0] || "O"}${owner.lastname?.[0] || ""}`}
                  </AvatarFallback>
                </Avatar>
                <div>
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium text-foreground">
                      {`${owner.firstname || ""} ${owner.lastname || ""}`.trim() || "Workspace Owner"}
                    </p>
                    {isOwner && (
                      <span className="text-[10px] text-purple-500 font-mono font-medium">(You)</span>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">{owner.email}</p>
                </div>
              </div>

              <div className="flex items-center gap-3">
                {getRoleBadge("OWNER")}
              </div>
            </div>
          )}

          {/* Members Rows */}
          {members.map((m: any) => {
            const memberName = `${m.firstname || ""} ${m.lastname || ""}`.trim() || m.email || "Member";
            const isLoading = loadingActionId === m.id;

            return (
              <div
                key={m.id}
                className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-muted/40 transition"
              >
                <div className="flex items-center gap-3">
                  <Avatar className="w-9 h-9 sm:w-10 sm:h-10">
                    <AvatarImage src={m.image} alt={m.firstname} />
                    <AvatarFallback className="bg-muted text-foreground text-xs">
                      {`${m.firstname?.[0] || "U"}${m.lastname?.[0] || ""}`}
                    </AvatarFallback>
                  </Avatar>
                  <div>
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-medium text-foreground">{memberName}</p>
                      {m.isCurrentUser && (
                        <span className="text-[10px] text-purple-500 font-mono font-medium">(You)</span>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground">{m.email}</p>
                  </div>
                </div>

                <div className="flex items-center gap-3 justify-between sm:justify-end">
                  {/* Role Selector if canManage, otherwise read-only badge */}
                  {canManage ? (
                    <Select
                      defaultValue={m.role || "MEMBER"}
                      onValueChange={(val: any) => handleRoleChange(m.id, val)}
                      disabled={isLoading}
                    >
                      <SelectTrigger className="w-32 h-8 text-xs bg-background border-border text-foreground">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent className="bg-popover border-border text-popover-foreground">
                        <SelectItem value="ADMIN">Admin</SelectItem>
                        <SelectItem value="MEMBER">Member</SelectItem>
                        <SelectItem value="VIEWER">Viewer</SelectItem>
                      </SelectContent>
                    </Select>
                  ) : (
                    getRoleBadge(m.role)
                  )}

                  {/* Remove Button for Admins / Owners */}
                  {canManage && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemoveMember(m.id, memberName)}
                      disabled={isLoading}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-red-500 hover:bg-red-500/10"
                      title="Remove Member"
                    >
                      {isLoading ? (
                        <Loader2 size={13} className="animate-spin" />
                      ) : (
                        <Trash2 size={14} />
                      )}
                    </Button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Pending Invitations Section */}
      {pendingInvites.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-foreground/90 uppercase tracking-wider flex items-center gap-2">
              <Clock size={15} className="text-yellow-500" />
              Pending Invitations ({pendingInvites.length})
            </h3>
          </div>

          <div className="bg-card rounded-xl border border-border divide-y divide-border shadow-sm">
            {pendingInvites.map((inv: any) => {
              const isLoading = loadingActionId === inv.id;
              const isCopied = copiedInviteId === inv.id;

              return (
                <div
                  key={inv.id}
                  className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-yellow-500/10 border border-yellow-500/20 flex items-center justify-center text-yellow-500">
                      <Mail size={16} />
                    </div>
                    <div>
                      <p className="text-sm font-medium text-foreground">
                        {inv.email || "Invited User"}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Invited by {inv.senderName || "Workspace Admin"} as{" "}
                        <span className="text-foreground/90 font-medium">{inv.role}</span>
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 justify-end">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleCopyInviteLink(inv.id)}
                      className="h-8 text-xs border-border text-foreground hover:bg-muted"
                    >
                      {isCopied ? (
                        <Check size={12} className="mr-1 text-green-500" />
                      ) : (
                        <Copy size={12} className="mr-1" />
                      )}
                      {isCopied ? "Copied" : "Copy Link"}
                    </Button>

                    {canManage && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => handleCancelInvite(inv.id)}
                        disabled={isLoading}
                        className="h-8 text-xs text-muted-foreground hover:text-red-500 hover:bg-red-500/10"
                      >
                        {isLoading ? (
                          <Loader2 size={13} className="animate-spin mr-1" />
                        ) : (
                          <X size={13} className="mr-1" />
                        )}
                        Cancel
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Role Permissions Information Card */}
      <div className="p-4 rounded-xl bg-muted/40 border border-border flex flex-col sm:flex-row gap-4 items-start text-xs text-muted-foreground">
        <div className="flex-1">
          <p className="font-semibold text-foreground/90 mb-1 flex items-center gap-1.5">
            <Shield size={14} className="text-purple-500" />
            Workspace Roles & Permissions
          </p>
          <ul className="list-disc list-inside space-y-1 mt-1 text-muted-foreground">
            <li>
              <strong className="text-foreground/90">Admin:</strong> Full access to invite members, update roles, create folders, and manage workspace settings.
            </li>
            <li>
              <strong className="text-foreground/90">Member:</strong> Can record videos, upload files, and create folders.
            </li>
            <li>
              <strong className="text-foreground/90">Viewer:</strong> Can view, comment on, and react to shared videos.
            </li>
          </ul>
        </div>
      </div>
    </div>
  );
}
