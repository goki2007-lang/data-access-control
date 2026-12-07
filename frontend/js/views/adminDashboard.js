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

const CATEGORIES = [
  "Finance",
  "HR",
  "Analytics",
  "Engineering",
  "Compliance",
  "Operations",
  "Sales",
  "Healthcare",
];

const CLASSIFICATIONS = ["Public", "Internal", "Confidential", "Restricted"];

export function renderAdminDashboard(container, user, { onLogout }) {
  let activeTab = "datasets";
  let datasets = [];
  let users = [];
  let mappings = [];
  let loading = true;
  let error = "";
  let datasetSearch = "";
  let mappingSearch = "";

  async function loadAll() {
    loading = true;
    error = "";
    render();
    try {
      const [dsList, userList, mappingList] = await Promise.all([
        api.listDatasets(),
        api.listUsers(),
        api.listAccessMappings(),
      ]);
      datasets = dsList;
      users = userList;
      mappings = mappingList;
      loading = false;
      render();
    } catch (err) {
      loading = false;
      error = err.message || "Failed to load administrator data.";
      render();
    }
  }

  function openDatasetFormModal(existing = null) {
    const isEdit = Boolean(existing);
    openModal({
      title: isEdit ? `Edit Dataset (${existing.id.slice(-8)})` : "Create New Dataset",
      bodyHtml: `
        <div id="dataset-form-error"></div>
        <form id="dataset-form">
          <div class="form-group">
            <label for="ds-name">Dataset Name *</label>
            <input
              id="ds-name"
              name="name"
              type="text"
              class="form-control"
              required
              minlength="2"
              placeholder="e.g., Q4 Revenue Ledger"
              value="${escapeHtml(existing?.name || "")}"
            />
          </div>

          <div class="form-row">
            <div class="form-group">
              <label for="ds-category">Category *</label>
              <select id="ds-category" name="category" class="form-control" required>
                ${CATEGORIES.map(
                  (cat) =>
                    `<option value="${cat}" ${
                      (existing?.category || "Analytics") === cat ? "selected" : ""
                    }>${cat}</option>`
                ).join("")}
              </select>
            </div>
            <div class="form-group">
              <label for="ds-classification">Classification *</label>
              <select id="ds-classification" name="classification" class="form-control" required>
                ${CLASSIFICATIONS.map(
                  (lvl) =>
                    `<option value="${lvl}" ${
                      (existing?.classification || "Internal") === lvl ? "selected" : ""
                    }>${lvl}</option>`
                ).join("")}
              </select>
            </div>
          </div>

          <div class="form-row">
            <div class="form-group">
              <label for="ds-source">Data Source</label>
              <input
                id="ds-source"
                name="source"
                type="text"
                class="form-control"
                placeholder="e.g., Snowflake, SAP ERP, PostgreSQL"
                value="${escapeHtml(existing?.source || "")}"
              />
            </div>
            <div class="form-group">
              <label for="ds-records">Record Count</label>
              <input
                id="ds-records"
                name="record_count"
                type="number"
                min="0"
                class="form-control"
                value="${existing?.record_count ?? 0}"
              />
            </div>
          </div>

          <div class="form-group">
            <label for="ds-schema">Schema Fields (comma-separated)</label>
            <input
              id="ds-schema"
              name="schema_fields"
              type="text"
              class="form-control"
              placeholder="e.g., customer_id, region, revenue_usd, updated_at"
              value="${escapeHtml(existing?.schema_fields || "")}"
            />
          </div>

          <div class="form-group">
            <label for="ds-desc">Description *</label>
            <textarea
              id="ds-desc"
              name="description"
              class="form-control"
              required
              minlength="5"
              placeholder="Describe the contents, sensitivity, and purpose of this dataset..."
            >${escapeHtml(existing?.description || "")}</textarea>
          </div>
        </form>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cancel-ds-btn">Cancel</button>
        <button type="submit" form="dataset-form" class="btn btn-primary" id="save-ds-btn">
          ${isEdit ? "Save Changes" : "Create Dataset"}
        </button>
      `,
      onBind: (root, close) => {
        root.querySelector("#cancel-ds-btn")?.addEventListener("click", close);
        const form = root.querySelector("#dataset-form");
        const errBox = root.querySelector("#dataset-form-error");
        const saveBtn = root.querySelector("#save-ds-btn");

        form?.addEventListener("submit", async (e) => {
          e.preventDefault();
          errBox.innerHTML = "";
          saveBtn.disabled = true;

          const fd = new FormData(form);
          const payload = {
            name: String(fd.get("name") || "").trim(),
            category: String(fd.get("category") || "").trim(),
            classification: String(fd.get("classification") || "Internal"),
            source: String(fd.get("source") || "").trim(),
            record_count: Number(fd.get("record_count") || 0),
            schema_fields: String(fd.get("schema_fields") || "").trim(),
            description: String(fd.get("description") || "").trim(),
          };

          try {
            if (isEdit) {
              await api.updateDataset(existing.id, payload);
              showToast(`Dataset "${payload.name}" updated.`, "success");
            } else {
              await api.createDataset(payload);
              showToast(`Dataset "${payload.name}" created.`, "success");
            }
            close();
            await loadAll();
          } catch (err) {
            saveBtn.disabled = false;
            errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
          }
        });
      },
    });
  }

  async function openDatasetInspectModal(datasetId) {
    try {
      const ds = await api.getDataset(datasetId);
      const assignedList = ds.assigned_users || [];
      openModal({
        title: ds.name,
        bodyHtml: `
          <div class="cell-sub mono" style="margin-bottom:10px;">ObjectId: ${escapeHtml(ds.id)}</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; margin-bottom:14px;">
            ${classificationBadge(ds.classification)}
            <span class="badge badge-internal">${escapeHtml(ds.category)}</span>
            <span class="badge badge-readonly">${assignedList.length} Assigned User(s)</span>
          </div>
          <p style="margin:0 0 16px; color:var(--text-secondary); font-size:0.9rem;">
            ${escapeHtml(ds.description)}
          </p>
          <div class="detail-grid">
            <div class="detail-item">
              <div class="detail-label">Source</div>
              <div class="detail-value">${escapeHtml(ds.source || "Not specified")}</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Records</div>
              <div class="detail-value">${formatNumber(ds.record_count)}</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Created By</div>
              <div class="detail-value">${escapeHtml(ds.created_by_name || "Admin")}</div>
            </div>
            <div class="detail-item">
              <div class="detail-label">Created At</div>
              <div class="detail-value">${formatDate(ds.created_at)}</div>
            </div>
          </div>

          <div style="margin-bottom:18px;">
            <div class="detail-label" style="margin-bottom:8px;">Schema Fields</div>
            ${renderSchemaChips(ds.schema_fields)}
          </div>

          <div>
            <div class="detail-label" style="margin-bottom:8px;">Authorized Users</div>
            ${
              assignedList.length === 0
                ? `<div class="cell-sub">No users are currently assigned to this dataset.</div>`
                : `
                <div class="table-wrap" style="border:1px solid var(--border); border-radius:var(--radius-sm);">
                  <table>
                    <thead>
                      <tr>
                        <th>User</th>
                        <th>Permission</th>
                        <th>Action</th>
                      </tr>
                    </thead>
                    <tbody>
                      ${assignedList
                        .map(
                          (u) => `
                        <tr>
                          <td>
                            <div class="cell-title">${escapeHtml(u.full_name)}</div>
                            <div class="cell-sub">${escapeHtml(u.email)}</div>
                          </td>
                          <td><span class="badge badge-readonly">${escapeHtml(u.permission)}</span></td>
                          <td>
                            <button
                              type="button"
                              class="btn btn-danger-soft btn-sm inline-revoke-btn"
                              data-mapping-id="${u.mapping_id}"
                            >
                              Revoke
                            </button>
                          </td>
                        </tr>
                      `
                        )
                        .join("")}
                    </tbody>
                  </table>
                </div>
              `
            }
          </div>
        `,
        footerHtml: `<button type="button" class="btn btn-secondary" id="close-inspect-btn">Close</button>`,
        onBind: (root, close) => {
          root.querySelector("#close-inspect-btn")?.addEventListener("click", close);
          root.querySelectorAll(".inline-revoke-btn").forEach((btn) => {
            btn.addEventListener("click", async () => {
              const mappingId = btn.dataset.mappingId;
              btn.disabled = true;
              try {
                await api.revokeAccess(mappingId);
                showToast("Access revoked.", "success");
                close();
                await loadAll();
              } catch (err) {
                btn.disabled = false;
                showToast(err.message, "error");
              }
            });
          });
        },
      });
    } catch (err) {
      showToast(err.message || "Failed to load dataset details.", "error");
    }
  }

  function confirmDeleteDataset(ds) {
    openModal({
      title: "Delete Dataset",
      bodyHtml: `
        <p style="margin:0 0 12px;">
          Are you sure you want to permanently delete <strong>${escapeHtml(ds.name)}</strong>?
        </p>
        <div class="alert alert-warning" style="margin:0;">
          This will also remove all <strong>${ds.assigned_user_count || 0}</strong> active user access mapping(s) linked to this dataset.
        </div>
      `,
      footerHtml: `
        <button type="button" class="btn btn-secondary" id="cancel-del-btn">Cancel</button>
        <button type="button" class="btn btn-danger" id="confirm-del-btn">Delete Permanently</button>
      `,
      onBind: (root, close) => {
        root.querySelector("#cancel-del-btn")?.addEventListener("click", close);
        root.querySelector("#confirm-del-btn")?.addEventListener("click", async (e) => {
          e.target.disabled = true;
          try {
            await api.deleteDataset(ds.id);
            showToast(`Dataset "${ds.name}" deleted.`, "success");
            close();
            await loadAll();
          } catch (err) {
            e.target.disabled = false;
            showToast(err.message, "error");
          }
        });
      },
    });
  }

  function renderDatasetsTab() {
    const filtered = datasets.filter((d) => {
      if (!datasetSearch.trim()) return true;
      const q = datasetSearch.toLowerCase();
      return (
        d.name.toLowerCase().includes(q) ||
        d.category.toLowerCase().includes(q) ||
        d.classification.toLowerCase().includes(q) ||
        d.source.toLowerCase().includes(q)
      );
    });

    return `
      <div class="card">
        <div class="card-header">
          <h2>Dataset Registry</h2>
          <div class="toolbar">
            <input
              type="search"
              class="search-input"
              id="admin-dataset-search"
              placeholder="Search datasets..."
              value="${escapeHtml(datasetSearch)}"
            />
            <button type="button" class="btn btn-primary" id="open-create-dataset-btn">
              + Create Dataset
            </button>
          </div>
        </div>
        ${
          filtered.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state-icon">&#128451;</div>
            <h3>${datasets.length === 0 ? "No Datasets Created Yet" : "No Matching Datasets"}</h3>
            <p>
              ${
                datasets.length === 0
                  ? "Create your first dataset to start managing access permissions for users."
                  : "Try adjusting your search query."
              }
            </p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>ID</th>
                  <th>Dataset</th>
                  <th>Category</th>
                  <th>Classification</th>
                  <th>Records</th>
                  <th>Assigned Users</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                ${filtered
                  .map(
                    (ds) => `
                  <tr>
                    <td class="mono" title="${escapeHtml(ds.id)}">${escapeHtml(ds.id.slice(-8))}</td>
                    <td>
                      <div class="cell-title">${escapeHtml(ds.name)}</div>
                      <div class="cell-sub">${escapeHtml(ds.source || "No source")}</div>
                    </td>
                    <td>${escapeHtml(ds.category)}</td>
                    <td>${classificationBadge(ds.classification)}</td>
                    <td>${formatNumber(ds.record_count)}</td>
                    <td>
                      <span class="badge badge-readonly">${ds.assigned_user_count ?? 0} user(s)</span>
                    </td>
                    <td>
                      <div class="actions-group">
                        <button type="button" class="btn btn-secondary btn-sm inspect-ds-btn" data-id="${ds.id}">Inspect</button>
                        <button type="button" class="btn btn-secondary btn-sm edit-ds-btn" data-id="${ds.id}">Edit</button>
                        <button type="button" class="btn btn-danger-soft btn-sm delete-ds-btn" data-id="${ds.id}">Delete</button>
                      </div>
                    </td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `
        }
      </div>
    `;
  }

  function renderAccessTab() {
    const standardUsers = users.filter((u) => u.role === "USER");
    const filteredMappings = mappings.filter((m) => {
      if (!mappingSearch.trim()) return true;
      const q = mappingSearch.toLowerCase();
      return (
        m.user_name.toLowerCase().includes(q) ||
        m.user_email.toLowerCase().includes(q) ||
        m.dataset_name.toLowerCase().includes(q) ||
        m.dataset_category.toLowerCase().includes(q)
      );
    });

    return `
      <div class="card">
        <div class="card-header">
          <h2>Assign Dataset Access to User</h2>
        </div>
        <div class="card-body">
          ${
            standardUsers.length === 0 || datasets.length === 0
              ? `
            <div class="alert alert-info" style="margin:0;">
              ${
                datasets.length === 0
                  ? "Create at least one dataset first before assigning access."
                  : "No accounts with the USER role have registered yet. Register a USER account to assign datasets."
              }
            </div>
          `
              : `
            <div id="assign-error-box"></div>
            <form id="assign-access-form" class="assign-grid">
              <div class="form-group" style="margin:0;">
                <label for="assign-user-select">Select User (USER Role)</label>
                <select id="assign-user-select" name="user_id" class="form-control" required>
                  <option value="">-- Choose a user --</option>
                  ${standardUsers
                    .map(
                      (u) =>
                        `<option value="${u.id}">${escapeHtml(u.full_name)} (${escapeHtml(u.email)})</option>`
                    )
                    .join("")}
                </select>
              </div>
              <div class="form-group" style="margin:0;">
                <label for="assign-dataset-select">Select Dataset</label>
                <select id="assign-dataset-select" name="dataset_id" class="form-control" required>
                  <option value="">-- Choose a dataset --</option>
                  ${datasets
                    .map(
                      (d) =>
                        `<option value="${escapeHtml(d.id)}">${escapeHtml(d.name)} [${escapeHtml(d.classification)}] (${escapeHtml(d.id.slice(-6))})</option>`
                    )
                    .join("")}
                </select>
              </div>
              <button type="submit" class="btn btn-primary" id="grant-access-btn">
                Grant Read-Only Access
              </button>
            </form>
          `
          }
        </div>
      </div>

      <div class="card">
        <div class="card-header">
          <h2>All Active Access Mappings (${mappings.length})</h2>
          <input
            type="search"
            class="search-input"
            id="mapping-search-input"
            placeholder="Filter by user or dataset..."
            value="${escapeHtml(mappingSearch)}"
          />
        </div>
        ${
          filteredMappings.length === 0
            ? `
          <div class="empty-state">
            <div class="empty-state-icon">&#128273;</div>
            <h3>${mappings.length === 0 ? "No Access Mappings Configured" : "No Matching Mappings"}</h3>
            <p>
              ${
                mappings.length === 0
                  ? "Use the assignment form above to grant specific users read-only access to datasets."
                  : "Try adjusting your filter."
              }
            </p>
          </div>
        `
            : `
          <div class="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>User</th>
                  <th>Dataset</th>
                  <th>Classification</th>
                  <th>Permission</th>
                  <th>Granted By</th>
                  <th>Assigned At</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                ${filteredMappings
                  .map(
                    (m) => `
                  <tr>
                    <td>
                      <div class="cell-title">${escapeHtml(m.user_name)}</div>
                      <div class="cell-sub">${escapeHtml(m.user_email)}</div>
                    </td>
                    <td>
                      <div class="cell-title">${escapeHtml(m.dataset_name)}</div>
                      <div class="cell-sub mono" title="${escapeHtml(m.dataset_id)}">ID: ${escapeHtml(m.dataset_id.slice(-8))} · ${escapeHtml(m.dataset_category)}</div>
                    </td>
                    <td>${classificationBadge(m.dataset_classification)}</td>
                    <td><span class="badge badge-readonly">${escapeHtml(m.permission)}</span></td>
                    <td>${escapeHtml(m.assigned_by_name || "Admin")}</td>
                    <td>${formatDate(m.assigned_at)}</td>
                    <td>
                      <button
                        type="button"
                        class="btn btn-danger-soft btn-sm revoke-mapping-btn"
                        data-id="${m.id}"
                      >
                        Revoke Access
                      </button>
                    </td>
                  </tr>
                `
                  )
                  .join("")}
              </tbody>
            </table>
          </div>
        `
        }
      </div>
    `;
  }

  function renderUsersTab() {
    return `
      <div class="card">
        <div class="card-header">
          <h2>Registered Accounts (${users.length})</h2>
        </div>
        <div class="table-wrap">
          <table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Name</th>
                <th>Email</th>
                <th>Role</th>
                <th>Assigned Datasets</th>
                <th>Registered At</th>
              </tr>
            </thead>
            <tbody>
              ${users
                .map(
                  (u) => `
                <tr>
                  <td class="mono" title="${escapeHtml(u.id)}">${escapeHtml(u.id.slice(-8))}</td>
                  <td class="cell-title">${escapeHtml(u.full_name)}</td>
                  <td>${escapeHtml(u.email)}</td>
                  <td>
                    <span class="badge ${u.role === "ADMIN" ? "badge-admin" : "badge-user"}">
                      ${escapeHtml(u.role)}
                    </span>
                  </td>
                  <td>
                    ${
                      u.role === "ADMIN"
                        ? `<span class="cell-sub">All (Administrator)</span>`
                        : `<span class="badge badge-readonly">${u.assigned_dataset_count} dataset(s)</span>`
                    }
                  </td>
                  <td>${formatDate(u.created_at)}</td>
                </tr>
              `
                )
                .join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function render() {
    const standardUsersCount = users.filter((u) => u.role === "USER").length;
    const sensitiveCount = datasets.filter(
      (d) => d.classification === "Confidential" || d.classification === "Restricted"
    ).length;

    container.innerHTML = `
      ${renderTopbar(user, onLogout)}
      <main class="main-container">
        <div class="page-header">
          <div>
            <h1>Access Control Administration</h1>
            <p>Manage datasets, grant or revoke user access permissions, and audit active mappings.</p>
          </div>
          <div class="toolbar">
            <button type="button" class="btn btn-secondary" id="admin-refresh-btn">Refresh Data</button>
            <button type="button" class="btn btn-primary" id="header-create-dataset-btn">+ New Dataset</button>
          </div>
        </div>

        <div class="kpi-grid">
          <div class="kpi-card">
            <div class="kpi-label">Total Datasets</div>
            <div class="kpi-value">${datasets.length}</div>
            <div class="kpi-sub">${sensitiveCount} Confidential / Restricted</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Active Access Mappings</div>
            <div class="kpi-value">${mappings.length}</div>
            <div class="kpi-sub">Persisted in database</div>
          </div>
          <div class="kpi-card">
            <div class="kpi-label">Standard Users</div>
            <div class="kpi-value">${standardUsersCount}</div>
            <div class="kpi-sub">${users.length} total accounts</div>
          </div>
        </div>

        ${error ? `<div class="alert alert-error">${escapeHtml(error)}</div>` : ""}

        <nav class="nav-tabs" role="tablist">
          <button type="button" class="nav-tab ${activeTab === "datasets" ? "active" : ""}" data-tab="datasets">
            Datasets <span class="tab-count">${datasets.length}</span>
          </button>
          <button type="button" class="nav-tab ${activeTab === "access" ? "active" : ""}" data-tab="access">
            Access Mappings <span class="tab-count">${mappings.length}</span>
          </button>
          <button type="button" class="nav-tab ${activeTab === "users" ? "active" : ""}" data-tab="users">
            Users <span class="tab-count">${users.length}</span>
          </button>
        </nav>

        ${
          loading
            ? `<div class="card"><div class="card-body"><p style="margin:0; color:var(--text-secondary);">Loading live database records...</p></div></div>`
            : activeTab === "datasets"
            ? renderDatasetsTab()
            : activeTab === "access"
            ? renderAccessTab()
            : renderUsersTab()
        }
      </main>
    `;

    // Bind global controls
    container.querySelector("#logout-btn")?.addEventListener("click", onLogout);
    container.querySelector("#admin-refresh-btn")?.addEventListener("click", loadAll);
    container
      .querySelector("#header-create-dataset-btn")
      ?.addEventListener("click", () => openDatasetFormModal(null));

    container.querySelectorAll(".nav-tab").forEach((tabBtn) => {
      tabBtn.addEventListener("click", () => {
        activeTab = tabBtn.dataset.tab;
        render();
      });
    });

    // Bind Datasets tab
    container
      .querySelector("#open-create-dataset-btn")
      ?.addEventListener("click", () => openDatasetFormModal(null));

    const dsSearchEl = container.querySelector("#admin-dataset-search");
    dsSearchEl?.addEventListener("input", (e) => {
      datasetSearch = e.target.value;
      render();
      const el = container.querySelector("#admin-dataset-search");
      if (el) {
        el.focus();
        el.setSelectionRange(datasetSearch.length, datasetSearch.length);
      }
    });

    container.querySelectorAll(".inspect-ds-btn").forEach((btn) => {
      btn.addEventListener("click", () => openDatasetInspectModal(btn.dataset.id));
    });

    container.querySelectorAll(".edit-ds-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ds = datasets.find((d) => d.id === btn.dataset.id);
        if (ds) openDatasetFormModal(ds);
      });
    });

    container.querySelectorAll(".delete-ds-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const ds = datasets.find((d) => d.id === btn.dataset.id);
        if (ds) confirmDeleteDataset(ds);
      });
    });

    // Bind Access tab
    const mapSearchEl = container.querySelector("#mapping-search-input");
    mapSearchEl?.addEventListener("input", (e) => {
      mappingSearch = e.target.value;
      render();
      const el = container.querySelector("#mapping-search-input");
      if (el) {
        el.focus();
        el.setSelectionRange(mappingSearch.length, mappingSearch.length);
      }
    });

    const assignForm = container.querySelector("#assign-access-form");
    assignForm?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const errBox = container.querySelector("#assign-error-box");
      const btn = container.querySelector("#grant-access-btn");
      errBox.innerHTML = "";
      btn.disabled = true;

      const fd = new FormData(assignForm);
      const userId = fd.get("user_id");
      const datasetId = fd.get("dataset_id");

      try {
        const created = await api.assignAccess(userId, datasetId);
        showToast(
          `Granted ${created.user_name} read-only access to "${created.dataset_name}".`,
          "success"
        );
        await loadAll();
      } catch (err) {
        btn.disabled = false;
        errBox.innerHTML = `<div class="alert alert-error">${escapeHtml(err.message)}</div>`;
      }
    });

    container.querySelectorAll(".revoke-mapping-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const id = btn.dataset.id;
        btn.disabled = true;
        try {
          await api.revokeAccess(id);
          showToast("Dataset access revoked.", "success");
          await loadAll();
        } catch (err) {
          btn.disabled = false;
          showToast(err.message, "error");
        }
      });
    });
  }

  loadAll();
}
