export function escapeHtml(value) {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function formatDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  return d.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatNumber(num) {
  const n = Number(num || 0);
  return Number.isFinite(n) ? n.toLocaleString() : "0";
}

export function classificationBadge(level) {
  const normalized = (level || "Internal").toLowerCase();
  const cls =
    normalized === "public"
      ? "badge-public"
      : normalized === "confidential"
      ? "badge-confidential"
      : normalized === "restricted"
      ? "badge-restricted"
      : "badge-internal";
  return `<span class="badge ${cls}">${escapeHtml(level || "Internal")}</span>`;
}

export function renderSchemaChips(schemaFields) {
  const fields = (schemaFields || "")
    .split(",")
    .map((f) => f.trim())
    .filter(Boolean);
  if (!fields.length) {
    return `<span class="cell-sub">No schema fields specified</span>`;
  }
  return `<div class="chip-list">${fields
    .map((f) => `<span class="chip">${escapeHtml(f)}</span>`)
    .join("")}</div>`;
}

export function showToast(message, type = "info") {
  const container = document.getElementById("toast-container");
  if (!container) return;
  const el = document.createElement("div");
  el.className = `toast toast-${type}`;
  el.textContent = message;
  container.appendChild(el);
  setTimeout(() => {
    el.style.opacity = "0";
    el.style.transition = "opacity 0.25s ease";
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

export function openModal({ title, bodyHtml, footerHtml = "", onBind = null }) {
  const root = document.getElementById("modal-root");
  if (!root) return;

  root.innerHTML = `
    <div class="modal-backdrop" id="modal-backdrop">
      <div class="modal" role="dialog" aria-modal="true">
        <div class="modal-header">
          <h3>${escapeHtml(title)}</h3>
          <button type="button" class="modal-close" id="modal-close-btn" aria-label="Close">&times;</button>
        </div>
        <div class="modal-body">${bodyHtml}</div>
        ${footerHtml ? `<div class="modal-footer">${footerHtml}</div>` : ""}
      </div>
    </div>
  `;

  const close = () => {
    root.innerHTML = "";
  };

  root.querySelector("#modal-close-btn")?.addEventListener("click", close);
  root.querySelector("#modal-backdrop")?.addEventListener("click", (e) => {
    if (e.target.id === "modal-backdrop") close();
  });

  if (typeof onBind === "function") {
    onBind(root, close);
  }
}

export function closeModal() {
  const root = document.getElementById("modal-root");
  if (root) root.innerHTML = "";
}

export function renderTopbar(user, onLogout) {
  const roleClass = user.role === "ADMIN" ? "badge-admin" : "badge-user";
  return `
    <header class="topbar">
      <div class="topbar-inner">
        <div class="topbar-brand">
          <div class="brand-icon">DA</div>
          <div>
            <div class="brand-title">Data Access Control System</div>
            <div class="brand-subtitle">${
              user.role === "ADMIN"
                ? "Administrator Console"
                : "Authorized User Portal"
            }</div>
          </div>
        </div>
        <div class="topbar-user">
          <span class="badge ${roleClass}">${escapeHtml(user.role)}</span>
          <div class="user-pill">
            <div>
              <div class="user-pill-name">${escapeHtml(user.full_name)}</div>
              <div class="user-pill-email">${escapeHtml(user.email)}</div>
            </div>
          </div>
          <button type="button" class="btn-logout" id="logout-btn">Sign Out</button>
        </div>
      </div>
    </header>
  `;
}
