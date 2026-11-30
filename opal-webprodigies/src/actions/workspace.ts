"use server";

import { client } from "@/lib/prisma";
import { currentUser } from "@clerk/nextjs/server";
import { sendEmail } from "./user";

const isValidUuid = (val: any): boolean => {
  if (!val || typeof val !== "string") return false;
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(val.trim());
};

export const verifyAccessToWorkspace = async (workspaceId: string) => {
  try {
    if (!isValidUuid(workspaceId)) {
      return {
        status: 404,
        data: { workspace: null },
      };
    }

    const user = await currentUser();
    if (!user) {
      return {
        status: 403,
        message: "Unauthorized ! User not found",
      };
    }

    const isUserInWorkspace = await client.workSpace.findFirst({
      where: {
        id: workspaceId,
        OR: [
          {
            User: {
              clerkid: user.id,
            },
          },
          {
            members: {
              some: {
                User: {
                  clerkid: user.id,
                },
              },
            },
          },
        ],
      },
    });
    if (isUserInWorkspace)
      return {
        status: 200,
        data: { workspace: isUserInWorkspace },
      };
    return {
      status: 403,
      data: { workspace: null },
    };
  } catch (error) {
    return {
      status: 500,
      data: null,
      error,
    };
  }
};

export const getWorkSpaces = async () => {
  try {
    const user = await currentUser();
    if (!user) {
      return {
        status: 403,
        message: "Unauthorized !! User not found",
      };
    }

    const workspaces = await client.user.findUnique({
      where: {
        clerkid: user.id,
      },
      select: {
        subscription: {
          select: {
            plan: true,
          },
        },
        workspace: {
          select: {
            id: true,
            name: true,
            type: true,
          },
        },
        members: {
          select: {
            WorkSpace: {
              select: {
                id: true,
                name: true,
                type: true,
              },
            },
          },
        },
      },
    });

    if (workspaces) {
      return {
        status: 200,
        data: workspaces,
      };
    }
    return {
      status: 400,
      data: null,
    };
  } catch (error) {
    return {
      status: 500,
      data: null,
      error,
    };
  }
};

export const getWorkspaceFolders = async (workspaceId: string) => {
  try {
    if (!isValidUuid(workspaceId)) {
      return { status: 404, data: [] };
    }
    const user = await currentUser();
    if (!user) {
      return {
        status: 403,
        message: "Unauthorized!, User not found",
      };
    }
    const isFolders = await client.folder.findMany({
      where: {
        workSpaceId: workspaceId,
      },
      include: {
        _count: {
          select: {
            videos: true,
          },
        },
      },
    });

    if (isFolders && isFolders.length > 0) {
      return {
        status: 200,
        data: isFolders,
      };
    }
    return {
      status: 404,
      data: [],
    };
  } catch (error) {
    return {
      status: 403,
      data: [],
    };
  }
};

