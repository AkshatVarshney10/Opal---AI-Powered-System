const fs = require("fs");
const path = require("path");
const log = require("./logger");

const UPLOAD_DIR = path.resolve(__dirname, "../../temp_upload");
const PROCESSING_DIR = path.resolve(UPLOAD_DIR, "processing");

/**
 * Ensures the temporary upload directory exists
 */
const ensureUploadDir = () => {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    log.info(`Created upload directory at: ${UPLOAD_DIR}`);
  }
  return UPLOAD_DIR;
};

/**
 * Ensures the dedicated processing directory exists for extracted media
 */
const ensureProcessingDir = () => {
  ensureUploadDir();
  if (!fs.existsSync(PROCESSING_DIR)) {
    fs.mkdirSync(PROCESSING_DIR, { recursive: true });
    log.info(`Created processing directory at: ${PROCESSING_DIR}`);
  }
  return PROCESSING_DIR;
};

/**
 * Returns full path for a filename in temp_upload/processing
 */
const getProcessingFilePath = (filename) => {
  ensureProcessingDir();
  return path.join(PROCESSING_DIR, filename);
};

/**
 * Returns full path for a filename in temp_upload
 */
const getTempFilePath = (filename) => {
  ensureUploadDir();
  return path.join(UPLOAD_DIR, filename);
};

/**
 * Checks if a file exists in the temp directory
 */
const tempFileExists = (filename) => {
  const filePath = getTempFilePath(filename);
  return fs.existsSync(filePath);
};

/**
 * Safely removes a file from disk
 */
const cleanupFile = async (filePath) => {
  return new Promise((resolve) => {
    if (!fs.existsSync(filePath)) {
      return resolve(true);
    }
    fs.unlink(filePath, (err) => {
      if (err) {
        log.error(`Failed to delete temporary file: ${filePath}`, err.message);
        resolve(false);
      } else {
        log.info(`Deleted temporary file: ${path.basename(filePath)}`);
        resolve(true);
      }
    });
  });
};

/**
 * Appends a buffer or chunk to a target file using an append stream
 */
const appendChunkToFile = (filename, chunkBuffer) => {
  return new Promise((resolve, reject) => {
    const filePath = getTempFilePath(filename);
    const writeStream = fs.createWriteStream(filePath, { flags: "a" });

    writeStream.write(chunkBuffer, (err) => {
      if (err) {
        writeStream.end();
        return reject(err);
      }
      writeStream.end(() => resolve(filePath));
    });

    writeStream.on("error", (err) => reject(err));
  });
};

module.exports = {
  UPLOAD_DIR,
  PROCESSING_DIR,
  ensureUploadDir,
  ensureProcessingDir,
  getTempFilePath,
  getProcessingFilePath,
  tempFileExists,
  cleanupFile,
  appendChunkToFile,
};

