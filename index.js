require("dotenv").config();

const path = require("path");
const express = require("express");
const cookieParser = require("cookie-parser");

const connectDB = require("./config/db");
const authRoute = require("./routes/authRoute");
const userRoute = require("./routes/userRoute");
const { notFound, errorMiddleware } = require("./middleware/errorMiddleware");

if (!process.env.JWT_SECRET) {
  console.error("FATAL: JWT_SECRET is missing in .env. Refusing to start.");
  process.exit(1);
}

const app = express();

// Core middleware
app.use(express.json());
app.use(cookieParser());

// Serve the interactive web frontend on the same origin (supports httpOnly + SameSite=Strict cookies)
app.use(express.static(path.join(__dirname, "public")));

// Public health check endpoint
app.get("/health", (req, res) => {
  res.status(200).json({
    status: "OK",
    message: "Server is running",
  });
});

// API routes
app.use("/api/auth", authRoute);
app.use("/api/users", userRoute);

// Catch-all 404 handler and centralized error handler
app.use(notFound);
app.use(errorMiddleware);

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();
    app.listen(PORT, () => {
      console.log(`Server running on http://localhost:${PORT}`);
    });
  } catch (error) {
    console.error("Failed to start server:", error.message);
    process.exit(1);
  }
};

startServer();
