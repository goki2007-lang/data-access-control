const mongoose = require("mongoose");
const User = require("../model/userSchema");

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const ALLOWED_UPDATE_FIELDS = ["name", "email", "password", "age", "role"];

const getAllUsers = async () => {
  return User.find().sort({ createdAt: -1 });
};

const getUserById = async (id) => {
  if (!mongoose.isValidObjectId(id)) {
    throw createHttpError(400, "Invalid user id");
  }

  const user = await User.findById(id);
  if (!user) {
    throw createHttpError(404, "User not found");
  }

  return user;
};

const updateUserById = async (id, payload, actingUser) => {
  const body = payload && typeof payload === "object" ? payload : {};

  if (
    actingUser.role !== "ADMIN" &&
    Object.prototype.hasOwnProperty.call(body, "role")
  ) {
    throw createHttpError(403, "Only ADMIN can change a role");
  }

  if (!mongoose.isValidObjectId(id)) {
    throw createHttpError(400, "Invalid user id");
  }

  const sentKeys = Object.keys(body).filter((key) =>
    ALLOWED_UPDATE_FIELDS.includes(key)
  );

  if (Object.keys(body).length === 0 || sentKeys.length === 0) {
    throw createHttpError(400, "No fields provided to update");
  }

  const user = await User.findById(id);
  if (!user) {
    throw createHttpError(404, "User not found");
  }

  for (const key of sentKeys) {
    if (key === "role" && actingUser.role !== "ADMIN") {
      continue;
    }
    user[key] = body[key];
  }

  await user.save();
  return user.toJSON();
};

const deleteUserById = async (id) => {
  if (!mongoose.isValidObjectId(id)) {
    throw createHttpError(400, "Invalid user id");
  }

  const deleted = await User.findByIdAndDelete(id);
  if (!deleted) {
    throw createHttpError(404, "User not found");
  }

  return deleted;
};

module.exports = {
  getAllUsers,
  getUserById,
  updateUserById,
  deleteUserById,
};
