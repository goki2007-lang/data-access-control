const TOKEN_KEY = "dacms_jwt_token";
const USER_KEY = "dacms_user";

export function getApiBaseUrl() {
  return (window.APP_CONFIG?.API_BASE_URL || "http://127.0.0.1:8000").replace(/\/+$/, "");
}

export function getToken() {
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setSession(token, user) {
  window.localStorage.setItem(TOKEN_KEY, token);
  window.localStorage.setItem(USER_KEY, JSON.stringify(user));
}

export function clearSession() {
  window.localStorage.removeItem(TOKEN_KEY);
  window.localStorage.removeItem(USER_KEY);
}

export function getStoredUser() {
  try {
    const raw = window.localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  constructor(message, status, payload = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

export async function apiRequest(path, options = {}) {
  const { method = "GET", body = null, auth = true } = options;
  const headers = {
    Accept: "application/json",
  };

  if (body !== null) {
    headers["Content-Type"] = "application/json";
  }

  if (auth) {
    const token = getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  let response;
  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      method,
      headers,
      body: body !== null ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new ApiError(
      `Cannot connect to backend API at ${getApiBaseUrl()}. Make sure the backend server is running.`,
      0
    );
  }

  let payload = null;
  const contentType = response.headers.get("content-type") || "";
  if (contentType.includes("application/json")) {
    payload = await response.json().catch(() => null);
  }

  if (!response.ok) {
    let message = `Request failed (${response.status})`;
    if (payload?.detail) {
      if (typeof payload.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload.detail)) {
        message = payload.detail
          .map((item) => item.msg || JSON.stringify(item))
          .join("; ");
      }
    }
    throw new ApiError(message, response.status, payload);
  }

  return payload;
}

export const api = {
  register: (data) => apiRequest("/api/auth/register", { method: "POST", body: data, auth: false }),
  login: (data) => apiRequest("/api/auth/login", { method: "POST", body: data, auth: false }),
  me: () => apiRequest("/api/auth/me"),

  listDatasets: () => apiRequest("/api/datasets"),
  getDataset: (id) => apiRequest(`/api/datasets/${id}`),
  createDataset: (data) => apiRequest("/api/datasets", { method: "POST", body: data }),
  updateDataset: (id, data) => apiRequest(`/api/datasets/${id}`, { method: "PUT", body: data }),
  deleteDataset: (id) => apiRequest(`/api/datasets/${id}`, { method: "DELETE" }),

  listUsers: (role = null) =>
    apiRequest(role ? `/api/users?role=${encodeURIComponent(role)}` : "/api/users"),

  listAccessMappings: () => apiRequest("/api/access"),
  assignAccess: (userId, datasetId) =>
    apiRequest("/api/access/assign", {
      method: "POST",
      body: { user_id: Number(userId), dataset_id: Number(datasetId) },
    }),
  revokeAccess: (mappingId) =>
    apiRequest(`/api/access/${mappingId}`, { method: "DELETE" }),
};
