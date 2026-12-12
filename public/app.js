(() => {
  const state = {
    currentUser: null,
    users: [],
    logs: [],
    pendingDeleteUser: null,
    consoleCollapsed: false,
  };

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  // Toast helper
  const showToast = (message, type = "info") => {
    const container = $("toastContainer");
    const toast = document.createElement("div");
    toast.className = `toast ${type}`;
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3600);
  };

  // Escape HTML safely
  const escapeHtml = (str) =>
    String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");

  const formatDate = (iso) => {
    if (!iso) return "—";
    try {
      return new Date(iso).toLocaleString();
    } catch {
      return iso;
    }
  };

  // Live API console logger
  const appendLog = ({ method, path, status, durationMs, body }) => {
    state.logs.unshift({
      method,
      path,
      status,
      durationMs,
      body,
      timestamp: new Date().toLocaleTimeString(),
    });
    if (state.logs.length > 40) state.logs.pop();
    renderLogs();
  };

  const renderLogs = () => {
    $("logCountPill").textContent = String(state.logs.length);
    const bodyEl = $("consoleBody");
    if (state.logs.length === 0) {
      bodyEl.innerHTML =
        '<div class="console-empty">API requests and JSON responses will appear here in real time.</div>';
      return;
    }

    bodyEl.innerHTML = state.logs
      .map((entry, idx) => {
        const statusClass =
          entry.status >= 500 ? "s5xx" : entry.status >= 400 ? "s4xx" : "s2xx";
        const prettyJson = escapeHtml(JSON.stringify(entry.body, null, 2));
        return `
          <div class="log-entry">
            <div class="log-summary" data-log-toggle="${idx}">
              <span class="http-method">${escapeHtml(entry.method)}</span>
              <span class="http-status ${statusClass}">${entry.status}</span>
              <span class="log-path">${escapeHtml(entry.path)}</span>
              <span class="log-time">${entry.durationMs}ms &bull; ${entry.timestamp}</span>
            </div>
            <pre class="log-json ${idx > 0 ? "hidden" : ""}" id="logJson-${idx}">${prettyJson}</pre>
          </div>
        `;
      })
      .join("");
  };

  // Central API client (uses credentials: "same-origin" for HttpOnly cookies)
  const apiRequest = async (method, path, payload = undefined) => {
    const start = performance.now();
    const options = {
      method,
      credentials: "same-origin",
      headers: {},
    };

    if (payload !== undefined) {
      options.headers["Content-Type"] = "application/json";
      options.body = JSON.stringify(payload);
    }

    let status = 0;
    let data = null;

    try {
      const response = await fetch(path, options);
      status = response.status;
      const contentType = response.headers.get("content-type") || "";
      if (contentType.includes("application/json")) {
        data = await response.json();
      } else {
        data = { raw: await response.text() };
      }
    } catch (err) {
      status = 500;
      data = { success: false, message: err.message || "Network error" };
    }

    const durationMs = Math.round(performance.now() - start);
    appendLog({ method, path, status, durationMs, body: data });

    return { ok: status >= 200 && status < 300, status, data };
  };

  // Render inline errors (supports single message + errors[] list)
  const renderInlineError = (elId, data) => {
    const el = $(elId);
    if (!data) {
      el.classList.add("hidden");
      el.innerHTML = "";
      return;
    }
    let html = `<strong>${escapeHtml(data.message || "Request failed")}</strong>`;
    if (Array.isArray(data.errors) && data.errors.length > 0) {
      html += `<ul>${data.errors.map((e) => `<li>${escapeHtml(e)}</li>`).join("")}</ul>`;
    }
    el.innerHTML = html;
    el.classList.remove("hidden");
  };

  const clearInlineError = (elId) => {
    const el = $(elId);
    el.classList.add("hidden");
    el.innerHTML = "";
  };

  // Health check
  const checkHealth = async () => {
    const { ok, data } = await apiRequest("GET", "/health");
    const dot = $("healthDot");
    const text = $("healthText");
    if (ok && data?.status === "OK") {
      dot.className = "dot ok";
      text.textContent = "API Online";
    } else {
      dot.className = "dot err";
      text.textContent = "API Offline";
    }
  };

  // Update JS cookie visibility proof
  const updateCookieProof = () => {
    const val = document.cookie;
    $("jsCookieOutput").textContent =
      val === ""
        ? 'document.cookie === ""  // token cookie is hidden by httpOnly: true'
        : `document.cookie === ${JSON.stringify(val)}  // token cookie is still NOT present`;
  };

  // Render UI based on auth state
  const renderApp = () => {
    const user = state.currentUser;
    const isLoggedIn = Boolean(user);

    $("authView").classList.toggle("hidden", isLoggedIn);
    $("dashboardView").classList.toggle("hidden", !isLoggedIn);
    $("userHeaderBox").classList.toggle("hidden", !isLoggedIn);

    if (!isLoggedIn) {
      return;
    }

    const isAdmin = user.role === "ADMIN";
    const initials = (user.name || "U")
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() || "")
      .join("");

    $("headerAvatar").textContent = initials || "U";
    $("headerName").textContent = user.name;
    $("headerRole").textContent = user.role;
    $("headerRole").className = `role-badge ${isAdmin ? "admin" : ""}`;

    // Profile card
    $("profileId").textContent = user._id;
    $("profileName").textContent = user.name;
    $("profileEmail").textContent = user.email;
    $("profileAge").textContent = String(user.age);
    $("profileCreated").textContent = formatDate(user.createdAt);
    $("profileUpdated").textContent = formatDate(user.updatedAt);
    $("profileRoleBadge").textContent = user.role;
    $("profileRoleBadge").className = `role-badge lg ${isAdmin ? "admin" : ""}`;

    // Populate edit own profile inputs
    $("editOwnName").value = user.name || "";
    $("editOwnEmail").value = user.email || "";
    $("editOwnAge").value = user.age ?? "";
    $("editOwnPassword").value = "";

    // Show role escalation test button only for USER
    $("testRoleEscalationBtn").classList.toggle("hidden", isAdmin);

    // RBAC tab badge & sections
    $("usersTabBadge").textContent = isAdmin ? "ADMIN" : "403 Guard";
    $("adminUsersSection").classList.toggle("hidden", !isAdmin);
    $("userRbacGuardSection").classList.toggle("hidden", isAdmin);

    updateCookieProof();
  };

  // Load current session
  const loadSession = async ({ silent = false } = {}) => {
    const { ok, data } = await apiRequest("GET", "/api/auth/me");
    if (ok && data?.data) {
      state.currentUser = data.data;
      renderApp();
      if (state.currentUser.role === "ADMIN") {
        await loadUsers();
      }
      if (!silent) showToast(`Session verified as ${state.currentUser.role}`);
    } else {
      state.currentUser = null;
      state.users = [];
      renderApp();
      if (!silent) showToast(data?.message || "Not logged in", "warn");
    }
  };

  // Admin: load all users
  const loadUsers = async () => {
    if (!state.currentUser || state.currentUser.role !== "ADMIN") return;
    const { ok, data } = await apiRequest("GET", "/api/users");
    if (ok && Array.isArray(data?.data)) {
      state.users = data.data;
      renderUsersTable();
    } else {
      showToast(data?.message || "Failed to load users", "error");
    }
  };

  const renderUsersTable = () => {
    const query = ($("userSearchInput").value || "").trim().toLowerCase();
    const roleFilter = $("roleFilterSelect").value;

    const filtered = state.users.filter((u) => {
      const matchesRole = roleFilter === "ALL" || u.role === roleFilter;
      const matchesQuery =
        !query ||
        (u.name || "").toLowerCase().includes(query) ||
        (u.email || "").toLowerCase().includes(query) ||
        (u._id || "").toLowerCase().includes(query);
      return matchesRole && matchesQuery;
    });

    $("userCountPill").textContent = String(state.users.length);
    const tbody = $("usersTableBody");

    if (filtered.length === 0) {
      tbody.innerHTML =
        '<tr><td colspan="6" class="empty-cell">No matching users found.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered
      .map((u) => {
        const isSelf = state.currentUser && u._id === state.currentUser._id;
        const roleClass = u.role === "ADMIN" ? "admin" : "";
        return `
          <tr>
            <td>
              <div class="user-cell-name">
                ${escapeHtml(u.name)} ${isSelf ? '<span class="muted-sm">(you)</span>' : ""}
              </div>
              <div class="user-cell-email">${escapeHtml(u.email)}</div>
            </td>
            <td>${escapeHtml(u.age)}</td>
            <td><span class="role-badge ${roleClass}">${escapeHtml(u.role)}</span></td>
            <td><code class="mono" title="${escapeHtml(u._id)}">${escapeHtml(u._id.slice(0, 8))}…${escapeHtml(u._id.slice(-4))}</code></td>
            <td class="muted-sm">${escapeHtml(formatDate(u.updatedAt))}</td>
            <td class="text-right">
              <div class="row-actions">
                <button class="btn btn-ghost btn-sm" data-inspect-id="${escapeHtml(u._id)}">
                  Inspect
                </button>
                <button class="btn btn-outline btn-sm" data-edit-id="${escapeHtml(u._id)}">
                  Edit
                </button>
                <button class="btn btn-warn btn-sm" data-delete-id="${escapeHtml(u._id)}">
                  Delete
                </button>
              </div>
            </td>
          </tr>
        `;
      })
      .join("");
  };

  // Switch auth tabs
  const setAuthTab = (tab) => {
    const isLogin = tab === "login";
    $("tabLogin").classList.toggle("active", isLogin);
    $("tabRegister").classList.toggle("active", !isLogin);
    $("loginForm").classList.toggle("hidden", !isLogin);
    $("registerForm").classList.toggle("hidden", isLogin);
    clearInlineError("loginError");
    clearInlineError("registerError");
    $("registerSuccess").classList.add("hidden");
  };

  // Switch dashboard tabs
  const setDashTab = (tab) => {
    document.querySelectorAll(".dash-tab").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.tab === tab);
    });
    $("panelProfile").classList.toggle("hidden", tab !== "profile");
    $("panelUsers").classList.toggle("hidden", tab !== "users");
    $("panelSecurity").classList.toggle("hidden", tab !== "security");

    if (tab === "users" && state.currentUser?.role === "ADMIN") {
      loadUsers();
    }
    if (tab === "security") {
      updateCookieProof();
    }
  };

  // Live password checklist on register
  const updatePasswordChecklist = (val) => {
    const rules = {
      len: val.length >= 8,
      upper: /[A-Z]/.test(val),
      lower: /[a-z]/.test(val),
      special: /[^A-Za-z0-9\s]/.test(val),
    };
    document.querySelectorAll("#regPwChecklist li").forEach((li) => {
      li.classList.toggle("pass", Boolean(rules[li.dataset.rule]));
    });
  };

  // Modal helpers
  const openEditModal = (user) => {
    clearInlineError("modalError");
    $("modalTargetId").value = user._id;
    $("modalUserId").textContent = user._id;
    $("modalName").value = user.name || "";
    $("modalEmail").value = user.email || "";
    $("modalAge").value = user.age ?? "";
    $("modalRole").value = user.role || "USER";
    $("modalPassword").value = "";
    $("editModal").dataset.orig = JSON.stringify({
      name: user.name,
      email: user.email,
      age: Number(user.age),
      role: user.role,
    });
    $("editModal").classList.remove("hidden");
  };

  const closeEditModal = () => $("editModal").classList.add("hidden");

  const openDeleteModal = (user) => {
    state.pendingDeleteUser = user;
    $("deleteUserLabel").textContent = `${user.name} (${user.email})`;
    $("deleteModal").classList.remove("hidden");
  };

  const closeDeleteModal = () => {
    state.pendingDeleteUser = null;
    $("deleteModal").classList.add("hidden");
  };

  // Bind all events
  const bindEvents = () => {
    $("healthBtn").addEventListener("click", checkHealth);

    $("tabLogin").addEventListener("click", () => setAuthTab("login"));
    $("tabRegister").addEventListener("click", () => setAuthTab("register"));

    $("regPassword").addEventListener("input", (e) =>
      updatePasswordChecklist(e.target.value)
    );

    // Toggle password visibility buttons
    document.querySelectorAll(".toggle-pw").forEach((btn) => {
      btn.addEventListener("click", () => {
        const input = $(btn.dataset.target);
        const isPw = input.type === "password";
        input.type = isPw ? "text" : "password";
        btn.textContent = isPw ? "Hide" : "Show";
      });
    });

    // Fill seeded admin credentials
    $("fillAdminBtn").addEventListener("click", () => {
      $("loginEmail").value = "admin@example.com";
      $("loginPassword").value = "Admin@12345";
      showToast("Filled seeded Admin credentials");
    });

    // Login submit
    $("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearInlineError("loginError");
      const btn = $("loginSubmitBtn");
      btn.disabled = true;

      const email = $("loginEmail").value.trim();
      const password = $("loginPassword").value;

      const { ok, data } = await apiRequest("POST", "/api/auth/login", {
        email,
        password,
      });

      btn.disabled = false;

      if (ok && data?.data) {
        state.currentUser = data.data;
        $("loginForm").reset();
        renderApp();
        setDashTab("profile");
        showToast(data.message || "Login successful");
        if (state.currentUser.role === "ADMIN") {
          loadUsers();
        }
      } else {
        renderInlineError("loginError", data);
      }
    });

    // Register submit
    $("registerForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearInlineError("registerError");
      $("registerSuccess").classList.add("hidden");
      const btn = $("registerSubmitBtn");
      btn.disabled = true;

      const payload = {
        name: $("regName").value.trim(),
        email: $("regEmail").value.trim(),
        age: $("regAge").value === "" ? undefined : Number($("regAge").value),
        password: $("regPassword").value,
      };

      if ($("spoofRoleCheckbox").checked) {
        payload.role = "ADMIN";
      }

      const { ok, data } = await apiRequest("POST", "/api/auth/register", payload);
      btn.disabled = false;

      if (ok && data?.data) {
        const created = data.data;
        const spoofNote = $("spoofRoleCheckbox").checked
          ? ` Sent role="ADMIN", server enforced role="${created.role}".`
          : "";
        $("registerSuccess").innerHTML = `
          <strong>${escapeHtml(data.message)}</strong> (role: <code>${escapeHtml(created.role)}</code>, no cookie set).${escapeHtml(spoofNote)}
          You can now sign in with <strong>${escapeHtml(created.email)}</strong>.
        `;
        $("registerSuccess").classList.remove("hidden");
        $("loginEmail").value = created.email;
        $("registerForm").reset();
        updatePasswordChecklist("");
        showToast("User registered! Sign in to receive an HttpOnly cookie.");
      } else {
        renderInlineError("registerError", data);
      }
    });

    // Logout
    $("logoutBtn").addEventListener("click", async () => {
      const { ok, data } = await apiRequest("POST", "/api/auth/logout");
      if (ok) {
        state.currentUser = null;
        state.users = [];
        renderApp();
        showToast(data?.message || "Logged out successfully");
      } else {
        showToast(data?.message || "Logout failed", "error");
      }
    });

    // Dashboard tabs
    document.querySelectorAll(".dash-tab").forEach((btn) => {
      btn.addEventListener("click", () => setDashTab(btn.dataset.tab));
    });

    $("refreshSessionBtn").addEventListener("click", () => loadSession({ silent: false }));

    // Copy own ID
    $("copyOwnIdBtn").addEventListener("click", async () => {
      if (!state.currentUser?._id) return;
      try {
        await navigator.clipboard.writeText(state.currentUser._id);
        showToast("Copied User ID to clipboard");
      } catch {
        showToast("Copy failed", "warn");
      }
    });

    // Fetch own profile via GET /api/users/:id
    $("fetchOwnProfileBtn").addEventListener("click", async () => {
      if (!state.currentUser?._id) return;
      const { ok, data } = await apiRequest("GET", `/api/users/${state.currentUser._id}`);
      if (ok && data?.data) {
        state.currentUser = data.data;
        renderApp();
        showToast(data.message || "User fetched successfully");
      } else {
        showToast(data?.message || "Fetch failed", "error");
      }
    });

    // Test empty PATCH
    $("testEmptyPatchBtn").addEventListener("click", async () => {
      if (!state.currentUser?._id) return;
      const { data } = await apiRequest("PATCH", `/api/users/${state.currentUser._id}`, {});
      showToast(`400 Check: ${data?.message || "Done"}`, "warn");
    });

    // Test role escalation as USER
    $("testRoleEscalationBtn").addEventListener("click", async () => {
      if (!state.currentUser?._id) return;
      const { data } = await apiRequest("PATCH", `/api/users/${state.currentUser._id}`, {
        role: "ADMIN",
      });
      showToast(`403 Check: ${data?.message || "Blocked"}`, "warn");
    });

    // Update own profile (partial PATCH)
    $("profileUpdateForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearInlineError("profileUpdateError");
      if (!state.currentUser) return;

      const patch = {};
      const nextName = $("editOwnName").value.trim();
      const nextEmail = $("editOwnEmail").value.trim().toLowerCase();
      const nextAge = Number($("editOwnAge").value);
      const nextPw = $("editOwnPassword").value;

      if (nextName !== state.currentUser.name) patch.name = nextName;
      if (nextEmail !== state.currentUser.email) patch.email = nextEmail;
      if (nextAge !== Number(state.currentUser.age)) patch.age = nextAge;
      if (nextPw !== "") patch.password = nextPw;

      const btn = $("saveProfileBtn");
      btn.disabled = true;
      const { ok, data } = await apiRequest(
        "PATCH",
        `/api/users/${state.currentUser._id}`,
        patch
      );
      btn.disabled = false;

      if (ok && data?.data) {
        state.currentUser = data.data;
        renderApp();
        showToast(data.message || "User updated successfully");
      } else {
        renderInlineError("profileUpdateError", data);
      }
    });

    // Admin table filters & actions
    $("userSearchInput").addEventListener("input", renderUsersTable);
    $("roleFilterSelect").addEventListener("change", renderUsersTable);
    $("reloadUsersBtn").addEventListener("click", loadUsers);

    $("usersTableBody").addEventListener("click", async (e) => {
      const inspectBtn = e.target.closest("[data-inspect-id]");
      if (inspectBtn) {
        const id = inspectBtn.dataset.inspectId;
        const { ok, data } = await apiRequest("GET", `/api/users/${id}`);
        if (ok) showToast(`Fetched ${data?.data?.name || id} (see Live API Log)`);
        return;
      }

      const editBtn = e.target.closest("[data-edit-id]");
      if (editBtn) {
        const user = state.users.find((u) => u._id === editBtn.dataset.editId);
        if (user) openEditModal(user);
        return;
      }

      const deleteBtn = e.target.closest("[data-delete-id]");
      if (deleteBtn) {
        const user = state.users.find((u) => u._id === deleteBtn.dataset.deleteId);
        if (user) openDeleteModal(user);
      }
    });

    // Admin edit modal submit
    $("adminEditForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      clearInlineError("modalError");
      const id = $("modalTargetId").value;
      const orig = JSON.parse($("editModal").dataset.orig || "{}");

      const patch = {};
      const nextName = $("modalName").value.trim();
      const nextEmail = $("modalEmail").value.trim().toLowerCase();
      const nextAge = Number($("modalAge").value);
      const nextRole = $("modalRole").value;
      const nextPw = $("modalPassword").value;

      if (nextName !== orig.name) patch.name = nextName;
      if (nextEmail !== orig.email) patch.email = nextEmail;
      if (nextAge !== orig.age) patch.age = nextAge;
      if (nextRole !== orig.role) patch.role = nextRole;
      if (nextPw !== "") patch.password = nextPw;

      const btn = $("saveModalBtn");
      btn.disabled = true;
      const { ok, data } = await apiRequest("PATCH", `/api/users/${id}`, patch);
      btn.disabled = false;

      if (ok && data?.data) {
        closeEditModal();
        showToast(data.message || "User updated successfully");
        if (state.currentUser && state.currentUser._id === id) {
          state.currentUser = data.data;
          renderApp();
        }
        if (state.currentUser?.role === "ADMIN") {
          loadUsers();
        }
      } else {
        renderInlineError("modalError", data);
      }
    });

    $("closeEditModalBtn").addEventListener("click", closeEditModal);
    $("cancelEditModalBtn").addEventListener("click", closeEditModal);

    // Admin delete confirm
    $("confirmDeleteBtn").addEventListener("click", async () => {
      if (!state.pendingDeleteUser) return;
      const target = state.pendingDeleteUser;
      const { ok, data } = await apiRequest("DELETE", `/api/users/${target._id}`);
      closeDeleteModal();
      if (ok) {
        showToast(data?.message || "User deleted successfully");
        if (state.currentUser && state.currentUser._id === target._id) {
          await loadSession({ silent: true });
        } else {
          loadUsers();
        }
      } else {
        showToast(data?.message || "Delete failed", "error");
      }
    });

    $("closeDeleteModalBtn").addEventListener("click", closeDeleteModal);
    $("cancelDeleteModalBtn").addEventListener("click", closeDeleteModal);

    // USER RBAC Guard live test buttons
    $("userTryGetAllBtn").addEventListener("click", async () => {
      const { status, data } = await apiRequest("GET", "/api/users");
      showToast(`${status}: ${data?.message || "Done"}`, "warn");
    });

    $("userTryOtherProfileBtn").addEventListener("click", async () => {
      const fakeOtherId = "665f1c2e8a1b2c3d4e5f6a7b";
      const targetId =
        state.currentUser?._id === fakeOtherId
          ? "665f1c2e8a1b2c3d4e5f6a7c"
          : fakeOtherId;
      const { status, data } = await apiRequest("GET", `/api/users/${targetId}`);
      showToast(`${status}: ${data?.message || "Done"}`, "warn");
    });

    $("userTryDeleteOwnBtn").addEventListener("click", async () => {
      if (!state.currentUser?._id) return;
      const { status, data } = await apiRequest(
        "DELETE",
        `/api/users/${state.currentUser._id}`
      );
      showToast(`${status}: ${data?.message || "Done"}`, "warn");
    });

    // Security tab cookie check & probe buttons
    $("checkCookieJsBtn").addEventListener("click", () => {
      updateCookieProof();
      showToast("Checked document.cookie — token remains hidden!");
    });

    document.querySelectorAll("[data-probe]").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const [method, path] = btn.dataset.probe.split(" ");
        const { status, data } = await apiRequest(method, path);
        showToast(`${status} ${method} ${path}: ${data?.message || "OK"}`, status >= 400 ? "warn" : "info");
      });
    });

    // Console controls
    $("clearLogsBtn").addEventListener("click", () => {
      state.logs = [];
      renderLogs();
    });

    $("toggleConsoleBtn").addEventListener("click", () => {
      state.consoleCollapsed = !state.consoleCollapsed;
      $("consoleBody").classList.toggle("hidden", state.consoleCollapsed);
      $("toggleConsoleBtn").textContent = state.consoleCollapsed ? "Expand" : "Collapse";
    });

    $("consoleBody").addEventListener("click", (e) => {
      const summary = e.target.closest("[data-log-toggle]");
      if (!summary) return;
      const idx = summary.dataset.logToggle;
      const pre = $(`logJson-${idx}`);
      if (pre) pre.classList.toggle("hidden");
    });
  };

  // Boot
  const init = async () => {
    bindEvents();
    await checkHealth();
    await loadSession({ silent: true });
  };

  init();
})();
