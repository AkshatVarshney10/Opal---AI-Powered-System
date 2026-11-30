import { getUserProfile, getVideoComments } from "@/actions/user";
import { getPreviewVideo } from "@/actions/workspace";
import VideoPreview from "@/components/global/videos/preview";

import {
  dehydrate,
  HydrationBoundary,
  QueryClient,
} from "@tanstack/react-query";
import React from "react";

type Props = {
  params: {
    videoId: string;
  } | Promise<{
    videoId: string;
  }>;
};

const VideoPage = async ({ params }: Props) => {
  const resolvedParams = await Promise.resolve(params);
  const videoId = resolvedParams.videoId;
  const query = new QueryClient();

  const videoRes = await getPreviewVideo(videoId);

  await query.prefetchQuery({
    queryKey: ["preview-video"],
    queryFn: () => videoRes,
  });

  // Prefetch comments and profile only if video is accessible
  if (videoRes?.status === 200) {
    await query.prefetchQuery({
      queryKey: ["user-profile"],
      queryFn: getUserProfile,
    });

    await query.prefetchQuery({
      queryKey: ["video-comments"],
      queryFn: () => getVideoComments(videoId),
    });
  }

  return (
    <HydrationBoundary state={dehydrate(query)}>
      <div className="px-4 sm:px-10">
        <VideoPreview videoId={videoId} />
      </div>
    </HydrationBoundary>
  );
};

export default VideoPage;