export const getAllUserVideos = async (
  workspaceId: string,
  isArchive: boolean = false
) => {
  try {
    if (!isValidUuid(workspaceId)) {
      return { status: 200, data: [] };
    }
    const user = await currentUser();
    if (!user) {
      return {
        status: 403,
        message: 'Unauthorized !, user not found',
      };
    }

    const vidoes = await client.video.findMany({
      where: {
        OR: [{ workSpaceId: workspaceId }, { folderId: workspaceId }],
        ...(isArchive ? { archived: true } : { NOT: { archived: true } }),
      },
      select: {
        id: true,
        title: true,
        createdAt: true,
        source: true,
        processing: true,
        thumbnail: true,
        cloudFrontUrl: true,
        workSpaceId: true,
        archived: true,
        Folder: {
          select: {
            id: true,
            name: true,
          },
        },
        User: {
          select: {
            firstname: true,
            lastname: true,
            image: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });

    if (vidoes && vidoes.length) {
      return {
        status: 200,
        data: vidoes,
      };
    }
    return {
      status: 200,
      data: [],
    };
  } catch (error) {
    return {
      status: 400,
      data: [],
      error,
    };
  }
};

export const archiveVideo = async (videoId: string, isArchived: boolean = true) => {
  try {
    if (!isValidUuid(videoId)) {
      return { status: 404, message: 'Video not found' };
    }
    const user = await currentUser();
    if (!user) {
      return { status: 401, message: 'Unauthorized: User not logged in' };
    }

    const video = await client.video.findUnique({
      where: { id: videoId },
      include: {
        User: true,
        WorkSpace: {
          include: {
            members: {
              include: { User: true },
            },
          },
        },
      },
    });

    if (!video) {
      return { status: 404, message: 'Video not found' };
    }

    const isOwner = video.User?.clerkid === user.id || (video.userId && user.id === video.userId);
    const isMember = video.WorkSpace?.members?.some((m) => m.User?.clerkid === user.id);

    if (!isOwner && !isMember) {
      return { status: 403, message: 'Forbidden: You do not have permission to modify this video' };
    }

    const updated = await client.video.update({
      where: { id: videoId },
      data: { archived: isArchived },
    });

    return {
      status: 200,
      data: updated,
      message: isArchived ? 'Video moved to archive' : 'Video restored to library',
    };
  } catch (err: any) {
    return { status: 500, message: err?.message || 'Failed to update video archive status' };
  }
};

export const deleteVideo = async (videoId: string) => {
  try {
    if (!isValidUuid(videoId)) {
      return { status: 404, message: 'Video not found' };
    }
    const user = await currentUser();
    if (!user) {
      return { status: 401, message: 'Unauthorized: User not logged in' };
    }

    const video = await client.video.findUnique({
      where: { id: videoId },
      include: {
        User: true,
        WorkSpace: {
          include: {
            members: {
              include: { User: true },
            },
          },
        },
      },
    });

    if (!video) {
      return { status: 404, message: 'Video not found' };
    }

    const isOwner = video.User?.clerkid === user.id || (video.userId && user.id === video.userId);
    const isMember = video.WorkSpace?.members?.some((m) => m.User?.clerkid === user.id);

    if (!isOwner && !isMember) {
      return { status: 403, message: 'Forbidden: You do not have permission to delete this video' };
    }

    await client.video.delete({
      where: { id: videoId },
    });

    return {
      status: 200,
      message: 'Video deleted successfully',
    };
  } catch (err: any) {
    return { status: 500, message: err?.message || 'Failed to delete video' };
  }
};

export const CreateWorkspace = async (name: string) => {
  try {
    const user = await currentUser();
    if (!user) {
      return {
        status: 403,
        message: "Unauthorized!!, No user found",
      };
    }
    const authorized = await client.user.findUnique({
      where: {
        clerkid: user.id,
      },
      select: {
        subscription: {
          select: {
            plan: true,
          },
        },
      },
    });

    if (authorized?.subscription?.plan === "PRO") {
      const workspace = await client.user.update({
        where: {
          clerkid: user.id,
        },
        data: {
          workspace: {
            create: {
              name,
              type: "PUBLIC",
            },
          },
        },
      });
      if (workspace) {
        return { status: 201, data: "Workspace Created !!" };
      }
    }
    return {
      status: 401,
      data: "You are not authorized to create a workspace.",
    };
  } catch (error) {
    return {
      status: 500,
      error,
    };
  }
};

export const createFolder = async (workspaceId: string) => {
  try {
    const user = await currentUser();
    if (!user) {
      return {
        status: 403,
        message: "Unauthorized!!, no user found",
      };
    }

    const isNewFolder = await client.workSpace.update({
      where: {
        id: workspaceId,
      },
      data: {
        folders: {
          create: { name: "Untitled" },
        },
      },
    });
    if (isNewFolder) {
      return { status: 200, message: "New Folder Created" };
    }
    return {
      status: 401,
      message: "something went wrong",
    };
  } catch (error) {
    return { status: 500, message: "Oops something went wrong" };
  }
};

export const createWorkspaceFolder = async (workspaceId: string, folderName: string = "Untitled Folder") => {
  try {
    if (!workspaceId || !isValidUuid(workspaceId)) {
      return { status: 400, message: "Invalid workspace id" };
    }
    const user = await currentUser();
    if (!user) return { status: 403, message: "Unauthorized" };

    const name = folderName?.trim() || "Untitled Folder";
    const folder = await client.folder.create({
      data: {
        name,
        workSpaceId: workspaceId,
      },
    });

    return { status: 200, data: folder, message: "Folder created successfully" };
  } catch (error: any) {
    console.error("Error creating folder:", error);
    return { status: 500, message: error.message || "Failed to create folder" };
  }
};

export const renameFolders = async (folderId: string, name: string) => {
  try {
    const folder = await client.folder.update({
      where: {
        id: folderId,
      },
      data: {
        name,
      },
    });

    if (folder) {
      return {
        status: 200,
        data: "Folder Renamed",
      };
    }
    return {
      status: 400,
      data: "Folder does not exist",
    };
  } catch (error) {
    return {
      status: 500,
      data: "Oops! something went wrong",
    };
  }
};

export const getFolderInfo = async (folderId: string) => {
  try {
    if (!isValidUuid(folderId)) {
      return { status: 404, data: null };
    }
    const folder = await client.folder.findUnique({
      where: {
        id: folderId,
      },
      select: {
        name: true,
        _count: {
          select: {
            videos: true,
          },
        },
      },
    });

    if (folder) {
      return {
        status: 200,
        data: folder,
      };
    }
    return {
      status: 400,
      data: "Folder does not exist",
    };
  } catch (error) {
    return {
      status: 500,
      data: "Oops! something went wrong",
      error,
    };
  }
};

export const moveVideoLocation = async (
  videoId: string,
  workSpaceId: string,
  folderId: string
) => {
  try {
    if (!isValidUuid(videoId) || !isValidUuid(workSpaceId)) {
      return { status: 400, data: "Invalid video or workspace id" };
    }
    const safeFolderId = isValidUuid(folderId) ? folderId : null;
    const location = await client.video.update({
      where: {
        id: videoId,
      },
      data: {
        folderId: safeFolderId,
        workSpaceId,
      },
    });

    if (location) return { status: 200, data: "Folder changed successfully" };
    return { status: 404, data: "workspace/folder not found" };
  } catch (error) {
    return { status: 500, data: "Oops! something went wrong" };
  }
};

export const getPreviewVideo = async (videoId: string) => {
  try {
    if (!videoId || typeof videoId !== "string" || videoId.trim() === "") {
      return { status: 404, data: null, message: "Video not found" };
    }

    const trimmedVideoId = videoId.trim();
    const isUuid = isValidUuid(trimmedVideoId);

    let user: any = null;
    try {
      user = await currentUser();
    } catch {
      user = null;
    }

    const video = await client.video.findUnique({
      where: isUuid ? { id: trimmedVideoId } : { source: trimmedVideoId },
      select: {
        id: true,
        title: true,
        createdAt: true,
        source: true,
        description: true,
        processing: true,
        thumbnail: true,
        cloudFrontUrl: true,
        archived: true,
        views: true,
        summery: true,
        summary: true,
        transcript: true,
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
            trial: true,
            subscription: {
              select: {
                plan: true,
              },
            },
          },
        },
      },
    });

    if (!video) {
      return {
        status: 404,
        data: null,
        message: "Video not found",
      };
    }

    // Determine authorization and privacy
    const isOwner = Boolean(user && (user.id === video.User?.clerkid || (video.userId && user.id === video.userId)));
    const isMember = Boolean(user && video.WorkSpace?.members?.some((m) => m.User?.clerkid === user.id));
    const isPublic = video.WorkSpace?.type === "PUBLIC" || (video as any).visibility === "PUBLIC" || (video as any).isPublic === true;

    // Archived videos are hidden from public non-owner viewers
    if (video.archived && !isOwner && !isMember) {
      return {
        status: 404,
        data: null,
        message: "Video not found",
      };
    }

    // Sanitize public video data (never leak private clerkids, sensitive tokens, or workspace credentials)
    const sanitizedVideo = {
      id: video.id,
      title: video.title,
      createdAt: video.createdAt,
      source: video.source,
      description: video.description,
      processing: video.processing,
      views: video.views,
      summery: video.summery,
      summary: video.summary,
      transcript: video.transcript,
      thumbnail: video.thumbnail,
      cloudFrontUrl: video.cloudFrontUrl,
      workSpaceId: video.workSpaceId,
      archived: Boolean((video as any).archived),
      isPublic,
      User: {
        firstname: video.User?.firstname || null,
        lastname: video.User?.lastname || null,
        image: video.User?.image || null,
        trial: video.User?.trial || false,
        subscription: {
          plan: video.User?.subscription?.plan || "FREE",
        },
      },
    };

    return {
      status: 200,
      data: sanitizedVideo,
      author: isOwner,
    };
  } catch (error) {
    return {
      status: 500,
      data: null,
      message: "Something went wrong",
      error,
    };
  }
};

export const changeVideoPrivacy = async (videoId: string, isPublic: boolean) => {
  try {
    const user = await currentUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    const video = await client.video.findUnique({
      where: { id: videoId },
      include: { WorkSpace: true, User: true },
    });

    if (!video) return { status: 404, message: "Video not found" };
    if (video.User?.clerkid !== user.id) return { status: 403, message: "Forbidden" };

    const targetType = isPublic ? "PUBLIC" : "PERSONAL";
    let targetWorkspace = await client.workSpace.findFirst({
      where: { userId: video.userId, type: targetType },
    });

    if (!targetWorkspace && isPublic) {
      targetWorkspace = await client.workSpace.create({
        data: {
          name: "Public Videos",
          type: "PUBLIC",
          userId: video.userId,
        },
      });
    }

    if (targetWorkspace) {
      await client.video.update({
        where: { id: videoId },
        data: { workSpaceId: targetWorkspace.id },
      });
      return { status: 200, message: `Video visibility updated to ${targetType}` };
    }

    return { status: 400, message: "Unable to update video workspace" };
  } catch (err: any) {
    return { status: 500, message: err.message };
  }
};

export const sendemailForFirstView = async (videoId: string) => {
  try {
    // 1. Validate videoId parameter
    if (!videoId || typeof videoId !== "string" || videoId.trim() === "") {
      return { status: 404, message: "Invalid or missing video ID" };
    }

    const trimmedVideoId = videoId.trim();
    const isUuid =
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmedVideoId);

    // 2. Fetch the video and its owner from the database
    const video = await client.video.findUnique({
      where: isUuid ? { id: trimmedVideoId } : { source: trimmedVideoId },
      select: {
        id: true,
        title: true,
        views: true,
        source: true,
        thumbnail: true,
        userId: true,
        User: {
          select: {
            id: true,
            clerkid: true,
            email: true,
            firstname: true,
            firstView: true,
          },
        },
      },
    });

    if (!video) {
      return { status: 404, message: "Video not found" };
    }

    if (!video.User) {
      return { status: 404, message: "Video owner not found" };
    }

    // 3. Identify the current viewer (may be logged in or unauthenticated external visitor)
    let viewer: any = null;
    try {
      viewer = await currentUser();
    } catch {
      viewer = null;
    }

    // 4. Prevent Self-View: Compare video owner IDs with current viewer
    const viewerEmail =
      viewer?.emailAddresses?.[0]?.emailAddress ||
      viewer?.email ||
      viewer?.primaryEmailAddress?.emailAddress ||
      "";

    const isOwner = Boolean(
      viewer &&
        (viewer.id === video.User.clerkid ||
          viewer.id === video.User.id ||
          viewer.id === video.userId ||
          (viewerEmail &&
            video.User.email &&
            viewerEmail.toLowerCase() === video.User.email.toLowerCase()))
    );

    if (isOwner) {
      // Owner watching their own video: Do NOT send first-view email or in-app notification
      return {
        status: 200,
        message: "Owner self-view acknowledged; no first-view alert sent",
        selfView: true,
      };
    }

    // 5. Ensure Exactly-Once Triggering:
    // Use an atomic conditional update to ensure only the first external view triggers the alert.
    // If multiple external viewers arrive concurrently, only one will successfully update views from 0 to 1.
    const atomicUpdate = await client.video.updateMany({
      where: {
        id: video.id,
        views: 0,
      },
      data: {
        views: 1,
      },
    });

    // If views was not 0 (count === 0), this is a subsequent view or already processed
    if (atomicUpdate.count === 0) {
      // Increment regular view count for subsequent views
      try {
        await client.video.update({
          where: { id: video.id },
          data: { views: { increment: 1 } },
        });
      } catch (err) {
        console.error("Failed to increment subsequent view count:", err);
      }
      return {
        status: 200,
        message: "Subsequent view recorded; no first-view alert needed",
        isFirstView: false,
      };
    }

    // 6. This is the FIRST eligible external view!
    // Deliver in-app notification to the video OWNER (userId: video.User.id)
    try {
      await client.user.update({
        where: { id: video.User.id },
        data: {
          notification: {
            create: {
              content: `Your video "${video.title || "Untitled Video"}" just received its first view!`,
            },
          },
        },
      });
    } catch (notifError: any) {
      console.error(
        "Failed to create first-view in-app notification for owner:",
        notifError?.message || notifError
      );
      // Notification creation error must NOT fail or crash playback
    }

    // 7. Check if owner wants first-view email notifications (User.firstView)
    const ownerWantsEmail = video.User.firstView !== false;
    let emailSent = false;

    if (ownerWantsEmail && video.User.email) {
      try {
        const hostUrl = process.env.NEXT_PUBLIC_HOST_URL || "http://localhost:3000";
        const cloudName = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME || "opal";
        const thumbnailImg =
          video.thumbnail ||
          `https://res.cloudinary.com/${cloudName}/video/upload/so_1,w_640,h_360,c_fill/opal/${video.source}.jpg`;
        const watchUrl = `${hostUrl}/preview/${video.id}`;

        const videoTitle = video.title || "Untitled Video";
        const ownerName = video.User.firstname || "there";

        const htmlContent = `
        <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 580px; margin: 0 auto; background-color: #121212; color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #2d2d2d;">
          <div style="background: linear-gradient(135deg, #7928CA, #FF0080); padding: 24px; text-align: center;">
            <h1 style="margin: 0; color: #ffffff; font-size: 24px; font-weight: bold;">🎉 You Got Your First View!</h1>
          </div>
          <div style="padding: 24px;">
            <p style="font-size: 16px; color: #e0e0e0; margin-top: 0;">Hi ${ownerName},</p>
            <p style="font-size: 15px; color: #a0a0a0; line-height: 1.5;">
              Someone just watched your Opal video: <strong style="color: #ffffff;">"${videoTitle}"</strong>.
            </p>
            <div style="margin: 20px 0; border-radius: 8px; overflow: hidden; border: 1px solid #333;">
              <img src="${thumbnailImg}" alt="${videoTitle}" style="width: 100%; display: block; max-height: 320px; object-fit: cover;" />
            </div>
            <div style="text-align: center; margin-top: 24px;">
              <a href="${watchUrl}" style="background-color: #7928CA; color: #ffffff; padding: 12px 28px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">Watch Video on Opal</a>
            </div>
          </div>
          <div style="background-color: #1a1a1a; padding: 16px; text-align: center; font-size: 12px; color: #666; border-top: 1px solid #222;">
            Opal Video Sharing SaaS • Real-time recording & instant outreach
          </div>
        </div>
      `;

        const { transporter, mailOptions } = await sendEmail(
          video.User.email,
          `First Viewer Alert: "${videoTitle}"`,
          `Your video "${videoTitle}" just got its first viewer! Watch here: ${watchUrl}`,
          htmlContent
        );

        if (transporter && mailOptions && typeof transporter.sendMail === "function") {
          await new Promise<void>((resolve) => {
            transporter.sendMail(mailOptions, (error: any) => {
              if (!error) {
                emailSent = true;
              }
              resolve();
            });
          });
        }
      } catch {
        // Email failure must NOT crash video viewing or log noise to terminal
      }
    }

    return {
      status: 200,
      message: "First external view recorded, notification created, and email dispatched",
      isFirstView: true,
      emailSent,
    };
  } catch {
    // Never crash video playback due to action failure
    return {
      status: 500,
      message: "Internal error recording first view",
    };
  }
};

