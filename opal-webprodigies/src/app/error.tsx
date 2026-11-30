'use client'

import React, { useEffect } from 'react'

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string }
  reset: () => void
}) {
  useEffect(() => {
    console.error('App Error:', error)
    if (
      error?.name === 'ChunkLoadError' ||
      error?.message?.toLowerCase().includes('chunk') ||
      error?.message?.toLowerCase().includes('failed to fetch')
    ) {
      const key = 'chunk_error_reload'
      if (!sessionStorage.getItem(key)) {
        sessionStorage.setItem(key, '1')
        window.location.reload()
      }
    }
  }, [error])

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#171717] text-white p-6 text-center">
      <div className="bg-[#1e1e1e] border border-neutral-700 p-8 rounded-2xl max-w-lg shadow-2xl">
        <div className="w-16 h-16 bg-purple-500/10 text-purple-400 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl font-bold">
          🔄
        </div>
        <h1 className="text-2xl font-bold mb-2 text-white">Application Updated</h1>
        <p className="text-gray-400 text-sm mb-6 leading-relaxed">
          The application assets were updated. Please refresh the page to load the latest version.
        </p>
        <button
          onClick={() => {
            sessionStorage.clear()
            window.location.reload()
          }}
          className="w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-purple-600/25 cursor-pointer"
        >
          Refresh Page
        </button>
      </div>
    </div>
  )
}
