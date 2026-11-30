import React from 'react'
import { getNotifications, onAuthenticateUser } from '@/actions/user'
import {
  getWorkSpaces,
  verifyAccessToWorkspace,
} from '@/actions/workspace'
import { redirect } from 'next/navigation'
import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query'
import Sidebar from '@/components/global/sidebar'
import GlobalHeader from '@/components/global/global-header'

type Props = {
  params: { workspaceId: string } | Promise<{ workspaceId: string }>
  children: React.ReactNode
}

const Layout = async ({ params, children }: Props) => {
  const resolvedParams = await Promise.resolve(params)
  const workspaceId = resolvedParams.workspaceId

  const auth = await onAuthenticateUser()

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
            href={`/dashboard/${workspaceId}`}
            className="inline-block w-full py-3 px-4 bg-gradient-to-r from-blue-600 to-purple-600 hover:from-blue-500 hover:to-purple-500 text-white font-semibold rounded-xl transition-all shadow-lg shadow-purple-600/25"
          >
            Retry Connection
          </a>
        </div>
      </div>
    )
  }

  if (!auth.user) {
    redirect('/auth/sign-in')
  }

  if (!auth.user.workspace || !auth.user.workspace.length) {
    redirect('/auth/sign-in')
  }

  const hasAccess = await verifyAccessToWorkspace(workspaceId)

  if (hasAccess.status !== 200 && auth.user.workspace[0].id !== workspaceId) {
    redirect(`/dashboard/${auth.user.workspace[0].id}`)
  }

  const activeWorkspace =
    hasAccess.data?.workspace ||
    auth.user.workspace.find((w) => w.id === workspaceId) ||
    auth.user.workspace[0]

  if (!activeWorkspace) {
    return (
      <div className="flex flex-col items-center justify-center min-h-screen bg-[#171717] text-white p-6 text-center">
        <h2 className="text-2xl font-bold mb-2">Workspace Not Found</h2>
        <p className="text-gray-400 text-sm mb-4">The requested workspace could not be found or you do not have permission.</p>
        <a href="/dashboard" className="px-4 py-2 bg-purple-600 rounded-lg text-white">Go to Dashboard</a>
      </div>
    )
  }

  const query = new QueryClient()

  await query.prefetchQuery({
    queryKey: ['user-workspaces'],
    queryFn: () => getWorkSpaces(),
  })

  await query.prefetchQuery({
    queryKey: ['user-notifications'],
    queryFn: () => getNotifications(),
  })

  return (
    <HydrationBoundary state={dehydrate(query)}>
      <div className="flex h-screen w-screen ">
        <Sidebar activeWorkspaceId={activeWorkspace.id} />
        <div className="w-full pt-28 p-6 overflow-y-scroll overflow-x-hidden">
          <GlobalHeader workspace={activeWorkspace} />
          <div className="mt-4">{children}</div>
        </div>
      </div>
    </HydrationBoundary>
  )
}

export default Layout