// -------------------------------------------------------------
// Groq AI Integration Helpers for Chat & Video Metadata
// -------------------------------------------------------------
async function callGroqChat(
  messages: { role: string; content: string }[],
  jsonMode = false
): Promise<string | null> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const baseUrl = (process.env.OPENAI_BASE_URL || "https://api.groq.com/openai/v1").replace(/\/+$/, "");
  const model = process.env.OPENAI_CHAT_MODEL || "openai/gpt-oss-20b";
  const modelsToTry = [model, "openai/gpt-oss-20b", "llama-3.1-8b-instant", "qwen/qwen3.8-27b"];

  for (const m of modelsToTry) {
    try {
      const payload: any = {
        model: m,
        messages,
        temperature: 0.3,
      };
      if (jsonMode) {
        payload.response_format = { type: "json_object" };
      }

      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify(payload),
      });

      if (!res.ok) continue;

      const data = await res.json();
      const content = data?.choices?.[0]?.message?.content;
      if (content && typeof content === "string") return content;
    } catch {
      continue;
    }
  }

  return null;
}

export const askOpalAiAgent = async (videoId: string, question: string) => {
  try {
    if (!question || !question.trim()) {
      return { status: 400, message: "Question cannot be empty" };
    }
    if (!isValidUuid(videoId)) {
      return { status: 404, message: "Video not found" };
    }

    const video = await client.video.findUnique({
      where: { id: videoId },
      select: {
        title: true,
        summary: true,
        transcript: true,
        description: true,
        createdAt: true,
      },
    });

    if (!video) {
      return { status: 404, message: "Video not found" };
    }

    const cleanSummary =
      video.summary && !video.summary.toLowerCase().includes("no text")
        ? video.summary
        : "Visual screen recording demonstrating active display and platform features";
    const cleanDescription =
      video.description && video.description !== "Processing video..."
        ? video.description
        : cleanSummary;
    const cleanTitle =
      video.title && !video.title.toLowerCase().includes("empty transcript")
        ? video.title
        : "Screen Walkthrough";

    const contextPrompt = `
You are Opal AI Agent, an intelligent and friendly assistant for this video recording on Opal.
The user is watching this video:
- Title: "${cleanTitle}"
- Summary: "${cleanSummary}"
- Description: "${cleanDescription}"
- Spoken Transcript: "${(video.transcript || "No spoken audio was transcribed; this is a visual screen recording demonstration.").slice(0, 4000)}"

Please answer the user's question directly, accurately, and conversationally in 2 to 3 sentences based on what is in this video. If the video does not cover what the user asks, answer politely stating what is actually shown.
`;

    const aiAnswer = await callGroqChat([
      { role: "system", content: contextPrompt },
      { role: "user", content: question.trim() },
    ]);

    if (aiAnswer) {
      return { status: 200, response: aiAnswer };
    }

    // Context-aware smart fallback if API is unreachable
    const qLower = question.toLowerCase();
    let fallbackReply = `In this video titled "${cleanTitle}", the user demonstrated screen workflows and active application interfaces.`;
    if (qLower.includes("summary")) {
      fallbackReply = `Here is the summary of the video: "${cleanSummary}"`;
    } else if (qLower.includes("transcript") && video.transcript) {
      fallbackReply = `The transcript highlights: "${video.transcript.slice(0, 200)}..."`;
    } else if (qLower.includes("date") || qLower.includes("when")) {
      fallbackReply = `This recording was created on ${new Date(video.createdAt).toLocaleDateString()}.`;
    }

    return { status: 200, response: fallbackReply };
  } catch (error: any) {
    return { status: 500, message: error?.message || "Failed to query AI agent" };
  }
};

