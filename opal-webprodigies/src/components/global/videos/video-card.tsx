'use client'
import React from 'react'
import Loader from '../loader'
import CardMenu from './video-card-menu'
import CopyLink from './copy-link'
import ArchiveButton from './archive-button'
import DeleteVideoModal from './delete-modal'
import Link from 'next/link'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Dot, Share2, User, Archive } from 'lucide-react'
import { useVideoProcessingProgress } from '@/hooks/useVideoProcessingProgress'

type Props = {
  User: {
    firstname: string | null
    lastname: string | null
    image: string | null
  } | null
  id: string
  Folder: {
    id: string
    name: string
  } | null
  createdAt: Date
  title: string | null
  source: string
  processing: boolean
  workspaceId: string
  thumbnail?: string | null
  cloudFrontUrl?: string | null
  archived?: boolean
  isArchive?: boolean
}

const VideoCard = (props: Props) => {
  const { progress } = useVideoProcessingProgress(props.id, props.processing)

  const daysAgo = Math.floor(
    (new Date().getTime() - new Date(props.createdAt).getTime()) / (24 * 60 * 60 * 1000)
  )

  const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || 'dkszdt1zx'
  const cleanSource = props.source ? props.source.replace(/\.webm$/i, '') : ''
  const videoSrc =
    props.cloudFrontUrl && props.cloudFrontUrl.startsWith('http')
      ? props.cloudFrontUrl
      : props.source?.startsWith('http')
      ? props.source
      : `https://res.cloudinary.com/${cloudName}/video/upload/opal/${cleanSource}.webm`

  const posterSrc =
    props.thumbnail ||
    `https://res.cloudinary.com/${cloudName}/video/upload/so_1,w_640,h_360,c_fill/opal/${cleanSource}.jpg`

  const isArchived = Boolean(props.archived || props.isArchive)

  return (
    <Loader
      className="bg-[#171717] flex justify-center items-center border-[1px] border-[rgb(37,37,37)] rounded-xl"
      state={false}
    >
      <div className="group overflow-hidden cursor-pointer bg-[#171717] relative border-[1px] border-[#252525] flex flex-col rounded-xl hover:border-[#383838] transition-all">
        {/* Card Action Controls (Hover Toolbar) */}
        <div className="absolute top-2.5 right-2.5 z-50 flex items-center gap-1 p-1 rounded-lg bg-black/75 backdrop-blur-md border border-[#333] shadow-lg opacity-0 group-hover:opacity-100 transition-opacity">
          <CardMenu
            currentFolderName={props.Folder?.name}
            videoId={props.id}
            currentWorkspace={props.workspaceId}
            currentFolder={props.Folder?.id}
          />
          <ArchiveButton
            videoId={props.id}
            isArchived={isArchived}
          />
          <DeleteVideoModal
            videoId={props.id}
            videoTitle={props.title || 'Untitled Video'}
          />
          <CopyLink
            className="p-1.5 h-7 w-7 rounded-md bg-transparent hover:bg-[#2e2e2e] flex items-center justify-center text-[#888] hover:text-white"
            videoId={props.id}
          />
        </div>

        {/* Status Badges */}
        {props.processing ? (
          <div className="absolute top-3 left-3 z-30 flex flex-col gap-1 w-28">
            <div className="bg-[#7928CA]/90 backdrop-blur-md text-white text-[10px] font-medium px-2 py-0.5 rounded-full flex items-center justify-between shadow-md border border-purple-400/30">
              <span className="flex items-center gap-1">
                <span className="h-1.5 w-1.5 rounded-full bg-white animate-pulse" />
                Processing
              </span>
              <span className="font-mono text-[9px] font-bold">{progress}%</span>
            </div>
            <div className="w-full h-1 bg-black/60 rounded-full overflow-hidden border border-white/10">
              <div
                className="h-full bg-gradient-to-r from-blue-400 to-purple-500 rounded-full transition-all duration-300"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        ) : isArchived ? (
          <div className="absolute top-3 left-3 z-30 bg-[#252525]/90 backdrop-blur-md text-[#bbb] text-[10px] font-medium px-2 py-0.5 rounded-full flex items-center gap-1 border border-[#444] shadow-md">
            <Archive size={11} className="text-blue-400" />
            Archived
          </div>
        ) : null}

        <Link
          href={`/dashboard/${props.workspaceId}/video/${props.id}`}
          className="hover:bg-[#202020] transition duration-150 flex flex-col justify-between h-full"
        >
          <video
            controls={false}
            preload="metadata"
            poster={posterSrc}
            className="w-full aspect-video object-cover opacity-80 z-20"
          >
            <source src={videoSrc} type="video/webm" />
          </video>
          <div className="px-5 py-3 flex flex-col gap-2 z-20">
            <h2 className="text-sm font-semibold text-[#BDBDBD] truncate" title={props.title || 'Untitled Video'}>
              {props.title || 'Untitled Video'}
            </h2>
            <div className="flex gap-x-2 items-center mt-3">
              <Avatar className="w-7 h-7">
                <AvatarImage src={props.User?.image as string} />
                <AvatarFallback>
                  <User size={14} />
                </AvatarFallback>
              </Avatar>
              <div>
                <p className="capitalize text-xs text-[#BDBDBD]">
                  {props.User?.firstname} {props.User?.lastname}
                </p>
                <p className="text-[#6d6b6b] text-xs flex items-center">
                  <Dot /> {daysAgo === 0 ? 'Today' : `${daysAgo}d ago`}
                </p>
              </div>
            </div>
            <div className="mt-3">
              <span className="flex gap-x-1 items-center">
                <Share2
                  fill="#9D9D9D"
                  className="text-[#9D9D9D]"
                  size={12}
                />
                <p className="text-xs text-[#9D9D9D] capitalize">
                  {props.User?.firstname ? `${props.User.firstname}'s Workspace` : 'Workspace'}
                </p>
              </span>
            </div>
          </div>
        </Link>
      </div>
    </Loader>
  )
}

export default VideoCard
