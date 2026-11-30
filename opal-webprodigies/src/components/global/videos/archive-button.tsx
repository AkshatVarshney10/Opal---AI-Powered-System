'use client'

import React, { useState } from 'react'
import { archiveVideo } from '@/actions/workspace'
import { useQueryClient } from '@tanstack/react-query'
import { Archive, ArchiveRestore, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'

type Props = {
  videoId: string
  isArchived?: boolean
  className?: string
  variant?: 'icon' | 'button'
}

const ArchiveButton = ({
  videoId,
  isArchived = false,
  className = '',
  variant = 'icon',
}: Props) => {
  const [loading, setLoading] = useState(false)
  const queryClient = useQueryClient()
  const router = useRouter()

  const handleToggleArchive = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()

    if (loading) return
    setLoading(true)

    try {
      const targetState = !isArchived
      const res = await archiveVideo(videoId, targetState)

      if (res && res.status === 200) {
        toast.success(res.message || (targetState ? 'Video moved to archive' : 'Video restored to library'))
        await queryClient.invalidateQueries({ queryKey: ['user-videos'] })
        await queryClient.invalidateQueries({ queryKey: ['user-archive-videos'] })
        await queryClient.invalidateQueries({ queryKey: ['folder-videos'] })
        await queryClient.invalidateQueries({ queryKey: ['preview-video'] })
        router.refresh()
      } else {
        toast.error(res?.message || 'Failed to update video archive status')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  if (variant === 'button') {
    return (
      <button
        onClick={handleToggleArchive}
        disabled={loading}
        title={isArchived ? 'Restore to Library' : 'Move to Archive'}
        className={`flex items-center gap-2 px-4 py-2 rounded-full border border-[#333] hover:border-white text-xs sm:text-sm font-medium transition-colors text-[#9D9D9D] hover:text-white disabled:opacity-50 ${className}`}
      >
        {loading ? (
          <Loader2 size={15} className="animate-spin text-white" />
        ) : isArchived ? (
          <ArchiveRestore size={15} className="text-blue-400" />
        ) : (
          <Archive size={15} className="text-[#9D9D9D]" />
        )}
        <span>{isArchived ? 'Restore to Library' : 'Archive'}</span>
      </button>
    )
  }

  return (
    <button
      onClick={handleToggleArchive}
      disabled={loading}
      title={isArchived ? 'Restore Video to Library' : 'Archive Video'}
      className={`p-1.5 rounded-md hover:bg-[#2e2e2e] text-[#888] hover:text-white transition-colors flex items-center justify-center disabled:opacity-50 ${className}`}
    >
      {loading ? (
        <Loader2 size={15} className="animate-spin text-white" />
      ) : isArchived ? (
        <ArchiveRestore size={15} className="text-blue-400" />
      ) : (
        <Archive size={15} />
      )}
    </button>
  )
}

export default ArchiveButton

