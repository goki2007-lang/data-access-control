// scripts/createAdmin.js
// Run once from the exercise folder: node scripts/createAdmin.js

require("dotenv").config();
const mongoose = require("mongoose");
const User = require("../model/userSchema");

const REQUIRED_VARS = [
  "MONGO_URI",
  "ADMIN_NAME",
  "ADMIN_EMAIL",
  "ADMIN_PASSWORD",
  "ADMIN_AGE",
];

const createAdmin = async () => {
  // 1. Make sure every required variable is present in .env
  const missing = REQUIRED_VARS.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    console.error("Missing environment variables: " + missing.join(", "));
    process.exit(1);
  }

  try {
    // 2. Connect to MongoDB
    await mongoose.connect(process.env.MONGO_URI);
    console.log("Connected to MongoDB");

    // 3. Allow only one admin
    const existingAdmin = await User.findOne({ role: "ADMIN" });
    if (existingAdmin) {
      console.log("An ADMIN already exists: " + existingAdmin.email);
      console.log("No new admin was created.");
      await mongoose.disconnect();
      process.exit(0);
    }

    // 4. Create the admin. save() runs the schema validation and the
    //    pre("save") hook that hashes the password.
    const admin = new User({
      name: process.env.ADMIN_NAME,
      email: process.env.ADMIN_EMAIL,
      password: process.env.ADMIN_PASSWORD,
      age: Number(process.env.ADMIN_AGE),
      role: "ADMIN",
    });
    await admin.save();
    console.log("Admin created successfully: " + admin.email);

    await mongoose.disconnect();
    process.exit(0);
  } catch (error) {
    // 5. Friendly error messages
    if (error.code === 11000) {
      console.error("This email already exists. Use another ADMIN_EMAIL,");
      console.error("or change that user's role to ADMIN in Compass.");
    } else if (error.name === "ValidationError") {
      console.error("Validation failed:");
      Object.values(error.errors).forEach((e) => console.error(" - " + e.message));
    } else {
      console.error("Failed to create admin: " + error.message);
    }
    await mongoose.disconnect();
    process.exit(1);
  }
};

createAdmin();
