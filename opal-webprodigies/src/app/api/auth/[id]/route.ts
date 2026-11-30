import { client } from "@/lib/prisma";
import { clerkClient } from "@clerk/nextjs/server";
import { NextRequest, NextResponse } from "next/server";

export async function GET(
  req: NextRequest,
  { params }: { params: { id: string } | Promise<{ id: string }> }
) {
  try {
    const resolvedParams = await Promise.resolve(params);
    const id = resolvedParams?.id;

    if (!id || typeof id !== "string") {
      return NextResponse.json(
        { status: 400, message: "Missing or invalid user id" },
        { status: 400 }
      );
    }

    let userProfile = await client.user.findUnique({
      where: {
        clerkid: id,
      },
      include: {
        studio: true,
        subscription: {
          select: {
            plan: true,
          },
        },
      },
    });

    if (userProfile) {
      // Ensure user has a studio configuration record
      if (!userProfile.studio) {
        const studio = await client.media.create({
          data: {
            userId: userProfile.id,
            preset: "SD",
          },
        });
        userProfile = { ...userProfile, studio };
      }
      return NextResponse.json({ status: 200, user: userProfile });
    }

    // If not found in database, fetch user from Clerk and auto-provision
    try {
      const clerkclient = await clerkClient();
      const clerkUserInstance = await clerkclient.users.getUser(id);

      if (clerkUserInstance) {
        const email =
          clerkUserInstance.emailAddresses?.[0]?.emailAddress ||
          `${id}@placeholder.com`;
        const firstname = clerkUserInstance.firstName || "User";
        const lastname = clerkUserInstance.lastName || "";

        const createUser = await client.user.create({
          data: {
            clerkid: id,
            email,
            firstname,
            lastname,
            studio: {
              create: {
                preset: "SD",
              },
            },
            workspace: {
              create: {
                name: `${firstname}'s Workspace`,
                type: "PERSONAL",
              },
            },
            subscription: {
              create: {
                plan: "FREE",
              },
            },
          },
          include: {
            studio: true,
            subscription: {
              select: {
                plan: true,
              },
            },
          },
        });

        if (createUser) {
          return NextResponse.json({ status: 201, user: createUser });
        }
      }
    } catch (clerkErr) {
      console.warn("Could not retrieve user instance from Clerk:", clerkErr);
    }

    return NextResponse.json(
      { status: 404, message: "User profile not found" },
      { status: 404 }
    );
  } catch (error) {
    console.error("ERROR in /api/auth/[id]:", error);
    return NextResponse.json(
      {
        status: 500,
        message: "Internal server error fetching user profile",
        error: String(error),
      },
      { status: 500 }
    );
  }
}
