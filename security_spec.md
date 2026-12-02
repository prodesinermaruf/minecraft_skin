# Security Specification — SKINFORGE AI Firestore Rules

## Data Invariants
1. Every document under `/users/{userId}`, `/users/{userId}/skins/{skinId}`, and `/users/{userId}/history/{historyId}` belongs strictly to the authenticated user matching `userId == request.auth.uid` with `email_verified == true`.
2. `ownerId` is immutable after creation and must always equal `request.auth.uid`.
3. `createdAt` is immutable and must equal `request.time` on creation; `updatedAt` must equal `request.time` on creation and update.
4. All IDs (`userId`, `skinId`, `historyId`) match `^[a-zA-Z0-9_-]+$` and `size() <= 128`.
5. `pngDataUrl` must start with `data:image/png;base64,` and remain `<= 32768` bytes to prevent document bloat / Denial of Wallet.
6. `palette` array is strictly bounded (`size() >= 1 && size() <= 16`) and validated for string elements.
7. Every write enforces `keys().hasAll(...)` and `keys().hasOnly(...)` on create, and `affectedKeys().hasOnly(...)` + full entity validation on update.

## Dirty Dozen Payloads (Must All Return PERMISSION_DENIED)
1. Unauthenticated read or write on `/users/{uid}`.
2. User A attempting to read or list `/users/{userB}/skins`.
3. User A attempting to create a skin under `/users/{userA}/skins/{skinId}` with `ownerId: userB`.
4. User A attempting to create a skin with unverified email (`email_verified: false`).
5. User A injecting a shadow field (`isAdmin: true`) during skin creation.
6. User A attempting to mutate `ownerId` or `createdAt` during an update.
7. User A supplying a client-forged `createdAt` timestamp not equal to `request.time`.
8. User A supplying a 1MB `pngDataUrl` exceeding the 32KB cap.
9. User A supplying an invalid `pngDataUrl` (e.g. `javascript:alert(1)` or `data:text/html,...`).
10. User A supplying an unbounded `palette` array (`17` items) or non-string first element (`[123]`).
11. User A injecting a malformed/oversized `skinId` containing `/` or >128 chars.
12. User A attempting to update an immutable `/users/{uid}/history/{historyId}` record.
