# zwaste — A cleaner way forward

zwaste is a two-sided waste collection marketplace for Ghana. Residents find collectors who serve their neighbourhood, compare prices, request a collection and follow it through to completion. Collectors publish services, set prices and areas, and manage incoming requests.

## Status

- **Frontend:** complete for the marketplace flows. It runs in two modes:
  - **Local demo** (default, no backend): data is kept on the device. Sample listings can be loaded to explore.
  - **Live backend** (when `amplify_outputs.json` is present): sign-in, data and photos go to AWS Amplify.
- **Backend (AWS Amplify Gen 2):** implemented and type-checked, with 37 unit and authorization tests passing against an in-memory store. **Not deployed and not run against AWS yet.** See [docs/BACKEND.md](docs/BACKEND.md) for what is verified and what is not.

## Run it

```bash
npm install
npm run dev              # local development (local demo mode)
npm test                 # domain and backend unit tests
npm run typecheck        # frontend typecheck
npm run typecheck:amplify  # backend typecheck
npm run build            # typecheck and production build to dist/
npm run preview          # serve the production build
```

Click **Load sample listings** on the Find page to explore the demo. Sample collectors are labelled "Sample listing" everywhere they appear, have no reviews, and are not real businesses.

Integration tests run only against a deployed backend. See the deploy section in [docs/BACKEND.md](docs/BACKEND.md).

## Configure AWS and deploy the backend

Prerequisites: Node.js 20 or later, an AWS account, and the AWS CLI with a named profile (`aws configure --profile <name>`).
Never put AWS keys in this repository. Use the CLI profile or environment variables from your shell.

```bash
npm install
npm run typecheck:all      # frontend and backend typecheck
npm test                   # unit and authorization tests (no AWS needed)

# Deploy a personal cloud sandbox (creates resources in your account)
npx ampx sandbox --profile <aws-profile> --region <region>

# In a second terminal, write amplify_outputs.json for the frontend
npx ampx generate outputs --profile <aws-profile>

npm run dev                # the app now uses the live backend
```

Without `amplify_outputs.json` the app runs in local demo mode.

For a hosted branch, connect the repository in Amplify Hosting and select the branch. Then review the console steps in
[docs/BACKEND.md](docs/BACKEND.md) before deploying. Integration tests need the environment variables described in
`tests/integration/backend.integration.test.ts`. They are skipped until those are set.

Status: the backend has not been deployed or exercised against AWS yet. See docs/BACKEND.md for what is verified.

## What works

- **Residents:** sign up with role selection, search and filter collectors, view profiles with services and reviews, request a collection with a price breakdown, see My bookings, follow a booking timeline, cancel a pending or scheduled booking, and review a completed booking once.
- **Collectors:** a separate workspace. Requests can be accepted, rejected, or quoted (quote first, then accept). The schedule moves each booking through confirm → start → complete. Services can be added, edited, hidden, or archived. The business profile, profile picture and cover image can be updated.
- **Booking rules:** PENDING → ACCEPTED → SCHEDULED → IN_PROGRESS → COMPLETED, with REJECTED and CANCELLED. Past dates are refused (Africa/Accra time). Duplicate active bookings for the same collector, date and time are blocked. Every change is written to the booking history.
- **Server-side (live mode):** roles, ownership, transitions, prices and slot conflicts are enforced by one backend function, not by the browser. Client-supplied prices and roles are ignored.
- **Community impact:** completed collections, active collectors, neighbourhoods served, and waste categories collected, all calculated from records.
- **Design:** the editorial brand system (forest, ivory, amber, DM Serif Display, DM Sans), Lucide icons, visible focus states, labelled form fields, and touch targets of at least 44px.

## Architecture

```
src/
  domain/      Pure business rules, shared by the browser and the backend function
  data/        One API for the pages. local.ts = demo; remote.ts = Amplify (Cognito, AppSync, S3)
  components/  Design-system primitives, layout, media upload
  pages/       Resident, collector, and auth screens
amplify/
  auth/ data/ storage/   Amplify Gen 2 resources
  functions/booking-ops  The only write path in live mode
tests/integration/       Gated tests for a deployed backend
docs/BACKEND.md          Backend design, authorization, deploy and remaining work
```

## Not yet done

1. **Deployment.** The backend has not been deployed to AWS. Deployment waits for review and approval.
2. **Live verification.** Sign-up, confirmation, password recovery, and photo upload have not been exercised against Cognito or S3.
3. **Notifications.** Notifications are stored, but there is no delivery (email or push) and only a limited screen.
4. **Reschedule requests** from the spec are not implemented.
5. **Verification.** No verification process exists, so no verified badge is shown. This is intentional.
6. **Imagery.** No licensed photographs are included, so the hero uses typography and colour only.
7. **Optional AI assistant (Amazon Bedrock), CloudWatch monitoring, and SNS/EventBridge notifications.** Not implemented.
8. **Competition deliverables.** The GitHub repository, evidence of the Amplify skill in the AWS Agent Toolkit, and the under-three-minute demo video have not been produced.

## Security notes

- No AWS credentials, keys, or `.env` files are in this repository. `amplify_outputs.json` is git-ignored.
- Fonts load from Google Fonts. Remove that link if you need to self-host.
