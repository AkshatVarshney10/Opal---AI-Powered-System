const assert = require("assert");
const axios = require("axios");
const env = require("./src/config/env.config");
const NextApiService = require("./src/services/next-api.service");

async function testExpressToNextJsAuth() {
  console.log("=================================================");
  console.log("🚀 TESTING EXPRESS -> NEXT.JS S2S AUTHENTICATION");
  console.log("=================================================\n");

  const originalPost = axios.post;
  const EXPECTED_NEXTJS_SECRET = env.OPAL_INTERNAL_API_SECRET;
  let interceptedCalls = [];

  try {
    // Intercept axios.post to verify headers, URLs, and payloads in-memory
    axios.post = async (url, data, config) => {
      interceptedCalls.push({ url, data, config });

      const secretHeader = config?.headers?.["x-opal-internal-key"];
      if (!secretHeader || secretHeader !== EXPECTED_NEXTJS_SECRET) {
        const error = new Error("Request failed with status code 401");
        error.response = {
          status: 401,
          statusText: "Unauthorized",
          data: { status: 401, message: "Unauthorized: Invalid internal secret" },
        };
        throw error;
      }

      if (url.includes("/processing")) {
        return { data: { status: 200, plan: "PRO", message: "Processing started" } };
      }
      if (url.includes("/complete")) {
        return { data: { status: 200, message: "Video completed successfully" } };
      }

      return { data: { status: 200 } };
    };

    // 1. Test header generation
    console.log("Testing NextApiService.getInternalHeaders()...");
    const headers = NextApiService.getInternalHeaders();
    assert.strictEqual(headers["Content-Type"], "application/json");
    assert.strictEqual(headers["x-opal-internal-key"], env.OPAL_INTERNAL_API_SECRET);
    assert.strictEqual(headers["x-opal-internal-key"].length, 64);
    console.log("✅ getInternalHeaders verified successfully.");

    // 2. Test notifyProcessingStarted passes secret header
    console.log("Testing notifyProcessingStarted transmits authentication header...");
    interceptedCalls = [];
    const startResult = await NextApiService.notifyProcessingStarted("user_123", "recording_123.webm");
    assert.strictEqual(startResult.status, 200);
    assert.strictEqual(startResult.plan, "PRO");
    assert.strictEqual(interceptedCalls.length, 1);
    assert.strictEqual(interceptedCalls[0].config.headers["x-opal-internal-key"], env.OPAL_INTERNAL_API_SECRET);
    assert.strictEqual(interceptedCalls[0].data.filename, "recording_123.webm");
    assert.match(interceptedCalls[0].url, /\/recording\/user_123\/processing$/);
    console.log("✅ notifyProcessingStarted transmitted header and succeeded.");

    // 3. Test notifyProcessingComplete passes secret header
    console.log("Testing notifyProcessingComplete transmits authentication header...");
    interceptedCalls = [];
    const completePayload = {
      filename: "recording_123.webm",
      cloudFrontUrl: "https://d123.cloudfront.net/recording_123.webm",
      thumbnail: "https://d123.cloudfront.net/recording_123.jpg",
      transcript: "Test transcript.",
      title: "Test Title",
      summary: "Test Summary",
    };
    const completeResult = await NextApiService.notifyProcessingComplete("user_123", completePayload);
    assert.strictEqual(completeResult.status, 200);
    assert.strictEqual(interceptedCalls.length, 1);
    assert.strictEqual(interceptedCalls[0].config.headers["x-opal-internal-key"], env.OPAL_INTERNAL_API_SECRET);
    assert.strictEqual(interceptedCalls[0].data.title, "Test Title");
    assert.match(interceptedCalls[0].url, /\/recording\/user_123\/complete$/);
    console.log("✅ notifyProcessingComplete transmitted header and succeeded.");

    // 4. Test error handling when Next.js responds with 401 (e.g. wrong secret)
    console.log("Testing handling of 401 Unauthorized response from Next.js...");
    const originalSecret = env.OPAL_INTERNAL_API_SECRET;
    try {
      env.OPAL_INTERNAL_API_SECRET = "wrong_secret_12345";
      const startFailResult = await NextApiService.notifyProcessingStarted("user_123", "recording_123.webm");
      // Fallback in notifyProcessingStarted returns safe plan object without crashing
      assert.strictEqual(startFailResult.plan, "FREE");

      const completeFailResult = await NextApiService.notifyProcessingComplete("user_123", completePayload);
      assert.strictEqual(completeFailResult.status, 401);
      console.log("✅ 401 Unauthorized response handled safely without leaking credentials.");
    } finally {
      env.OPAL_INTERNAL_API_SECRET = originalSecret;
    }

    console.log("\n=================================================");
    console.log("🏁 ALL 4 EXPRESS-TO-NEXT.JS S2S TESTS PASSED!");
    console.log("=================================================");
  } finally {
    axios.post = originalPost;
  }
}

testExpressToNextJsAuth().catch(err => {
  console.error("❌ Test failed:", err);
  process.exit(1);
});
