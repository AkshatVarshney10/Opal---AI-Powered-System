/**
 * Standardized Logger for Opal Express
 */

const log = {
  info: (...args) => console.log(new Date().toISOString(), "🟢 [INFO]", ...args),
  warn: (...args) => console.warn(new Date().toISOString(), "🟡 [WARN]", ...args),
  error: (...args) => console.error(new Date().toISOString(), "🔴 [ERROR]", ...args),
  debug: (...args) => {
    if (process.env.DEBUG === "true" || process.env.NODE_ENV === "development") {
      console.log(new Date().toISOString(), "🔍 [DEBUG]", ...args);
    }
  },
  socket: (...args) => console.log(new Date().toISOString(), "⚡ [SOCKET]", ...args),
};

module.exports = log;

