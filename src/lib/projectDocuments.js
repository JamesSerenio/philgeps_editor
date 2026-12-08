import { getBidderCompany } from './bidderCompanies'

export const projectDocuments = [
  {
    id: 'contents',
    title: 'Table of Contents',
    template: 'TABLE OF CONTENTS.pdf',
  },
  {
    id: 'ongoing',
    title: 'Statement of Ongoing Government & Private Contracts',
    template: 'Statement of Ongoing Government and Private Contracts,.pdf',
  },
  {
    id: 'slcc',
    title: 'SLCC',
  },
  {
    id: 'nfcc',
    title: 'NFCC',
    template: 'NFCC_Template.pdf',
  },
  {
    id: 'technical',
    title: 'Technical Specifications',
    section: 'technical_specs',
    template: 'Technical Specifications.pdf',
  },
  {
    id: 'bidSecurity',
    title: 'Bid Securing Declaration',
    section: 'bid_security',
  },
  {
    id: 'schedule',
    title: 'Schedule of Requirements / Production Delivery Schedule',
    section: 'schedule_requirements',
    template: 'Production Delivery Schedule.pdf',
  },
  {
    id: 'manpower',
    title: 'Manpower Requirements',
    template: 'Manpower Requirements.pdf',
  },
  {
    id: 'omnibus',
    title: 'Omnibus Sworn Statement',
    section: 'omnibus',
  },
  {
    id: 'afterSales',
    title: 'After-Sales Service Certificate',
    template: 'After Sales.pdf',
  },
  {
    id: 'warranty',
    title: 'Certificate of Product Warranty',
    template: 'Warranty.pdf',
  },
  {
    id: 'bidForm',
    title: 'Bid Form',
    template: 'BID FORM.pdf',
  },
  {
    id: 'priceSchedule',
    title: 'Price Schedule for Goods',
    template: 'PRICE SCHEDULE FOR GOODS.pdf',
  },
  {
    id: 'summary',
    title: 'Summary of Bid Prices',
    template: 'SUMMARY OF BID PRICES.pdf',
  },

  {
  id: 'secretaryCertificate',
  title: "SECRETARY'S CERTIFICATE",
  section: null,
},

]
export const specialPowerOfAttorneyFilename = 'Special Power of Attorney.pdf'

export function authorizationDocumentTitle(setup) {
  return getBidderCompany(setup).id === 'MEGA_PLUTO'
    ? 'Special Power of Attorney'
    : "SECRETARY'S CERTIFICATE"
}
