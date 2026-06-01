import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { collection, doc, setDoc, getDocs, query } from "firebase/firestore";
import { Employee, Transaction } from "../types";

// Standard rates and thresholds mirroring the tracker
export interface ServiceRateConfig {
  serviceId: string;
  name: string;
  percent: number;
}

export const DEFAULT_SERVICE_RATES: ServiceRateConfig[] = [
  { serviceId: "passport", name: "Passport Application", percent: 15 },
  { serviceId: "insurance", name: "Insurance Premium Payment", percent: 20 },
  { serviceId: "banking", name: "AePS & Micro-ATM Cash Banking", percent: 12 },
  { serviceId: "pan", name: "PAN Card Registration", percent: 12 },
  { serviceId: "pf_services", name: "EPFO PF Claim submission", percent: 15 },
  { serviceId: "other", name: "Unified General Services", percent: 10 },
];

export const DEFAULT_THRESHOLDS = {
  volumeCount: 5,
  volumeBonus: 200,
  marginAmount: 1500,
  marginBonus: 350,
};

/**
 * Calculates commission and milestone rewards for a specific employee and set of transactions.
 */
export function calculateEmployeePerformance(
  emp: Employee,
  monthYear: string, // "YYYY-MM"
  transactions: Transaction[]
) {
  // Filter transactions handled by this operator, completed, and settled in the target month (UTC / local)
  const monthlyTxns = transactions.filter((tx) => {
    if (tx.employeeId !== emp.id) return false;
    if (tx.paymentStatus !== "Paid") return false;
    
    // Check if tx date is matching YYYY-MM
    // tx.createdAt is ISO string
    const txDate = new Date(tx.createdAt);
    if (isNaN(txDate.getTime())) return false;
    const yyyy = txDate.getFullYear();
    const mm = String(txDate.getMonth() + 1).padStart(2, "0");
    return `${yyyy}-${mm}` === monthYear;
  });

  let baseCommission = 0;
  let totalRevenue = 0;
  let profitMarginGenerated = 0;

  monthlyTxns.forEach((tx) => {
    const rateConfig = DEFAULT_SERVICE_RATES.find((r) => r.serviceId === tx.serviceId) || 
                       DEFAULT_SERVICE_RATES.find((r) => r.serviceId === "other") || 
                       { percent: 10 };
    
    const rateCoeff = rateConfig.percent / 100;
    const txProfit = tx.profitMargin || 0;
    
    baseCommission += txProfit * rateCoeff;
    totalRevenue += (tx.serviceCharge || 0) + (tx.govtFee || 0);
    profitMarginGenerated += txProfit;
  });

  const reachedMilestones: string[] = [];
  let milestoneBonus = 0;

  if (monthlyTxns.length >= DEFAULT_THRESHOLDS.volumeCount && DEFAULT_THRESHOLDS.volumeCount > 0) {
    milestoneBonus += DEFAULT_THRESHOLDS.volumeBonus;
    reachedMilestones.push(`Txn Volume milestone (>= ${DEFAULT_THRESHOLDS.volumeCount} transactions)`);
  }

  if (profitMarginGenerated >= DEFAULT_THRESHOLDS.marginAmount && DEFAULT_THRESHOLDS.marginAmount > 0) {
    milestoneBonus += DEFAULT_THRESHOLDS.marginBonus;
    reachedMilestones.push(`Profit Margin milestone (>= INR ${DEFAULT_THRESHOLDS.marginAmount} generated)`);
  }

  const totalPayout = Math.round(baseCommission) + milestoneBonus;

  return {
    transactions: monthlyTxns,
    totalTxnsCount: monthlyTxns.length,
    totalRevenue,
    totalProfitMargin: profitMarginGenerated,
    baseCommissionEarned: Math.round(baseCommission),
    milestoneBonus,
    totalPayout,
    reachedMilestones,
  };
}

/**
 * Generates an extremely stylized and detailed PDF report using jsPDF & autoTable.
 * Returns a jsPDF document instance.
 */
