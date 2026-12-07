import { api, setSession } from "../api.js";
import { escapeHtml, showToast } from "../ui.js";

export function renderAuthView(container, mode = "login", onAuthenticated) {
  let activeMode = mode === "register" ? "register" : "login";
  let selectedRole = "USER";
  let errorMessage = "";
  let submitting = false;

  function render() {
    container.innerHTML = `
      <div class="auth-page">
        <div class="auth-card">
          <div class="auth-tabs">
            <button
              type="button"
              class="auth-tab ${activeMode === "login" ? "active" : ""}"
              data-mode="login"
            >
              Sign In
            </button>
            <button
              type="button"
              class="auth-tab ${activeMode === "register" ? "active" : ""}"
              data-mode="register"
            >
              Register
            </button>
          </div>

          ${
            activeMode === "login"
              ? `
            <h2>Sign In</h2>
            <p class="subtitle">Enter your credentials to continue.</p>
          `
              : `
            <h2>Register</h2>
            <p class="subtitle">Create a User or Admin account.</p>
          `
          }

          ${errorMessage ? `<div class="alert alert-error">${escapeHtml(errorMessage)}</div>` : ""}

          <form id="auth-form">
            ${
              activeMode === "register"
                ? `
              <div class="form-group">
                <label for="full_name">Full Name</label>
                <input
                  id="full_name"
                  name="full_name"
                  type="text"
                  class="form-control"
                  placeholder="e.g., Priya Sharma"
                  required
                  minlength="2"
                />
              </div>
            `
                : ""
            }

            <div class="form-group">
              <label for="email">Email Address</label>
              <input
                id="email"
                name="email"
                type="email"
                class="form-control"
                placeholder="name@company.com"
                required
                autocomplete="email"
              />
            </div>

            <div class="form-group">
              <label for="password">Password</label>
              <input
                id="password"
                name="password"
                type="password"
                class="form-control"
                placeholder="${activeMode === "register" ? "Minimum 6 characters" : "Enter your password"}"
                required
                minlength="${activeMode === "register" ? 6 : 1}"
                autocomplete="${activeMode === "register" ? "new-password" : "current-password"}"
              />
            </div>

            ${
              activeMode === "register"
                ? `
              <div class="form-group">
                <label>Account Role</label>
                <div class="role-selector">
                  <label class="role-option ${selectedRole === "USER" ? "selected" : ""}">
                    <input type="radio" name="role" value="USER" ${selectedRole === "USER" ? "checked" : ""} />
                    <span class="role-option-title">USER</span>
                    <span class="role-option-desc">View assigned datasets (read-only)</span>
                  </label>
                  <label class="role-option ${selectedRole === "ADMIN" ? "selected" : ""}">
                    <input type="radio" name="role" value="ADMIN" ${selectedRole === "ADMIN" ? "checked" : ""} />
                    <span class="role-option-title">ADMIN</span>
                    <span class="role-option-desc">Manage datasets &amp; access rules</span>
                  </label>
                </div>
              </div>
            `
                : ""
            }

            <button type="submit" class="btn btn-primary btn-block" ${submitting ? "disabled" : ""}>
              ${
                submitting
                  ? "Please wait..."
                  : activeMode === "login"
                  ? "Sign In"
                  : "Create Account"
              }
            </button>
          </form>
        </div>
      </div>
    `;

    container.querySelectorAll(".auth-tab").forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextMode = btn.dataset.mode;
        if (nextMode !== activeMode) {
          activeMode = nextMode;
          errorMessage = "";
          window.location.hash = nextMode === "register" ? "#/register" : "#/login";
          render();
        }
      });
    });

    container.querySelectorAll('input[name="role"]').forEach((radio) => {
      radio.addEventListener("change", (e) => {
        selectedRole = e.target.value;
        container.querySelectorAll(".role-option").forEach((card) => {
          card.classList.toggle("selected", card.querySelector("input").value === selectedRole);
        });
      });
    });

    const form = container.querySelector("#auth-form");
    form?.addEventListener("submit", async (e) => {
      e.preventDefault();
      errorMessage = "";
      submitting = true;

      const formData = new FormData(form);
      const email = String(formData.get("email") || "").trim();
      const password = String(formData.get("password") || "");

      try {
        let res;
        if (activeMode === "register") {
          const full_name = String(formData.get("full_name") || "").trim();
          const role = String(formData.get("role") || selectedRole);
          res = await api.register({ full_name, email, password, role });
          showToast(`Account created as ${res.user.role}.`, "success");
        } else {
          res = await api.login({ email, password });
          showToast(`Signed in as ${res.user.full_name}.`, "success");
        }

        setSession(res.access_token, res.user);
        onAuthenticated(res.user);
      } catch (err) {
        submitting = false;
        errorMessage = err.message || "Authentication failed.";
        render();
      }
    });
  }

  render();
}
