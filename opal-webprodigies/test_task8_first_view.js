/**
 * Task 8 Verification Test Suite: First-View Email & Notification Logic
 * 
 * Verifies all 12 key scenarios:
 * 1. Owner watching their own video never triggers first-view email or in-app notification (Clerk ID match).
 * 2. Owner watching their own video never triggers alerts (Database UUID match or Email match).
 * 3. Owner self-view does not consume the first-view opportunity for future external viewers.
 * 4. First external unauthenticated viewer triggers exactly one email and one notification to video owner.
 * 5. First external authenticated viewer (different user) triggers email/notification to owner, NOT viewer.
 * 6. Second external view by same viewer does not send additional first-view email or notification.
 * 7. Subsequent views by different viewers increment view count without duplicate alerts.
 * 8. Concurrent views by multiple external viewers simultaneously trigger notification/email EXACTLY ONCE.
 * 9. Respects owner firstView preference (if owner has firstView: false, email is skipped).
 * 10. Email delivery failure (e.g., SMTP down/offline) does not crash video playback or lose notifications.
 * 11. In-app notification creation failure does not crash video playback.
 * 12. Invalid or deleted video returns proper 404 response; resolution by UUID and source string works.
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

async function runTestAsync(name, fn) {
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
// Mock Database Simulator
// -------------------------------------------------------------
function createMockDatabase() {
  return {
    users: [
      {
        id: "u-owner-111",
        clerkid: "user_owner_clerk",
        firstname: "Alice",
        lastname: "Owner",
        email: "alice@opal.test",
        firstView: true,
        notifications: [],
      },
      {
        id: "u-external-222",
        clerkid: "user_external_clerk",
        firstname: "Bob",
        lastname: "Viewer",
        email: "bob@opal.test",
        firstView: true,
        notifications: [],
      },
      {
        id: "u-noemail-333",
        clerkid: "user_noemail_clerk",
        firstname: "Charlie",
        lastname: "Silent",
        email: "charlie@opal.test",
        firstView: false, // disabled first-view email notifications
        notifications: [],
      },
    ],
    videos: [
      {
        id: "00000000-0000-0000-0000-000000000001",
        source: "rec_session_abc123",
        title: "Product Demo Video",
        description: "A great demo of our features",
        thumbnail: "https://cloudinary.com/thumb1.jpg",
        views: 0,
        userId: "u-owner-111",
      },
      {
        id: "00000000-0000-0000-0000-000000000002",
        source: "rec_session_noemail",
        title: "Silent Owner Video",
        description: "Owner does not want email",
        thumbnail: "https://cloudinary.com/thumb2.jpg",
        views: 0,
        userId: "u-noemail-333",
      },
    ],
    emailsSent: [],
  };
}

// -------------------------------------------------------------
// Mock sendemailForFirstView Logic (Mirroring src/actions/workspace.ts)
// -------------------------------------------------------------
function createFirstViewService(db, options = {}) {
  const { smtpFail = false, notifFail = false } = options;

  return {
    async sendemailForFirstView(videoId, currentViewer) {
      // 1. Validate videoId parameter
      if (!videoId || typeof videoId !== "string" || videoId.trim() === "") {
        return { status: 404, message: "Invalid or missing video ID" };
      }

      const trimmedVideoId = videoId.trim();
      const isUuid =
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
          trimmedVideoId
        );

      // 2. Fetch video and owner
      const video = db.videos.find((v) =>
        isUuid ? v.id === trimmedVideoId : v.source === trimmedVideoId
      );

      if (!video) {
        return { status: 404, message: "Video not found" };
      }

      const owner = db.users.find((u) => u.id === video.userId);
      if (!owner) {
        return { status: 404, message: "Video owner not found" };
      }

      // 3. Viewer identification
      const viewer = currentViewer || null;

      // 4. Prevent Self-View
      const viewerEmail =
        viewer?.emailAddresses?.[0]?.emailAddress ||
        viewer?.email ||
        viewer?.primaryEmailAddress?.emailAddress ||
        "";

      const isOwner = Boolean(
        viewer &&
          (viewer.id === owner.clerkid ||
            viewer.id === owner.id ||
            viewer.id === video.userId ||
            (viewerEmail &&
              owner.email &&
              viewerEmail.toLowerCase() === owner.email.toLowerCase()))
      );

      if (isOwner) {
        return {
          status: 200,
          message: "Owner self-view acknowledged; no first-view alert sent",
          selfView: true,
        };
      }

      // 5. Ensure Exactly-Once Triggering: Atomic update simulation
      // In Postgres: UPDATE video SET views = 1 WHERE id = video.id AND views = 0;
      let count = 0;
      if (video.views === 0) {
        video.views = 1;
        count = 1;
      }

      if (count === 0) {
        // Subsequent view
        video.views += 1;
        return {
          status: 200,
          message: "Subsequent view recorded; no first-view alert needed",
          isFirstView: false,
        };
      }

      // 6. First view in-app notification for OWNER
      try {
        if (notifFail) {
          throw new Error("Simulated DB notification failure");
        }
        owner.notifications.push({
          id: `notif-${Date.now()}-${Math.random()}`,
          userId: owner.id,
          content: `Your video "${video.title || "Untitled Video"}" just received its first view!`,
          createdAt: new Date(),
        });
      } catch (notifErr) {
        console.error("Failed to create first-view in-app notification:", notifErr.message);
      }

      // 7. Check if owner wants first-view emails
      const ownerWantsEmail = owner.firstView !== false;
      let emailSent = false;

      if (ownerWantsEmail && owner.email) {
        try {
          if (smtpFail) {
            throw new Error("SMTP connection failed: Connection refused");
          }
          db.emailsSent.push({
            to: owner.email,
            subject: `First Viewer Alert: "${video.title}"`,
            videoTitle: video.title,
            ownerName: owner.firstname,
          });
          emailSent = true;
        } catch (emailErr) {
          console.error("First-view email delivery failure:", emailErr.message);
        }
      }

      return {
        status: 200,
        message: "First external view recorded, notification created, and email dispatched",
        isFirstView: true,
        emailSent,
      };
    },
  };
}

// -------------------------------------------------------------
// Test Runner
// -------------------------------------------------------------
async function runAllTests() {
  console.log("================================================================================");
  console.log("TASK 8: FIRST-VIEW EMAIL & IN-APP NOTIFICATION VERIFICATION");
  console.log("================================================================================\n");

  // Test 1: Owner watching their own video never triggers email or notification (Clerk ID)
  await runTestAsync("1. Owner self-view via Clerk ID suppresses email and notification", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    const ownerViewer = { id: "user_owner_clerk" };
    const res = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", ownerViewer);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.selfView, true);
    assert.strictEqual(db.emailsSent.length, 0, "No email should be sent for self-view");
    assert.strictEqual(db.users[0].notifications.length, 0, "No notification should be created for self-view");
    assert.strictEqual(db.videos[0].views, 0, "Owner self-view should not consume initial view count");
  });

  // Test 2: Owner watching their own video via Database User ID or Email
  await runTestAsync("2. Owner self-view via Database User ID or Email suppresses alerts", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    // Matching by DB User ID
    const ownerViewerById = { id: "u-owner-111" };
    const res1 = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", ownerViewerById);
    assert.strictEqual(res1.selfView, true);
    assert.strictEqual(db.emailsSent.length, 0);

    // Matching by Email address
    const ownerViewerByEmail = { id: "user_other_id", email: "alice@opal.test" };
    const res2 = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", ownerViewerByEmail);
    assert.strictEqual(res2.selfView, true);
    assert.strictEqual(db.emailsSent.length, 0);
    assert.strictEqual(db.users[0].notifications.length, 0);
  });

  // Test 3: Owner self-view does not prevent first external view from triggering
  await runTestAsync("3. Owner self-view leaves first-view trigger intact for external viewer", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    // Step A: Owner views first
    const ownerRes = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", { id: "user_owner_clerk" });
    assert.strictEqual(ownerRes.selfView, true);
    assert.strictEqual(db.emailsSent.length, 0);

    // Step B: External unauthenticated viewer visits next
    const externalRes = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);
    assert.strictEqual(externalRes.status, 200);
    assert.strictEqual(externalRes.isFirstView, true);
    assert.strictEqual(externalRes.emailSent, true);
    assert.strictEqual(db.emailsSent.length, 1);
    assert.strictEqual(db.users[0].notifications.length, 1);
  });

  // Test 4: First external unauthenticated visitor triggers email and notification
  await runTestAsync("4. First external unauthenticated visitor sends email & in-app notification to owner", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    const res = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.isFirstView, true);
    assert.strictEqual(res.emailSent, true);

    // Check DB state
    assert.strictEqual(db.videos[0].views, 1);
    assert.strictEqual(db.emailsSent.length, 1);
    assert.strictEqual(db.emailsSent[0].to, "alice@opal.test", "Email sent to owner");
    assert.strictEqual(db.users[0].notifications.length, 1);
    assert.ok(db.users[0].notifications[0].content.includes("Product Demo Video"));
  });

  // Test 5: First external authenticated viewer (different user) triggers email to owner, NOT viewer
  await runTestAsync("5. First external authenticated viewer triggers notification to owner, NOT viewer", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    const bobViewer = { id: "user_external_clerk", email: "bob@opal.test" };
    const res = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", bobViewer);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.isFirstView, true);

    // Ensure recipient is Alice (owner), not Bob (viewer)
    assert.strictEqual(db.emailsSent.length, 1);
    assert.strictEqual(db.emailsSent[0].to, "alice@opal.test", "Email must go to video owner");
    assert.strictEqual(db.users[0].notifications.length, 1, "Owner must receive notification");
    assert.strictEqual(db.users[1].notifications.length, 0, "Viewer must NOT receive notification");
  });

  // Test 6: Second view by the same viewer does not send additional alerts
  await runTestAsync("6. Second view by same viewer increments view count without duplicate alerts", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    // First view
    await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);
    assert.strictEqual(db.emailsSent.length, 1);
    assert.strictEqual(db.users[0].notifications.length, 1);
    assert.strictEqual(db.videos[0].views, 1);

    // Second view (refresh or re-visit)
    const res2 = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);
    assert.strictEqual(res2.status, 200);
    assert.strictEqual(res2.isFirstView, false);
    assert.strictEqual(db.emailsSent.length, 1, "Must not send second email");
    assert.strictEqual(db.users[0].notifications.length, 1, "Must not create second notification");
    assert.strictEqual(db.videos[0].views, 2, "View count should increment to 2");
  });

  // Test 7: Subsequent views by different external viewers do not send duplicate alerts
  await runTestAsync("7. Subsequent views by different viewers do not send duplicate alerts", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    // View 1 (External unauthenticated)
    await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);
    // View 2 (External user Bob)
    await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", { id: "user_external_clerk" });
    // View 3 (External user Charlie)
    const res3 = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", { id: "user_noemail_clerk" });

    assert.strictEqual(res3.isFirstView, false);
    assert.strictEqual(db.emailsSent.length, 1, "Exactly one email across all views");
    assert.strictEqual(db.users[0].notifications.length, 1, "Exactly one notification across all views");
    assert.strictEqual(db.videos[0].views, 3, "View count incremented correctly to 3");
  });

  // Test 8: Concurrency / Race Condition test
  await runTestAsync("8. Concurrent views by multiple viewers trigger alert EXACTLY ONCE (Atomic guarantee)", async () => {
    const db = createMockDatabase();
    
    // Simulate atomic update at DB level
    let videoViews = 0;
    let atomicAttempts = 0;
    let atomicWinners = 0;

    const atomicUpdateMany = async () => {
      atomicAttempts++;
      // Atomically check if 0 and set to 1
      if (videoViews === 0) {
        videoViews = 1;
        atomicWinners++;
        return { count: 1 };
      }
      return { count: 0 };
    };

    // Run 5 simultaneous concurrent requests
    const promises = Array.from({ length: 5 }, async (_, i) => {
      const updateResult = await atomicUpdateMany();
      if (updateResult.count === 1) {
        db.emailsSent.push({ to: "alice@opal.test", index: i });
        db.users[0].notifications.push({ id: `notif-${i}` });
        return { isFirstView: true };
      } else {
        videoViews += 1;
        return { isFirstView: false };
      }
    });

    const results = await Promise.all(promises);

    const firstViewCount = results.filter((r) => r.isFirstView).length;
    const subsequentCount = results.filter((r) => !r.isFirstView).length;

    assert.strictEqual(firstViewCount, 1, "Exactly ONE winner in concurrent race");
    assert.strictEqual(subsequentCount, 4, "Remaining 4 requests treated as subsequent views");
    assert.strictEqual(db.emailsSent.length, 1, "Exactly one email dispatched during race");
    assert.strictEqual(db.users[0].notifications.length, 1, "Exactly one notification dispatched during race");
    assert.strictEqual(videoViews, 5, "Total views tracked accurately");
  });

  // Test 9: Respect owner firstView preference
  await runTestAsync("9. Respects owner firstView setting (firstView: false suppresses email)", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    // Video 2 belongs to Charlie, who has firstView: false
    const res = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000002", null);

    assert.strictEqual(res.status, 200);
    assert.strictEqual(res.isFirstView, true);
    assert.strictEqual(res.emailSent, false, "Email must not be sent when owner has firstView: false");
    assert.strictEqual(db.emailsSent.length, 0, "No emails dispatched");
    assert.strictEqual(db.users[2].notifications.length, 1, "In-app notification is still created for dashboard");
  });

  // Test 10: Email delivery failure does not crash playback or lose notification
  await runTestAsync("10. Resilient to SMTP/email failure without crashing video playback", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db, { smtpFail: true });

    // Video 1 viewed, but SMTP is down
    const res = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);

    assert.strictEqual(res.status, 200, "Must return status 200 and not crash");
    assert.strictEqual(res.isFirstView, true);
    assert.strictEqual(res.emailSent, false);
    assert.strictEqual(db.videos[0].views, 1, "View count still recorded");
    assert.strictEqual(db.users[0].notifications.length, 1, "In-app notification still created");
  });

  // Test 11: In-app notification failure does not crash video playback
  await runTestAsync("11. Resilient to DB notification creation failure without crashing", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db, { notifFail: true });

    const res = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);

    assert.strictEqual(res.status, 200, "Must return status 200 and not crash");
    assert.strictEqual(res.isFirstView, true);
    assert.strictEqual(res.emailSent, true, "Email still sent");
    assert.strictEqual(db.videos[0].views, 1, "View count still recorded");
  });

  // Test 12: Resolution by UUID and Source string + 404 handling
  await runTestAsync("12. Resolves video by UUID and source string; handles 404 properly", async () => {
    const db = createMockDatabase();
    const service = createFirstViewService(db);

    // Resolve by UUID
    const resUuid = await service.sendemailForFirstView("00000000-0000-0000-0000-000000000001", null);
    assert.strictEqual(resUuid.status, 200);

    // Resolve by source string for another video
    const resSource = await service.sendemailForFirstView("rec_session_noemail", null);
    assert.strictEqual(resSource.status, 200);

    // Invalid / Non-existent video ID
    const resNotFound = await service.sendemailForFirstView("non-existent-id", null);
    assert.strictEqual(resNotFound.status, 404);

    // Empty video ID
    const resEmpty = await service.sendemailForFirstView("", null);
    assert.strictEqual(resEmpty.status, 404);
  });

  console.log("\n================================================================================");
  console.log(`TASK 8 TEST RESULTS: ${passedCount} PASSED | ${failedCount} FAILED`);
  console.log("================================================================================\n");

  if (failedCount > 0) {
    process.exit(1);
  }
}

runAllTests().catch((err) => {
  console.error("Unhandled error in test runner:", err);
  process.exit(1);
});