export function generateCommissionPDF(
  emp: Employee,
  monthYear: string,
  performance: ReturnType<typeof calculateEmployeePerformance>
): jsPDF {
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  const [year, monthNum] = monthYear.split("-");
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December"
  ];
  const monthName = monthNames[parseInt(monthNum, 10) - 1] || "Unknown Month";

  // Corporate Primary details
  const primaryColor = [15, 23, 42]; // slate-900
  const accentColor = [79, 70, 229]; // indigo-600
  const backgroundCard = [248, 250, 252]; // slate-50

  // 1. Corporate Banner Header
  doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
  doc.rect(0, 0, 210, 42, "F");

  doc.setTextColor(255, 255, 255);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.text("COMMON SERVICE CENTER (CSC)", 14, 16);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.text("OFFICIAL OPERATOR PERFORMANCE & COMMISSION AUDIT REPORT", 14, 23);

  doc.setTextColor(191, 219, 254);
  doc.setFontSize(8.5);
  doc.text(`Billing Cycle Period: ${monthName} ${year}  |  Generated Auto-Audit System`, 14, 30);

  // 2. Dual Block Details Card (Employee Profile info)
  doc.setFillColor(backgroundCard[0], backgroundCard[1], backgroundCard[2]);
  doc.rect(14, 48, 182, 32, "F");
  doc.setDrawColor(226, 232, 240); // slate-200
  doc.rect(14, 48, 182, 32, "D");

  doc.setTextColor(71, 85, 105); // slate-600
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.text("OPERATOR INFORMATION", 20, 55);
  doc.text("CENTER SECURITY DETAILS", 115, 55);

  doc.setTextColor(15, 23, 42); // slate-900
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text(`Full Name:  ${emp.name}`, 20, 62);
  doc.text(`Mobile ID:  +91 ${emp.mobile}`, 20, 68);
  doc.text(`Personnel Role:  ${emp.role.toUpperCase()}`, 20, 74);

  doc.text(`Registered ID:  ${emp.id.substring(0, 14)}`, 115, 62);
  doc.text(`Account Status:  ${emp.status.toUpperCase()}`, 115, 68);
  doc.text(`Target Period:  ${monthYear}`, 115, 74);

  // 3. Performance Stats Boxes
  doc.setFillColor(243, 244, 246); // gray-100
  doc.rect(14, 86, 182, 22, "F");
  doc.rect(14, 86, 182, 22, "D");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  
  doc.text("REGISTRATIONS", 18, 92);
  doc.text("REVENUE FLOW", 56, 92);
  doc.text("CSC NET PROFIT", 96, 92);
  doc.text("MILESTONE BONUS", 136, 92);
  doc.text("EARNED REMUNERATION", 168, 92);

  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);
  doc.text(`${performance.totalTxnsCount} Completed`, 18, 101);
  doc.text(`INR ${Math.round(performance.totalRevenue).toLocaleString()}`, 56, 101);
  doc.text(`INR ${Math.round(performance.totalProfitMargin).toLocaleString()}`, 96, 101);
  doc.text(`INR ${performance.milestoneBonus}`, 136, 101);
  
  doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]);
  doc.text(`INR ${performance.totalPayout.toLocaleString()}`, 168, 101);

  // Milestone list details under the boxes
  if (performance.reachedMilestones.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.setTextColor(34, 197, 94); // emerald-500
    doc.text(`✓ Milestone Accomplishments: ${performance.reachedMilestones.join("  |  ")}`, 14, 113);
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    doc.setTextColor(148, 163, 184); // slate-400
    doc.text("No performance milestone bonuses unlocked during this evaluation period.", 14, 113);
  }

  // 4. Detailed Audit Ledger of this operator's transactions in this period
  const tableHead = [["Transaction Ref", "Client Name & Mobile", "Service Rendered", "Govt Fee", "Service Charge", "My Net Margin"]];
  const tableBody = performance.transactions.map((tx) => [
    `${tx.id.substring(0, 12)}\n${new Date(tx.createdAt).toLocaleDateString()}`,
    `${tx.customerName}\n+91 ${tx.customerMobile}`,
    tx.serviceName,
    `INR ${tx.govtFee.toFixed(2)}`,
    `INR ${tx.serviceCharge.toFixed(2)}`,
    `INR ${tx.profitMargin.toFixed(2)}`
  ]);

  autoTable(doc, {
    head: tableHead,
    body: tableBody,
    startY: 118,
    theme: "striped",
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: "bold",
      fontSize: 8,
      halign: "left"
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    bodyStyles: {
      fontSize: 7.5,
      textColor: [51, 65, 85],
      cellPadding: 2.2
    },
    columnStyles: {
      0: { cellWidth: 26 },
      1: { cellWidth: 36 },
      2: { cellWidth: 46, fontStyle: "bold" },
      3: { cellWidth: 24 },
      4: { cellWidth: 26 },
      5: { cellWidth: 24, fontStyle: "bold" }
    },
    didDrawPage: (data) => {
      // Footer
      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(148, 163, 184); // slate-400
      
      doc.text(
        `Staff Audit Report Page ${data.pageNumber}`, 
        data.settings.margin.left, 
        doc.internal.pageSize.height - 18
      );
      
      doc.text(
        "CONFIDENTIAL INDIVIDUAL PERFORMANCE RECORDS - GOVERNMENT PORTAL SERVICES", 
        doc.internal.pageSize.width - data.settings.margin.right, 
        doc.internal.pageSize.height - 18,
        { align: "right" }
      );
    }
  });

  // Calculate coordinates after final autotable to append digital signatures
  const finalY = (doc as any).lastAutoTable.finalY || 135;
  const signatureY = finalY + 15;

  if (signatureY < (doc.internal.pageSize.height - 30)) {
    // Left Sig
    doc.setDrawColor(203, 213, 225); // slate-300
    doc.line(14, signatureY + 10, 64, signatureY + 10);
    doc.setTextColor(100, 116, 139);
    doc.setFontSize(7.5);
    doc.text("Signature of Admin / Owner", 14, signatureY + 14);

    // Right Sig
    doc.line(146, signatureY + 10, 196, signatureY + 10);
    doc.text(`Signature of Operator (${emp.name})`, 146, signatureY + 14);
  }

  return doc;
}

