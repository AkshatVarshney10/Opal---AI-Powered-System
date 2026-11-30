import { onAuthenticateUser } from '@/actions/user'
import { redirect } from 'next/navigation'
import React from 'react'

type Props = {}

const Dashboard = async (props: Props) => {
  const auth = await onAuthenticateUser()

  if (auth.status === 200 || auth.status === 201) {
    const workspaceId = auth.user?.workspace?.[0]?.id
    if (workspaceId) {
      return redirect(`/dashboard/${workspaceId}`)
    }
  }

  if (auth.status === 500) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#171717] text-white p-6 text-center">
        <div className="bg-[#1e1e1e] border border-amber-500/40 p-8 rounded-2xl max-w-lg shadow-2xl">
          <div className="w-16 h-16 bg-amber-500/10 text-amber-400 rounded-full flex items-center justify-center mx-auto mb-4 text-3xl font-bold">
            ⚠️
          </div>
          <h1 className="text-2xl font-bold mb-2 text-white">Database Connection Paused</h1>
          <p className="text-gray-400 text-sm mb-6 leading-relaxed">
            Your Supabase PostgreSQL database project is paused due to inactivity. Supabase automatically pauses free-tier projects until you unpause them.
          </p>
          <div className="bg-black/50 border border-gray-800 rounded-xl p-4 text-left mb-6 text-xs text-gray-300 font-mono space-y-1.5">
            <p className="text-amber-400 font-semibold mb-1 font-sans">Quick Fix (takes ~30 seconds):</p>
            <p>1. Open <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="text-blue-400 underline font-semibold">supabase.com/dashboard</a></p>
            <p>2. Select project: <span className="text-purple-400 font-bold">fvyvkwgwehanoqzwreqd</span></p>
            <p>3. Click <span className="text-emerald-400 font-bold">&quot;Restore project&quot;</span> / <span className="text-emerald-400 font-bold">&quot;Unpause&quot;</span></p>
          </div>
          <a
            href="/dashboard"
            className="inline-block w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-purple-600/25"
          >
            Refresh Dashboard
          </a>
        </div>
      </div>
    )
  }

  if (auth.status === 403 || auth.status === 400 || auth.status === 404) {
    return redirect('/auth/sign-in')
  }

  return (
    <div className="flex flex-col items-center justify-center min-h-screen bg-[#171717] text-white">
      <div className="animate-spin rounded-full h-8 w-8 border-t-2 border-b-2 border-purple-500 mb-4" />
      <p className="text-gray-400 text-sm">Loading your workspace...</p>
    </div>
  )
}

export default Dashboard
