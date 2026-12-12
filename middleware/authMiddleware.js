const jwt = require("jsonwebtoken");
const User = require("../model/userSchema");

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const protect = async (req, res, next) => {
  try {
    const token = req.cookies && req.cookies.token;

    if (!token) {
      return next(createHttpError(401, "Not authorized, please login"));
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    const user = await User.findById(decoded.id);
    if (!user) {
      return next(createHttpError(401, "User no longer exists"));
    }

    req.user = user;
    return next();
  } catch (error) {
    if (error.name === "TokenExpiredError") {
      return next(createHttpError(401, "Token expired, please login again"));
    }
    if (error.name === "JsonWebTokenError") {
      return next(createHttpError(401, "Invalid token"));
    }
    return next(error);
  }
};

const authorizeRoles = (...roles) => {
  return (req, res, next) => {
    if (!req.user || !roles.includes(req.user.role)) {
      const requiredLabel = roles.length === 1 ? roles[0] : roles.join(" or ");
      return next(
        createHttpError(403, `Access denied: ${requiredLabel} role required`)
      );
    }
    return next();
  };
};

const ownProfileOrAdmin = (req, res, next) => {
  if (!req.user) {
    return next(createHttpError(401, "Not authorized, please login"));
  }

  const isAdmin = req.user.role === "ADMIN";
  const isOwnProfile = req.user._id.toString() === String(req.params.id);

  if (!isAdmin && !isOwnProfile) {
    return next(
      createHttpError(403, "Access denied: you can only access your own profile")
    );
  }

  return next();
};

module.exports = {
  protect,
  authorizeRoles,
  ownProfileOrAdmin,
};
