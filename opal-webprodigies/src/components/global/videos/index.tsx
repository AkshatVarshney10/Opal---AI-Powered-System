'use client'
import { getAllUserVideos } from '@/actions/workspace'
import VideoRecorderDuotone from '@/components/icons/video-recorder-duotone'
import { useQueryData } from '@/hooks/useQueryData'
import { cn } from '@/lib/utils'
import { VideosProps } from '@/types/index.type'
import React from 'react'
import VideoCard from './video-card'
import { Archive } from 'lucide-react'

type Props = {
  folderId?: string
  videosKey: string
  workspaceId: string
  isArchive?: boolean
}

const Videos = ({ folderId, videosKey, workspaceId, isArchive = false }: Props) => {
  const { data: videoData } = useQueryData([videosKey], () =>
    getAllUserVideos(folderId || workspaceId, isArchive)
  )

  const { status: videosStatus, data: videos } = (videoData || {}) as VideosProps

  return (
    <div className="flex flex-col gap-4 mt-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {isArchive ? (
            <Archive className="text-[#9D9D9D]" size={22} />
          ) : (
            <VideoRecorderDuotone />
          )}
          <h2 className="text-[#BdBdBd] text-xl">
            {isArchive ? 'Archived Videos' : 'Videos'}
          </h2>
        </div>
      </div>
      <section
        className={cn(
          videosStatus !== 200 || !videos || videos.length === 0
            ? 'p-5'
            : 'grid grid-cols-1 gap-10 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5'
        )}
      >
        {videosStatus === 200 && videos && videos.length > 0 ? (
          videos.map((video) => (
            <VideoCard
              key={video.id}
              workspaceId={workspaceId}
              isArchive={isArchive}
              {...video}
            />
          ))
        ) : (
          <p className="text-[#707070] text-sm">
            {isArchive
              ? 'No archived videos in this workspace.'
              : 'No videos in workspace'}
          </p>
        )}
      </section>
    </div>
  )
}

export default Videos
