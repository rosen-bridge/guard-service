---
'guard-service': patch
---

Fix double callback invocation and substring origin matching in `apiServer` CORS middleware. Compatibility note: `api.allowedOrigins` entries now use exact origin membership (`scheme://host[:port]`); host-only entries that previously matched via substring `.includes()` are now rejected.
