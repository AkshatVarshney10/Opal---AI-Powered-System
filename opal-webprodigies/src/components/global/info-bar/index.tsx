import { UserButton } from '@clerk/nextjs'
import React from 'react'
import RecordVideoModal from '@/components/global/record-video'
import UploadVideoModal from '@/components/global/upload-video'
import GlobalSearch from '@/components/global/global-search'

type Props = {
  activeWorkspaceId?: string
}

const InfoBar = ({ activeWorkspaceId }: Props) => {
  return (
    <header className="pl-20 md:pl-[265px] fixed top-0 left-0 right-0 p-4 flex items-center justify-between gap-4 z-30 bg-transparent pointer-events-none">
      <div className="w-full max-w-lg pointer-events-auto">
        <GlobalSearch workspaceId={activeWorkspaceId} />
      </div>
      <div className="flex items-center gap-4 pointer-events-auto">
        <UploadVideoModal />
        <RecordVideoModal />
        <UserButton />
      </div>
    </header>
  )
}

export default InfoBar
