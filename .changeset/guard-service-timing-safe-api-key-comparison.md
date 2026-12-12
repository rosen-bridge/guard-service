---
'guard-service': patch
---

Use constant-time comparison (`crypto.timingSafeEqual`) for API key and TSS API key validation, guard malformed salted hashes missing salt or hash segments, reject non-string `api-key` header values, and reject empty or unset TSS API keys
