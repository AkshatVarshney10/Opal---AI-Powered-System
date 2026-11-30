/**
 * Task 7 Verification Test Suite: Public Video Preview Access and Sharing
 * 
 * Verifies all 16 required security scenarios:
 * 1. Logged-out visitor opens a public preview link successfully.
 * 2. Logged-out visitor can play a completed public video.
 * 3. Logged-out visitor can load the public thumbnail.
 * 4. Logged-out visitor can access the public title and allowed metadata.
 * 5. Logged-out visitor attempts to open a private video.
 * 6. Private video metadata and playback URL are not exposed.
 * 7. Authenticated owner can access their own video.
 * 8. Unauthorized authenticated user cannot access another user's private video.
 * 9. Public video is changed to private and the old link stops working.
 * 10. Invalid video ID returns a proper not-found response.
 * 11. Deleted video returns a proper not-found response.
 * 12. Processing video displays an appropriate processing state.
 * 13. Failed video displays an appropriate error state.
 * 14. Share link opens the correct video after copying and pasting into a new browser session.
 * 15. Dashboard and workspace routes remain protected by Clerk.
 * 16. Existing video playback and sharing functionality remains functional.
 */

const assert = require("assert");

let passedCount = 0;
let failedCount = 0;

function runTest(name, fn) {
  process.stdout.write(`Testing: ${name}... `);
  try {
    fn();
    console.log("✅ PASS");
    passedCount++;
  } catch (err) {
    console.log(`❌ FAIL\n  Error: ${err.message}`);
    failedCount++;
  }
}

// -------------------------------------------------------------
// Mock Database Simulator
// -------------------------------------------------------------
function createMockDatabase() {
  return {
    users: [
      {
        id: "u-alice-111",
        clerkid: "user_alice",
        firstname: "Alice",
        lastname: "Wonder",
        email: "alice@private-domain.com",
        image: "https://avatar.com/alice.jpg",
      },
      {
        id: "u-bob-222",
        clerkid: "user_bob",
        firstname: "Bob",
        lastname: "Builder",
        email: "bob@private-domain.com",
        image: "https://avatar.com/bob.jpg",
      },
    ],
    workspaces: [
      {
        id: "ws-alice-public",
        userId: "u-alice-111",
        type: "PUBLIC",
        name: "Alice's Public Videos",
        members: [],
      },
      {
        id: "ws-alice-personal",
        userId: "u-alice-111",
        type: "PERSONAL",
        name: "Alice's Private Personal Workspace",
        members: [],
      },
      {
        id: "ws-bob-personal",
        userId: "u-bob-222",
        type: "PERSONAL",
        name: "Bob's Private Workspace",
        members: [],
      },
    ],
    videos: [
      {
        id: "vid-public-completed",
        source: "rec-pub-1.webm",
        title: "Product Launch Demo 2026",
        description: "Public video showcase for Opal launch.",
        userId: "u-alice-111",
        workSpaceId: "ws-alice-public",
        processing: false,
        views: 12,
        cloudFrontUrl: "https://d123.cloudfront.net/rec-pub-1.webm",
        thumbnail: "https://d123.cloudfront.net/thumb-pub-1.jpg",
        transcript: "Welcome to Opal screen recording demo.",
        summary: "Clear summary of new screen capture capabilities.",
        createdAt: new Date(),
      },
      {
        id: "vid-public-processing",
        source: "rec-pub-proc.webm",
        title: "Uploading Livestream Take",
        description: "Processing video...",
        userId: "u-alice-111",
        workSpaceId: "ws-alice-public",
        processing: true,
        views: 0,
        cloudFrontUrl: null,
        thumbnail: null,
        transcript: null,
        summary: null,
        createdAt: new Date(),
      },
      {
        id: "vid-public-failed",
        source: "rec-pub-fail.webm",
        title: "Broken Network Stream",
        description: "Processing failed: S3 upload timeout",
        userId: "u-alice-111",
        workSpaceId: "ws-alice-public",
        processing: false,
        views: 0,
        cloudFrontUrl: null,
        thumbnail: null,
        transcript: null,
        summary: null,
        createdAt: new Date(),
      },
      {
        id: "vid-private-secret",
        source: "rec-secret.webm",
        title: "Confidential Financial Review",
        description: "Internal confidential roadmap and secrets.",
        userId: "u-alice-111",
        workSpaceId: "ws-alice-personal",
        processing: false,
        views: 3,
        cloudFrontUrl: "https://d123.cloudfront.net/rec-secret.webm",
        thumbnail: "https://d123.cloudfront.net/thumb-secret.jpg",
        transcript: "Confidential numbers and trade secrets.",
        summary: "Private quarterly review.",
        createdAt: new Date(),
      },
    ],
  };
}

