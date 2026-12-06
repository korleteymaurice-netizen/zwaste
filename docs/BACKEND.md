# zwaste backend (AWS Amplify Gen 2)

Status: **implemented in code, type-checked, unit-tested locally. Not deployed. Not run against AWS.**
Deployment waits for review and explicit approval.

## What is verified and what is not

| Item | Status |
| --- | --- |
| Frontend typecheck (`npm run typecheck`) | passing |
| Frontend unit tests, 14 domain tests (`npx vitest run src`) | passing |
| Backend typecheck (`npm run typecheck:amplify`) | passing |
| Backend unit and authorization tests, 37 (`npx vitest run amplify`), against an in-memory store with the same conditional-write semantics as DynamoDB | passing |
| Mutation check: removing the duplicate-slot guard makes 2 tests fail | confirmed |
| Production build (`npm run build`) | passing |
| Playwright end-to-end flows in local demo mode (two scripts, 13 + 11 steps) | passing, no console errors |
| `npx ampx sandbox` / CDK synth against AWS | **not run** |
| Cognito sign-up, confirmation, reset, sign-in in a real pool | **not run** |
| Integration tests (`tests/integration`) against a deployed sandbox | **written, skipped until env vars are set, not run** |
| S3 presigned POST and GET, real bucket | **not run** |

## Architecture

```
Browser (React, unchanged visual design)
  src/data/store.ts        one API for pages; dispatches to local demo or remote
  src/data/remote.ts       Amplify Auth, Data client, media upload
        |
        |  Cognito user pool (email sign-in, email verification, email recovery)
        |  AppSync GraphQL (Amplify Data)
        v
  Amplify Data schema (amplify/data/resource.ts)
     - reads: owner / authenticated rules
     - writes: NONE allowed from clients; every write is a custom mutation
        |
        v
  Lambda "booking-ops" (amplify/functions/booking-ops)
     - all writes, role and ownership checks, lifecycle rules, price from server
     - DynamoDB TransactWriteItems with conditional writes
     - presigned S3 POST / GET
        |                         |
        v                         v
  DynamoDB tables           S3 bucket (zwasteMedia)
  (one per model)           collector-media/<sub>/...   readable by signed-in users
                            booking-photos/<bookingId>/... private, presigned GET only
```

### Why a Lambda handles writes

Amplify Data is AppSync with DynamoDB. It has no relational joins and no multi-item transactions
for ordinary models. Booking creation must write a booking, a slot lock and a history event
together, and the slot lock must be checked atomically. So each critical write is one custom
mutation handled by one function that runs a DynamoDB transaction. The client never writes
to a model table directly.

### Files

| File | Purpose |
| --- | --- |
| `amplify/backend.ts` | Wires auth, data, storage and the function; grants table and bucket access; sets the password policy |
| `amplify/auth/resource.ts` | Email sign-in, email-only account recovery, verification by email code |
| `amplify/data/resource.ts` | Models, enums, custom mutations, and read rules |
| `amplify/storage/resource.ts` | `zwasteMedia` bucket with the `collector-media/*` read rule |
| `amplify/functions/booking-ops/ops.ts` | All operation logic, written against small `Store` and `MediaPort` interfaces |
| `amplify/functions/booking-ops/dynamo-store.ts` | DynamoDB implementation of `Store` |
| `amplify/functions/booking-ops/s3-media.ts` | S3 implementation of `MediaPort` |
| `amplify/functions/booking-ops/handler.ts` | AppSync resolver router; maps domain error codes to messages |
| `amplify/functions/booking-ops/memory-store.ts` | In-memory `Store` for tests |
| `amplify/functions/booking-ops/ops.test.ts` | 37 tests: roles, ownership, transitions, stale writes, slots, reviews, media |
| `src/data/backend.ts` | Loads `amplify_outputs.json` if present; configures Amplify |
| `src/data/remote.ts` | Client calls, snapshot refresh, auth flows, media upload |
| `tests/integration/backend.integration.test.ts` | Gated tests against a deployed backend |

The domain rules (`src/domain/*`) are shared by the browser and the Lambda. The Lambda imports
`booking.ts`, `validation.ts`, `phone.ts`, `time.ts` and `money.ts` directly, so both sides use the same code.

## Data model

| Model | Key fields | Read rule |
| --- | --- | --- |
| UserProfile | id = Cognito sub, role, fullName, phone | owner (sub) |
| Collector | id = sub of the owner, businessName, contact, categories, serviceAreas, availability, verificationStatus, profileImageKey, coverImageKey | authenticated |
| ServiceArea | collectorId, neighbourhood | authenticated |
| Service | collectorId, name, category, pricingType, price, active | authenticated |
| Booking | residentSub, collectorSub, serviceId, date, time, price, priceStatus, status, photoCount | owner (residentSub, collectorSub) |
| BookingEvent | bookingId, from/to status, actor | owner (both parties) |
| BookingPhoto | bookingId, s3Key, residentSub, collectorSub | owner (both parties) |
| Review | bookingId, residentSub, collectorId, rating, comment | authenticated |
| Notification | userSub, title, message, read | owner (userSub) |

Lock items live in the Booking and Review tables, with ids such as `SLOT#<collectorId>#<date>#<time>`
and `REVIEWLOCK#<bookingId>`. They are removed when their booking is rejected or cancelled.

`UploadTarget` is a custom return type for presigned POST details.

