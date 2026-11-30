import { client } from "@/lib/prisma";
import { verifyInternalApiAuth } from "@/lib/server-auth";
import { NextRequest, NextResponse } from "next/server";

export async function POST(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  // 1. Verify Server-to-Server Internal Authentication
  const auth = verifyInternalApiAuth(req);
  if (!auth.authorized) {
    return auth.errorResponse;
  }

  // 2. Validate URL Parameters
  const resolvedParams = await Promise.resolve(params);
  const rawUserId = resolvedParams?.id;

  if (!rawUserId || typeof rawUserId !== "string" || rawUserId.trim() === "") {
    return NextResponse.json(
      { status: 400, message: "Bad Request: Missing or invalid user id in route parameter" },
      { status: 400 }
    );
  }

  const userId = rawUserId.trim();

  // 3. Validate Request Body
  let body: any;
  try {
    body = await req.json();
  } catch (parseError) {
    return NextResponse.json(
      { status: 400, message: "Bad Request: Malformed or unparseable JSON body" },
      { status: 400 }
    );
  }

  if (
    !body ||
    typeof body !== "object" ||
    !body.filename ||
    typeof body.filename !== "string" ||
    body.filename.trim() === ""
  ) {
    return NextResponse.json(
      { status: 400, message: "Bad Request: Missing or invalid filename in request body" },
      { status: 400 }
    );
  }

  const filename = body.filename.trim();
  const videoId = typeof body.videoId === "string" && body.videoId.trim() !== "" ? body.videoId.trim() : null;
  const isFailedRequest = body.status === "FAILED" || Boolean(body.failed);

  try {
    // 4. Resolve authenticated user in database (by DB UUID or Clerk ID)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);

    const user = await client.user.findFirst({
      where: isUuid
        ? { OR: [{ id: userId }, { clerkid: userId }] }
        : { clerkid: userId },
      select: { id: true, clerkid: true },
    });

    if (!user) {
      return NextResponse.json(
        { status: 404, message: `User not found for identifier: ${userId}` },
        { status: 404 }
      );
    }

    // 5. Locate existing placeholder video record
    // Prioritize canonical videoId (UUID) if provided, then fallback to source filename
    const isVideoIdUuid = videoId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(videoId);

    let existingVideo = null;
    if (isVideoIdUuid) {
      existingVideo = await client.video.findUnique({
        where: { id: videoId },
      });
    }

    if (!existingVideo) {
      existingVideo = await client.video.findUnique({
        where: { source: filename },
      });
    }

    if (!existingVideo) {
      // Fallback: If processing endpoint timed out or failed to create placeholder, create video record directly
      const targetWorkspaceId = body.workspaceId || body.workSpaceId || null;
      let workspace = null;
      if (targetWorkspaceId) {
        workspace = await client.workSpace.findUnique({ where: { id: targetWorkspaceId } });
      }
      if (!workspace) {
        workspace = await client.workSpace.findFirst({
          where: { User: { id: user.id } },
          orderBy: { createdAt: "asc" },
        });
      }

      if (workspace) {
        existingVideo = await client.video.create({
          data: {
            title: body.title || "Untitled Video",
            description: body.description || body.summary || "Recorded with Opal Video Studio",
            source: filename,
            userId: user.id,
            workSpaceId: workspace.id,
            processing: false,
            cloudFrontUrl: body.cloudFrontUrl || null,
            thumbnail: body.thumbnail || null,
            transcript: body.transcript || null,
            summary: body.summary || body.summery || null,
            summery: body.summary || body.summery || null,
          },
        });
        console.log(`✅ Fallback-created video record [ID: ${existingVideo.id}] on completion`);
        return NextResponse.json({
          status: 200,
          processingStatus: "COMPLETED",
          videoId: existingVideo.id,
          message: "Video record created and finalized successfully",
          video: existingVideo,
        });
      } else {
        return NextResponse.json(
          { status: 404, message: `Video record not found for videoId: [${videoId || "none"}], filename: [${filename}]` },
          { status: 404 }
        );
      }
    }

    // 6. Validate Ownership: Prevent one user from updating another user's video
    if (existingVideo.userId !== user.id) {
      return NextResponse.json(
        { status: 403, message: "Forbidden: Cannot update another user's video record" },
        { status: 403 }
      );
    }

    // 7. Stale Request Protection:
    // A stale failed request cannot overwrite a video that has already successfully completed
    const isAlreadyCompleted = existingVideo.processing === false && Boolean(existingVideo.cloudFrontUrl);

    if (isAlreadyCompleted && isFailedRequest) {
      console.warn(`⚠️ Ignoring stale failed completion request for already completed video [ID: ${existingVideo.id}]`);
      return NextResponse.json({
        status: 200,
        processingStatus: "COMPLETED",
        videoId: existingVideo.id,
        message: "Video already successfully completed; ignoring stale failed request",
        video: existingVideo,
      });
    }

    // 8. Handle Processing Failure Request
    if (isFailedRequest) {
      const errorMsg = typeof body.error === "string" ? body.error.slice(0, 255) : "Processing failed";
      const updatedVideo = await client.video.update({
        where: { id: existingVideo.id },
        data: {
          processing: false,
          description: existingVideo.description
            ? `${existingVideo.description} (Error: ${errorMsg})`
            : `Processing failed: ${errorMsg}`,
        },
      });

      console.log(`⚠️ Marked video [ID: ${existingVideo.id}] as failed: ${errorMsg}`);

      return NextResponse.json({
        status: 200,
        processingStatus: "FAILED",
        videoId: existingVideo.id,
        message: "Video record updated with processing failure status",
        video: updatedVideo,
      });
    }

    // 9. Prepare and Apply Successful Completion Updates
    const updateData: Record<string, any> = {
      processing: false,
    };

    if (typeof body.cloudFrontUrl === "string" && body.cloudFrontUrl.trim()) {
      updateData.cloudFrontUrl = body.cloudFrontUrl.trim();
    }
    if (typeof body.thumbnail === "string" && body.thumbnail.trim()) {
      updateData.thumbnail = body.thumbnail.trim();
    }
    if (typeof body.transcript === "string") {
      updateData.transcript = body.transcript;
    }
    if (typeof body.summary === "string" && body.summary.trim()) {
      updateData.summary = body.summary.trim();
      updateData.summery = body.summary.trim(); // Keep legacy column in sync
    } else if (typeof body.summery === "string" && body.summery.trim()) {
      updateData.summary = body.summery.trim();
      updateData.summery = body.summery.trim();
    }
    if (typeof body.description === "string" && body.description.trim()) {
      updateData.description = body.description.trim();
    } else if (typeof body.summary === "string" && body.summary.trim()) {
      if (!existingVideo.description || existingVideo.description === "Processing video..." || existingVideo.description === "No Description") {
        updateData.description = body.summary.trim();
      }
    }
    if (typeof body.title === "string" && body.title.trim()) {
      updateData.title = body.title.trim();
    }

    const updatedVideo = await client.video.update({
      where: { id: existingVideo.id },
      data: updateData,
    });

    console.log(`✅ Successfully updated video record [ID: ${updatedVideo.id}] with final metadata`);

    return NextResponse.json({
      status: 200,
      processingStatus: "COMPLETED",
      videoId: updatedVideo.id,
      recordingId: updatedVideo.id,
      success: true,
      message: isAlreadyCompleted
        ? "Video already completed (idempotent update preserved)"
        : "Video completed and synchronized successfully",
      video: updatedVideo,
    });
  } catch (error: any) {
    console.error("🔴 Error in complete recording route:", error?.message || error);
    return NextResponse.json(
      {
        status: 500,
        message: "Internal server error while finalizing video processing",
      },
      { status: 500 }
    );
  }
}
