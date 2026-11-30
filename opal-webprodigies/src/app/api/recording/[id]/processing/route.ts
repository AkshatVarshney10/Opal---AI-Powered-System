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

  // 2. Validate URL Parameters (userId)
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

  try {
    // 4. Resolve authenticated user in database (by DB UUID or Clerk ID)
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(userId);

    const user = await client.user.findFirst({
      where: isUuid
        ? { OR: [{ id: userId }, { clerkid: userId }] }
        : { clerkid: userId },
      select: {
        id: true,
        clerkid: true,
        subscription: {
          select: {
            plan: true,
          },
        },
      },
    });

    if (!user) {
      return NextResponse.json(
        { status: 404, message: `User not found for identifier: ${userId}` },
        { status: 404 }
      );
    }

    const userPlan = user.subscription?.plan || "FREE";

    // 5. Resolve and validate Workspace Association
    let targetWorkspaceId: string | null = null;

    if (body.workspaceId && typeof body.workspaceId === "string" && body.workspaceId.trim() !== "") {
      const requestedWorkspaceId = body.workspaceId.trim();
      
      // Verify user owns workspace or is a member
      const userHasAccess = await client.workSpace.findFirst({
        where: {
          id: requestedWorkspaceId,
          OR: [
            { userId: user.id },
            { members: { some: { userId: user.id } } },
          ],
        },
        select: { id: true },
      });

      if (!userHasAccess) {
        return NextResponse.json(
          { status: 403, message: "Unauthorized: User does not have permission to upload to this workspace" },
          { status: 403 }
        );
      }

      targetWorkspaceId = userHasAccess.id;
    } else {
      // Default to user's PERSONAL workspace
      const personalWorkspace = await client.workSpace.findFirst({
        where: {
          userId: user.id,
          type: "PERSONAL",
        },
        select: { id: true },
        orderBy: { createdAt: "asc" },
      });

      if (personalWorkspace) {
        targetWorkspaceId = personalWorkspace.id;
      } else {
        // Fallback: any workspace owned by user
        const anyWorkspace = await client.workSpace.findFirst({
          where: { userId: user.id },
          select: { id: true },
          orderBy: { createdAt: "asc" },
        });

        if (anyWorkspace) {
          targetWorkspaceId = anyWorkspace.id;
        }
      }
    }

    if (!targetWorkspaceId) {
      return NextResponse.json(
        { status: 404, message: "No active workspace found for specified user" },
        { status: 404 }
      );
    }

    // 6. Check for Existing Placeholder (Idempotency)
    // Never create duplicate video records when the same processing request is retried
    const existingVideo = await client.video.findUnique({
      where: { source: filename },
      select: {
        id: true,
        source: true,
        userId: true,
        workSpaceId: true,
        processing: true,
        title: true,
        createdAt: true,
      },
    });

    if (existingVideo) {
      // Validate that the existing record belongs to the same user
      if (existingVideo.userId !== user.id) {
        return NextResponse.json(
          { status: 403, message: "Forbidden: Cannot access or modify another user's video record" },
          { status: 403 }
        );
      }

      console.log(`ℹ️ Reusing existing placeholder video record [ID: ${existingVideo.id}] for filename [${filename}]`);

      return NextResponse.json({
        status: 200,
        plan: userPlan,
        videoId: existingVideo.id,
        recordingId: existingVideo.id,
        workspaceId: existingVideo.workSpaceId,
        processingStatus: existingVideo.processing ? "PROCESSING" : "COMPLETED",
        message: "Existing placeholder video record reused successfully",
      });
    }

    // 7. Create New Placeholder Video Record
    const placeholderVideo = await client.video.create({
      data: {
        source: filename,
        title: typeof body.title === "string" && body.title.trim() ? body.title.trim() : "Untitled Video",
        description: "Processing video...",
        userId: user.id,
        workSpaceId: targetWorkspaceId,
        processing: true,
      },
      select: {
        id: true,
        source: true,
        title: true,
        userId: true,
        workSpaceId: true,
        processing: true,
        createdAt: true,
      },
    });

    console.log(`✅ Created placeholder video record [ID: ${placeholderVideo.id}] in workspace [${targetWorkspaceId}]`);

    return NextResponse.json({
      status: 200,
      plan: userPlan,
      videoId: placeholderVideo.id,
      recordingId: placeholderVideo.id,
      workspaceId: placeholderVideo.workSpaceId,
      processingStatus: "PROCESSING",
      message: "Placeholder video record created successfully",
    });
  } catch (error: any) {
    console.error("🔴 Error in recording processing route:", error?.message || error);
    return NextResponse.json(
      {
        status: 500,
        message: "Internal server error while initializing video record",
      },
      { status: 500 }
    );
  }
}
