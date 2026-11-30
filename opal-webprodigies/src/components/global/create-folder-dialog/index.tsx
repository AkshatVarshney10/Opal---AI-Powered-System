"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { FolderPlus, Loader2 } from "lucide-react";
import { createWorkspaceFolder } from "@/actions/workspace";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";

type Props = {
  workspaceId: string;
  className?: string;
};

export default function CreateFolderDialog({ workspaceId, className }: Props) {
  const [isOpen, setIsOpen] = useState(false);
  const [folderName, setFolderName] = useState("");
  const [isPending, setIsPending] = useState(false);
  const router = useRouter();
  const queryClient = useQueryClient();

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!folderName.trim()) {
      toast.error("Please enter a folder name");
      return;
    }

    setIsPending(true);
    try {
      const res = await createWorkspaceFolder(workspaceId, folderName.trim());
      if (res.status === 200) {
        toast.success(`Folder "${folderName}" created successfully!`);
        setFolderName("");
        setIsOpen(false);
        queryClient.invalidateQueries({ queryKey: ["workspace-folders"] });
        router.refresh();
      } else {
        toast.error(res.message || "Failed to create folder");
      }
    } catch (err: any) {
      toast.error(err.message || "Something went wrong creating folder");
    } finally {
      setIsPending(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button
          variant="outline"
          className={`flex items-center gap-2 border-[#2f2f35] bg-[#1a1a1e] hover:bg-[#25252b] text-neutral-200 text-xs font-semibold px-4 py-2 rounded-xl h-auto transition-colors ${
            className || ""
          }`}
        >
          <FolderPlus size={15} className="text-amber-400" />
          <span>New Folder</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-[#171717] border border-[#2d2d2d] text-white rounded-2xl max-w-md">
        <DialogHeader>
          <DialogTitle className="text-lg font-bold flex items-center gap-2">
            <FolderPlus size={20} className="text-amber-400" />
            <span>Create Team Folder</span>
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleCreate} className="flex flex-col gap-4 mt-2">
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-neutral-400">
              Folder Name
            </label>
            <Input
              type="text"
              autoFocus
              value={folderName}
              onChange={(e) => setFolderName(e.target.value)}
              placeholder="e.g., Marketing Demos, Onboarding Videos"
              className="bg-[#121212] border-[#333] text-white text-sm focus:border-amber-400"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setIsOpen(false)}
              className="text-neutral-400 hover:text-white text-xs"
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isPending || !folderName.trim()}
              className="bg-amber-500 hover:bg-amber-600 text-black font-semibold text-xs px-5 flex items-center gap-2"
            >
              {isPending && <Loader2 size={14} className="animate-spin" />}
              <span>Create Folder</span>
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
