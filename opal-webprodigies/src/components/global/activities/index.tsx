'use client'

import CommentForm from '@/components/forms/comment-form'
import { TabsContent } from '@/components/ui/tabs'
import React from 'react'
import CommentCard from '../comment-card'
import VideoReactions from '../video-reactions'
import { useQueryData } from '@/hooks/useQueryData'
import { getVideoComments } from '@/actions/user'
import { VideoCommentProps, VideoCommentItem } from '@/types/index.type'
import { MessageSquare } from 'lucide-react'

type Props = {
  author: string
  videoId: string
}

const Activities = ({ author, videoId }: Props) => {
  const { data } = useQueryData(['video-comments'], () =>
    getVideoComments(videoId)
  )

  const commentsData = (data || {}) as VideoCommentProps
  const comments: VideoCommentItem[] = Array.isArray(commentsData.data)
    ? commentsData.data
    : []

  return (
    <TabsContent
      value="Activity"
      className="rounded-xl flex flex-col gap-y-4 sm:gap-y-5"
    >
      {/* Live Video Reactions Bar */}
      <VideoReactions videoId={videoId} />

      {/* Post a Comment */}
      <div className="bg-[#1D1D1D] p-3 rounded-xl border border-white/10">
        <CommentForm author={author} videoId={videoId} />
      </div>

      {/* Comments List */}
      <div className="flex flex-col gap-y-3 mt-1">
        {comments.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-8 text-center bg-[#1D1D1D]/50 rounded-xl border border-white/5">
            <MessageSquare className="w-8 h-8 text-[#555] mb-2" />
            <p className="text-sm font-medium text-[#AAA]">No comments yet</p>
            <p className="text-xs text-[#777] mt-0.5">
              Be the first to share your thoughts or ask a question!
            </p>
          </div>
        ) : (
          comments.map((comment) => (
            <CommentCard
              key={comment.id}
              comment={comment.comment}
              commentId={comment.id}
              videoId={videoId}
              createdAt={comment.createdAt}
              author={{
                image: comment.User?.image || '',
                firstname: comment.User?.firstname || 'User',
                lastname: comment.User?.lastname || '',
              }}
              authorRole={comment.authorRole}
              isAuthor={comment.isAuthor}
              canDelete={comment.canDelete}
              reactionCounts={comment.reactionCounts}
              reply={comment.reply || []}
            />
          ))
        )}
      </div>
    </TabsContent>
  )
}

export default Activities
