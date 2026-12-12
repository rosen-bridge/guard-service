---
'guard-service': minor
---

Require API key authentication (`authenticateKey`) on `PUT /health/parameter/:paramId`. Compatibility / Rollout Order: `rosen-bridge/ui` (`dev@e146285e`, `apps/guard/src/app/health/page.tsx` `handleCheckNow`) currently sends `PUT /health/parameter/:paramId` without an `Api-Key` header and does not reset its `checking` state on `403`. Update `rosen-bridge/ui` first (or deploy in coordination) to send `Api-Key` and reset `checking` in `finally`/`catch` before rolling out this change.
