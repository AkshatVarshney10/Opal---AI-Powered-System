const ApiResponse = require("../utils/api-response");
const log = require("../utils/logger");

exports.notFoundHandler = (req, res) => {
  return ApiResponse.notFound(res, `API route not found: ${req.method} ${req.originalUrl}`);
};

exports.errorHandler = (err, req, res, next) => {
  log.error(`Unhandled request error on [${req.method} ${req.originalUrl}]:`, err.stack || err.message);
  return ApiResponse.error(res, err.message || "Internal server error", err.status || 500);
};

