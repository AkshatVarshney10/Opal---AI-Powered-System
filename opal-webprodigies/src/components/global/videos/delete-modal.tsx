'use client'

import React, { useState } from 'react'
import { deleteVideo } from '@/actions/workspace'
import { useQueryClient } from '@tanstack/react-query'
import { Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'

type Props = {
  videoId: string
  videoTitle?: string
  className?: string
  variant?: 'icon' | 'button'
  redirectOnDelete?: string
}

const DeleteVideoModal = ({
  videoId,
  videoTitle,
  className = '',
  variant = 'icon',
  redirectOnDelete,
}: Props) => {
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const queryClient = useQueryClient()
  const router = useRouter()

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()

    if (loading) return
    setLoading(true)

    try {
      const res = await deleteVideo(videoId)
      if (res && res.status === 200) {
        toast.success(res.message || 'Video deleted successfully')
        setOpen(false)
        await queryClient.invalidateQueries({ queryKey: ['user-videos'] })
        await queryClient.invalidateQueries({ queryKey: ['user-archive-videos'] })
        await queryClient.invalidateQueries({ queryKey: ['folder-videos'] })

        if (redirectOnDelete) {
          router.push(redirectOnDelete)
        } else {
          router.refresh()
        }
      } else {
        toast.error(res?.message || 'Failed to delete video')
      }
    } catch (err: any) {
      toast.error(err?.message || 'Something went wrong')
    } finally {
      setLoading(false)
    }
  }

  const handleTriggerClick = (e: React.MouseEvent) => {
    e.preventDefault()
    e.stopPropagation()
    setOpen(true)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild onClick={handleTriggerClick}>
        {variant === 'button' ? (
          <button
            title="Delete Video"
            className={`flex items-center gap-2 px-4 py-2 rounded-full border border-red-500/30 hover:border-red-500 text-xs sm:text-sm font-medium transition-colors text-red-400 hover:text-red-300 hover:bg-red-500/10 ${className}`}
          >
            <Trash2 size={15} />
            <span>Delete</span>
          </button>
        ) : (
          <button
            title="Delete Video"
            className={`p-1.5 rounded-md hover:bg-red-500/20 text-[#888] hover:text-red-400 transition-colors flex items-center justify-center ${className}`}
          >
            <Trash2 size={15} />
          </button>
        )}
      </DialogTrigger>
      <DialogContent
        onClick={(e) => e.stopPropagation()}
        className="bg-[#171717] border border-[#2d2d2d] text-white sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold flex items-center gap-2 text-red-400">
            <Trash2 size={18} />
            Delete Video
          </DialogTitle>
          <DialogDescription className="text-sm text-[#888] leading-relaxed pt-2">
            Are you sure you want to permanently delete{' '}
            <span className="text-white font-medium">"{videoTitle || 'this video'}"</span>?
            This action cannot be undone and will permanently remove the video from your workspace.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter className="flex gap-2 sm:justify-end pt-4">
          <Button
            type="button"
            variant="ghost"
            onClick={(e) => {
              e.preventDefault()
              e.stopPropagation()
              setOpen(false)
            }}
            disabled={loading}
            className="text-[#9D9D9D] hover:text-white hover:bg-[#252525]"
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="destructive"
            onClick={handleDelete}
            disabled={loading}
            className="bg-red-600 hover:bg-red-700 text-white flex items-center gap-1.5"
          >
            {loading && <Loader2 size={14} className="animate-spin" />}
            <span>{loading ? 'Deleting...' : 'Delete Video'}</span>
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export default DeleteVideoModal

