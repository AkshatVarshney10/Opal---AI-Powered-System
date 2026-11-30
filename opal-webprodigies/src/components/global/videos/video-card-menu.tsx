import React from 'react'
import Modal from '../modal'
import { Move } from 'lucide-react'
import ChangeVideoLocation from '@/components/forms/change-video-location'

type Props = {
  videoId: string
  currentWorkspace?: string
  currentFolder?: string
  currentFolderName?: string
}

const CardMenu = ({
  videoId,
  currentFolder,
  currentFolderName,
  currentWorkspace,
}: Props) => {
  return (
    <Modal
      className="flex items-center cursor-pointer gap-x-2"
      title="Move to new Workspace/Folder"
      description="Choose a destination workspace or folder to organize this video."
      trigger={
        <button
          type="button"
          title="Move Video"
          className="p-1.5 rounded-md hover:bg-[#2e2e2e] text-[#888] hover:text-white transition-colors flex items-center justify-center"
        >
          <Move size={15} />
        </button>
      }
    >
      <ChangeVideoLocation
        currentFolder={currentFolder}
        currentWorkSpace={currentWorkspace}
        videoId={videoId}
        currentFolderName={currentFolderName}
      />
    </Modal>
  )
}

export default CardMenu
