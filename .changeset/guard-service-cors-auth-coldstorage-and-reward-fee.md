---
'guard-service': patch
---

- Fix double callback invocation and substring origin matching in `apiServer` CORS middleware
- Guard missing cold-storage token threshold configuration in `TransactionVerifier.verifyColdStorageTransaction`
- Avoid emitting zero-amount token network-fee outputs in `EventOrder.eventTokenRewardOrder`
- Use constant-time comparison (`crypto.timingSafeEqual`) for API key and TSS API key validation