/**
 * Automates compiling and saving the PDF summary record for ONE employee.
 */
export async function saveSingleEmployeeMonthlySummary(
  emp: Employee,
  monthYear: string,
  transactions: Transaction[]
): Promise<boolean> {
  const performance = calculateEmployeePerformance(emp, monthYear, transactions);
  const docInstance = generateCommissionPDF(emp, monthYear, performance);
  
  // Convert PDF directly to base64 string
  const pdfBase64 = docInstance.output("datauristring");

  const summaryId = `${emp.id}_${monthYear}`;
  const summaryPath = `employees/${emp.id}/summaries/${summaryId}`;

  try {
    const dataToSave = {
      id: summaryId,
      employeeId: emp.id,
      employeeName: emp.name,
      month: monthYear,
      totalTxnsCount: performance.totalTxnsCount,
      totalProfitMargin: performance.totalProfitMargin,
      totalPayout: performance.totalPayout,
      pdfDataUrl: pdfBase64,
      createdAt: new Date().toISOString(),
    };

    const docRef = doc(db, "employees", emp.id, "summaries", summaryId);
    await setDoc(docRef, dataToSave);
    return true;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, summaryPath);
    return false;
  }
}

/**
 * Sweeps all employees and automatically compiles summaries for employees in the selected period.
 * Does NOT overwrite existing ones unless `forceOverwrite` is true.
 */
export async function autoRunMonthlySummaries(
  employees: Employee[],
  transactions: Transaction[],
  monthYear: string,
  forceOverwrite: boolean = false
): Promise<{ successCount: number; skipCount: number; failedEmployees: string[] }> {
  let successCount = 0;
  let skipCount = 0;
  const failedEmployees: string[] = [];

  for (const emp of employees) {
    const summaryId = `${emp.id}_${monthYear}`;
    const docPath = `employees/${emp.id}/summaries/${summaryId}`;
    
    try {
      if (!forceOverwrite) {
        // Query to check if it exists in Firestore
        // We can check by doing a ref lookup
        const ref = doc(db, "employees", emp.id, "summaries", summaryId);
        // Instead of loading getDoc which might be slower, let's look up.
        // Wait, loading doc is fine to check if it exists.
        const snap = await getDocs(collection(db, "employees", emp.id, "summaries"));
        const exists = snap.docs.some(d => d.id === summaryId);
        if (exists) {
          skipCount++;
          continue;
        }
      }

      const ok = await saveSingleEmployeeMonthlySummary(emp, monthYear, transactions);
      if (ok) {
        successCount++;
      } else {
        failedEmployees.push(emp.name);
      }
    } catch {
      failedEmployees.push(emp.name);
    }
  }

  return { successCount, skipCount, failedEmployees };
}