export const generateAiForVideo = async (videoId: string) => {
  try {
    if (!isValidUuid(videoId)) return { status: 404, message: 'Video not found' };
    const user = await currentUser();
    if (!user) return { status: 403, message: 'Unauthorized' };

    const video = await client.video.findUnique({
      where: { id: videoId },
      include: { User: { include: { subscription: true } } },
    });

    if (!video) return { status: 404, message: 'Video not found' };

    const hasTranscript = video.transcript && video.transcript.trim().length > 10;
    const dateStr = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric" });
    const cleanSource = (video.source || "").replace(/[-_]/g, " ").replace(/\.[a-z0-9]+$/i, "");
    const cleanTitle = (video.title && !video.title.toLowerCase().includes("empty transcript")) ? video.title : `Screen Walkthrough - ${dateStr}`;

    const promptText = hasTranscript
      ? `You are an AI assistant for Opal video studio.
Analyze this video:
Current Title: "${cleanTitle}"
Transcript: "${(video.transcript || "").slice(0, 4000)}"
Filename / Source: "${video.source || ""}"

Generate a valid JSON object in this exact format:
{
  "title": "A concise, engaging title (max 7 words)",
  "summary": "A 2 to 4 sentence executive summary describing what was shown or demonstrated",
  "description": "A 2 to 3 sentence description for the video"
}`
      : `You are an AI assistant for Opal video studio.
This video is a visual screen recording (no spoken voice detected).
Source: "${cleanSource}"

Generate a valid JSON object in this exact format:
{
  "title": "A concise, engaging title for this screen capture (max 7 words, e.g. 'Screen Walkthrough - ${dateStr}' or 'Platform Demo')",
  "summary": "A 2 to 4 sentence executive summary describing that this video captures active screen workflow, window interactions, and platform features",
  "description": "A 2 to 3 sentence description for the video"
}`;

    let newTitle = video.title;
    let newSummary = video.summary;
    let newDescription = video.description;

    const groqJson = await callGroqChat(
      [
        { role: "system", content: "You are an AI video content analyzer. Respond ONLY in valid JSON." },
        { role: "user", content: promptText },
      ],
      true
    );

    if (groqJson) {
      try {
        const parsed = JSON.parse(groqJson);
        if (parsed.title) newTitle = parsed.title;
        if (parsed.summary) newSummary = parsed.summary;
        if (parsed.description) newDescription = parsed.description;
        else if (parsed.summary) newDescription = parsed.summary;
      } catch (e) {
        console.warn("JSON parse error from Groq:", e);
      }
    }

    if (
      !newSummary ||
      newSummary.toLowerCase().includes("no text") ||
      newSummary.toLowerCase().includes("nothing to summarize") ||
      newSummary.toLowerCase().includes("empty transcript")
    ) {
      newSummary = "This screen recording captures visual workflows and activity on your display. It has been processed and saved to your Opal workspace library.";
    }
    if (!newDescription || newDescription === "Processing video..." || newDescription.toLowerCase().includes("no text")) {
      newDescription = newSummary;
    }
    if (
      !newTitle ||
      newTitle === "Untilted Video" ||
      newTitle === "Untitled Video" ||
      newTitle.toLowerCase().includes("empty transcript") ||
      newTitle.toLowerCase().startsWith("recording -")
    ) {
      newTitle = `Walkthrough - ${dateStr}`;
    }

    const updated = await client.video.update({
      where: { id: videoId },
      data: {
        title: newTitle,
        summary: newSummary,
        summery: newSummary,
        description: newDescription,
        processing: false,
      },
    });

    return { status: 200, data: updated, message: 'AI Analysis & Metadata refreshed successfully!' };
  } catch (error: any) {
    return { status: 500, message: error.message };
  }
};

