import { api } from "../api.js";
import {
  classificationBadge,
  escapeHtml,
  formatDate,
  formatNumber,
  openModal,
  renderSchemaChips,
  renderTopbar,
  showToast,
} from "../ui.js";

export function renderUserDashboard(container, user, { onLogout, notice = "", requestedDatasetId = null }) {
  let datasets = [];
  let loading = true;
  let error = "";
  let search = "";
  let probeResult = null;
  let directAccessDenied = null;

  async function loadDatasets() {
    loading = true;
    error = "";
    render();
    try {
      datasets = await api.listDatasets();
      loading = false;
      render();

      if (requestedDatasetId) {
        await openDatasetDetail(requestedDatasetId, true);
      }
    } catch (err) {
      loading = false;
      error = err.message || "Failed to load assigned datasets.";
      render();
    }
  }

  async function openDatasetDetail(datasetId, isDirectRoute = false) {
    try {
      const ds = await api.getDataset(datasetId);
      directAccessDenied = null;
      openModal({
        title: ds.name,
        bodyHtml: `
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:16px;">
            <span class="badge badge-readonly">Read-Only Access</span>
            ${classificationBadge(ds.classification)}
            <span class="badge badge-internal">${escapeHtml(ds.category)}</span>
          </div>

          <p style="margin:0 0 18px; color:var(--text-secondary); font-size:0.92rem;">
            ${escapeHtml(ds.description)}
          </p>

          <div class="detail-grid">
            <div class="detail-item">
              <div class="detail-label">Dataset ID (MongoDB ObjectId)</div>
              <div class="detail-value mono" style="font-size:0.8rem;">${escapeHtml(ds.id)}</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Data Source</div>
              <div class="detail-value">${escapeHtml(ds.source || "Not specified")}</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Record Count</div>
              <div class="detail-value">${formatNumber(ds.record_count)} rows</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Access Granted At</div>
              <div class="detail-value">${formatDate(ds.assigned_at)}</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Created By</div>
              <div class="detail-value">${escapeHtml(ds.created_by_name || "Administrator")}</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Last Updated</div>
              <div class="detail-value">${formatDate(ds.updated_at)}</div>
            </div>
          </div>

          <div>
            <div class="detail-label" style="margin-bottom:8px;">Schema Fields</div>
            ${renderSchemaChips(ds.schema_fields)}
          </div>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" id="close-detail-btn">Close</button>`,
        onBind: (root, close) => {
          root.querySelector("#close-detail-btn")?.addEventListener("click", () => {
            close();
            if (window.location.hash.startsWith("#/datasets/")) {
              window.location.hash = "#/user";
            }
          });
        },
      });
    } catch (err) {
      if (err.status === 403) {
        if (isDirectRoute) {
          directAccessDenied = {
            datasetId,
            message: err.message,
          };
          render();
        } else {
          showToast(err.message, "error");
        }
      } else {
        showToast(err.message || "Unable to fetch dataset details.", "error");
      }
    }
  }

  function render() {
    const filtered = datasets.filter((d) => {
      if (!search.trim()) return true;
      const q = search.toLowerCase();
      return (
        d.name.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.description.toLowerCase().includes(q) ||
        d.classification.toLowerCase().includes(q)
      );
    });

    container.innerHTML = `
      ${renderTopbar(user, onLogout)}
      <main class="main-container">
        ${notice ? `<div class="alert alert-warning">${escapeHtml(notice)}</div>` : ""}

        ${
          directAccessDenied
            ? `
          <div class="denied-card">
            <div class="denied-code">HTTP 403 · FORBIDDEN</div>
            <h2 style="margin:0 0 8px;">Unauthorized Dataset Access Blocked</h2>
            <p style="color:var(--text-secondary); margin:0 0 20px;">
              ${escapeHtml(directAccessDenied.message)} (Dataset #${escapeHtml(directAccessDenied.datasetId)})
            </p>
            <button type="button" class="btn btn-primary" id="back-to-assigned-btn">
              Return to My Assigned Datasets
            </button>
          </div>
        `
            : `
          <div class="page-header">
            <div>
              <h1>My Assigned Datasets</h1>
              <p>Read-only catalog of datasets explicitly authorized for your account.</p>
            </div>
            <div class="toolbar">
              <input
                type="search"
                class="search-input"
                id="user-search-input"
                placeholder="Filter assigned datasets..."
                value="${escapeHtml(search)}"
              />
              <button type="button" class="btn btn-secondary" id="refresh-user-btn">Refresh</button>
            </div>
          </div>

          <div class="kpi-grid">
            <div class="kpi-card">
              <div class="kpi-label">Assigned Datasets</div>
              <div class="kpi-value">${datasets.length}</div>
              <div class="kpi-sub">Explicitly granted to ${escapeHtml(user.email)}</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Access Level</div>
              <div class="kpi-value" style="font-size:1.35rem; margin-top:10px;">READ-ONLY</div>
              <div class="kpi-sub">Create, edit &amp; delete restricted to ADMIN</div>
            </div>
            <div class="kpi-card">
              <div class="kpi-label">Enforcement</div>
              <div class="kpi-value" style="font-size:1.35rem; margin-top:10px; color:var(--success);">Backend Active</div>
              <div class="kpi-sub">Unassigned IDs rejected with HTTP 403</div>
            </div>
          </div>

          ${error ? `<div class="alert alert-error">${escapeHtml(error)}</div>` : ""}

          ${
            loading
              ? `<div class="card"><div class="card-body"><p style="margin:0; color:var(--text-secondary);">Loading your authorized datasets...</p></div></div>`
              : filtered.length === 0
              ? `
                <div class="card">
                  <div class="empty-state">
                    <div class="empty-state-icon">&#128274;</div>
                    <h3>${datasets.length === 0 ? "No Datasets Assigned Yet" : "No Matching Datasets"}</h3>
                    <p>
                      ${
                        datasets.length === 0
                          ? "You can only view datasets that an administrator has explicitly assigned to your account. Ask an ADMIN to grant you access."
                          : "Try clearing or adjusting your search query."
                      }
                    </p>
                  </div>
                </div>
              `
              : `
                <div class="dataset-grid">
                  ${filtered
                    .map(
                      (ds) => `
                    <article class="dataset-card">
                      <div class="dataset-card-top">
                        <div>
                          <div class="cell-sub mono" style="margin-bottom:3px;" title="${escapeHtml(ds.id)}">ID: ${escapeHtml(ds.id.slice(-8))} · ${escapeHtml(ds.category)}</div>
                          <h3>${escapeHtml(ds.name)}</h3>
                        </div>
                        ${classificationBadge(ds.classification)}
                      </div>
                      <p class="dataset-card-desc">${escapeHtml(ds.description)}</p>
                      <div class="meta-row">
                        <span>Source: <strong>${escapeHtml(ds.source || "N/A")}</strong></span>
                        <span>Rows: <strong>${formatNumber(ds.record_count)}</strong></span>
                      </div>
                      <div class="dataset-card-footer">
                        <span class="badge badge-readonly">Read-Only</span>
                        <button
                          type="button"
                          class="btn btn-primary btn-sm view-dataset-btn"
                          data-id="${ds.id}"
                        >
                          View Details
                        </button>
                      </div>
                    </article>
                  `
                    )
                    .join("")}
                </div>
              `
          }

          <section class="probe-box">
            <div style="font-weight:600; font-size:0.9rem;">Backend Authorization Verification Tool</div>
            <div class="cell-sub">
              Test the critical business rule live by requesting any Dataset ID directly from <code>GET /api/datasets/{id}</code>. Unassigned IDs are rejected with <strong>HTTP 403 Forbidden</strong>.
            </div>
            <form id="probe-form" class="probe-row">
              <input
                type="text"
                id="probe-dataset-id"
                class="form-control mono"
                style="max-width:280px;"
                placeholder="Dataset ObjectId (24-char hex)"
                required
              />
              <button type="submit" class="btn btn-secondary btn-sm">Test Direct API Access</button>
            </form>
            ${
              probeResult
                ? `<div class="alert ${probeResult.ok ? "alert-success" : "alert-error"}" style="margin:12px 0 0;">
                    <strong>HTTP ${probeResult.status}:</strong> ${escapeHtml(probeResult.message)}
                   </div>`
                : ""
            }
          </section>
        `
        }
      </main>
    `;

    container.querySelector("#logout-btn")?.addEventListener("click", onLogout);
    container.querySelector("#refresh-user-btn")?.addEventListener("click", loadDatasets);

    container.querySelector("#back-to-assigned-btn")?.addEventListener("click", () => {
      directAccessDenied = null;
      window.location.hash = "#/user";
      render();
    });

    const searchInput = container.querySelector("#user-search-input");
    searchInput?.addEventListener("input", (e) => {
      search = e.target.value;
      render();
      const el = container.querySelector("#user-search-input");
      if (el) {
        el.focus();
        el.setSelectionRange(search.length, search.length);
      }
    });

    container.querySelectorAll(".view-dataset-btn").forEach((btn) => {
      btn.addEventListener("click", () => openDatasetDetail(btn.dataset.id, false));
    });

    container.querySelector("#probe-form")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const idVal = String(container.querySelector("#probe-dataset-id")?.value || "").trim();
      if (!idVal) return;
      try {
        const ds = await api.getDataset(idVal);
        probeResult = {
          ok: true,
          status: 200,
          message: `Authorized — read-only access granted to "${ds.name}".`,
        };
      } catch (err) {
        probeResult = {
          ok: false,
          status: err.status || "ERR",
          message: err.message,
        };
      }
      render();
    });
  }

  loadDatasets();
}
