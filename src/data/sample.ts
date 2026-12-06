/**
 * Clearly labelled sample listings for exploring the marketplace.
 * These are not real businesses, have no reviews, and are flagged isSample
 * so the UI always labels them. Do not present them as genuine customers or
 * verified providers.
 */
import type { Collector, Service, User } from '../domain/types';

export const SAMPLE_OWNER_USERS: Omit<User, 'id' | 'createdAt'>[] = [
  { email: 'sample-greenhaulers@zwaste.example', fullName: 'Sample Owner — Green Haulers', phone: '024 000 0001', role: 'collector' },
  { email: 'sample-osuroutes@zwaste.example', fullName: 'Sample Owner — Osu Routes', phone: '024 000 0002', role: 'collector' },
  { email: 'sample-madinacoop@zwaste.example', fullName: 'Sample Owner — Madina Co-op', phone: '024 000 0003', role: 'collector' },
];

export const SAMPLE_COLLECTORS: {
  key: string;
  ownerEmail: string;
  collector: Omit<Collector, 'id' | 'userId' | 'createdAt'>;
}[] = [
  {
    key: 'green-haulers',
    ownerEmail: 'sample-greenhaulers@zwaste.example',
    collector: {
      businessName: 'Green Haulers (sample)',
      contactName: 'Sample contact',
      phone: '024 000 0001',
      email: 'sample-greenhaulers@zwaste.example',
      description: 'Sample listing: a household and recyclables collector serving East Legon and Spintex.',
      categories: ['household', 'recyclable', 'bulky'],
      serviceAreas: ['East Legon', 'Spintex'],
      operatingHours: 'Mon–Sat, 07:00–17:00',
      availability: 'available',
      verificationStatus: 'unverified',
      isSample: true,
    },
  },
  {
    key: 'osu-routes',
    ownerEmail: 'sample-osuroutes@zwaste.example',
    collector: {
      businessName: 'Osu Routes (sample)',
      contactName: 'Sample contact',
      phone: '024 000 0002',
      email: 'sample-osuroutes@zwaste.example',
      description: 'Sample listing: household and commercial bin collection for Osu and Dansoman.',
      categories: ['household', 'commercial'],
      serviceAreas: ['Osu', 'Dansoman'],
      operatingHours: 'Mon–Fri, 06:30–15:30',
      availability: 'available',
      verificationStatus: 'unverified',
      isSample: true,
    },
  },
  {
    key: 'madina-coop',
    ownerEmail: 'sample-madinacoop@zwaste.example',
    collector: {
      businessName: 'Madina Recycle Co-op (sample)',
      contactName: 'Sample contact',
      phone: '024 000 0003',
      email: 'sample-madinacoop@zwaste.example',
      description: 'Sample listing: recyclables and construction debris for Madina and Tema Community 1.',
      categories: ['recyclable', 'construction'],
      serviceAreas: ['Madina', 'Tema Community 1'],
      operatingHours: 'Tue–Sat, 08:00–16:00',
      availability: 'temporarily_unavailable',
      verificationStatus: 'unverified',
      isSample: true,
    },
  },
];

export const SAMPLE_SERVICES: { collectorKey: string; service: Omit<Service, 'id' | 'collectorId'> }[] = [
  {
    collectorKey: 'green-haulers',
    service: {
      name: 'Weekly household bin pickup',
      category: 'household',
      description: 'Standard household bin collection, once per collection slot.',
      limitations: 'Up to one standard wheelie bin per collection.',
      pricingType: 'fixed',
      price: 60,
      active: true,
    },
  },
  {
    collectorKey: 'green-haulers',
    service: {
      name: 'Recyclables pickup',
      category: 'recyclable',
      description: 'Sorted plastics, paper and cans, bagged or in crates.',
      limitations: 'Clean, sorted recyclables only.',
      pricingType: 'fixed',
      price: 45,
      active: true,
    },
  },
  {
    collectorKey: 'green-haulers',
    service: {
      name: 'Bulky item removal',
      category: 'bulky',
      description: 'Furniture and large household items. Priced after the team sees the items.',
      limitations: 'Items must fit through the collection access point.',
      pricingType: 'quote',
      price: null,
      active: true,
    },
  },
  {
    collectorKey: 'osu-routes',
    service: {
      name: 'Household bin collection',
      category: 'household',
      description: 'Weekly household bin collection on your chosen day.',
      limitations: 'Standard household waste only.',
      pricingType: 'fixed',
      price: 40,
      active: true,
    },
  },
  {
    collectorKey: 'osu-routes',
    service: {
      name: 'Commercial bin service',
      category: 'commercial',
      description: 'Shop and office bin collection, scheduled with the business.',
      limitations: 'Hazardous or medical waste is not accepted.',
      pricingType: 'fixed',
      price: 150,
      active: true,
    },
  },
  {
    collectorKey: 'madina-coop',
    service: {
      name: 'Recyclables collection',
      category: 'recyclable',
      description: 'Sorted recyclables collected for the co-op’s processing route.',
      limitations: 'Clean, sorted recyclables only.',
      pricingType: 'fixed',
      price: 35,
      active: true,
    },
  },
  {
    collectorKey: 'madina-coop',
    service: {
      name: 'Construction debris removal',
      category: 'construction',
      description: 'Small renovation debris. Quoted after an on-site assessment.',
      limitations: 'No asbestos or hazardous materials.',
      pricingType: 'quote',
      price: null,
      active: true,
    },
  },
];
