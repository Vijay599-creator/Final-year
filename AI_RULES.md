# PM-JAY SecureTrust — AI Rules

## Tech stack

- **Unified portal:** `task-2-bis/frontend/` is the main UI. It uses React 19, TypeScript, Vite 6, and React Router; routes live in `src/main.tsx`.
- **BIS UI:** Tailwind CSS 4 and `src/styles.css` handle styling, Lucide provides icons, and React Hook Form with Zod handles form state and validation.
- **BIS API:** `task-2-bis/backend/` uses Java 21 and Maven with Spring Boot, Spring MVC, Spring Security, Jakarta Bean Validation, and Spring Data JPA.
- **Standalone SecureTrust UI:** `frontend/` uses React 18, JavaScript/JSX, Vite 5, plain CSS, Axios, and Lucide. The unified portal also embeds SecureTrust components from this package.
- **SecureTrust API:** `backend/` uses Node.js and Express 4. SimpleWebAuthn handles passkeys; Express middleware handles request validation, security headers, and rate limiting.
- **Persistence:** PostgreSQL is the target. SecureTrust uses `pg` in PostgreSQL mode and `mysql2` for existing MySQL deployments. BIS maintains separate Flyway locations. In unified mode keep both schemas in the same database instance and engine. Keep synthetic fixtures separate from PostgreSQL schema migrations.
- **Testing:** SecureTrust backend tests use Node's built-in `node:test`; BIS browser workflows use Playwright.

## Library and implementation rules

- **UI and routing:** Add BIS screens as TypeScript React components and register routes in `task-2-bis/frontend/src/main.tsx`. Reuse React hooks and existing UI patterns. Use shared CSS classes and tokens from `styles.css`, Tailwind utilities in BIS where helpful, and `lucide-react` for icons in both UIs. Keep standalone SecureTrust in JSX and plain CSS; don't add Tailwind, React Router, shadcn/ui, or Radix there by default. Don't add a second UI kit or state manager to either frontend without a clear need.
- **Forms and validation:** Use `react-hook-form` with Zod through `@hookform/resolvers/zod` for new multi-field BIS forms. Keep simple inputs in local React state. Validate requests on the server with Jakarta Bean Validation in BIS and `express-validator` in SecureTrust; browser validation is only for UX.
- **HTTP:** Use the native `fetch` wrapper in `task-2-bis/frontend/src/api.ts` for BIS requests and the shared Axios instance in `frontend/src/services/api.js` for SecureTrust requests, including embedded SecureTrust UI. Preserve the existing CSRF and cookie/session handling; don't create parallel HTTP clients.
- **Authentication and security:** Use `@simplewebauthn/browser` and `@simplewebauthn/server` through the existing passkey modules. In SecureTrust, use `bcryptjs` for password hashing, `jsonwebtoken` through the existing session code, `helmet` for security headers, and `express-rate-limit` for throttling. Use built-in `node:crypto` and browser Web Crypto for cryptographic primitives, not the npm `crypto` package. Preserve HttpOnly cookies and server-side role checks in Express and Spring Security; don't store session tokens in browser storage.
- **Database:** Use parameterized queries through the shared SecureTrust pool and transaction helper. Keep SQL text repository-owned and pass input as bound values. Use Spring Data JPA repositories, `JdbcClient`, and service transactions in BIS. Add a new migration in the owning backend rather than editing an applied migration or adding a second ORM.
- **QR and PDFs:** Use the existing `qrcode` integrations for QR rendering, `jsqr` through the shared SecureTrust scanner for image decoding, and Apache PDFBox for BIS PDF generation. Keep verification and authorization on the server.
- **Tests and dependencies:** Add `node:test` coverage for SecureTrust API or service changes and Playwright coverage for BIS user flows. Use synthetic fixtures and disposable databases. Declare dependencies in the package or Maven module that owns the code, and reuse existing libraries before adding new ones.
