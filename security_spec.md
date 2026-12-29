# Stella Security Specification

## 1. Data Invariants
1. Every document under `/users/{userId}` is readable and writable exclusively by the authenticated, email-verified user whose `request.auth.uid == userId`.
2. No PII (`email`, `phone`, `address`) is stored in Firestore profile documents; email is read directly from Firebase Auth.
3. Every `Thread` belongs to `/users/{userId}/threads/{threadId}` with immutable `userId` and `createdAt == request.time`.
4. Every `Message` belongs to `/users/{userId}/threads/{threadId}/messages/{messageId}`, requires the parent thread to exist and be owned by `userId`, and keeps `userId`, `threadId`, `role`, and `createdAt` immutable.
5. `attachments` never contain base64 payloads and are bounded to at most 6 items; `sources` are bounded to at most 10 items.
6. All `allow list` queries enforce `resource.data.userId == request.auth.uid`.
7. All document IDs match `^[a-zA-Z0-9_\\-]+$` and are at most 128 characters.

## 2. Dirty Dozen Attack Payloads
1. **Cross-user profile read**: User B attempts `get /users/userA`. Expected: `PERMISSION_DENIED`.
2. **Unverified email write**: User A (`email_verified: false`) writes `/users/userA`. Expected: `PERMISSION_DENIED`.
3. **Shadow field on profile create**: User A creates `/users/userA` with extra `isAdmin: true`. Expected: `PERMISSION_DENIED`.
4. **Owner UID spoofing on thread create**: User A creates `/users/userA/threads/t1` with `userId: "userB"`. Expected: `PERMISSION_DENIED`.
5. **ID poisoning on thread create**: User A creates `/users/userA/threads/${"a".repeat(200)}`. Expected: `PERMISSION_DENIED`.
6. **Client-forged timestamp on thread create**: User A creates thread with `createdAt: "2020-01-01T00:00:00Z"`. Expected: `PERMISSION_DENIED`.
7. **Immutable field mutation on thread update**: User A changes `userId` or `createdAt` on `/users/userA/threads/t1`. Expected: `PERMISSION_DENIED`.
8. **Shadow field on thread update**: User A updates thread with `{ title: "Hi", ghost: 1 }`. Expected: `PERMISSION_DENIED`.
9. **Oversized thread title**: User A updates thread with `title: "x".repeat(81)`. Expected: `PERMISSION_DENIED`.
10. **Orphaned message create**: User A creates message under non-existent parent thread `missing`. Expected: `PERMISSION_DENIED`.
11. **Role tampering on message update**: User A updates an existing message's `role` from `"assistant"` to `"user"`. Expected: `PERMISSION_DENIED`.
12. **Unbounded array / invalid type on message create**: User A creates message with `attachments` of length 7 or `content` over 20,000 chars. Expected: `PERMISSION_DENIED`.
