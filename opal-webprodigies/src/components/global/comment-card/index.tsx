'use client'

import CommentForm from '@/components/forms/comment-form'
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { CommentRepliesProps, EmojiReactionCount } from '@/types/index.type'
import { DotIcon, Edit3, Trash2, Check, X, CornerDownRight, ChevronDown, ChevronUp, Loader2 } from 'lucide-react'
import React, { useState } from 'react'
import { toast } from 'sonner'
import { editComment, deleteComment, toggleCommentReaction } from '@/actions/user'
import { useQueryClient } from '@tanstack/react-query'

type Props = {
  comment: string
  author: { image: string; firstname: string; lastname: string }
  videoId: string
  commentId: string
  reply: CommentRepliesProps[]
  isReply?: boolean
  createdAt: Date
  authorRole?: 'Owner' | 'Collaborator' | 'Guest'
  isAuthor?: boolean
  canDelete?: boolean
  reactionCounts?: EmojiReactionCount[]
  depth?: number
}

const EMOJI_OPTIONS = ['👍', '❤️', '🎉', '🚀']

const CommentCard = ({
  author,
  comment,
  reply,
  videoId,
  commentId,
  isReply,
  createdAt,
  authorRole = 'Guest',
  isAuthor = false,
  canDelete = false,
  reactionCounts = [],
  depth = 0,
}: Props) => {
  const queryClient = useQueryClient()
  const [onReply, setOnReply] = useState<boolean>(false)
  const [showReplies, setShowReplies] = useState<boolean>(true)

  // Edit state
  const [isEditing, setIsEditing] = useState<boolean>(false)
  const [editText, setEditText] = useState<string>(comment)
  const [isSaving, setIsSaving] = useState<boolean>(false)

  // Delete state
  const [isDeleting, setIsDeleting] = useState<boolean>(false)

  // Animating reaction
  const [animatingEmoji, setAnimatingEmoji] = useState<string | null>(null)

  const createdDate = new Date(createdAt)
  const daysAgo = Math.floor(
    (new Date().getTime() - (isNaN(createdDate.getTime()) ? Date.now() : createdDate.getTime())) / (24 * 60 * 60 * 1000)
  )

  const handleSaveEdit = async () => {
    if (!editText.trim()) {
      toast.error('Comment cannot be empty')
      return
    }
    setIsSaving(true)
    try {
      const res = await editComment(commentId, editText.trim())
      if (res.status === 200) {
        toast.success('Comment updated')
        setIsEditing(false)
        queryClient.invalidateQueries({ queryKey: ['video-comments'] })
      } else {
        toast.error(res.data || 'Failed to edit comment')
      }
    } catch {
      toast.error('Failed to edit comment')
    } finally {
      setIsSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!window.confirm('Are you sure you want to delete this comment?')) return
    setIsDeleting(true)
    try {
      const res = await deleteComment(commentId)
      if (res.status === 200) {
        toast.success('Comment deleted')
        queryClient.invalidateQueries({ queryKey: ['video-comments'] })
      } else {
        toast.error(res.data || 'Failed to delete comment')
      }
    } catch {
      toast.error('Failed to delete comment')
    } finally {
      setIsDeleting(false)
    }
  }

  const handleToggleReaction = async (emoji: string) => {
    setAnimatingEmoji(emoji)
    setTimeout(() => setAnimatingEmoji(null), 300)

    try {
      const res = await toggleCommentReaction(commentId, emoji)
      if (res.status === 401) {
        toast.error('Please sign in to react')
      } else if (res.status === 200) {
        queryClient.invalidateQueries({ queryKey: ['video-comments'] })
      } else {
        toast.error(res.data || 'Failed to react')
      }
    } catch {
      queryClient.invalidateQueries({ queryKey: ['video-comments'] })
    }
  }

  const renderBadge = () => {
    if (authorRole === 'Owner') {
      return (
        <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
          Owner
        </span>
      )
    }
    if (authorRole === 'Collaborator') {
      return (
        <span className="px-2 py-0.5 text-[10px] font-semibold rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/30">
          Collaborator
        </span>
      )
    }
    return (
      <span className="px-2 py-0.5 text-[10px] font-medium rounded-full bg-white/5 text-[#888] border border-white/10">
        Guest
      </span>
    )
  }

  const initials = `${author.firstname?.[0] || 'U'}${author.lastname?.[0] || ''}`.toUpperCase()

  return (
    <Card
      className={cn(
        isReply
          ? 'bg-[#181818]/80 border-l-2 border-l-purple-500/40 border-y-0 border-r-0 rounded-none pl-3 sm:pl-4 py-2.5 my-1.5 shadow-none'
          : 'border border-white/10 bg-[#1D1D1D] p-3 sm:p-4 shadow-none rounded-xl',
        'relative group transition-all duration-200'
      )}
    >
      {/* Header: Avatar, Name, Badge, Date, Edit/Delete Actions */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <Avatar className="w-7 h-7 sm:w-8 sm:h-8">
            <AvatarImage src={author.image} alt={author.firstname} />
            <AvatarFallback className="bg-purple-950 text-purple-300 text-xs">
              {initials}
            </AvatarFallback>
          </Avatar>
          <div className="flex items-center gap-1.5 flex-wrap">
            <p className="capitalize text-xs sm:text-sm font-medium text-white/90">
              {author.firstname} {author.lastname}
            </p>
            {renderBadge()}
            <div className="flex items-center text-[#707070] text-xs">
              <DotIcon className="w-3.5 h-3.5" />
              <span>
                {isNaN(daysAgo) || daysAgo === 0 ? 'Today' : `${daysAgo}d ago`}
              </span>
            </div>
          </div>
        </div>

        {/* Comment Actions (Edit / Delete) */}
        <div className="flex items-center gap-1 opacity-70 group-hover:opacity-100 transition-opacity">
          {isAuthor && !isEditing && (
            <button
              onClick={() => {
                setIsEditing(true)
                setEditText(comment)
              }}
              className="p-1 text-[#888] hover:text-white transition rounded"
              title="Edit comment"
            >
              <Edit3 size={13} />
            </button>
          )}
          {canDelete && (
            <button
              onClick={handleDelete}
              disabled={isDeleting}
              className="p-1 text-[#888] hover:text-red-400 transition rounded"
              title="Delete comment"
            >
              {isDeleting ? <Loader2 size={13} className="animate-spin text-red-400" /> : <Trash2 size={13} />}
            </button>
          )}
        </div>
      </div>

      {/* Body: Either Inline Textarea or Comment Text */}
      <div className="mt-2 text-sm text-[#CCCCCC] leading-relaxed">
        {isEditing ? (
          <div className="flex flex-col gap-2 mt-1">
            <textarea
              value={editText}
              onChange={(e) => setEditText(e.target.value)}
              className="w-full bg-[#141414] border border-white/20 rounded-lg p-2.5 text-xs sm:text-sm text-white focus:outline-none focus:border-purple-500 resize-none min-h-[70px]"
              autoFocus
            />
            <div className="flex items-center justify-end gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setIsEditing(false)}
                className="h-7 text-xs text-[#999] hover:text-white"
              >
                <X size={12} className="mr-1" />
                Cancel
              </Button>
              <Button
                size="sm"
                onClick={handleSaveEdit}
                disabled={isSaving}
                className="h-7 text-xs bg-purple-600 hover:bg-purple-700 text-white"
              >
                {isSaving ? <Loader2 size={12} className="animate-spin mr-1" /> : <Check size={12} className="mr-1" />}
                Save
              </Button>
            </div>
          </div>
        ) : (
          <p className="whitespace-pre-wrap break-words">{comment}</p>
        )}
      </div>

      {/* Footer: Reactions Bar & Reply Trigger */}
      <div className="flex items-center justify-between gap-2 mt-2.5 pt-1.5 flex-wrap">
        {/* Emoji Reactions */}
        <div className="flex items-center gap-1 flex-wrap">
          {EMOJI_OPTIONS.map((emoji) => {
            const rxData = reactionCounts.find((r) => r.emoji === emoji)
            const count = rxData ? rxData.count : 0
            const userReacted = rxData ? rxData.userReacted : false
            const isBouncing = animatingEmoji === emoji

            return (
              <button
                key={emoji}
                onClick={() => handleToggleReaction(emoji)}
                className={cn(
                  'flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs transition border select-none',
                  userReacted
                    ? 'bg-purple-600/30 border-purple-500/60 text-purple-200'
                    : count > 0
                    ? 'bg-white/5 border-white/10 text-[#AAA] hover:bg-white/10'
                    : 'bg-transparent border-transparent hover:bg-white/5 text-[#777] opacity-60 hover:opacity-100',
                  isBouncing && 'scale-125 duration-150'
                )}
                title={`React ${emoji}`}
              >
                <span className="text-xs leading-none">{emoji}</span>
                {count > 0 && <span className="text-[11px] font-medium">{count}</span>}
              </button>
            )
          })}
        </div>

        {/* Reply Trigger */}
        <div className="flex items-center gap-2">
          {reply.length > 0 && (
            <button
              onClick={() => setShowReplies(!showReplies)}
              className="text-[11px] text-purple-400 hover:text-purple-300 flex items-center gap-1 transition"
            >
              {showReplies ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
              {showReplies ? 'Hide replies' : `Replies (${reply.length})`}
            </button>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={() => setOnReply(!onReply)}
            className="h-6 px-2.5 text-xs rounded-full bg-[#252525] text-[#BBB] hover:text-white hover:bg-[#333]"
          >
            <CornerDownRight size={11} className="mr-1" />
            Reply
          </Button>
        </div>
      </div>

      {/* Reply Form */}
      {onReply && (
        <div className="mt-3 pt-2 border-t border-white/5">
          <CommentForm
            close={() => setOnReply(false)}
            videoId={videoId}
            commentId={commentId}
            author={`${author.firstname || ''} ${author.lastname || ''}`.trim() || 'User'}
          />
        </div>
      )}

      {/* Nested Replies */}
      {reply.length > 0 && showReplies && (
        <div className="flex flex-col gap-y-2 mt-3 pt-2 border-t border-white/5 pl-2 sm:pl-3">
          {reply.map((r) => (
            <CommentCard
              key={r.id}
              isReply
              comment={r.comment}
              commentId={r.id}
              videoId={videoId}
              createdAt={r.createdAt}
              author={{
                image: r.User?.image || '',
                firstname: r.User?.firstname || 'User',
                lastname: r.User?.lastname || '',
              }}
              authorRole={r.authorRole}
              isAuthor={r.isAuthor}
              canDelete={r.canDelete}
              reactionCounts={r.reactionCounts}
              reply={r.reply || []}
              depth={depth + 1}
            />
          ))}
        </div>
      )}
    </Card>
  )
}

export default CommentCard
