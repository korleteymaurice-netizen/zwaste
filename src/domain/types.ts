export type Role = 'resident' | 'collector';

export const WASTE_CATEGORIES = [
  'household',
  'commercial',
  'recyclable',
  'bulky',
  'construction',
] as const;
export type WasteCategory = (typeof WASTE_CATEGORIES)[number];

export const WASTE_CATEGORY_LABELS: Record<WasteCategory, string> = {
  household: 'Household waste',
  commercial: 'Commercial waste',
  recyclable: 'Recyclable waste',
  bulky: 'Bulky waste',
  construction: 'Construction waste',
};

export type Availability = 'available' | 'temporarily_unavailable' | 'unavailable';

export type VerificationStatus = 'unverified' | 'pending' | 'verified';

export type PricingType = 'fixed' | 'quote';

export const BOOKING_STATUSES = [
  'PENDING',
  'ACCEPTED',
  'SCHEDULED',
  'IN_PROGRESS',
  'COMPLETED',
  'REJECTED',
  'CANCELLED',
] as const;
export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export interface User {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: Role;
  createdAt: string;
}

export interface Collector {
  id: string;
  userId: string;
  businessName: string;
  contactName: string;
  phone: string;
  email: string;
  description: string;
  categories: WasteCategory[];
  /** Neighbourhoods the collector serves, e.g. "East Legon". */
  serviceAreas: string[];
  operatingHours: string;
  availability: Availability;
  verificationStatus: VerificationStatus;
  registrationNumber?: string;
  /** Storage keys for the business images. Set only on the live service. */
  profileImageKey?: string | null;
  coverImageKey?: string | null;
  /** True for clearly-labelled sample listings created by "Load sample listings". */
  isSample: boolean;
  createdAt: string;
}

export interface Service {
  id: string;
  collectorId: string;
  name: string;
  category: WasteCategory;
  description: string;
  limitations: string;
  pricingType: PricingType;
  /** GH₵ amount. Null when pricingType is 'quote'. */
  price: number | null;
  active: boolean;
}

export interface Booking {
  id: string;
  residentId: string;
  collectorId: string;
  serviceId: string;
  collectionAddress: string;
  neighbourhood: string;
  wasteCategory: WasteCategory;
  quantity: string;
  /** YYYY-MM-DD in Africa/Accra. */
  collectionDate: string;
  /** HH:mm, 24-hour. */
  collectionTime: string;
  /** GH₵ amount. Null while awaiting a quote. */
  price: number | null;
  priceStatus: 'fixed' | 'awaiting_quote';
  status: BookingStatus;
  instructions: string;
  createdAt: string;
  updatedAt: string;
}

export interface BookingEvent {
  id: string;
  bookingId: string;
  previousStatus: BookingStatus | null;
  newStatus: BookingStatus;
  changedByUserId: string;
  createdAt: string;
}

export interface Review {
  id: string;
  bookingId: string;
  residentId: string;
  collectorId: string;
  rating: number;
  comment: string;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  read: boolean;
  createdAt: string;
}