export const editVideoInfo = async (
  videoId: string,
  title: string,
  description: string
) => {
  try {
    if (!isValidUuid(videoId)) return { status: 400, data: "Invalid video id" };
    const video = await client.video.update({
      where: { id: videoId },
      data: {
        title,
        description,
      },
    });
    if (video) return { status: 200, data: "Video successfully updated" };
    return { status: 404, data: "Video not found" };
  } catch (error) {
    return { status: 400 };
  }
};

export const updateVideoTranscript = async (
  videoId: string,
  transcript: string
) => {
  try {
    if (!videoId || !isValidUuid(videoId)) {
      return { status: 400, message: "Invalid video id" };
    }

    const user = await currentUser();
    if (!user) return { status: 403, message: "Unauthorized" };

    const video = await client.video.findUnique({
      where: { id: videoId },
      select: {
        id: true,
        userId: true,
        workSpaceId: true,
        User: { select: { clerkid: true } },
        WorkSpace: {
          select: {
            members: { select: { User: { select: { clerkid: true } } } },
          },
        },
      },
    });

    if (!video) return { status: 404, message: "Video not found" };

    const isOwner = video.User?.clerkid === user.id;
    const isMember = video.WorkSpace?.members?.some(
      (m) => m.User?.clerkid === user.id
    );

    if (!isOwner && !isMember) {
      return {
        status: 403,
        message: "You do not have permission to edit this transcript",
      };
    }

    const updated = await client.video.update({
      where: { id: videoId },
      data: {
        transcript: transcript.trim(),
      },
    });

    return {
      status: 200,
      data: updated,
      message: "Transcript updated successfully!",
    };
  } catch (error: any) {
    console.error("Error in updateVideoTranscript:", error);
    return {
      status: 500,
      message: error.message || "Failed to update transcript",
    };
  }
};

