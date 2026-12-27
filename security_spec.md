# Campus Chat Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Identity Isolation**: Users may only create/update their own public profile (`/users/{uid}`), private PII (`/users/{uid}/private/info`), and contacts (`/users/{uid}/contacts/{contactUid}`). Email and preferences live strictly in `private/info`.
2. **Unique Handles**: `/usernames/{handle}` may only be claimed if it does not already exist, matches `^[a-z0-9_]{3,20}$`, and `uid == request.auth.uid`.
3. **Chat Membership Master Gate**: All reads and writes to `/chats/{chatId}/messages/{messageId}` and `/chats/{chatId}/attachments/{attachmentId}` require the caller to be in the parent chat's `memberIds`.
4. **Tiered Moderation**: Only `owner`, `admin`, or `moderator` in `/chats/{chatId}/members/{uid}` can pin or soft-delete another member's message, or edit group announcements.
5. **Small Inline Attachment Cap**: Inline attachments in `/chats/{chatId}/attachments/{attId}` are capped at `450,000` characters (`dataUrl`) and `ownerId == request.auth.uid`.
6. **Terminal Game State Locking**: Once a `/games/{gameId}` document reaches `status == 'finished'`, no further client updates are permitted.
7. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must match `request.time`.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Spoofed Sender**: Write message to `/chats/c1/messages/m1` with `senderId: "victim_uid"`. -> `PERMISSION_DENIED`
2. **Shadow Field Injection**: Update `/users/{uid}` adding `isAdmin: true`. -> `PERMISSION_DENIED`
3. **PII Leak Read**: Non-owner reads `/users/{victim}/private/info`. -> `PERMISSION_DENIED`
4. **Unauthorized Chat List**: Signed-in non-member lists `/chats` without `memberIds array-contains uid`. -> `PERMISSION_DENIED`
5. **Oversized Attachment**: Write attachment with `dataUrl` length `950000`. -> `PERMISSION_DENIED`
6. **Poisoned Doc ID**: Create `/chats/bad$id%20!!!` -> `PERMISSION_DENIED`
7. **Non-member Message Read**: Outsider gets `/chats/privateChat/messages/m1`. -> `PERMISSION_DENIED`
8. **Mutating Finished Game**: Update `/games/g1` after `status == 'finished'`. -> `PERMISSION_DENIED`
9. **Fake Timestamp**: Create event with `createdAt` set to a client past date instead of `request.time`. -> `PERMISSION_DENIED`
10. **Moderator Privilege Escalation**: Regular member tries to change their role in `/chats/{chatId}/members/{uid}` to `'owner'`. -> `PERMISSION_DENIED`
11. **Unverified Alert Spoof**: Create alert under another user with `fromUid: "someone_else"`. -> `PERMISSION_DENIED`
12. **Blanket User List Scraping**: Unauthenticated read on `/users/{uid}`. -> `PERMISSION_DENIED`
