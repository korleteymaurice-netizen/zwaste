import { defineStorage } from '@aws-amplify/backend';

/**
 * Media bucket. Clients may only READ collector media (profile and cover images).
 * All uploads go through the booking-ops function, which issues short-lived
 * presigned POST policies after checking ownership and file type/size.
 * Booking photographs have no client access rule: they are private and are
 * read only through getMediaUrl, which checks the booking's owners.
 */
export const storage = defineStorage({
  name: 'zwasteMedia',
  access: (allow) => ({
    'collector-media/*': [allow.authenticated.to(['read'])],
  }),
});