export const searchWorkspaceContent = async (workspaceId: string, query: string) => {
  try {
    if (!workspaceId || !isValidUuid(workspaceId)) {
      return { status: 400, data: { videos: [], folders: [], members: [] }, message: "Invalid workspace id" };
    }
    const cleanQuery = (query || "").trim();
    if (!cleanQuery) {
      return { status: 200, data: { videos: [], folders: [], members: [] } };
    }

    const user = await currentUser();
    if (!user) return { status: 403, message: "Unauthorized", data: { videos: [], folders: [], members: [] } };

    // Verify user has access to workspace
    const workspace = await client.workSpace.findFirst({
      where: {
        id: workspaceId,
        OR: [
          { User: { clerkid: user.id } },
          { members: { some: { User: { clerkid: user.id } } } },
        ],
      },
      select: {
        id: true,
        name: true,
        type: true,
        User: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
            image: true,
          },
        },
      },
    });

    if (!workspace) {
      return { status: 403, data: { videos: [], folders: [], members: [] }, message: "Workspace not found or access denied" };
    }

    // 1. Search Videos in workspace by title, description, transcript, summary
    const videos = await client.video.findMany({
      where: {
        workSpaceId: workspaceId,
        archived: false,
        OR: [
          { title: { contains: cleanQuery, mode: "insensitive" } },
          { description: { contains: cleanQuery, mode: "insensitive" } },
          { transcript: { contains: cleanQuery, mode: "insensitive" } },
          { summary: { contains: cleanQuery, mode: "insensitive" } },
          { summery: { contains: cleanQuery, mode: "insensitive" } },
        ],
      },
      select: {
        id: true,
        title: true,
        description: true,
        thumbnail: true,
        createdAt: true,
        views: true,
        folderId: true,
        Folder: {
          select: {
            id: true,
            name: true,
          },
        },
        User: {
          select: {
            firstname: true,
            lastname: true,
          },
        },
      },
      take: 8,
      orderBy: { createdAt: "desc" },
    });

    // 2. Search Folders in workspace by name
    const folders = await client.folder.findMany({
      where: {
        workSpaceId: workspaceId,
        name: { contains: cleanQuery, mode: "insensitive" },
      },
      select: {
        id: true,
        name: true,
        createdAt: true,
        _count: {
          select: { videos: true },
        },
      },
      take: 5,
      orderBy: { createdAt: "desc" },
    });

    // 3. Search Members in workspace
    const membersList: any[] = [];
    if (
      workspace.User &&
      (workspace.User.firstname?.toLowerCase().includes(cleanQuery.toLowerCase()) ||
        workspace.User.lastname?.toLowerCase().includes(cleanQuery.toLowerCase()) ||
        workspace.User.email?.toLowerCase().includes(cleanQuery.toLowerCase()))
    ) {
      membersList.push({
        id: workspace.User.id,
        firstname: workspace.User.firstname,
        lastname: workspace.User.lastname,
        email: workspace.User.email,
        image: workspace.User.image,
        role: "Owner",
      });
    }

    const teamMembers = await client.member.findMany({
      where: {
        workSpaceId: workspaceId,
        User: {
          OR: [
            { firstname: { contains: cleanQuery, mode: "insensitive" } },
            { lastname: { contains: cleanQuery, mode: "insensitive" } },
            { email: { contains: cleanQuery, mode: "insensitive" } },
          ],
        },
      },
      select: {
        id: true,
        User: {
          select: {
            id: true,
            firstname: true,
            lastname: true,
            email: true,
            image: true,
          },
        },
      },
      take: 5,
    });

    for (const m of teamMembers) {
      if (m.User && !membersList.some((existing) => existing.id === m.User?.id)) {
        membersList.push({
          id: m.User.id,
          firstname: m.User.firstname,
          lastname: m.User.lastname,
          email: m.User.email,
          image: m.User.image,
          role: "Member",
        });
      }
    }

    return {
      status: 200,
      data: {
        videos,
        folders,
        members: membersList,
      },
    };
  } catch (error: any) {
    console.error("Error in searchWorkspaceContent:", error);
    return {
      status: 500,
      data: { videos: [], folders: [], members: [] },
      message: error.message || "Failed to search workspace content",
    };
  }
};

