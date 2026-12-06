import { defineAuth } from '@aws-amplify/backend';

/**
 * Email sign-in with Amazon Cognito.
 * - Email verification: Cognito sends a verification code on sign-up for email sign-in.
 * - Password recovery: email-only recovery (resetPassword / confirmResetPassword on the client).
 * - Password policy is applied on the user pool in amplify/backend.ts.
 *
 * Roles are NOT Cognito attributes. A user's role is stored server-side in the
 * UserProfile model and is checked by the booking-ops function on every call.
 */
export const auth = defineAuth({
  loginWith: {
    email: true,
  },
  accountRecovery: 'EMAIL_ONLY',
});
