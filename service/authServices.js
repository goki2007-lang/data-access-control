const User = require("../model/userSchema");

const createHttpError = (statusCode, message) => {
  const err = new Error(message);
  err.statusCode = statusCode;
  return err;
};

const registerUser = async ({ name, email, password, age }) => {
  const user = new User({
    name,
    email,
    password,
    age,
    role: "USER",
  });

  await user.save();
  return user.toJSON();
};

const loginUser = async ({ email, password }) => {
  if (!email || !password) {
    throw createHttpError(400, "Email and password are required");
  }

  const normalizedEmail = String(email).trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).select("+password");

  if (!user) {
    throw createHttpError(404, "User not found with this email");
  }

  const isMatch = await user.comparePassword(String(password));
  if (!isMatch) {
    throw createHttpError(401, "Incorrect password");
  }

  return user.toJSON();
};

module.exports = {
  registerUser,
  loginUser,
};