export const getWorkspaceAnalyticsAndActivity = async (workspaceId: string) => {
  try {
    if (!workspaceId || !isValidUuid(workspaceId)) {
      return { status: 400, message: "Invalid workspace id" };
    }

    const user = await currentUser();
    if (!user) return { status: 403, message: "Unauthorized" };

    const workspace = await client.workSpace.findFirst({
      where: {
        id: workspaceId,
        OR: [
          { User: { clerkid: user.id } },
          { members: { some: { User: { clerkid: user.id } } } },
        ],
      },
      include: {
        User: {
          include: {
            subscription: true,
          },
        },
        members: {
          include: {
            User: true,
          },
        },
      },
    });

    if (!workspace) {
      return { status: 403, message: "Workspace not found or access denied" };
    }

    // 1. Metric: Total Videos
    const totalVideos = await client.video.count({
      where: {
        workSpaceId: workspaceId,
        archived: false,
      },
    });

    // 2. Metric: Total Views
    const viewsAggregate = await client.video.aggregate({
      where: {
        workSpaceId: workspaceId,
        archived: false,
      },
      _sum: {
        views: true,
      },
    });
    const totalViews = viewsAggregate._sum.views || 0;

    // 3. Metric: Estimated Watch Time (avg ~1.8 mins per view + video count)
    const estimatedMinutes = Math.round(totalViews * 1.8 + totalVideos * 0.5);
    const watchTimeFormatted =
      estimatedMinutes >= 60
        ? `${(estimatedMinutes / 60).toFixed(1)} hrs`
        : `${estimatedMinutes} mins`;

    // 4. Metric: Storage usage estimate (~24.5MB per WebM video)
    const estimatedMB = totalVideos * 24.5;
    const storageFormatted =
      estimatedMB >= 1024
        ? `${(estimatedMB / 1024).toFixed(2)} GB`
        : `${estimatedMB.toFixed(1)} MB`;

    // 5. Recent Videos (Top 6)
    const recentVideos = await client.video.findMany({
      where: {
        workSpaceId: workspaceId,
        archived: false,
      },
      select: {
        id: true,
        title: true,
        description: true,
        thumbnail: true,
        createdAt: true,
        views: true,
        processing: true,
        cloudFrontUrl: true,
        source: true,
        Folder: {
          select: {
            id: true,
            name: true,
          },
        },
        User: {
          select: {
            firstname: true,
            lastname: true,
            image: true,
          },
        },
      },
      take: 6,
      orderBy: { createdAt: "desc" },
    });

    // 6. Recent Activities: Comments on videos in workspace
    const recentComments = await client.comment.findMany({
      where: {
        Video: {
          workSpaceId: workspaceId,
        },
      },
      select: {
        id: true,
        comment: true,
        createdAt: true,
        User: {
          select: {
            firstname: true,
            lastname: true,
            image: true,
          },
        },
        Video: {
          select: {
            id: true,
            title: true,
          },
        },
      },
      take: 5,
      orderBy: { createdAt: "desc" },
    });

    // 7. Recent Invites for workspace
    const recentInvites = await client.invite.findMany({
      where: {
        workSpaceId: workspaceId,
      },
      select: {
        id: true,
        content: true,
        accepted: true,
        sender: {
          select: {
            firstname: true,
            lastname: true,
          },
        },
        reciever: {
          select: {
            firstname: true,
            lastname: true,
            email: true,
          },
        },
      },
      take: 5,
    });

    // Unified activity timeline items
    const activityFeed: any[] = [];

    recentComments.forEach((c) => {
      activityFeed.push({
        id: `comment-${c.id}`,
        type: "comment",
        title: `${c.User?.firstname || "User"} commented on "${c.Video?.title || "Video"}"`,
        subtitle: `"${c.comment.length > 60 ? c.comment.slice(0, 60) + "..." : c.comment}"`,
        avatar: c.User?.image,
        initial: (c.User?.firstname?.[0] || "U").toUpperCase(),
        createdAt: c.createdAt,
        link: `/dashboard/${workspaceId}/video/${c.Video?.id}`,
      });
    });

    recentVideos.slice(0, 4).forEach((v) => {
      activityFeed.push({
        id: `video-${v.id}`,
        type: "upload",
        title: `New recording: "${v.title || "Untitled"}"`,
        subtitle: `${v.views} views • ${v.Folder?.name ? `Folder: ${v.Folder.name}` : "Workspace Root"}`,
        avatar: v.User?.image,
        initial: (v.User?.firstname?.[0] || "V").toUpperCase(),
        createdAt: v.createdAt,
        link: `/dashboard/${workspaceId}/video/${v.id}`,
      });
    });

    recentInvites.forEach((inv) => {
      activityFeed.push({
        id: `invite-${inv.id}`,
        type: "invite",
        title: `Team invite: ${inv.reciever?.firstname || inv.reciever?.email || "New Member"}`,
        subtitle: inv.accepted ? "Accepted & joined workspace" : "Pending invitation",
        avatar: null,
        initial: "👥",
        createdAt: new Date(),
        link: `/dashboard/${workspaceId}/settings`,
      });
    });

    // Sort feed by createdAt descending
    activityFeed.sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return {
      status: 200,
      data: {
        workspaceName: workspace.name,
        workspaceType: workspace.type,
        plan: workspace.User?.subscription?.plan || "FREE",
        metrics: {
          totalVideos,
          totalViews,
          watchTime: watchTimeFormatted,
          storageUsed: storageFormatted,
        },
        recentVideos,
        activityFeed: activityFeed.slice(0, 8),
      },
    };
  } catch (error: any) {
    console.error("Error in getWorkspaceAnalyticsAndActivity:", error);
    return {
      status: 500,
      message: error.message || "Failed to load workspace analytics",
    };
  }
};

