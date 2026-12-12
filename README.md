# 02-MERN-JWT-AUTH-EXERCISE — T.I.M.E AuthVault

Standalone MERN Full Stack authentication & Role-Based Access Control (RBAC) web application implementing **JWT Authentication with Secure HttpOnly Cookies** (T.I.M.E MERN FSD — Exercise 02).

## Features

- **JWT in `HttpOnly` Cookies**: Stateless JWT (`{ id }` payload only) stored strictly in a `token` cookie with `httpOnly: true`, `sameSite: "strict"`, `maxAge: 1d`, and `secure: true` in production. Never returned in response bodies or stored in `localStorage`.
- **Role-Based Access Control (`USER` & `ADMIN`)**:
  - `protect` middleware reads the cookie token, verifies signature/expiry, and reloads the user from MongoDB on every request.
  - `authorizeRoles("ADMIN")` guards admin-only endpoints.
  - `ownProfileOrAdmin` restricts `GET`/`PATCH /api/users/:id` to the user's own profile or an `ADMIN`.
- **Secure Admin Seeding**: Public registration ignores any `role` field and always assigns `USER`. The single initial `ADMIN` is created with the one-time `scripts/createAdmin.js` script.
- **Interactive Web UI (`public/`)**: Same-origin dashboard with Sign In / Register forms, password strength meter, role-spoof & RBAC testers, Admin User Directory, live `document.cookie` XSS proof, and a real-time API Activity Log.

## Quick Start

1. **Install dependencies**
   ```bash
   npm install
   ```

2. **Configure `.env`** (copy from `.env.example` and generate a strong secret):
   ```bash
   node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
   ```

3. **Seed the initial ADMIN user (one-time)**
   ```bash
   node scripts/createAdmin.js
   ```
   *(Remove `ADMIN_PASSWORD` from `.env` afterwards.)*

4. **Start the server**
   ```bash
   npm start
   ```
   Open [http://localhost:5000](http://localhost:5000).

## API Endpoints

| Method | Route | Access | Success |
| --- | --- | --- | --- |
| `GET` | `/health` | Public | `200` |
| `POST` | `/api/auth/register` | Public | `201` |
| `POST` | `/api/auth/login` | Public | `200` |
| `POST` | `/api/auth/logout` | Logged in | `200` |
| `GET` | `/api/auth/me` | Logged in | `200` |
| `GET` | `/api/users` | `ADMIN` only | `200` |
| `GET` | `/api/users/:id` | Own profile or `ADMIN` | `200` |
| `PATCH` | `/api/users/:id` | Own profile or `ADMIN` | `200` |
| `DELETE` | `/api/users/:id` | `ADMIN` only | `200` |
