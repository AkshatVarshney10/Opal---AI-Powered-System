'use client'

import { getPreviewVideo, sendemailForFirstView } from '@/actions/workspace'
import { useQueryData } from '@/hooks/useQueryData'
import { VideoProps } from '@/types/index.type'
import { useRouter } from 'next/navigation'
import React, { useEffect } from 'react'
import CopyLink from '../copy-link'
import RichLink from '../rich-link'
import { truncateString } from '@/lib/utils'
import { AlertCircle, Download, Eye, FileQuestion } from 'lucide-react'
import TabMenu from '../../tabs'
import AiTools from '../../ai-tools'
import VideoTranscript from '../../video-transcript'
import Activities from '../../activities'
import EditVideo from '../edit'
import ArchiveButton from '../archive-button'
import DeleteVideoModal from '../delete-modal'
import ProcessingProgressBar from '../processing-progress'

type Props = {
  videoId: string
}

const VideoPreview = ({ videoId }: Props) => {
  const router = useRouter()

  const { data } = useQueryData(['preview-video'], () =>
    getPreviewVideo(videoId)
  )

  const notifyFirstView = async () => await sendemailForFirstView(videoId)

  const { data: video, status, author } = (data || {}) as VideoProps

  useEffect(() => {
    if (video && video.views === 0) {
      notifyFirstView()
    }
  }, [video?.views])

  // Handle Video Not Found or Private Video Access Denied
  if (status && status !== 200) {
    return (
      <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-4 text-center px-4">
        <div className="h-16 w-16 rounded-full bg-[#1a1a1a] border border-[#333] flex items-center justify-center text-[#888]">
          <FileQuestion size={28} className="text-[#888]" />
        </div>
        <h2 className="text-xl sm:text-2xl font-bold text-white">Video Unavailable</h2>
        <p className="text-sm text-[#888] max-w-md">
          This video does not exist, has been deleted, or is set to private by its owner.
        </p>
      </div>
    )
  }

  if (!video) {
    return (
      <div className="flex h-[70vh] w-full items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#7928CA] border-t-transparent" />
      </div>
    )
  }

  const daysAgo = Math.floor(
    (new Date().getTime() - new Date(video.createdAt).getTime()) / (24 * 60 * 60 * 1000)
  )

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'dkszdt1zx'
  const cleanSource = (video.source || '').replace(/\.webm$/i, '')
  const videoSrc =
    video.cloudFrontUrl && video.cloudFrontUrl.startsWith('http')
      ? video.cloudFrontUrl
      : video.source?.startsWith('http')
      ? video.source
      : `https://res.cloudinary.com/${cloudName}/video/upload/opal/${cleanSource}.webm`

  const posterSrc =
    video.thumbnail ||
    `https://res.cloudinary.com/${cloudName}/video/upload/so_1,w_640,h_360,c_fill/opal/${cleanSource}.jpg`

  const handleDownload = () => {
    window.open(videoSrc, '_blank')
  }

  const isFailed = Boolean(video.description?.includes('Processing failed'))

  return (
    <div className="grid grid-cols-1 xl:grid-cols-3 lg:py-10 py-5 overflow-y-auto gap-5 px-4 lg:px-0">
      {/* Main Video & Details (2 columns) */}
      <div className="flex flex-col lg:col-span-2 gap-y-6 lg:gap-y-10">
        <div>
          <div className="flex flex-col sm:flex-row gap-4 sm:gap-x-5 items-start justify-between">
            <h2 className="text-white text-2xl sm:text-4xl font-bold tracking-tight">
              {video.title}
            </h2>
            {author && (
              <EditVideo
                videoId={videoId}
                title={video.title as string}
                description={video.description as string}
              />
            )}
          </div>
          <div className="flex items-center gap-x-4 mt-2 text-sm sm:text-base">
            <p className="text-[#9D9D9D] capitalize font-medium">
              {video.User?.firstname} {video.User?.lastname}
            </p>
            <span className="text-[#555]">•</span>
            <p className="text-[#707070]">
              {daysAgo === 0 ? 'Today' : `${daysAgo}d ago`}
            </p>
            <span className="text-[#555]">•</span>
            <span className="text-xs text-[#aaa] bg-[#1f1f1f] px-2.5 py-0.5 rounded-full border border-[#2d2d2d] flex items-center gap-1.5">
              <Eye size={12} className="text-[#7928CA]" />
              {video.views} {video.views === 1 ? 'view' : 'views'}
            </span>
          </div>
        </div>

        {/* Video Player */}
        <div className="relative w-full aspect-video rounded-xl overflow-hidden border border-[#2d2d2d] bg-black shadow-2xl">
          {isFailed ? (
            <div className="w-full h-full flex flex-col items-center justify-center gap-3 bg-[#111] text-center p-6">
              <AlertCircle size={32} className="text-red-500" />
              <p className="text-white font-semibold text-base">Processing Failed</p>
              <p className="text-xs text-[#888] max-w-sm">
                Video processing could not be completed normally. Please try re-uploading the recording.
              </p>
            </div>
          ) : video.processing ? (
            <div className="w-full h-full flex flex-col items-center justify-center p-6 bg-[#0e0e0e]/90">
              <ProcessingProgressBar videoId={videoId} isInitiallyProcessing={video.processing} />
            </div>
          ) : (
            <video
              key={videoSrc}
              preload="metadata"
              poster={posterSrc}
              className="w-full h-full object-contain"
              controls
            >
              <source src={videoSrc} type="video/webm" />
              Your browser does not support the video tag.
            </video>
          )}
        </div>

        {/* Description Section */}
        <div className="flex flex-col text-xl sm:text-2xl gap-y-3 p-4 rounded-xl bg-[#171717] border border-[#262626]">
          <div className="flex gap-x-5 items-center justify-between">
            <p className="text-[#BDBDBD] text-base font-semibold">Description</p>
            {author && (
              <EditVideo
                videoId={videoId}
                title={video.title as string}
                description={video.description as string}
              />
            )}
          </div>
          <p className="text-[#9D9D9D] text-sm sm:text-base font-normal leading-relaxed">
            {video.description || 'No description provided for this video.'}
          </p>
        </div>
      </div>

      {/* Sidebar Tools (AI, Transcript, Activity) (1 column) */}
      <div className="lg:col-span-1 flex flex-col gap-y-6 lg:gap-y-8">
        <div className="flex flex-wrap justify-center sm:justify-end gap-2.5 items-center">
          <CopyLink
            variant="outline"
            className="rounded-full bg-transparent px-4 sm:px-6 text-xs sm:text-sm border-[#333] hover:border-[#7928CA] transition-colors"
            videoId={videoId}
          />
          <RichLink
            description={truncateString(video.description as string || '', 150)}
            id={videoId}
            source={video.source}
            title={video.title as string || 'Video'}
          />
          <button
            onClick={handleDownload}
            title="Download Video"
            className="p-2 rounded-full border border-[#333] hover:border-white hover:text-white text-[#777] transition-colors"
          >
            <Download size={16} />
          </button>
          {author && (
            <>
              <ArchiveButton
                variant="button"
                videoId={videoId}
                isArchived={Boolean((video as any).archived)}
              />
              <DeleteVideoModal
                variant="button"
                videoId={videoId}
                videoTitle={video.title as string}
                redirectOnDelete={(video as any).workSpaceId ? `/dashboard/${(video as any).workSpaceId}` : '/dashboard'}
              />
            </>
          )}
        </div>

        <div>
          <TabMenu
            defaultValue="Ai tools"
            triggers={['Ai tools', 'Transcript', 'Activity']}
            className="w-full"
          >
            <AiTools
              videoId={videoId}
              trial={video.User?.trial || false}
              plan={video.User?.subscription?.plan || 'FREE'}
              summary={video.summary || video.summery}
              transcript={video.transcript}
            />
            <VideoTranscript
              videoId={videoId}
              author={Boolean(author)}
              videoTitle={(video.title as string) || "Video"}
              transcript={video.transcript || video.summary || video.summery || ""}
            />
            <Activities
              author={video.User?.firstname as string || 'Author'}
              videoId={videoId}
            />
          </TabMenu>
        </div>
      </div>
    </div>
  )
}

export default VideoPreview
