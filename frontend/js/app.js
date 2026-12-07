import { api, clearSession, getToken } from "./api.js";
import { closeModal, showToast } from "./ui.js";
import { renderAdminDashboard } from "./views/adminDashboard.js";
import { renderAuthView } from "./views/authView.js";
import { renderUserDashboard } from "./views/userDashboard.js";

const appRoot = document.getElementById("app");
let currentUser = null;
let pendingNotice = "";

function logout() {
  clearSession();
  currentUser = null;
  closeModal();
  window.location.hash = "#/login";
  showToast("You have been signed out.", "info");
  route();
}

function getRoute() {
  return window.location.hash || "#/login";
}

function route() {
  closeModal();
  const hash = getRoute();

  // Unauthenticated guard
  if (!currentUser) {
    const mode = hash.startsWith("#/register") ? "register" : "login";
    if (hash !== "#/login" && hash !== "#/register") {
      window.location.hash = "#/login";
    }
    renderAuthView(appRoot, mode, (authenticatedUser) => {
      currentUser = authenticatedUser;
      window.location.hash = currentUser.role === "ADMIN" ? "#/admin" : "#/user";
      route();
    });
    return;
  }

  // Role-based route guards
  if (currentUser.role === "ADMIN") {
    if (!hash.startsWith("#/admin")) {
      window.location.hash = "#/admin";
    }
    renderAdminDashboard(appRoot, currentUser, { onLogout: logout });
    return;
  }

  // USER role guard
  if (hash.startsWith("#/admin")) {
    pendingNotice = "Role-Based Access Control: Admin Dashboard is restricted to ADMIN accounts.";
    window.location.hash = "#/user";
    return;
  }

  let requestedDatasetId = null;
  const datasetMatch = hash.match(/^#\/datasets\/([^/]+)$/);
  if (datasetMatch) {
    requestedDatasetId = decodeURIComponent(datasetMatch[1]);
  } else if (hash !== "#/user") {
    window.location.hash = "#/user";
  }

  const notice = pendingNotice;
  pendingNotice = "";
  renderUserDashboard(appRoot, currentUser, {
    onLogout: logout,
    notice,
    requestedDatasetId,
  });
}

async function bootstrap() {
  const token = getToken();
  if (token) {
    try {
      currentUser = await api.me();
    } catch {
      clearSession();
      currentUser = null;
    }
  }
  window.addEventListener("hashchange", route);
  route();
}

bootstrap();
