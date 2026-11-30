'use client'

import { useEffect, useState, useCallback, useRef } from 'react'
import io, { Socket } from 'socket.io-client'
import { useRouter } from 'next/navigation'

export type ProcessingStep =
  | 'uploading'
  | 'extracting_media'
  | 'generating_ai'
  | 'finalizing_db'
  | 'completed'

export type ProgressData = {
  step: ProcessingStep | string
  progress: number
  message?: string
  videoId?: string
  recordingId?: string
}

export const STEP_PERCENTAGES: Record<string, number> = {
  uploading: 25,
  extracting_media: 50,
  generating_ai: 75,
  finalizing_db: 90,
  completed: 100,
}

export const STEP_LABELS: Record<string, string> = {
  uploading: 'Uploading & Verifying',
  extracting_media: 'Extracting Audio & Noise Suppression',
  generating_ai: 'Generating AI Speech & Summaries',
  finalizing_db: 'Finalizing Database & Publishing',
  completed: 'Processing Complete',
}

export const useVideoProcessingProgress = (
  videoId: string,
  isInitiallyProcessing: boolean = false
) => {
  const router = useRouter()
  const [step, setStep] = useState<string>('uploading')
  const [progress, setProgress] = useState<number>(25)
  const [message, setMessage] = useState<string>('Processing video...')
  const [isCompleted, setIsCompleted] = useState<boolean>(!isInitiallyProcessing)
  const isCompletedRef = useRef<boolean>(!isInitiallyProcessing)

  // Direct database status check via Next.js preview endpoint
  const checkDatabaseStatus = useCallback(async () => {
    if (!videoId || isCompletedRef.current) return false

    try {
      const res = await fetch(`/api/preview/${videoId}`, {
        cache: 'no-store',
        headers: { 'Cache-Control': 'no-cache' },
      })

      if (res.ok) {
        const json = await res.json()
        const videoData = json?.data || json?.video

        if (
          videoData &&
          (videoData.processing === false ||
            Boolean(videoData.cloudFrontUrl) ||
            videoData.processingStatus === 'COMPLETED')
        ) {
          console.log('✅ Video database status confirmed completed:', videoId)
          isCompletedRef.current = true
          setProgress(100)
          setStep('completed')
          setMessage('Processing complete! Loading video...')
          setIsCompleted(true)

          setTimeout(() => {
            router.refresh()
          }, 800)
          return true
        }
      }
    } catch (err) {
      // Non-fatal check error
    }
    return false
  }, [videoId, router])

  useEffect(() => {
    if (!isInitiallyProcessing) {
      setIsCompleted(true)
      isCompletedRef.current = true
      return
    }

    // 1. Immediately verify if database already marked the video as completed
    checkDatabaseStatus()

    const socketUrl =
      process.env.NEXT_PUBLIC_SOCKET_URL ||
      process.env.NEXT_PUBLIC_EXPRESS_URL ||
      'http://localhost:5000'

    let socket: Socket | null = null

    try {
      socket = io(socketUrl, {
        transports: ['websocket', 'polling'],
        reconnection: true,
        reconnectionAttempts: 10,
        reconnectionDelay: 1000,
      })

      socket.on('connect', () => {
        console.log('📡 Web connected to Opal media socket server for progress:', socket?.id)
        socket?.emit('subscribe-progress', { videoId })
      })

      socket.on('processing-progress', (data: ProgressData) => {
        console.log('📊 Real-time processing progress received:', data)
        if (
          !data.videoId ||
          data.videoId === videoId ||
          !data.recordingId ||
          data.recordingId === videoId
        ) {
          if (data.step) setStep(data.step)
          if (typeof data.progress === 'number') setProgress(data.progress)
          if (data.message) setMessage(data.message)

          if (data.progress >= 100 || data.step === 'completed') {
            isCompletedRef.current = true
            setIsCompleted(true)
            setTimeout(() => {
              router.refresh()
            }, 800)
          }
        }
      })

      socket.on('processing-complete', (data: any) => {
        if (!data.videoId || data.videoId === videoId) {
          isCompletedRef.current = true
          setProgress(100)
          setStep('completed')
          setIsCompleted(true)
          setTimeout(() => {
            router.refresh()
          }, 800)
        }
      })
    } catch (err) {
      console.warn('Socket connection error in web client:', err)
    }

    // Realistic stepped progress and active database polling
    const interval = setInterval(() => {
      if (isCompletedRef.current) {
        clearInterval(interval)
        return
      }

      // Check DB on every tick so 90% stall is broken immediately
      checkDatabaseStatus().then((done) => {
        if (done) {
          clearInterval(interval)
          return
        }

        setProgress((prev) => {
          if (prev < 25) {
            setStep('uploading')
            return 25
          } else if (prev < 50) {
            setStep('extracting_media')
            return 50
          } else if (prev < 75) {
            setStep('generating_ai')
            return 75
          } else if (prev < 90) {
            setStep('finalizing_db')
            return 90
          }
          return prev
        })
      })
    }, 3000)

    return () => {
      clearInterval(interval)
      if (socket) {
        socket.disconnect()
      }
    }
  }, [videoId, isInitiallyProcessing, router, checkDatabaseStatus])

  return {
    step,
    progress,
    message,
    isCompleted,
    checkNow: checkDatabaseStatus,
  }
}
