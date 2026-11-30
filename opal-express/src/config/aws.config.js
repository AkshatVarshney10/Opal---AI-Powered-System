const { S3Client } = require("@aws-sdk/client-s3");
const env = require("./env.config");
const log = require("../utils/logger");

let s3Client = null;

if (env.AWS.isConfigured()) {
  try {
    s3Client = new S3Client({
      region: env.AWS.REGION,
      credentials: {
        accessKeyId: env.AWS.ACCESS_KEY_ID,
        secretAccessKey: env.AWS.SECRET_ACCESS_KEY,
      },
    });
    log.info(`AWS S3 Client initialized for region: ${env.AWS.REGION}`);
  } catch (err) {
    log.error("Failed to initialize AWS S3 Client:", err.message);
  }
} else {
  log.warn("AWS S3 credentials not fully configured. Cloud storage will use fallback mode.");
}

module.exports = {
  getS3Client: () => s3Client,
  bucketName: env.AWS.BUCKET_NAME,
  cloudFrontDomain: env.AWS.CLOUDFRONT_DOMAIN,
};

