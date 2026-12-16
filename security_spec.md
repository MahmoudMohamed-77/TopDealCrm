# Top Deal Hub — Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Verified Identity Required**: Every read and write requires `request.auth != null && request.auth.token.email_verified == true`.
2. **No Self-Assigned Privileges**: Only CEO (`topdealrealestate1@gmail.com`) or an active `CEO`/`ADMIN` member in `/team_members/{myEmailKey}` can create or update `/team_members/*`, `/unit_unlocks/*`, `/sales_allocations/*`, `/sales_forms/*`, `/monthly_dashboards/*`, or `/app_meta/*`.
3. **Unit Owner Phone PII Isolation**: `/units/{unitId}` never stores owner phone numbers. Owner contact details live strictly in `/units/{unitId}/private/contact`, which is unreadable to Sales unless `/unit_unlocks/{unitId}__{myEmailKey}` exists.
4. **Lead, Task & Evaluation Scoping**: Sales agents can list, get, and update feedback/status ONLY on `/leads/{leadId}` and `/sales_tasks/{taskId}` assigned to them. Team Leaders (`org_role == 'TEAM_LEADER'`) are scoped strictly to their `team_id` (`abdo` or `farah`), while Sales Manager (`org_role == 'SALES_MANAGER'`), `ADMIN`, and `CEO` access all teams including `independent` reps.
5. **Terminal State Locking**: Once a `/phone_requests/{requestId}` document moves from `PENDING` to `APPROVED` or `REJECTED`, no subsequent update is permitted.
6. **Strict Schema & Server Timestamps**: Every create/update validates allowed keys (`hasOnly`), string `.size()` limits, bounded list sizes, valid document IDs (`^[a-zA-Z0-9_\-]+$`), and server `request.time`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unverified Admin Spoof**: `email: "topdealrealestate1@gmail.com"`, `email_verified: false` reading `/team_members` -> DENIED.
2. **Self-Role Escalation**: Sales user writing `{ role: "CEO", allowed_pages: ["permissions"] }` to `/team_members/{ownKey}` -> DENIED.
3. **PII Blanket Read on Team**: Sales user calling `list` on `/team_members` or `get` on another colleague's `/team_members/{otherKey}` -> DENIED.
4. **Unauthorized Unit Owner Phone Read**: Sales user without unlock grant calling `get` on `/units/unit_1/private/contact` -> DENIED.
5. **Private Vault List Scrape**: Any user calling `list` on `/units/unit_1/private` -> DENIED.
6. **Self-Issuing Unit Unlock Grant**: Sales user creating `/unit_unlocks/unit_1__sales_topdeal_com` -> DENIED.
7. **Orphaned Phone Request**: Sales user creating `/phone_requests/req_bad` pointing to non-existent `unit_id: "ghost_unit"` -> DENIED.
8. **Pre-Approved Phone Request Forgery**: Sales user creating `/phone_requests/req_forge` with `status: "APPROVED"` -> DENIED.
9. **Terminal Phone Request Re-Open**: Admin attempting to update an already `APPROVED` `/phone_requests/{id}` back to `PENDING` -> DENIED.
10. **Cross-Agent Lead Scraping**: Sales A listing `/leads` without scoping to `assigned_sales_email == salesA` or reading Sales B's lead -> DENIED.
11. **Shadow Field Injection**: Creating/updating a `/leads/{id}` doc with an unexpected ghost key `{ isSuperAdmin: true }` -> DENIED (`hasOnly` check).
12. **ID Poisoning & Client Timestamp Spoofing**: Creating `/units/bad..id$$$` or passing a forged `created_at` instead of `request.time` -> DENIED.
