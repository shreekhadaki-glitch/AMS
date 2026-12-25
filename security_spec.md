# Security Specification — Presence Student Attendance

## 1. Data Invariants
1. Every document across `users`, `classes`, `students`, `sessions`, and `sessions/{sessionId}/records` belongs exclusively to a verified authenticated educator (`ownerId == request.auth.uid` and `request.auth.token.email_verified == true`).
2. `students` cannot be created unless the referenced `classes/{classId}` document exists and is owned by `request.auth.uid`.
3. `sessions` cannot be created unless the referenced `classes/{classId}` document exists and is owned by `request.auth.uid`.
4. `sessions/{sessionId}/records/{studentId}` uses the Master Gate: parent `sessions/{sessionId}` must exist and belong to `request.auth.uid`, and `sessionId` / `studentId` fields must match the document path wildcards.
5. `ownerId`, `createdAt`, `classId`, `sessionId`, and `studentId` are immutable after creation.
6. All `createdAt`, `updatedAt`, and `markedAt` timestamps must equal `request.time`.
7. Once a session reaches terminal state `status == "completed"`, further updates to the session document are rejected.
8. Compact student reference photos (`facePhotoDataUrl`) are strictly bounded to `<= 32000` characters to prevent oversized document attacks.

## 2. Dirty Dozen Adversarial Payloads
1. **Unverified email write**: `classes/c1` create with `email_verified: false` → `PERMISSION_DENIED`.
2. **Identity spoofing**: `classes/c1` create with `ownerId: "victim-uid"` → `PERMISSION_DENIED`.
3. **Ghost shadow field**: `classes/c1` create with extra `isAdmin: true` → `PERMISSION_DENIED`.
4. **Path ID poisoning**: `classes/bad$id!...` create with invalid ID characters or length > 128 → `PERMISSION_DENIED`.
5. **Orphaned student**: `students/s1` create referencing a missing or foreign `classId` → `PERMISSION_DENIED`.
6. **Oversized face blob**: `students/s1` create with 40,000-char `facePhotoDataUrl` → `PERMISSION_DENIED`.
7. **Forged timestamp**: `classes/c1` create with client timestamp instead of `request.time` → `PERMISSION_DENIED`.
8. **Blanket cross-user list**: `students` list query without `ownerId == request.auth.uid` → `PERMISSION_DENIED`.
9. **Immutable owner mutation**: `classes/c1` update altering `ownerId` → `PERMISSION_DENIED`.
10. **Terminal session overwrite**: `sessions/ses1` update when existing `status == "completed"` → `PERMISSION_DENIED`.
11. **Invalid enum poisoning**: `sessions/ses1/records/s1` create with `status: "hacked"` → `PERMISSION_DENIED`.
12. **Foreign subcollection write**: `sessions/ses-victim/records/s1` create under another educator's session → `PERMISSION_DENIED`.

## 3. Collection Relationship Map
- Master root: `users/{userId}` (owner-only profile).
- Owned parent: `classes/{classId}` (`ownerId`).
- Dependent roster: `students/{studentId}` (`ownerId`, `classId` → `classes/{classId}`).
- Dependent sessions: `sessions/{sessionId}` (`ownerId`, `classId` → `classes/{classId}`).
- Subcollection records: `sessions/{sessionId}/records/{studentId}` (Master Gate → `sessions/{sessionId}`).
