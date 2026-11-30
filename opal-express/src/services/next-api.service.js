const axios = require("axios");
const env = require("../config/env.config");
const log = require("../utils/logger");

class NextApiService {
  /**
   * Returns authenticated HTTP headers for internal server-to-server calls
   */
  static getInternalHeaders() {
    const headers = {
      "Content-Type": "application/json",
    };

    if (env.OPAL_INTERNAL_API_SECRET && env.OPAL_INTERNAL_API_SECRET.trim() !== "") {
      headers["x-opal-internal-key"] = env.OPAL_INTERNAL_API_SECRET.trim();
    } else {
      log.warn("⚠️ OPAL_INTERNAL_API_SECRET is not configured in Express environment!");
    }

    return headers;
  }

  /**
   * Notifies Next.js that video processing has started and receives the canonical video ID
   */
  static async notifyProcessingStarted(userId, filename, extraData = {}) {
    try {
      const url = `${env.NEXT_API_HOST}recording/${userId}/processing`;
      log.info(`Notifying Next.js: Processing started at ${url} (File: ${filename})`);
      
      const payload = {
        filename,
        ...extraData,
      };

      const response = await axios.post(
        url,
        payload,
        { 
          headers: this.getInternalHeaders(), 
          timeout: 30000 
        }
      );

      return response.data;
    } catch (error) {
      // Do not log request headers or sensitive secrets
      const safeErrorMessage = error.response?.data?.message || error.response?.statusText || error.message;
      const statusCode = error.response?.status || 500;
      log.error(`Failed to notify Next.js processing start [HTTP ${statusCode}]:`, safeErrorMessage);
      
      // Return safe fallback in development to prevent halting pipeline
      return { status: statusCode, plan: "FREE", error: safeErrorMessage };
    }
  }

  /**
   * Notifies Next.js that processing is complete with CloudFront URL, thumbnail, & AI metadata
   */
  static async notifyProcessingComplete(userId, payload) {
    try {
      const url = `${env.NEXT_API_HOST}recording/${userId}/complete`;
      log.info(`Notifying Next.js: Processing complete at ${url} (VideoId: ${payload.videoId || "none"})`);

      const response = await axios.post(
        url,
        payload,
        { 
          headers: this.getInternalHeaders(), 
          timeout: 30000 
        }
      );

      return response.data;
    } catch (error) {
      // Do not log request headers or sensitive secrets
      const safeErrorMessage = error.response?.data?.message || error.response?.statusText || error.message;
      const statusCode = error.response?.status || 500;
      log.error(`Failed to notify Next.js processing complete [HTTP ${statusCode}]:`, safeErrorMessage);
      return { status: statusCode, error: safeErrorMessage };
    }
  }

  /**
   * Retrieves authenticated user's current effective subscription plan from Next.js backend
   */
  static async getUserPlan(userId) {
    if (!userId || userId === "anonymous") {
      return { status: 200, plan: "FREE", maxDurationSeconds: 300, maxResolution: "720p" };
    }

    try {
      const url = `${env.NEXT_API_HOST}recording/${userId}/plan`;
      const response = await axios.get(url, {
        headers: this.getInternalHeaders(),
        timeout: 5000,
      });

      if (response.data && response.data.status === 200) {
        return response.data;
      }
      return {
        status: response.data?.status || 200,
        plan: response.data?.plan || "FREE",
        maxDurationSeconds: response.data?.plan === "PRO" ? null : 300,
        maxResolution: response.data?.plan === "PRO" ? "1080p" : "720p",
      };
    } catch (error) {
      log.warn(
        `Failed to fetch user plan for ${userId} [HTTP ${error.response?.status || 500}]. Defaulting to FREE:`,
        error.message
      );
      return { status: error.response?.status || 500, plan: "FREE", maxDurationSeconds: 300, maxResolution: "720p" };
    }
  }
}

module.exports = NextApiService;
