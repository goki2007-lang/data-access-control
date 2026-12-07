// Configure the backend API base URL here for production deployments (e.g., Render / Railway).
// Locally, it defaults to http://127.0.0.1:8000.
window.APP_CONFIG = {
  API_BASE_URL:
    window.localStorage.getItem("dacms_api_override") ||
    (window.location.hostname === "localhost" || window.location.hostname === "127.0.0.1"
      ? "http://127.0.0.1:8000"
      : "https://your-backend-service.onrender.com"),
};
