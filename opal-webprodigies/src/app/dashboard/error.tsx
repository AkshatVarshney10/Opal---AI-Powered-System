'use client'

import React, { useEffect } from 'react'

export default function ErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('Dashboard Error:', error)
    if (
      error?.name === 'ChunkLoadError' ||
      error?.message?.toLowerCase().includes('chunk') ||
      error?.message?.toLowerCase().includes('loading chunk')
    ) {
      const key = 'dashboard_chunk_reload'
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1')
        window.location.reload()
      }
    }
  }, [error])

  const isDatabaseError =
    error?.message?.toLowerCase().includes('database') ||
    error?.message?.toLowerCase().includes('prisma') ||
    error?.message?.toLowerCase().includes('tenant') ||
    error?.message?.toLowerCase().includes('connect')

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#171717] text-white p-6 text-center">
      <div className="bg-[#1e1e1e] border border-amber-500/40 p-8 rounded-2xl max-w-lg shadow-2xl">
        <div className="w-16 h-16 bg-amber-500/10 text-amber-400 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl font-bold">
          ⚠️
        </div>
        <h1 className="text-2xl font-bold mb-2 text-white">
          {isDatabaseError ? 'Database Connection Paused' : 'Something went wrong'}
        </h1>
        <p className="text-gray-400 text-sm mb-6 leading-relaxed">
          {isDatabaseError
            ? 'Your Supabase database project is currently paused due to inactivity. Supabase automatically pauses free-tier projects until you resume them.'
            : error?.message || 'An unexpected error occurred while loading your dashboard.'}
        </p>

        {isDatabaseError && (
          <div className="bg-black/50 border border-gray-800 rounded-xl p-4 text-left mb-6 text-xs text-gray-300 font-mono space-y-1.5">
            <p className="text-amber-400 font-semibold mb-1 font-sans">Quick Fix (takes ~30 seconds):</p>
            <p>1. Open <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline font-semibold">supabase.com/dashboard</a></p>
            <p>2. Select project: <span className="text-purple-400 font-bold">fvyvkwgwehanoqzwreqd</span></p>
            <p>3. Click <span className="text-emerald-400 font-bold">&quot;Restore project&quot;</span> / <span className="text-emerald-400 font-bold">&quot;Unpause&quot;</span></p>
          </div>
        )}

        <div className="flex flex-col sm:flex-row gap-3">
          <button
            onClick={() => reset()}
            className="flex-1 py-3 px-4 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-purple-600/25 cursor-pointer"
          >
            Try Again
          </button>
          <a
            href="/dashboard"
            className="flex-1 py-3 px-4 bg-[#2a2a2a] hover:bg-[#333] text-gray-200 font-semibold rounded-xl transition-all text-center"
          >
            Refresh Page
          </a>
        </div>
      </div>
    </div>
  )
}
