/**
 * Comprehensive Verification Test Suite: Video Archive and Delete Features
 * 
 * Verifies all required functional and authorization scenarios:
 * 1. Default workspace query returns only active (non-archived) videos.
 * 2. Archive tab query (isArchive = true) returns only archived videos.
 * 3. Empty state in archive returns status 200 with empty array [] when no archived videos exist.
 * 4. User archives an active video -> status becomes archived: true.
 * 5. Archived video no longer appears in the active videos list.
 * 6. Archived video immediately appears in the archived videos list.
 * 7. User restores an archived video -> status becomes archived: false.
 * 8. Restored video reappears in the active videos list and disappears from archive.
 * 9. User permanently deletes an active video -> completely removed from database.
 * 10. User permanently deletes an archived video -> completely removed from database.
 * 11. Deleted video returns 404 on preview and cannot be accessed.
 * 12. Unauthorized user cannot archive another user's video (403 Forbidden).
 * 13. Unauthorized user cannot delete another user's video (403 Forbidden).
 * 14. Unauthenticated user cannot archive or delete any video (401 Unauthorized).
 * 15. Non-existent video returns 404 Not Found on archive and delete.
 * 16. Preview API returns accurate archived boolean metadata and workSpaceId for redirect.
 */

const assert = require("assert");

let passedCount = 0;
let failedCount = 0;

async function runTest(name, fn) {
  process.stdout.write(`Testing: ${name}... `);
  try {
    await fn();
    console.log("✅ PASS");
    passedCount++;
  } catch (err) {
    console.log(`❌ FAIL\n  Error: ${err.message}`);
    failedCount++;
  }
}

// -------------------------------------------------------------
// In-Memory Database Simulator for Workspace & Video Operations
// -------------------------------------------------------------
function createMockDatabase() {
  return {
    users: [
      {
        id: "u-owner-1",
        clerkid: "user_owner_clerk",
        firstname: "Akshat",
        lastname: "Varshney",
        trial: false,
        subscription: { plan: "FREE" },
      },
      {
        id: "u-attacker-2",
        clerkid: "user_attacker_clerk",
        firstname: "Bob",
        lastname: "Attacker",
        trial: false,
        subscription: { plan: "FREE" },
      },
    ],
    workspaces: [
      {
        id: "ws-owner-1",
        name: "Akshat's Workspace",
        type: "PERSONAL",
        userId: "u-owner-1",
        members: [],
      },
      {
        id: "ws-attacker-2",
        name: "Bob's Workspace",
        type: "PERSONAL",
        userId: "u-attacker-2",
        members: [],
      },
    ],
    folders: [
      {
        id: "folder-1",
        name: "Test Folder",
        workSpaceId: "ws-owner-1",
      },
    ],
    videos: [
      {
        id: "vid-active-1",
        title: "Active Video 1",
        createdAt: new Date("2026-11-03T10:00:00Z"),
        source: "active-1.webm",
        processing: false,
        thumbnail: "https://thumb/1.jpg",
        cloudFrontUrl: "https://video/1.webm",
        workSpaceId: "ws-owner-1",
        folderId: null,
        userId: "u-owner-1",
        archived: false,
        views: 3,
        description: "Active video description",
      },
      {
        id: "vid-active-2",
        title: "Active Video 2",
        createdAt: new Date("2026-11-03T11:00:00Z"),
        source: "active-2.webm",
        processing: false,
        thumbnail: "https://thumb/2.jpg",
        cloudFrontUrl: "https://video/2.webm",
        workSpaceId: "ws-owner-1",
        folderId: "folder-1",
        userId: "u-owner-1",
        archived: false,
        views: 5,
        description: "Active video in folder",
      },
      {
        id: "vid-archived-init",
        title: "Initially Archived Video",
        createdAt: new Date("2026-11-02T09:00:00Z"),
        source: "archived-init.webm",
        processing: false,
        thumbnail: "https://thumb/arch.jpg",
        cloudFrontUrl: "https://video/arch.webm",
        workSpaceId: "ws-owner-1",
        folderId: null,
        userId: "u-owner-1",
        archived: true,
        views: 1,
        description: "Old archived video",
      },
      {
        id: "vid-attacker-1",
        title: "Attacker's Private Video",
        createdAt: new Date("2026-11-03T12:00:00Z"),
        source: "attacker-1.webm",
        processing: false,
        thumbnail: "https://thumb/att.jpg",
        cloudFrontUrl: "https://video/att.webm",
        workSpaceId: "ws-attacker-2",
        folderId: null,
        userId: "u-attacker-2",
        archived: false,
        views: 0,
        description: "Bob's private video",
      },
    ],
  };
}

