/**
 * Standard API Response Formatter
 */

class ApiResponse {
  static success(res, data = null, message = "Success", statusCode = 200) {
    return res.status(statusCode).json({
      status: statusCode,
      success: true,
      message,
      data,
      timestamp: new Date().toISOString(),
    });
  }

  static created(res, data = null, message = "Resource created successfully") {
    return this.success(res, data, message, 201);
  }

  static error(res, message = "An error occurred", statusCode = 500, errors = null) {
    return res.status(statusCode).json({
      status: statusCode,
      success: false,
      message,
      errors,
      timestamp: new Date().toISOString(),
    });
  }

  static badRequest(res, message = "Bad request", errors = null) {
    return this.error(res, message, 400, errors);
  }

  static notFound(res, message = "Resource not found") {
    return this.error(res, message, 404);
  }
}

module.exports = ApiResponse;