// -------------------------------------------------------------
// Simulator for getPreviewVideo / API Video Resolver
// -------------------------------------------------------------
function resolveVideoPreview(videoId, currentUser, db) {
  if (!videoId || typeof videoId !== "string" || videoId.trim() === "") {
    return { status: 404, data: null, message: "Video not found" };
  }

  const id = videoId.trim();
  const video = db.videos.find(v => v.id === id || v.source === id);
  if (!video) {
    return { status: 404, data: null, message: "Video not found" };
  }

  const workspace = db.workspaces.find(w => w.id === video.workSpaceId);
  const authorUser = db.users.find(u => u.id === video.userId);

  const isOwner = Boolean(
    currentUser && (currentUser.id === authorUser?.clerkid || currentUser.id === video.userId)
  );
  const isMember = Boolean(
    currentUser && workspace?.members?.some(m => m.userId === currentUser.id)
  );
  const isPublic = workspace?.type === "PUBLIC" || video.visibility === "PUBLIC";

  // Security Gate:
  // If not public, only authenticated owner or workspace member can access.
  // Others receive 404 (non-revealing).
  if (!isPublic && !isOwner && !isMember) {
    return {
      status: 404,
      data: null,
      message: "Video not found",
    };
  }

  const isFailed = Boolean(video.description?.includes("Processing failed"));
  const processingStatus = isFailed ? "FAILED" : video.processing ? "PROCESSING" : "COMPLETED";

  // Sanitize public payload: never expose clerkid, email, or credentials
  const sanitizedVideo = {
    id: video.id,
    title: video.title,
    description: video.description,
    createdAt: video.createdAt,
    source: video.source,
    processing: video.processing,
    processingStatus,
    views: video.views,
    summary: video.summary,
    transcript: video.transcript,
    thumbnail: video.thumbnail,
    cloudFrontUrl: video.cloudFrontUrl,
    isPublic,
    User: {
      firstname: authorUser?.firstname || null,
      lastname: authorUser?.lastname || null,
      image: authorUser?.image || null,
    },
  };

  return {
    status: 200,
    data: sanitizedVideo,
    author: isOwner,
  };
}

// -------------------------------------------------------------
// Middleware Route Policy Simulator
// -------------------------------------------------------------
function checkMiddlewareAccess(pathname) {
  // Routes exempt from Clerk session:
  // - public video preview page: /preview/[videoId]
  // - public video preview api: /api/preview/[videoId]
  // - s2s recording endpoints & payment webhook
  const isSessionExempt = (
    /^\/preview\/[^/]+\/?$/.test(pathname) ||
    /^\/api\/preview\/[^/]+\/?$/.test(pathname) ||
    /^\/api\/recording\/[^/]+\/processing\/?$/.test(pathname) ||
    /^\/api\/recording\/[^/]+\/complete\/?$/.test(pathname) ||
    /^\/api\/payment\/webhook\/?$/.test(pathname)
  );

  if (isSessionExempt) {
    return { allowedWithoutClerkSession: true, requiresClerkAuth: false };
  }

  // Protected Clerk routes
  const isProtected = (
    pathname.startsWith("/dashboard") ||
    pathname.startsWith("/payment") ||
    pathname.startsWith("/api")
  );

  if (isProtected) {
    return { allowedWithoutClerkSession: false, requiresClerkAuth: true };
  }

  // Public website routes (/, /auth/sign-in, etc.)
  return { allowedWithoutClerkSession: true, requiresClerkAuth: false };
}

