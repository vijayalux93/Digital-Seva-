export interface CSCServicePreset {
  id: string;
  name: string;
  defaultCharge: number;
  defaultGovFee: number;
  description: string;
}

export const PREDEFINED_SERVICES: CSCServicePreset[] = [
  {
    id: "aadhaar",
    name: "Aadhaar Services",
    defaultCharge: 150,
    defaultGovFee: 50,
    description: "Biometric status, demographics update, address validation, printout."
  },
  {
    id: "pan",
    name: "PAN Card Services",
    defaultCharge: 200,
    defaultGovFee: 107,
    description: "New application, corrections, re-print, linking with Aadhaar."
  },
  {
    id: "passport",
    name: "Passport Services",
    defaultCharge: 2000,
    defaultGovFee: 1500,
    description: "Fresh passport booking, renewal, correction, document checks."
  },
  {
    id: "voter_id",
    name: "Voter ID Services",
    defaultCharge: 80,
    defaultGovFee: 20,
    description: "New card epic print, enrollment, corrections, migration request."
  },
  {
    id: "pf_services",
    name: "PF Services (Provident Fund)",
    defaultCharge: 250,
    defaultGovFee: 50,
    description: "EPF withdrawal, balance inquiry, KYC update, transfer claim."
  },
  {
    id: "scholarship",
    name: "Scholarship Services",
    defaultCharge: 100,
    defaultGovFee: 0,
    description: "State & National Scholarship portal submissions, document scans."
  },
  {
    id: "eshram",
    name: "E-Shram Card Services",
    defaultCharge: 60,
    defaultGovFee: 0,
    description: "Unorganized worker database, card generation, benefits tracker."
  },
  {
    id: "insurance",
    name: "Insurance Services",
    defaultCharge: 400,
    defaultGovFee: 250,
    description: "Two-wheeler, health, PMJJBY, PMSBY renewals and registrations."
  },
  {
    id: "banking",
    name: "Banking Services (AEPS / Mini ATM)",
    defaultCharge: 50,
    defaultGovFee: 10,
    description: "Aadhaar enabled cash withdrawal, deposit, check-book, transfer."
  },
  {
    id: "income_cert",
    name: "Income Certificate",
    defaultCharge: 150,
    defaultGovFee: 30,
    description: "Revenue department application, income declaration certificate."
  },
  {
    id: "caste_cert",
    name: "Caste Certificate",
    defaultCharge: 150,
    defaultGovFee: 30,
    description: "Community and caste certificate verification application."
  },
  {
    id: "residence_cert",
    name: "Residence Certificate (Domicile)",
    defaultCharge: 150,
    defaultGovFee: 30,
    description: "Proof of residence local verification certificate filing."
  },
  {
    id: "ration_card",
    name: "Ration Card Services",
    defaultCharge: 120,
    defaultGovFee: 20,
    description: "Add members, address change, food department supply book application."
  },
  {
    id: "tickets",
    name: "Train/Air Ticket Booking",
    defaultCharge: 180,
    defaultGovFee: 60,
    description: "IRCTC reservation, flight bookings, general boarding ticket."
  },
  {
    id: "bills",
    name: "Utility Bill Payments",
    defaultCharge: 50,
    defaultGovFee: 5,
    description: "Electricity, water, gas, gas cylinder LPG, broadband, mobile."
  },
  {
    id: "other",
    name: "Other CSC Services",
    defaultCharge: 100,
    defaultGovFee: 20,
    description: "Photocopy, laminated card prints, custom affidavits registration."
  }
];
