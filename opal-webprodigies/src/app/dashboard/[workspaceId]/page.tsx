import { getNotifications } from '@/actions/user'
import {
  getAllUserVideos,
  getWorkspaceFolders,
} from '@/actions/workspace'
import CreateForlders from '@/components/global/create-folders'
import CreateWorkspace from '@/components/global/create-workspace'
import Folders from '@/components/global/folders'
import Videos from '@/components/global/videos'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from '@tanstack/react-query'

import React from 'react'

type Props = {
  params: { workspaceId: string } | Promise<{ workspaceId: string }>
}

const Page = async ({ params }: Props) => {
  const query = new QueryClient()

  const resolvedParams = await Promise.resolve(params)
  const workspaceId = resolvedParams.workspaceId

  await query.prefetchQuery({
    queryKey: ['workspace-folders'],
    queryFn: () => getWorkspaceFolders(workspaceId),
  })

  await query.prefetchQuery({
    queryKey: ['user-videos'],
    queryFn: () => getAllUserVideos(workspaceId, false),
  })

  await query.prefetchQuery({
    queryKey: ['user-archive-videos'],
    queryFn: () => getAllUserVideos(workspaceId, true),
  })

  return (
    <HydrationBoundary state={dehydrate(query)}>
      <div>
        <Tabs
          defaultValue="videos"
          className="mt-6"
        >
          <div className="flex w-full justify-between items-center flex-wrap max-md:gap-y-4">
            <TabsList className="bg-transparent gap-2 pl-0">
              <TabsTrigger
                className="p-[13px] px-6 rounded-full data-[state=active]:bg-[#252525]"
                value="videos"
              >
                Videos
              </TabsTrigger>
              <TabsTrigger
                value="archive"
                className="p-[13px] px-6 rounded-full data-[state=active]:bg-[#252525]"
              >
                Archive
              </TabsTrigger>
            </TabsList>
            <div className="flex gap-x-3 max-md:flex-col max-md:gap-y-2">
              <CreateWorkspace />
              <CreateForlders workspaceId={workspaceId} />
            </div>
          </div>
          <section className="py-9">
            <TabsContent value="videos" className="flex flex-col gap-9">
              <Folders workspaceId={workspaceId} />
              <Videos workspaceId={workspaceId!} videosKey="user-videos" isArchive={false} />
            </TabsContent>
            <TabsContent value="archive">
              <Videos workspaceId={workspaceId!} videosKey="user-archive-videos" isArchive={true} />
            </TabsContent>
          </section>
        </Tabs>
      </div>
    </HydrationBoundary>
  )
}

export default Page