## Authorization design

**Roles are stored server-side.** Cognito has no role attribute. A user's role is written once
into `UserProfile` by `registerProfile` and cannot change afterwards. The role is never taken
from a client request.

**Identity comes from the token.** The Lambda reads the caller from `event.identity.sub`
(set by AppSync from the verified Cognito token). Client-supplied user ids are ignored.

**Collector operations need a Collector row whose id equals the caller's sub.** Services, profile
edits and media commits all check this.

**Verification status is never taken from client input.** `upsertCollector` keeps the existing value.

**Prices come from the Service record.** A client price is ignored. Quotes must come from the
collector who owns the booking and only while the booking is `PENDING` and `awaiting_quote`.

**Transitions use the domain table.** `authorizeTransition` checks role and ownership first
(FORBIDDEN), then the lifecycle (INVALID_STATE). `acceptanceError` checks availability and price
status. Each write uses `expect: { status: from }`, so a stale update fails with CONFLICT.

**Reviews:** only the resident of a COMPLETED booking, once, enforced by a `REVIEWLOCK#` item.

**Media:**
- Uploads are issued only by `requestMediaUpload`. It enforces type (JPEG, PNG, WebP), size
  (5 MB) and a key prefix tied to the caller or the booking.
- Presigned POST has a 600 s expiry and `content-length-range` and `Content-Type` conditions.
- Commits check that the object exists (`head`) and that the key sits under the caller's own prefix.
- Booking photos are never listed or read directly. `getMediaUrl` returns a 300 s GET URL only to
  the booking's resident or assigned collector. Collector media uses a 3600 s URL and is visible to
  signed-in users, as the spec's public profiles require.
- A booking holds at most 5 photos. The count check is a soft check: two simultaneous uploads
  could slightly exceed it. Tighten with a conditional counter if that matters.

**Clients have no write rules.** No model grants create, update or delete to a client.

## Booking lifecycle and time rules

- PENDING → ACCEPTED → SCHEDULED → IN_PROGRESS → COMPLETED; REJECTED and CANCELLED are terminal.
  The transition table is the one in `src/domain/booking.ts`.
- Dates are checked in Africa/Accra on the server, with the server clock.
- Duplicate active bookings for the same collector, date and time are blocked by the slot lock in the
  same transaction as the booking.

## Deploy (not run; for after approval)

```bash
npm install
npm run typecheck:all
npm test

# Personal cloud sandbox (creates resources in your AWS account)
npx ampx sandbox --profile <aws-profile> --region <region>

# Write amplify_outputs.json for the frontend
npx ampx generate outputs --app-id <app-id> --branch <branch> --profile <aws-profile>

# Integration tests against the sandbox
ZWASTE_OUTPUTS=./amplify_outputs.json ZWASTE_RESIDENT_EMAIL=... ZWASTE_RESIDENT_PASS=... \
ZWASTE_COLLECTOR_EMAIL=... ZWASTE_COLLECTOR_PASS=... ZWASTE_OTHER_EMAIL=... ZWASTE_OTHER_PASS=... \
npx vitest run tests/integration

# Hosted branch (Amplify Hosting, after review)
git push origin <branch>   # with Amplify Hosting connected to the repository
```

`amplify_outputs.json` identifies resources but holds no secrets. It is git-ignored anyway.

## Console actions needed (after approval)

1. Connect the repository in Amplify Hosting and select the branch.
2. Check that Cognito sends verification and reset emails. The default SES sandbox only sends to
   verified addresses. For real users, verify a sender identity in SES and move SES out of sandbox.
3. Confirm the Lambda `booking-ops` runtime and memory in the Lambda console after deploy.
4. Create test users (one resident, two collectors) for the integration tests. Confirm their emails.
5. Set a budget alarm in AWS Budgets before the first deploy.

## Potential costs

Amounts change, so check the AWS pricing pages before you deploy. The main drivers:

- Cognito has a free tier for monthly active users, after which it charges per user.
- AppSync and DynamoDB are on-demand. Cost follows request and storage volume, and is near zero at
  prototype traffic.
- Lambda and S3 are usage-based and very small at prototype traffic.
- SES charges per email. Sandbox mode is free but limited.
- Amplify Hosting charges for build minutes and hosted bandwidth.

## Remaining work

1. **Deploy to a sandbox and run the integration tests.** Until then, the AWS side is unverified.
2. **Verify unconfirmed API details at sandbox time:**
   - `backend.storage.resources.bucket` (the grant and env var in `amplify/backend.ts`) with the Gen 2 release installed.
   - `event.identity.sub` in the AppSync resolver event shape in `handler.ts`.
   - `runtime: 22` for `defineFunction`. It is not set yet, so the default runtime is used.
3. **Tighten the integration tests.** Two cases contain placeholders (`as never` in the service filter, and
   the "other collector" case, which skips when no foreign booking exists). Seed fixtures before relying on them.
4. **Photo count race.** Replace the soft 5-photo check with a conditional counter if the limit is strict.
5. **Notification delivery.** Notifications are stored and readable by their owner. Email or push delivery is not built.
6. **Reschedule requests** and the **verification process** are not implemented (see the README).
7. **Frontend remote paths** (sign-up confirmation, password reset, profile completion, photo upload) are
   written and type-checked, but not exercised against Cognito or S3.
8. **Pagination.** Lists load everything the caller can see. Add `nextToken` handling before real volume.