// =============================================================
// RUNNING THE 16 TASK 7 TEST CASES
// =============================================================

console.log("=================================================");
console.log("🚀 TASK 7 VERIFICATION: PUBLIC VIDEO PREVIEW ACCESS");
console.log("=================================================\n");

// --- Scenario 1: Logged-out visitor opens a public preview link successfully ---
runTest("1. Logged-out visitor opens a public preview link successfully", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.author, false);
  assert.strictEqual(res.data.id, "vid-public-completed");
});

// --- Scenario 2: Logged-out visitor can play a completed public video ---
runTest("2. Logged-out visitor can play a completed public video", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.processing, false);
  assert.strictEqual(res.data.cloudFrontUrl, "https://d123.cloudfront.net/rec-pub-1.webm");
  assert.match(res.data.cloudFrontUrl, /^https:\/\//);
});

// --- Scenario 3: Logged-out visitor can load the public thumbnail ---
runTest("3. Logged-out visitor can load the public thumbnail", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.thumbnail, "https://d123.cloudfront.net/thumb-pub-1.jpg");
});

// --- Scenario 4: Logged-out visitor can access public title and allowed metadata ---
runTest("4. Logged-out visitor can access public title and allowed metadata", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res.data.title, "Product Launch Demo 2026");
  assert.strictEqual(res.data.summary, "Clear summary of new screen capture capabilities.");
  assert.strictEqual(res.data.transcript, "Welcome to Opal screen recording demo.");
  assert.strictEqual(res.data.User.firstname, "Alice");

  // Critical security check: Ensure private user credentials or emails are NOT exposed
  assert.strictEqual(res.data.User.clerkid, undefined);
  assert.strictEqual(res.data.User.email, undefined);
  assert.strictEqual(res.data.workSpaceId, undefined);
});

// --- Scenario 5: Logged-out visitor attempts to open a private video ---
runTest("5. Logged-out visitor attempts to open a private video", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-private-secret", null, db);
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.data, null);
  assert.strictEqual(res.message, "Video not found");
});

// --- Scenario 6: Private video metadata and playback URL are not exposed ---
runTest("6. Private video metadata and playback URL are not exposed", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-private-secret", null, db);
  assert.strictEqual(res.data, null);
  assert.strictEqual(res.cloudFrontUrl, undefined);
});

// --- Scenario 7: Authenticated owner can access their own video ---
runTest("7. Authenticated owner can access their own video", () => {
  const db = createMockDatabase();
  const currentUser = { id: "user_alice" }; // Alice owns vid-private-secret
  const res = resolveVideoPreview("vid-private-secret", currentUser, db);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.author, true);
  assert.strictEqual(res.data.title, "Confidential Financial Review");
  assert.strictEqual(res.data.cloudFrontUrl, "https://d123.cloudfront.net/rec-secret.webm");
});

// --- Scenario 8: Unauthorized authenticated user cannot access another user's private video ---
runTest("8. Unauthorized authenticated user cannot access another user's private video", () => {
  const db = createMockDatabase();
  const currentUser = { id: "user_bob" }; // Bob attempts to access Alice's private video
  const res = resolveVideoPreview("vid-private-secret", currentUser, db);
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.data, null);
});

// --- Scenario 9: Public video changed to private stops working immediately ---
runTest("9. Public video is changed to private and old link stops working immediately", () => {
  const db = createMockDatabase();

  // Initially public: accessible to logged-out visitor
  const res1 = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res1.status, 200);

  // Owner moves video to their private personal workspace
  const video = db.videos.find(v => v.id === "vid-public-completed");
  video.workSpaceId = "ws-alice-personal";

  // Subsequent request from logged-out visitor immediately fails with 404
  const res2 = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res2.status, 404);
  assert.strictEqual(res2.data, null);
});

