import { type ClientSchema, a, defineData } from '@aws-amplify/backend';
import { bookingOps } from '../functions/booking-ops/resource';

/**
 * Data model for zwaste.
 *
 * Amplify Data is AppSync over DynamoDB. It has no relational joins and no
 * multi-item transactions in the schema, so:
 *  - Reads use owner and authenticated rules declared here.
 *  - Every write is a custom mutation handled by booking-ops, which uses
 *    DynamoDB TransactWriteItems with conditional writes (see docs/backend.md).
 *  - Clients have no create/update/delete rules on any model.
 *
 * Ownership fields (residentSub, collectorSub, userSub, sub) hold Cognito user
 * subs. They are set by booking-ops only, never taken from client input.
 */
const ROLES = ['resident', 'collector'] as const;
const AVAILABILITY = ['available', 'temporarily_unavailable', 'unavailable'] as const;
const VERIFICATION = ['unverified', 'pending', 'verified'] as const;
const PRICING = ['fixed', 'quote'] as const;
const PRICE_STATUS = ['fixed', 'awaiting_quote'] as const;
const BOOKING_STATUS = ['PENDING', 'ACCEPTED', 'SCHEDULED', 'IN_PROGRESS', 'COMPLETED', 'REJECTED', 'CANCELLED'] as const;

const schema = a.schema({

  UserProfile: a
    .model({
      sub: a.string().required(),
      role: a.enum(ROLES),
      fullName: a.string().required(),
      phone: a.string().required(),
    })
    .authorization((allow) => [allow.ownerDefinedIn('sub').to(['read'])]),

  Collector: a
    .model({
      businessName: a.string().required(),
      contactName: a.string(),
      phone: a.string().required(),
      email: a.string(),
      description: a.string().required(),
      categories: a.string().array().required(),
      serviceAreas: a.string().array().required(),
      operatingHours: a.string(),
      availability: a.enum(AVAILABILITY),
      verificationStatus: a.enum(VERIFICATION),
      registrationNumber: a.string(),
      isSample: a.boolean().required(),
      profileImageKey: a.string(),
      coverImageKey: a.string(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  ServiceArea: a
    .model({
      collectorId: a.string().required(),
      neighbourhood: a.string().required(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  Service: a
    .model({
      collectorId: a.string().required(),
      name: a.string().required(),
      category: a.string().required(),
      description: a.string(),
      limitations: a.string(),
      pricingType: a.enum(PRICING),
      price: a.float(),
      active: a.boolean().required(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  Booking: a
    .model({
      residentSub: a.string().required(),
      collectorSub: a.string().required(),
      collectorId: a.string().required(),
      serviceId: a.string().required(),
      collectionAddress: a.string().required(),
      neighbourhood: a.string().required(),
      wasteCategory: a.string().required(),
      quantity: a.string().required(),
      collectionDate: a.string().required(),
      collectionTime: a.string().required(),
      price: a.float(),
      priceStatus: a.enum(PRICE_STATUS),
      status: a.enum(BOOKING_STATUS),
      instructions: a.string(),
      photoCount: a.integer(),
    })
    .authorization((allow) => [
      allow.ownerDefinedIn('residentSub').to(['read']),
      allow.ownerDefinedIn('collectorSub').to(['read']),
    ]),

  BookingEvent: a
    .model({
      bookingId: a.string().required(),
      residentSub: a.string().required(),
      collectorSub: a.string().required(),
      previousStatus: a.enum(BOOKING_STATUS),
      newStatus: a.enum(BOOKING_STATUS),
      changedByUserSub: a.string().required(),
    })
    .authorization((allow) => [
      allow.ownerDefinedIn('residentSub').to(['read']),
      allow.ownerDefinedIn('collectorSub').to(['read']),
    ]),

  BookingPhoto: a
    .model({
      bookingId: a.string().required(),
      s3Key: a.string().required(),
      residentSub: a.string().required(),
      collectorSub: a.string().required(),
    })
    .authorization((allow) => [
      allow.ownerDefinedIn('residentSub').to(['read']),
      allow.ownerDefinedIn('collectorSub').to(['read']),
    ]),

  Review: a
    .model({
      bookingId: a.string().required(),
      residentSub: a.string().required(),
      collectorId: a.string().required(),
      rating: a.integer().required(),
      comment: a.string().required(),
    })
    .authorization((allow) => [allow.authenticated().to(['read'])]),

  Notification: a
    .model({
      userSub: a.string().required(),
      title: a.string().required(),
      message: a.string().required(),
      read: a.boolean().required(),
    })
    .authorization((allow) => [allow.ownerDefinedIn('userSub').to(['read'])]),

  UploadTarget: a.customType({
    key: a.string().required(),
    url: a.string().required(),
    fields: a.json().required(),
  }),

  // Custom mutations: every write goes through booking-ops.
  registerProfile: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('UserProfile'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  upsertCollector: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('Collector'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  upsertService: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('Service'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  archiveService: a
    .mutation()
    .arguments({ serviceId: a.string().required() })
    .returns(a.ref('Service'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  createBooking: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('Booking'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  transitionBooking: a
    .mutation()
    .arguments({ bookingId: a.string().required(), to: a.string().required() })
    .returns(a.ref('Booking'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  provideQuote: a
    .mutation()
    .arguments({ bookingId: a.string().required(), amount: a.float().required() })
    .returns(a.ref('Booking'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  createReview: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('Review'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  markNotificationRead: a
    .mutation()
    .arguments({ notificationId: a.string().required() })
    .returns(a.ref('Notification'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  requestMediaUpload: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('UploadTarget'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  commitCollectorMedia: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('Collector'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  commitBookingPhoto: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.ref('BookingPhoto'))
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),

  getMediaUrl: a
    .mutation()
    .arguments({ input: a.json().required() })
    .returns(a.string())
    .authorization((allow) => [allow.authenticated()])
    .handler(a.handler.function(bookingOps)),
});

export type Schema = ClientSchema<typeof schema>;

export const data = defineData({
  schema,
  authorizationModes: {
    defaultAuthorizationMode: 'userPool',
  },
});
