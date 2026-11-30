import { client } from "@/lib/prisma";
import { currentUser } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

export async function GET(
  req: NextRequest,
  { params }: { params: { videoId: string } | Promise<{ videoId: string }> }
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const rawVideoId = resolvedParams?.videoId;

    if (!rawVideoId || typeof rawVideoId !== "string" || rawVideoId.trim() === "") {
      return NextResponse.json(
        { status: 400, message: "Bad Request: Missing or invalid videoId parameter" },
        { status: 400 }
      );
    }

    const videoId = rawVideoId.trim();
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(videoId);

    // Optional user authentication check
    let user: any = null;
    try {
      user = await currentUser();
    } catch {
      user = null; // Unauthenticated external visitor
    }

    // Query video with workspace privacy relationships
    const video = await client.video.findUnique({
      where: isUuid ? { id: videoId } : { source: videoId },
      select: {
        id: true,
        title: true,
        description: true,
        source: true,
        createdAt: true,
        processing: true,
        views: true,
        summary: true,
        summery: true,
        transcript: true,
        thumbnail: true,
        cloudFrontUrl: true,
        userId: true,
        workSpaceId: true,
        WorkSpace: {
          select: {
            id: true,
            type: true,
            userId: true,
            members: {
              select: {
                userId: true,
                User: {
                  select: { clerkid: true },
                },
              },
            },
          },
        },
        User: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            image: true,
            clerkid: true,
          },
        },
      },
    });

    if (!video) {
      return NextResponse.json(
        { status: 404, message: "Video not found" },
        { status: 404 }
      );
    }

    // Determine ownership and access
    // Direct preview links follow Loom's unlisted shareable link model:
    // Anyone with the direct video preview link can view the video, while editing/deleting rights are gated by isOwner.
    const isOwner = Boolean(user && (user.id === video.User?.clerkid || (video.userId && user.id === video.userId)));
    const isMember = Boolean(user && video.WorkSpace?.members?.some((m) => m.User?.clerkid === user.id));
    const isPublic = video.WorkSpace?.type === "PUBLIC" || (video as any).visibility === "PUBLIC" || (video as any).isPublic === true;

    // Sanitize public payload: do not leak clerkids, private emails, or internal database secrets
    const sanitizedVideo = {
      id: video.id,
      title: video.title,
      description: video.description,
      createdAt: video.createdAt,
      source: video.source,
      processing: video.processing,
      processingStatus: video.processing ? "PROCESSING" : "COMPLETED",
      views: video.views,
      summary: video.summary || video.summery,
      transcript: video.transcript,
      thumbnail: video.thumbnail,
      cloudFrontUrl: video.cloudFrontUrl,
      isPublic,
      author: isOwner,
      user: {
        firstname: video.User?.firstname || null,
        lastname: video.User?.lastname || null,
        image: video.User?.image || null,
      },
    };

    return NextResponse.json({
      status: 200,
      success: true,
      data: sanitizedVideo,
    });
  } catch (error: any) {
    console.error("🔴 Error retrieving public video preview:", error?.message || error);
    return NextResponse.json(
      { status: 500, message: "Internal server error" },
      { status: 500 }
    );
  }
}

