"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import { useParams, useRouter } from "next/navigation";
import { searchWorkspaceContent } from "@/actions/workspace";
import {
  Search as SearchIcon,
  Video as VideoIcon,
  Folder as FolderIcon,
  User as UserIcon,
  X,
  Loader2,
  ExternalLink,
  Copy,
  Eye,
  Calendar,
} from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { toast } from "sonner";

type VideoResult = {
  id: string;
  title: string | null;
  description: string | null;
  thumbnail: string | null;
  createdAt: Date;
  views: number;
  folderId: string | null;
  Folder: { id: string; name: string } | null;
  User: { firstname: string | null; lastname: string | null } | null;
};

type FolderResult = {
  id: string;
  name: string;
  createdAt: Date;
  _count: { videos: number };
};

type MemberResult = {
  id: string;
  firstname: string | null;
  lastname: string | null;
  email: string | null;
  image: string | null;
  role: string;
};

type SearchResults = {
  videos: VideoResult[];
  folders: FolderResult[];
  members: MemberResult[];
};

type FlatItem =
  | { type: "video"; item: VideoResult }
  | { type: "folder"; item: FolderResult }
  | { type: "member"; item: MemberResult };

type Props = {
  workspaceId?: string;
  className?: string;
};

export default function GlobalSearch({ workspaceId: propWorkspaceId, className }: Props) {
  const params = useParams();
  const router = useRouter();
  const workspaceId = propWorkspaceId || (params?.workspaceId as string) || "";

  const [query, setQuery] = useState("");
  const [isOpen, setIsOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [results, setResults] = useState<SearchResults>({
    videos: [],
    folders: [],
    members: [],
  });
  const [selectedIndex, setSelectedIndex] = useState(0);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const debounceTimerRef = useRef<NodeJS.Timeout | null>(null);

  // Flatten active search results for unified arrow-key navigation
  const flatResults: FlatItem[] = [
    ...results.videos.map((item) => ({ type: "video" as const, item })),
    ...results.folders.map((item) => ({ type: "folder" as const, item })),
    ...results.members.map((item) => ({ type: "member" as const, item })),
  ];

  // Perform search call
  const performSearch = useCallback(
    async (searchTerm: string) => {
      if (!searchTerm.trim() || !workspaceId) {
        setResults({ videos: [], folders: [], members: [] });
        setIsLoading(false);
        return;
      }

      setIsLoading(true);
      try {
        const response = await searchWorkspaceContent(workspaceId, searchTerm);
        if (response.status === 200 && response.data) {
          setResults({
            videos: (response.data.videos as any) || [],
            folders: (response.data.folders as any) || [],
            members: (response.data.members as any) || [],
          });
          setSelectedIndex(0);
        } else {
          setResults({ videos: [], folders: [], members: [] });
        }
      } catch (err) {
        console.error("Global search error:", err);
        setResults({ videos: [], folders: [], members: [] });
      } finally {
        setIsLoading(false);
      }
    },
    [workspaceId]
  );

  // Debounced input handler
  const handleQueryChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = e.target.value;
    setQuery(val);
    setIsOpen(true);

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (!val.trim()) {
      setResults({ videos: [], folders: [], members: [] });
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    debounceTimerRef.current = setTimeout(() => {
      performSearch(val);
    }, 250);
  };

  // Clear query and close dropdown
  const handleClear = () => {
    setQuery("");
    setResults({ videos: [], folders: [], members: [] });
    setIsOpen(false);
    inputRef.current?.focus();
  };

  // Action on selecting an item
  const handleSelectItem = (selected: FlatItem) => {
    setIsOpen(false);
    if (selected.type === "video") {
      router.push(`/dashboard/${workspaceId}/video/${selected.item.id}`);
    } else if (selected.type === "folder") {
      router.push(`/dashboard/${workspaceId}/folder/${selected.item.id}`);
    } else if (selected.type === "member") {
      if (selected.item.email) {
        navigator.clipboard.writeText(selected.item.email);
        toast.success(`Copied email to clipboard: ${selected.item.email}`);
      }
    }
  };

  // Keyboard navigation & global Ctrl+K shortcut
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Global shortcut: Ctrl+K / Cmd+K to focus search
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        inputRef.current?.focus();
        setIsOpen(true);
        return;
      }

      if (!isOpen) return;

      if (e.key === "Escape") {
        setIsOpen(false);
        inputRef.current?.blur();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        if (flatResults.length > 0) {
          setSelectedIndex((prev) => (prev + 1) % flatResults.length);
        }
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        if (flatResults.length > 0) {
          setSelectedIndex((prev) => (prev - 1 + flatResults.length) % flatResults.length);
        }
      } else if (e.key === "Enter") {
        e.preventDefault();
        if (flatResults.length > 0 && flatResults[selectedIndex]) {
          handleSelectItem(flatResults[selectedIndex]);
        }
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, flatResults, selectedIndex]);

  // Click outside listener
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const totalResultsCount = flatResults.length;
  let runningIndex = 0;

  return (
    <div ref={containerRef} className={`relative w-full max-w-lg ${className || ""}`}>
      {/* Search Input Bar */}
      <div
        className={`flex items-center gap-3 px-4 py-2 rounded-full border-2 transition-all bg-[#141414] ${
          isOpen
            ? "border-[#7928CA] shadow-[0_0_15px_rgba(121,40,202,0.25)]"
            : "border-[#2d2d2d] hover:border-[#444]"
        }`}
      >
        <SearchIcon
          size={18}
          className={`transition-colors ${isOpen ? "text-[#7928CA]" : "text-[#707070]"}`}
        />
        <input
          ref={inputRef}
          type="text"
          value={query}
          onChange={handleQueryChange}
          onFocus={() => setIsOpen(true)}
          placeholder="Search for people, projects, tags & folders"
          className="bg-transparent border-none outline-none text-sm text-white placeholder-neutral-500 w-full"
        />
        {isLoading && <Loader2 size={16} className="animate-spin text-[#7928CA] shrink-0" />}
        {query && !isLoading && (
          <button
            type="button"
            onClick={handleClear}
            className="text-neutral-500 hover:text-white transition-colors"
          >
            <X size={15} />
          </button>
        )}
        <kbd className="hidden sm:inline-flex items-center gap-1 text-[10px] font-mono px-1.5 py-0.5 rounded bg-[#222] border border-[#333] text-neutral-400 select-none">
          <span className="text-xs">⌘</span>K
        </kbd>
      </div>

      {/* Dropdown Panel */}
      {isOpen && query.trim().length > 0 && (
        <div className="absolute left-0 right-0 top-full mt-2 bg-[#171717] border border-[#2d2d2d] rounded-2xl shadow-2xl overflow-hidden z-50 backdrop-blur-xl max-h-[480px] overflow-y-auto">
          {isLoading && totalResultsCount === 0 ? (
            <div className="p-8 flex flex-col items-center justify-center gap-2 text-neutral-400">
              <Loader2 size={24} className="animate-spin text-[#7928CA]" />
              <p className="text-xs">Searching workspace content...</p>
            </div>
          ) : totalResultsCount === 0 ? (
            <div className="p-8 text-center text-neutral-400">
              <p className="text-sm font-medium text-white mb-1">No results found</p>
              <p className="text-xs text-neutral-500">
                No videos, folders, or members matched &quot;{query}&quot; in this workspace.
              </p>
            </div>
          ) : (
            <div className="py-2">
              {/* Videos Group */}
              {results.videos.length > 0 && (
                <div className="mb-2">
                  <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <VideoIcon size={12} className="text-[#7928CA]" />
                    <span>Videos ({results.videos.length})</span>
                  </div>
                  {results.videos.map((video) => {
                    const currentIndex = runningIndex++;
                    const isSelected = selectedIndex === currentIndex;
                    return (
                      <div
                        key={video.id}
                        onClick={() => handleSelectItem({ type: "video", item: video })}
                        onMouseEnter={() => setSelectedIndex(currentIndex)}
                        className={`px-4 py-2.5 mx-2 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-[#242424] border border-[#7928CA]/50 text-white"
                            : "hover:bg-[#1f1f1f] text-neutral-200"
                        }`}
                      >
                        <div className="flex items-center gap-3 overflow-hidden">
                          <div className="w-12 h-8 rounded-lg bg-black border border-[#333] shrink-0 overflow-hidden relative flex items-center justify-center">
                            {video.thumbnail ? (
                              <img
                                src={video.thumbnail}
                                alt={video.title || "video"}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <VideoIcon size={16} className="text-[#707070]" />
                            )}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className="text-xs font-semibold truncate text-white">
                              {video.title || "Untitled Video"}
                            </span>
                            <span className="text-[11px] text-neutral-400 truncate">
                              {video.description || video.Folder?.name || "Recorded with Opal"}
                            </span>
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0 text-[11px] text-neutral-500">
                          <span className="flex items-center gap-1">
                            <Eye size={12} />
                            {video.views}
                          </span>
                          <ExternalLink size={12} className="opacity-0 group-hover:opacity-100" />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Folders Group */}
              {results.folders.length > 0 && (
                <div className="mb-2">
                  <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <FolderIcon size={12} className="text-amber-400" />
                    <span>Folders ({results.folders.length})</span>
                  </div>
                  {results.folders.map((folder) => {
                    const currentIndex = runningIndex++;
                    const isSelected = selectedIndex === currentIndex;
                    return (
                      <div
                        key={folder.id}
                        onClick={() => handleSelectItem({ type: "folder", item: folder })}
                        onMouseEnter={() => setSelectedIndex(currentIndex)}
                        className={`px-4 py-2 mx-2 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-[#242424] border border-[#7928CA]/50 text-white"
                            : "hover:bg-[#1f1f1f] text-neutral-200"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-8 h-8 rounded-lg bg-amber-500/10 border border-amber-500/20 flex items-center justify-center shrink-0">
                            <FolderIcon size={16} className="text-amber-400" />
                          </div>
                          <div className="flex flex-col">
                            <span className="text-xs font-semibold text-white">
                              {folder.name}
                            </span>
                            <span className="text-[11px] text-neutral-400">
                              {folder._count?.videos || 0} videos
                            </span>
                          </div>
                        </div>
                        <ExternalLink size={12} className="text-neutral-500" />
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Members Group */}
              {results.members.length > 0 && (
                <div>
                  <div className="px-4 py-1.5 text-[11px] font-bold uppercase tracking-wider text-neutral-400 flex items-center gap-1.5">
                    <UserIcon size={12} className="text-blue-400" />
                    <span>Members ({results.members.length})</span>
                  </div>
                  {results.members.map((member) => {
                    const currentIndex = runningIndex++;
                    const isSelected = selectedIndex === currentIndex;
                    return (
                      <div
                        key={member.id}
                        onClick={() => handleSelectItem({ type: "member", item: member })}
                        onMouseEnter={() => setSelectedIndex(currentIndex)}
                        title="Click to copy email address"
                        className={`px-4 py-2 mx-2 rounded-xl flex items-center justify-between gap-3 cursor-pointer transition-colors ${
                          isSelected
                            ? "bg-[#242424] border border-[#7928CA]/50 text-white"
                            : "hover:bg-[#1f1f1f] text-neutral-200"
                        }`}
                      >
                        <div className="flex items-center gap-3">
                          <Avatar className="w-8 h-8 border border-[#333]">
                            <AvatarImage src={member.image || ""} />
                            <AvatarFallback className="bg-purple-950 text-purple-300 text-xs">
                              {member.firstname?.[0] || "U"}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex flex-col">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-white">
                                {member.firstname} {member.lastname}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.2 rounded bg-[#2a2a2a] text-neutral-300 border border-[#3a3a3a]">
                                {member.role}
                              </span>
                            </div>
                            <span className="text-[11px] text-neutral-400">{member.email}</span>
                          </div>
                        </div>
                        <div className="flex items-center gap-1 text-[11px] text-neutral-500">
                          <Copy size={12} />
                          <span>Copy email</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* Footer Guide */}
          <div className="px-4 py-2 border-t border-[#222] bg-[#121212] flex items-center justify-between text-[10px] text-neutral-500">
            <div className="flex items-center gap-3">
              <span>↑↓ to navigate</span>
              <span>↵ to open</span>
              <span>esc to close</span>
            </div>
            <span>Opal Workspace Search</span>
          </div>
        </div>
      )}
    </div>
  );
}
