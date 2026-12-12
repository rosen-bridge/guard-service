---
'guard-service': minor
---

Call the CORS callback once and match `api.allowedOrigins` exactly. Replace host names with full origins, including any non-default port. For example, `http://localhost` does not match `http://localhost:3000`.