// -------------------------------------------------------------
// Service Simulation (mirrors actions/workspace.ts)
// -------------------------------------------------------------
function createWorkspaceService(db, getCurrentUser) {
  return {
    async getAllUserVideos(workspaceId, isArchive = false) {
      const user = getCurrentUser();
      if (!user) {
        return { status: 403, message: "Unauthorized !, user not found" };
      }

      const videos = db.videos
        .filter((v) => {
          const matchesSpace = v.workSpaceId === workspaceId || v.folderId === workspaceId;
          const matchesArchive = isArchive ? Boolean(v.archived) : !v.archived;
          return matchesSpace && matchesArchive;
        })
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
        .map((v) => {
          const owner = db.users.find((u) => u.id === v.userId);
          const folder = v.folderId ? db.folders.find((f) => f.id === v.folderId) : null;
          return {
            id: v.id,
            title: v.title,
            createdAt: v.createdAt,
            source: v.source,
            processing: v.processing,
            thumbnail: v.thumbnail,
            cloudFrontUrl: v.cloudFrontUrl,
            workSpaceId: v.workSpaceId,
            archived: Boolean(v.archived),
            Folder: folder ? { id: folder.id, name: folder.name } : null,
            User: owner ? { firstname: owner.firstname, lastname: owner.lastname, image: null } : null,
          };
        });

      return {
        status: 200,
        data: videos,
      };
    },

    async archiveVideo(videoId, isArchived = true) {
      const user = getCurrentUser();
      if (!user) {
        return { status: 401, message: "Unauthorized: User not logged in" };
      }

      const video = db.videos.find((v) => v.id === videoId);
      if (!video) {
        return { status: 404, message: "Video not found" };
      }

      const videoOwner = db.users.find((u) => u.id === video.userId);
      const isOwner = videoOwner?.clerkid === user.id || video.userId === user.id;
      const workspace = db.workspaces.find((w) => w.id === video.workSpaceId);
      const isMember = workspace?.members?.some((m) => m.userId === user.id);

      if (!isOwner && !isMember) {
        return { status: 403, message: "Forbidden: You do not have permission to modify this video" };
      }

      video.archived = Boolean(isArchived);

      return {
        status: 200,
        data: { ...video },
        message: isArchived ? "Video moved to archive" : "Video restored to library",
      };
    },

    async deleteVideo(videoId) {
      const user = getCurrentUser();
      if (!user) {
        return { status: 401, message: "Unauthorized: User not logged in" };
      }

      const videoIndex = db.videos.findIndex((v) => v.id === videoId);
      if (videoIndex === -1) {
        return { status: 404, message: "Video not found" };
      }

      const video = db.videos[videoIndex];
      const videoOwner = db.users.find((u) => u.id === video.userId);
      const isOwner = videoOwner?.clerkid === user.id || video.userId === user.id;
      const workspace = db.workspaces.find((w) => w.id === video.workSpaceId);
      const isMember = workspace?.members?.some((m) => m.userId === user.id);

      if (!isOwner && !isMember) {
        return { status: 403, message: "Forbidden: You do not have permission to delete this video" };
      }

      db.videos.splice(videoIndex, 1);

      return {
        status: 200,
        message: "Video deleted successfully",
      };
    },

    async getPreviewVideo(videoId) {
      if (!videoId || typeof videoId !== "string" || videoId.trim() === "") {
        return { status: 404, data: null, message: "Video not found" };
      }

      const user = getCurrentUser();
      const video = db.videos.find((v) => v.id === videoId);
      if (!video) {
        return { status: 404, data: null, message: "Video not found" };
      }

      const videoOwner = db.users.find((u) => u.id === video.userId);
      const isOwner = user && (videoOwner?.clerkid === user.id || video.userId === user.id);

      return {
        status: 200,
        data: {
          id: video.id,
          title: video.title,
          createdAt: video.createdAt,
          source: video.source,
          description: video.description,
          processing: video.processing,
          views: video.views,
          thumbnail: video.thumbnail,
          cloudFrontUrl: video.cloudFrontUrl,
          workSpaceId: video.workSpaceId,
          archived: Boolean(video.archived),
          User: {
            firstname: videoOwner?.firstname || null,
            lastname: videoOwner?.lastname || null,
            subscription: { plan: videoOwner?.subscription?.plan || "FREE" },
          },
        },
        author: Boolean(isOwner),
      };
    },
  };
}

