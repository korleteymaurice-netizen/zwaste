/**
 * Validation rules shared by the browser (immediate feedback) and the trusted
 * server-side operations (authoritative). Each validator returns an error
 * message, or null when the input is acceptable.
 */
import { isGhanaPhone } from './phone';
import { isNotPastDate } from './time';
import type { PricingType, WasteCategory } from './types';

export function validateEmail(email: string): string | null {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ? null : 'Enter a valid email address.';
}

export function validateFullName(name: string): string | null {
  return name.trim().length >= 2 ? null : 'Enter your full name.';
}

export function validatePhone(phone: string): string | null {
  return isGhanaPhone(phone) ? null : 'Enter a Ghanaian phone number, for example 024 123 4567.';
}

export interface CollectorValidationInput {
  businessName: string;
  phone: string;
  description: string;
  categories: WasteCategory[];
  serviceAreas: string[];
}

export function validateCollectorInput(input: CollectorValidationInput): string | null {
  if (input.businessName.trim().length < 2) return 'Enter your business name.';
  if (!isGhanaPhone(input.phone)) return 'Enter a Ghanaian phone number, for example 024 123 4567.';
  if (input.categories.length === 0) return 'Select at least one waste category you support.';
  const areas = input.serviceAreas.map((a) => a.trim()).filter(Boolean);
  if (areas.length === 0) return 'Add at least one neighbourhood you serve.';
  if (input.description.trim().length < 20) return 'Describe your business in at least 20 characters.';
  return null;
}

export interface ServiceValidationInput {
  name: string;
  pricingType: PricingType;
  price: number | null;
}

export function validateServiceInput(input: ServiceValidationInput): string | null {
  if (input.name.trim().length < 2) return 'Enter a service name.';
  if (input.pricingType === 'fixed') {
    if (input.price === null || !(input.price > 0)) return 'Enter a price in GH₵ greater than zero for fixed-price services.';
  } else if (input.price !== null) {
    return 'Quote-based services should not have a fixed price.';
  }
  return null;
}

export interface BookingValidationInput {
  collectionAddress: string;
  quantity: string;
  collectionDate: string;
  collectionTime: string;
}

/** Checks the fields a resident supplies. Service/collector ownership is checked separately. */
export function validateBookingFields(input: BookingValidationInput, now: Date = new Date()): string | null {
  if (input.collectionAddress.trim().length < 5) return 'Enter the full collection address.';
  if (input.quantity.trim().length === 0) return 'Estimate the quantity or size of the waste.';
  if (!isNotPastDate(input.collectionDate, now)) return 'Choose today or a later date.';
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(input.collectionTime)) return 'Choose a collection time.';
  return null;
}

export function validateReview(rating: number, comment: string): string | null {
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return 'Choose a rating from 1 to 5 stars.';
  if (comment.trim().length < 5) return 'Write a few words about your experience.';
  return null;
}

export function validateQuote(amount: number): string | null {
  return amount > 0 ? null : 'Enter a quotation greater than zero.';
}
