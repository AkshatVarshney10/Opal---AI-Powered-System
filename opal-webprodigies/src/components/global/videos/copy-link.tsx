import { Links } from '@/components/icons'
import { Button } from '@/components/ui/button'
import React from 'react'
import { toast } from 'sonner'

type Props = {
  className?: string
  videoId: string
  variant?:
    | 'default'
    | 'destructive'
    | 'outline'
    | 'secondary'
    | 'ghost'
    | 'link'
    | null
}

const CopyLink = ({ className, videoId, variant }: Props) => {
  const onCopyClipboard = () => {
    const origin =
      process.env.NEXT_PUBLIC_HOST_URL ||
      (typeof window !== 'undefined' ? window.location.origin : '')
    
    const cleanOrigin = origin.replace(/\/+$/, '')
    const shareUrl = `${cleanOrigin}/preview/${videoId}`

    navigator.clipboard.writeText(shareUrl)
    toast('Copied', {
      description: 'Link successfully copied to clipboard',
    })
  }

  return (
    <Button
      variant={variant}
      onClick={onCopyClipboard}
      className={className}
      title="Copy share link"
    >
      <Links />
    </Button>
  )
}

export default CopyLink