export const getWorkspaceMembersAndInvites = async (workspaceId: string) => {
  try {
    if (!isValidUuid(workspaceId)) {
      return { status: 400, message: "Invalid workspace ID", data: null };
    }

    const user = await currentUser();
    if (!user) {
      return { status: 401, message: "Unauthorized", data: null };
    }

    const dbUser = await client.user.findUnique({
      where: { clerkid: user.id },
      select: { id: true, email: true },
    });
    if (!dbUser) {
      return { status: 404, message: "User not found", data: null };
    }

    const workspace = await client.workSpace.findUnique({
      where: { id: workspaceId },
      include: {
        User: {
          select: {
            id: true,
            email: true,
            firstname: true,
            lastname: true,
            image: true,
            createdAt: true,
          },
        },
        members: {
          include: {
            User: {
              select: {
                id: true,
                email: true,
                firstname: true,
                lastname: true,
                image: true,
                createdAt: true,
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
        invite: {
          where: { accepted: false },
          include: {
            reciever: {
              select: {
                id: true,
                email: true,
                firstname: true,
                lastname: true,
                image: true,
              },
            },
            sender: {
              select: {
                id: true,
                firstname: true,
                lastname: true,
                email: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
        },
      },
    });

    if (!workspace) {
      return { status: 404, message: "Workspace not found", data: null };
    }

    const isOwner = workspace.userId === dbUser.id;
    const currentMemberRecord = workspace.members.find((m: any) => m.userId === dbUser.id);
    const isMember = Boolean(currentMemberRecord);

    if (!isOwner && !isMember) {
      return { status: 403, message: "Forbidden: Not a member of this workspace", data: null };
    }

    let currentUserRole: "OWNER" | "ADMIN" | "MEMBER" | "VIEWER" = "MEMBER";
    if (isOwner) {
      currentUserRole = "OWNER";
    } else if (currentMemberRecord) {
      currentUserRole = (currentMemberRecord.role as any) || "MEMBER";
    }

    const canManage = isOwner || currentUserRole === "ADMIN";

    return {
      status: 200,
      data: {
        workspaceId,
        workspaceName: workspace.name,
        isOwner,
        currentUserRole,
        canManage,
        owner: {
          id: workspace.User?.id,
          email: workspace.User?.email,
          firstname: workspace.User?.firstname,
          lastname: workspace.User?.lastname,
          image: workspace.User?.image,
          role: "OWNER",
          createdAt: workspace.User?.createdAt,
        },
        members: workspace.members.map((m: any) => ({
          id: m.id,
          userId: m.User?.id,
          email: m.User?.email,
          firstname: m.User?.firstname,
          lastname: m.User?.lastname,
          image: m.User?.image,
          role: m.role || "MEMBER",
          createdAt: m.createdAt,
          isCurrentUser: m.userId === dbUser.id,
        })),
        pendingInvites: workspace.invite.map((inv: any) => ({
          id: inv.id,
          email: inv.reciever?.email,
          firstname: inv.reciever?.firstname,
          lastname: inv.reciever?.lastname,
          image: inv.reciever?.image,
          senderName: `${inv.sender?.firstname || ""} ${inv.sender?.lastname || ""}`.trim() || inv.sender?.email,
          role: inv.role || "MEMBER",
          createdAt: inv.createdAt,
        })),
      },
    };
  } catch (error: any) {
    console.error("Error in getWorkspaceMembersAndInvites:", error);
    return { status: 500, message: "Failed to load workspace members", data: null };
  }
};

export const updateMemberRole = async (
  workspaceId: string,
  memberId: string,
  newRole: "ADMIN" | "MEMBER" | "VIEWER"
) => {
  try {
    if (!isValidUuid(workspaceId) || !isValidUuid(memberId)) {
      return { status: 400, message: "Invalid parameters" };
    }

    const user = await currentUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    const dbUser = await client.user.findUnique({
      where: { clerkid: user.id },
      select: { id: true },
    });
    if (!dbUser) return { status: 404, message: "User not found" };

    const workspace = await client.workSpace.findUnique({
      where: { id: workspaceId },
      include: {
        members: true,
      },
    });
    if (!workspace) return { status: 404, message: "Workspace not found" };

    const isOwner = workspace.userId === dbUser.id;
    const currentMember = workspace.members.find((m: any) => m.userId === dbUser.id);
    const isAdmin = currentMember?.role === "ADMIN";

    if (!isOwner && !isAdmin) {
      return { status: 403, message: "Only workspace owners and admins can update member roles" };
    }

    const targetMember = workspace.members.find((m: any) => m.id === memberId);
    if (!targetMember) {
      return { status: 404, message: "Member record not found" };
    }

    if (targetMember.userId === workspace.userId) {
      return { status: 400, message: "Cannot change the workspace owner's role" };
    }

    await client.member.update({
      where: { id: memberId },
      data: { role: newRole },
    });

    return { status: 200, message: "Member role updated successfully" };
  } catch (error: any) {
    console.error("Error in updateMemberRole:", error);
    return { status: 500, message: "Failed to update member role" };
  }
};

export const removeMember = async (workspaceId: string, memberId: string) => {
  try {
    if (!isValidUuid(workspaceId) || !isValidUuid(memberId)) {
      return { status: 400, message: "Invalid parameters" };
    }

    const user = await currentUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    const dbUser = await client.user.findUnique({
      where: { clerkid: user.id },
      select: { id: true },
    });
    if (!dbUser) return { status: 404, message: "User not found" };

    const workspace = await client.workSpace.findUnique({
      where: { id: workspaceId },
      include: {
        members: true,
      },
    });
    if (!workspace) return { status: 404, message: "Workspace not found" };

    const isOwner = workspace.userId === dbUser.id;
    const currentMember = workspace.members.find((m: any) => m.userId === dbUser.id);
    const isAdmin = currentMember?.role === "ADMIN";

    const targetMember = workspace.members.find((m: any) => m.id === memberId);
    if (!targetMember) return { status: 404, message: "Member not found" };

    const isSelf = targetMember.userId === dbUser.id;

    if (!isOwner && !isAdmin && !isSelf) {
      return { status: 403, message: "Permission denied" };
    }

    if (targetMember.userId === workspace.userId) {
      return { status: 400, message: "Cannot remove the workspace owner" };
    }

    await client.member.delete({
      where: { id: memberId },
    });

    return { status: 200, message: "Member removed from workspace" };
  } catch (error: any) {
    console.error("Error in removeMember:", error);
    return { status: 500, message: "Failed to remove member" };
  }
};

export const leaveWorkspace = async (workspaceId: string) => {
  try {
    if (!isValidUuid(workspaceId)) {
      return { status: 400, message: "Invalid workspace ID" };
    }

    const user = await currentUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    const dbUser = await client.user.findUnique({
      where: { clerkid: user.id },
      select: { id: true },
    });
    if (!dbUser) return { status: 404, message: "User not found" };

    const workspace = await client.workSpace.findUnique({
      where: { id: workspaceId },
      select: { userId: true },
    });
    if (!workspace) return { status: 404, message: "Workspace not found" };

    if (workspace.userId === dbUser.id) {
      return {
        status: 400,
        message: "Workspace owners cannot leave their own workspace. You can delete the workspace in settings.",
      };
    }

    const memberRecord = await client.member.findFirst({
      where: {
        workSpaceId: workspaceId,
        userId: dbUser.id,
      },
    });

    if (!memberRecord) {
      return { status: 404, message: "You are not a member of this workspace" };
    }

    await client.member.delete({
      where: { id: memberRecord.id },
    });

    return { status: 200, message: "You have left the workspace" };
  } catch (error: any) {
    console.error("Error in leaveWorkspace:", error);
    return { status: 500, message: "Failed to leave workspace" };
  }
};

export const cancelInvite = async (inviteId: string) => {
  try {
    if (!isValidUuid(inviteId)) {
      return { status: 400, message: "Invalid invitation ID" };
    }

    const user = await currentUser();
    if (!user) return { status: 401, message: "Unauthorized" };

    const dbUser = await client.user.findUnique({
      where: { clerkid: user.id },
      select: { id: true },
    });
    if (!dbUser) return { status: 404, message: "User not found" };

    const invite = await client.invite.findUnique({
      where: { id: inviteId },
      include: {
        WorkSpace: {
          include: {
            members: true,
          },
        },
      },
    });

    if (!invite) return { status: 404, message: "Invitation not found" };

    const isOwner = invite.WorkSpace?.userId === dbUser.id;
    const isSender = invite.senderId === dbUser.id;
    const currentMember = invite.WorkSpace?.members.find((m: any) => m.userId === dbUser.id);
    const isAdmin = currentMember?.role === "ADMIN";

    if (!isOwner && !isSender && !isAdmin) {
      return { status: 403, message: "Permission denied to cancel this invitation" };
    }

    await client.invite.delete({
      where: { id: inviteId },
    });

    return { status: 200, message: "Invitation cancelled" };
  } catch (error: any) {
    console.error("Error in cancelInvite:", error);
    return { status: 500, message: "Failed to cancel invitation" };
  }
};
