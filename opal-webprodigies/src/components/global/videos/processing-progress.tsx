'use client'

import React from 'react'
import {
  useVideoProcessingProgress,
  STEP_LABELS,
} from '@/hooks/useVideoProcessingProgress'
import { CheckCircle2, Cpu, Database, FileAudio, UploadCloud } from 'lucide-react'

type Props = {
  videoId: string
  isInitiallyProcessing?: boolean
  className?: string
}

const STEPS = [
  { key: 'uploading', label: 'Upload', target: 25, icon: UploadCloud },
  { key: 'extracting_media', label: 'Audio & Noise Filter', target: 50, icon: FileAudio },
  { key: 'generating_ai', label: 'AI Transcription', target: 75, icon: Cpu },
  { key: 'finalizing_db', label: 'Publishing', target: 90, icon: Database },
  { key: 'completed', label: 'Ready', target: 100, icon: CheckCircle2 },
]

export const ProcessingProgressBar = ({
  videoId,
  isInitiallyProcessing = true,
  className = '',
}: Props) => {
  const { step, progress, message, checkNow } = useVideoProcessingProgress(
    videoId,
    isInitiallyProcessing
  )

  const currentLabel = STEP_LABELS[step] || step.replace(/_/g, ' ')

  return (
    <div
      className={`w-full max-w-xl mx-auto flex flex-col items-center justify-center gap-6 p-6 sm:p-8 rounded-2xl bg-[#141414]/90 border border-[#262626] shadow-2xl backdrop-blur-xl ${className}`}
    >
      {/* Header and Live Percentage */}
      <div className="w-full flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <span className="relative flex h-3 w-3">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-purple-400 opacity-75" />
            <span className="relative inline-flex rounded-full h-3 w-3 bg-purple-500" />
          </span>
          <h3 className="text-white font-semibold text-base sm:text-lg">
            Processing Video
          </h3>
        </div>
        <div className="flex items-center gap-2">
          {progress >= 90 && (
            <button
              type="button"
              onClick={() => checkNow?.()}
              className="text-xs px-2.5 py-0.5 rounded-full bg-purple-900/40 hover:bg-purple-900/70 border border-purple-500/30 text-purple-300 transition"
              title="Click to check completion in database"
            >
              Check Status
            </button>
          )}
          <div className="flex items-center gap-1 px-3 py-1 rounded-full bg-purple-950/60 border border-purple-500/30 text-purple-300 font-mono font-bold text-sm">
            <span>{progress}%</span>
          </div>
        </div>
      </div>

      {/* Stepped Progress Bar */}
      <div className="w-full flex flex-col gap-2">
        <div className="w-full h-3 bg-[#222] rounded-full overflow-hidden border border-[#333] relative">
          <div
            className="h-full bg-gradient-to-r from-blue-500 via-purple-600 to-emerald-400 rounded-full transition-all duration-500 ease-out shadow-[0_0_12px_rgba(168,85,247,0.5)]"
            style={{ width: `${Math.max(5, Math.min(100, progress))}%` }}
          />
        </div>
        <div className="flex justify-between items-center text-xs text-[#888]">
          <span className="capitalize text-purple-300 font-medium">
            {currentLabel}
          </span>
          <span>{message}</span>
        </div>
      </div>

      {/* Step Milestones */}
      <div className="w-full grid grid-cols-5 gap-1 sm:gap-2 pt-2 border-t border-[#222]">
        {STEPS.map((s) => {
          const isDone = progress >= s.target
          const isCurrent = step === s.key || (progress >= s.target - 20 && progress <= s.target)
          const Icon = s.icon

          return (
            <div
              key={s.key}
              className={`flex flex-col items-center gap-1.5 text-center transition-colors ${
                isDone
                  ? 'text-emerald-400'
                  : isCurrent
                  ? 'text-purple-300 font-medium'
                  : 'text-[#555]'
              }`}
            >
              <div
                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center transition-all ${
                  isDone
                    ? 'bg-emerald-500/20 border border-emerald-500/40 text-emerald-400'
                    : isCurrent
                    ? 'bg-purple-600/30 border border-purple-500 text-purple-300 shadow-[0_0_10px_rgba(168,85,247,0.4)]'
                    : 'bg-[#1e1e1e] border border-[#2e2e2e] text-[#666]'
                }`}
              >
                <Icon size={14} />
              </div>
              <span className="text-[10px] sm:text-[11px] leading-tight line-clamp-1">
                {s.label}
              </span>
              <span className="text-[9px] font-mono text-[#666]">
                {s.target}%
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export default ProcessingProgressBar