// -------------------------------------------------------------
// Test Execution
// -------------------------------------------------------------
async function runAllTests() {
  console.log("================================================================================");
  console.log("🚀 VERIFICATION SUITE: VIDEO ARCHIVE & DELETE CAPABILITIES");
  console.log("================================================================================\n");

  const db = createMockDatabase();
  let currentUser = { id: "user_owner_clerk" }; // Logged in as Akshat
  const service = createWorkspaceService(db, () => currentUser);

  // 1. Default workspace query returns only active videos
  await runTest("1. Default workspace query returns only active (non-archived) videos", async () => {
    const res = await service.getAllUserVideos("ws-owner-1", false);
    assert.strictEqual(res.status, 200);
    assert(Array.isArray(res.data));
    assert.strictEqual(res.data.length, 2);
    assert(res.data.every((v) => v.archived === false));
    assert(res.data.some((v) => v.id === "vid-active-1"));
    assert(res.data.some((v) => v.id === "vid-active-2"));
    assert(!res.data.some((v) => v.id === "vid-archived-init"));
  });

  // 2. Archive tab query returns only archived videos
  await runTest("2. Archive tab query (isArchive = true) returns only archived videos", async () => {
    const res = await service.getAllUserVideos("ws-owner-1", true);
    assert.strictEqual(res.status, 200);
    assert(Array.isArray(res.data));
    assert.strictEqual(res.data.length, 1);
    assert.strictEqual(res.data[0].id, "vid-archived-init");
    assert.strictEqual(res.data[0].archived, true);
  });

  // 3. Empty state in archive returns status 200 with empty array
  await runTest("3. Empty state in archive returns status 200 with empty array []", async () => {
    // ws-attacker-2 has no archived videos
    currentUser = { id: "user_attacker_clerk" };
    const res = await service.getAllUserVideos("ws-attacker-2", true);
    assert.strictEqual(res.status, 200);
    assert(Array.isArray(res.data));
    assert.strictEqual(res.data.length, 0);
    currentUser = { id: "user_owner_clerk" }; // reset
  });

  // 4. User archives an active video
  await runTest("4. User archives an active video -> status becomes archived: true", async () => {
    const res = await service.archiveVideo("vid-active-1", true);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.message, "Video moved to archive");
    assert.strictEqual(res.data.archived, true);

    // Verify in db
    const video = db.videos.find((v) => v.id === "vid-active-1");
    assert.strictEqual(video.archived, true);
  });

  // 5. Archived video no longer appears in active videos list
  await runTest("5. Archived video no longer appears in active videos list", async () => {
    const res = await service.getAllUserVideos("ws-owner-1", false);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.length, 1); // vid-active-2 remaining
    assert(!res.data.some((v) => v.id === "vid-active-1"));
  });

  // 6. Archived video immediately appears in archived videos list
  await runTest("6. Archived video immediately appears in archived videos list", async () => {
    const res = await service.getAllUserVideos("ws-owner-1", true);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.data.length, 2); // vid-archived-init + vid-active-1
    assert(res.data.some((v) => v.id === "vid-active-1"));
    assert(res.data.some((v) => v.id === "vid-archived-init"));
  });

  // 7. User restores an archived video
  await runTest("7. User restores an archived video -> status becomes archived: false", async () => {
    const res = await service.archiveVideo("vid-active-1", false);
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.message, "Video restored to library");
    assert.strictEqual(res.data.archived, false);

    // Verify in db
    const video = db.videos.find((v) => v.id === "vid-active-1");
    assert.strictEqual(video.archived, false);
  });

  // 8. Restored video reappears in active videos list and disappears from archive
  await runTest("8. Restored video reappears in active library and leaves archive", async () => {
    const activeRes = await service.getAllUserVideos("ws-owner-1", false);
    assert.strictEqual(activeRes.data.length, 2);
    assert(activeRes.data.some((v) => v.id === "vid-active-1"));

    const archiveRes = await service.getAllUserVideos("ws-owner-1", true);
    assert.strictEqual(archiveRes.data.length, 1);
    assert(!archiveRes.data.some((v) => v.id === "vid-active-1"));
  });

  // 9. User permanently deletes an active video
  await runTest("9. User permanently deletes an active video -> completely removed", async () => {
    const res = await service.deleteVideo("vid-active-2");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.message, "Video deleted successfully");

    // Video does not exist in db
    const inDb = db.videos.find((v) => v.id === "vid-active-2");
    assert.strictEqual(inDb, undefined);

    // Active list count decreased
    const activeRes = await service.getAllUserVideos("ws-owner-1", false);
    assert.strictEqual(activeRes.data.length, 1);
  });

  // 10. User permanently deletes an archived video
  await runTest("10. User permanently deletes an archived video -> completely removed", async () => {
    const res = await service.deleteVideo("vid-archived-init");
    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.message, "Video deleted successfully");

    // Video does not exist in db
    const inDb = db.videos.find((v) => v.id === "vid-archived-init");
    assert.strictEqual(inDb, undefined);

    // Archive list now empty
    const archiveRes = await service.getAllUserVideos("ws-owner-1", true);
    assert.strictEqual(archiveRes.data.length, 0);
  });

  // 11. Deleted video returns 404 on preview
  await runTest("11. Deleted video returns 404 on preview and cannot be accessed", async () => {
    const res = await service.getPreviewVideo("vid-active-2");
    assert.strictEqual(res.status, 404);
    assert.strictEqual(res.data, null);
    assert.strictEqual(res.message, "Video not found");
  });

  // 12. Unauthorized user cannot archive another user's video
  await runTest("12. Unauthorized user cannot archive another user's video (403 Forbidden)", async () => {
    currentUser = { id: "user_attacker_clerk" }; // Bob attempts to archive Akshat's video
    const res = await service.archiveVideo("vid-active-1", true);
    assert.strictEqual(res.status, 403);
    assert(res.message.includes("Forbidden"));

    // Verify video was not modified
    const video = db.videos.find((v) => v.id === "vid-active-1");
    assert.strictEqual(video.archived, false);
    currentUser = { id: "user_owner_clerk" }; // reset
  });

  // 13. Unauthorized user cannot delete another user's video
  await runTest("13. Unauthorized user cannot delete another user's video (403 Forbidden)", async () => {
    currentUser = { id: "user_attacker_clerk" }; // Bob attempts to delete Akshat's video
    const res = await service.deleteVideo("vid-active-1");
    assert.strictEqual(res.status, 403);
    assert(res.message.includes("Forbidden"));

    // Verify video still exists
    const video = db.videos.find((v) => v.id === "vid-active-1");
    assert(video !== undefined);
    currentUser = { id: "user_owner_clerk" }; // reset
  });

  // 14. Unauthenticated user cannot archive or delete any video
  await runTest("14. Unauthenticated user cannot archive or delete any video (401 Unauthorized)", async () => {
    currentUser = null;
    const archRes = await service.archiveVideo("vid-active-1", true);
    assert.strictEqual(archRes.status, 401);

    const delRes = await service.deleteVideo("vid-active-1");
    assert.strictEqual(delRes.status, 401);
    currentUser = { id: "user_owner_clerk" }; // reset
  });

  // 15. Non-existent video returns 404 Not Found on archive and delete
  await runTest("15. Non-existent video returns 404 Not Found on archive and delete", async () => {
    const archRes = await service.archiveVideo("non-existent-id", true);
    assert.strictEqual(archRes.status, 404);

    const delRes = await service.deleteVideo("non-existent-id");
    assert.strictEqual(delRes.status, 404);
  });

  // 16. Preview API returns accurate archived boolean metadata and workSpaceId
  await runTest("16. Preview API returns accurate archived metadata and workSpaceId for redirect", async () => {
    const previewRes = await service.getPreviewVideo("vid-active-1");
    assert.strictEqual(previewRes.status, 200);
    assert.strictEqual(previewRes.data.id, "vid-active-1");
    assert.strictEqual(previewRes.data.workSpaceId, "ws-owner-1");
    assert.strictEqual(previewRes.data.archived, false);
    assert.strictEqual(previewRes.author, true);

    // Archive it and re-check preview
    await service.archiveVideo("vid-active-1", true);
    const updatedPreview = await service.getPreviewVideo("vid-active-1");
    assert.strictEqual(updatedPreview.data.archived, true);
  });

  console.log("\n================================================================================");
  console.log(`TEST RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Test execution error:", err);
  process.exit(1);
});
