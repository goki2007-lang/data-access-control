const notFound = (req, res, next) => {
  const err = new Error("Route not found");
  err.statusCode = 404;
  next(err);
};

const errorMiddleware = (err, req, res, next) => {
  // Handle malformed JSON body from express.json()
  if (err instanceof SyntaxError && err.status === 400 && "body" in err) {
    return res.status(400).json({
      success: false,
      message: "Invalid JSON payload",
    });
  }

  // Mongoose validation error
  if (err.name === "ValidationError") {
    const errors = Object.values(err.errors).map((e) => e.message);
    return res.status(400).json({
      success: false,
      message: "Validation failed",
      errors,
    });
  }

  // MongoDB duplicate key error (unique email)
  if (err.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "Email already exists",
    });
  }

  // Invalid MongoDB ObjectId cast error
  if (err.name === "CastError") {
    return res.status(400).json({
      success: false,
      message: "Invalid user id",
    });
  }

  // JWT expired token error
  if (err.name === "TokenExpiredError") {
    return res.status(401).json({
      success: false,
      message: "Token expired, please login again",
    });
  }

  // JWT invalid / malformed token error
  if (err.name === "JsonWebTokenError") {
    return res.status(401).json({
      success: false,
      message: "Invalid token",
    });
  }

  const statusCode = err.statusCode || 500;
  const message =
    statusCode === 500 && !err.statusCode
      ? "Internal server error"
      : err.message || "Internal server error";

  return res.status(statusCode).json({
    success: false,
    message,
  });
};

module.exports = {
  notFound,
  errorMiddleware,
};