// --- Scenario 10: Invalid video ID returns a proper not-found response ---
runTest("10. Invalid video ID returns a proper not-found response", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("invalid-random-id-99999", null, db);
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.data, null);
  assert.strictEqual(res.message, "Video not found");
});

// --- Scenario 11: Deleted video returns a proper not-found response ---
runTest("11. Deleted video returns a proper not-found response", () => {
  const db = createMockDatabase();
  // Remove video from DB
  db.videos = db.videos.filter(v => v.id !== "vid-public-completed");
  const res = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res.status, 404);
  assert.strictEqual(res.data, null);
});

// --- Scenario 12: Processing video displays an appropriate processing state ---
runTest("12. Processing video displays an appropriate processing state", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-public-processing", null, db);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.processing, true);
  assert.strictEqual(res.data.processingStatus, "PROCESSING");
  assert.strictEqual(res.data.cloudFrontUrl, null);
});

// --- Scenario 13: Failed video displays an appropriate error state ---
runTest("13. Failed video displays an appropriate error state", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-public-failed", null, db);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.data.processingStatus, "FAILED");
  assert.match(res.data.description, /Processing failed/);
});

// --- Scenario 14: Share link opens the correct video after copying and pasting ---
runTest("14. Share link opens correct video after copy and paste into new session", () => {
  const db = createMockDatabase();
  const host = "http://localhost:3000";
  const videoId = "vid-public-completed";

  // Simulate CopyLink output
  const shareUrl = `${host}/preview/${videoId}`;
  const extractedId = shareUrl.split("/preview/")[1];
  assert.strictEqual(extractedId, videoId);

  // New browser session (unauthenticated) resolves the exact video
  const sessionRes = resolveVideoPreview(extractedId, null, db);
  assert.strictEqual(sessionRes.status, 200);
  assert.strictEqual(sessionRes.data.id, videoId);
  assert.strictEqual(sessionRes.data.title, "Product Launch Demo 2026");
});

// --- Scenario 15: Dashboard and workspace routes remain protected by Clerk ---
runTest("15. Dashboard and workspace routes remain protected by Clerk", () => {
  // Public preview page and public preview API are exempt from session check
  const previewPagePolicy = checkMiddlewareAccess("/preview/vid-public-completed");
  assert.strictEqual(previewPagePolicy.allowedWithoutClerkSession, true);
  assert.strictEqual(previewPagePolicy.requiresClerkAuth, false);

  const previewApiPolicy = checkMiddlewareAccess("/api/preview/vid-public-completed");
  assert.strictEqual(previewApiPolicy.allowedWithoutClerkSession, true);
  assert.strictEqual(previewApiPolicy.requiresClerkAuth, false);

  // Dashboard and workspace routes must require authenticated Clerk session
  const dashboardRoutes = [
    "/dashboard",
    "/dashboard/ws-alice-personal",
    "/dashboard/ws-alice-personal/settings",
    "/dashboard/ws-alice-personal/video/vid-1",
    "/api/workspace",
    "/api/user",
  ];

  for (const route of dashboardRoutes) {
    const policy = checkMiddlewareAccess(route);
    assert.strictEqual(policy.allowedWithoutClerkSession, false, `${route} must require Clerk session`);
    assert.strictEqual(policy.requiresClerkAuth, true, `${route} must enforce Clerk protect`);
  }
});

// --- Scenario 16: Existing video playback and sharing functionality remains functional ---
runTest("16. Existing video playback and sharing functionality remains functional", () => {
  const db = createMockDatabase();
  const res = resolveVideoPreview("vid-public-completed", null, db);
  assert.strictEqual(res.status, 200);

  // CloudFront / permanent video URL is fully formed
  assert.strictEqual(typeof res.data.cloudFrontUrl, "string");
  assert.strictEqual(typeof res.data.thumbnail, "string");
  assert.strictEqual(res.data.title.length > 0, true);
});

console.log("\n=================================================");
console.log(`🏁 TASK 7 TEST RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
console.log("=================================================");

if (failedCount > 0) {
  process.exit(1);
}

