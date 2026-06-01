/**
 * CSC Business Management App Types
 */

export interface Employee {
  id: string;
  name: string;
  mobile: string;
  role: "admin" | "employee";
  status: "active" | "inactive";
  email?: string;
  createdAt?: string;
}

export interface Attendance {
  id: string;
  employeeId: string;
  employeeName: string;
  date: string; // YYYY-MM-DD
  loginTime: string;
  loginLocation?: { lat: number; lng: number };
  logoutTime?: string;
  logoutLocation?: { lat: number; lng: number };
  workingHours?: number;
  status: "On Time" | "Late" | "Absent";
  breaks?: Array<{
    start: string;
    end?: string;
    type: "Lunch" | "Tea" | "Rest" | "Downtime";
  }>;
  idlePeriods?: Array<{
    start: string;
    end?: string;
    reason?: string;
  }>;
  idleHours?: number;
  breakHours?: number;
}

export interface Transaction {
  id: string;
  serviceId: string;
  serviceName: string;
  customerName: string;
  customerMobile: string;
  serviceCharge: number;
  govtFee: number;
  profitMargin: number;
  employeeId: string;
  employeeName: string;
  status: "Pending" | "In Progress" | "Completed";
  paymentMode: "Cash" | "Card" | "UPI";
  paymentStatus: "Unpaid" | "Paid" | "Refunded";
  upiTxnId?: string;
  upiApp?: string;
  documentUrl?: string; // Simulation meta
  documentName?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Feedback {
  id: string;
  transactionId: string;
  customerName: string;
  rating: number; // 1 to 5
  comments: string;
  sentiment: "Positive" | "Neutral" | "Negative";
  employeeId: string;
  employeeName: string;
  createdAt: string;
}

export interface ComplaintReply {
  senderRole: "admin" | "employee" | "customer";
  senderName: string;
  message: string;
  createdAt: string;
}

export interface Complaint {
  id: string;
  ticketId: string; // COMP-XXXX
  customerName: string;
  customerMobile: string;
  title: string;
  description: string;
  status: "Open" | "In Progress" | "Resolved" | "Closed";
  employeeId?: string;
  employeeName?: string;
  replies: ComplaintReply[];
  createdAt: string;
}

export interface Expense {
  id: string;
  amount: number;
  category: string;
  description: string;
  date: string; // YYYY-MM-DD
  createdAt: string;
}

export interface InventoryItem {
  id: string;
  name: string;
  stockIn: number;
  stockOut: number;
  minRequired: number;
  createdAt: string;
}

export interface Loyalty {
  id: string; // Customer Mobile
  customerName: string;
  points: number;
  serviceCount: number;
}

export interface CommissionSummary {
  id: string; // employeeId_YYYY-MM
  employeeId: string;
  employeeName: string;
  month: string; // YYYY-MM
  totalTxnsCount: number;
  totalProfitMargin: number;
  totalPayout: number;
  pdfDataUrl: string; // Base64 PDF string
  createdAt: string; // ISO date-time string
}

export interface InventoryAlert {
  id: string;
  itemId: string;
  itemName: string;
  currentStock: number;
  minRequired: number;
  recipientEmail: string;
  emailSubject: string;
  emailBody: string;
  status: "SENT" | "PENDING";
  createdAt: string;
}


export interface EmployeeTask {
  id: string;
  title: string;
  description: string;
  status: "Pending" | "In Progress" | "Completed";
  priority: "Low" | "Medium" | "High";
  employeeId: string;
  employeeName: string;
  dueDate?: string; // YYYY-MM-DD
  notes?: string;
  customerName?: string;
  customerMobile?: string;
  createdAt: string;
  updatedAt: string;
}

export interface EmployeeEmail {
  id: string;
  employeeId: string;
  employeeName: string;
  recipientEmail: string;
  subject: string;
  body: string;
  totalRevenue: number;
  completedTasksCount: number;
  averageRating: number;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  status: "SENT" | "PENDING";
  createdAt: string;
}

export interface CashClosingEntry {
  id: string;
  employeeId: string;
  employeeName: string;
  closingDate: string; // YYYY-MM-DD
  ledgerCashAmount: number; // expected cash from system database records for today
  actualCashAmount: number; // actual counted physical cash in hand
  discrepancy: number; // difference (actualCashAmount - ledgerCashAmount)
  denominations: {
    r500: number;
    r200: number;
    r100: number;
    r50: number;
    r20: number;
    r10: number;
    r5: number;
    coins: number;
  };
  otherPayments: {
    upiCount: number;
    upiVolume: number;
    cardCount: number;
    cardVolume: number;
  };
  explanation?: string; // notes describing difference if discrepancies exist
  completedAt: string;
}

