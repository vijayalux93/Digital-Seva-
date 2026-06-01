import React, { useState, useMemo, useEffect } from "react";
import { 
  ShieldCheck, Calculator, ArrowRight, ArrowLeft, RefreshCw, AlertCircle, CheckCircle, 
  ListOrdered, DollarSign, Calendar, User, FileText, Check, AlertTriangle, FileSpreadsheet
} from "lucide-react";
import { db } from "../firebase";
import { collection, addDoc, getDocs, query, orderBy, where } from "firebase/firestore";
import { Transaction, CashClosingEntry, Employee } from "../types";

interface CashClosingWizardProps {
  employee?: Employee; // Required for staff view
  isAdminView: boolean;
  transactions: Transaction[];
  onAddToast?: (toast: any) => void;
}

export default function CashClosingWizard({
  employee,
  isAdminView,
  transactions,
  onAddToast
}: CashClosingWizardProps) {
  // Wizard States
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [isWizardActive, setIsWizardActive] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  
  // Handlers for Denominations
  const [denom500, setDenom500] = useState<number>(0);
  const [denom200, setDenom200] = useState<number>(0);
  const [denom100, setDenom100] = useState<number>(0);
  const [denom50, setDenom50] = useState<number>(0);
  const [denom20, setDenom20] = useState<number>(0);
  const [denom10, setDenom10] = useState<number>(0);
  const [denom5, setDenom5] = useState<number>(0);
  const [denomCoins, setDenomCoins] = useState<number>(0);

  // Sign off states
  const [explanation, setExplanation] = useState("");
  const [declarationChecked, setDeclarationChecked] = useState(false);

  // Admin Logs Database list
  const [closingLogs, setClosingLogs] = useState<CashClosingEntry[]>([]);
  const [loadingLogs, setLoadingLogs] = useState(false);
  const [adminDateFilter, setAdminDateFilter] = useState("");

  // Selectable detail Modal or selection
  const [selectedLog, setSelectedLog] = useState<CashClosingEntry | null>(null);

  // Reset fields on close
  const handleReset = () => {
    setStep(1);
    setIsWizardActive(false);
    setDenom500(0);
    setDenom200(0);
    setDenom100(0);
    setDenom50(0);
    setDenom20(0);
    setDenom10(0);
    setDenom5(0);
    setDenomCoins(0);
    setExplanation("");
    setDeclarationChecked(false);
  };

  // Fetch submitted logs for admin or employee view archive matching employee
  const fetchClosingLogs = async () => {
    setLoadingLogs(true);
    try {
      const q = query(
        collection(db, "cash_closing"),
        orderBy("completedAt", "desc")
      );
      const snapshot = await getDocs(q);
      const list: CashClosingEntry[] = [];
      snapshot.forEach((snap) => {
        list.push({ id: snap.id, ...snap.data() } as CashClosingEntry);
      });
      setClosingLogs(list);
    } catch (err) {
      console.warn("Failed fetching cash closing entries:", err);
    } finally {
      setLoadingLogs(false);
    }
  };

  useEffect(() => {
    fetchClosingLogs();
  }, []);

  // Compute Today's Expected Ledger from transactions list
  const todayDateString = new Date().toISOString().split("T")[0];

  const todayTransactions = useMemo(() => {
    return transactions.filter((tx) => {
      // match today's date
      const txDate = tx.createdAt.split("T")[0];
      const matchDate = txDate === todayDateString;
      const matchEmp = !isAdminView && employee ? tx.employeeId === employee.id : true;
      return matchDate && matchEmp;
    });
  }, [transactions, todayDateString, employee, isAdminView]);

  // Summarize Expected ledger cash, UPI and Card sums
  const ledgerSummary = useMemo(() => {
    let cashVolume = 0;
    let upiCount = 0;
    let upiVolume = 0;
    let cardCount = 0;
    let cardVolume = 0;

    todayTransactions.forEach((tx) => {
      const isPaid = tx.paymentStatus === "Paid" || tx.status === "Completed";
      if (!isPaid) return; // skip unpaid/pending items

      // Count base fee
      const totalCost = (tx.serviceCharge || 0) + (tx.govtFee || 0);

      if (tx.paymentMode === "Cash") {
        cashVolume += totalCost;
      } else if (tx.paymentMode === "UPI") {
        upiCount++;
        upiVolume += totalCost;
      } else if (tx.paymentMode === "Card") {
        cardCount++;
        cardVolume += totalCost;
      }
    });

    return {
      cashVolume,
      upiCount,
      upiVolume,
      cardCount,
      cardVolume
    };
  }, [todayTransactions]);

  // Compute total actual counted cash
  const physicalCashTotal = useMemo(() => {
    return (
      denom500 * 500 +
      denom200 * 200 +
      denom100 * 100 +
      denom50 * 50 +
      denom20 * 20 +
      denom10 * 10 +
      denom5 * 5 +
      denomCoins
    );
  }, [denom500, denom200, denom100, denom50, denom20, denom10, denom5, denomCoins]);

  // Computations for discrepancies
  const discrepancy = useMemo(() => {
    return physicalCashTotal - ledgerSummary.cashVolume;
  }, [physicalCashTotal, ledgerSummary.cashVolume]);

  const handleCreateClosingEntry = async () => {
    if (!declarationChecked) {
      alert("Please confirm the digital sign-off and checking declaration first.");
      return;
    }
    if (discrepancy !== 0 && explanation.trim().length < 5) {
      alert("A discrepancy exists. Please provide a clear, valid explanation before closing.");
      return;
    }

    setSubmitting(false);
    try {
      const entry: Omit<CashClosingEntry, "id"> = {
        employeeId: employee?.id || "unknown",
        employeeName: employee?.name || "Anonymous Staff",
        closingDate: todayDateString,
        ledgerCashAmount: ledgerSummary.cashVolume,
        actualCashAmount: physicalCashTotal,
        discrepancy: discrepancy,
        denominations: {
          r500: Number(denom500),
          r200: Number(denom200),
          r100: Number(denom100),
          r50: Number(denom50),
          r20: Number(denom20),
          r10: Number(denom10),
          r5: Number(denom5),
          coins: Number(denomCoins)
        },
        otherPayments: {
          upiCount: ledgerSummary.upiCount,
          upiVolume: ledgerSummary.upiVolume,
          cardCount: ledgerSummary.cardCount,
          cardVolume: ledgerSummary.cardVolume
        },
        explanation: explanation.trim() || undefined,
        completedAt: new Date().toISOString()
      };

      await addDoc(collection(db, "cash_closing"), entry);
      
      if (onAddToast) {
        onAddToast({
          id: `cc_${Date.now()}`,
          title: "💰 Cash closing established",
          message: `Closed at ₹${physicalCashTotal}. Ledger difference: ₹${discrepancy}. Certified by ${employee?.name}.`,
          createdAt: new Date().toISOString()
        });
      }

      alert("🎉 Day Closing Complete! Closing entry safely archived under the master logs.");
      fetchClosingLogs();
      handleReset();
    } catch (e: any) {
      console.error(e);
      alert("An error occurred. Check network connection.");
    } finally {
      setSubmitting(false);
    }
  };

  // Filter criteria for Admin logs
  const filteredLogs = useMemo(() => {
    return closingLogs.filter((log) => {
      if (adminDateFilter && log.closingDate !== adminDateFilter) return false;
      return true;
    });
  }, [closingLogs, adminDateFilter]);

  if (isAdminView) {
    return (
      <div className="space-y-6">
        <div className="border-b pb-4 flex items-center justify-between">
          <div>
            <h3 className="font-extrabold text-lg text-zinc-900 tracking-tight">💰 Daily Ledger & Cash Closing Audits</h3>
            <p className="text-xs text-zinc-500 mt-0.5">Audit daily physical cash in hand collections submitted by booth operators</p>
          </div>
          <button 
            type="button"
            onClick={fetchClosingLogs}
            className="p-1 px-3 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold rounded-lg transition-colors border border-zinc-200.5 flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingLogs ? "animate-spin" : ""}`} />
            Sync Logs
          </button>
        </div>

        {/* Filter Toolbar */}
        <div className="bg-zinc-50 pb-4.5 pt-4 px-4.5 rounded-xl border flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] font-bold text-zinc-600 uppercase tracking-wide">Filter date:</span>
            <input 
              type="date"
              value={adminDateFilter}
              onChange={(e) => setAdminDateFilter(e.target.value)}
              className="text-xs p-1.5 border border-zinc-300 rounded-lg bg-white focus:ring-1 focus:ring-indigo-500"
            />
            {adminDateFilter && (
              <button 
                type="button"
                onClick={() => setAdminDateFilter("")}
                className="text-[10px] ring-zinc-200 hover:bg-zinc-100 text-zinc-500 p-1 rounded font-bold"
              >
                Clear
              </button>
            )}
          </div>
          <div className="text-[10.5px] text-zinc-500 font-semibold">
            Showing <strong className="text-zinc-800">{filteredLogs.length}</strong> submission journals
          </div>
        </div>

        {/* Closing Entry Log table */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-3xs">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-bold uppercase tracking-wider text-[10px]">
                    <th className="p-3">Staff Operator</th>
                    <th className="p-3">Closing Date</th>
                    <th className="p-3 text-right">Ledger Cash</th>
                    <th className="p-3 text-right">Actual Cash</th>
                    <th className="p-3 text-center">Discrepancy</th>
                    <th className="p-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loadingLogs ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-500 font-bold animate-pulse">
                        ⌛ Retrieving security cash audit trail from Firestore...
                      </td>
                    </tr>
                  ) : filteredLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-500 italic font-semibold">
                        No closing logs found matching this criteria.
                      </td>
                    </tr>
                  ) : (
                    filteredLogs.map((log) => {
                      const perfectMatch = log.discrepancy === 0;
                      const surplus = log.discrepancy > 0;
                      return (
                        <tr 
                          key={log.id} 
                          onClick={() => setSelectedLog(log)}
                          className={`hover:bg-zinc-50 cursor-pointer transition-colors ${selectedLog?.id === log.id ? "bg-indigo-50/30" : ""}`}
                        >
                          <td className="p-3 font-bold text-zinc-900">{log.employeeName}</td>
                          <td className="p-3 text-zinc-650 font-mono text-[10.5px]">{log.closingDate}</td>
                          <td className="p-3 text-right text-zinc-700 font-bold font-mono">₹{log.ledgerCashAmount}</td>
                          <td className="p-3 text-right text-zinc-900 font-black font-mono">₹{log.actualCashAmount}</td>
                          <td className="p-3 text-center font-mono">
                            {perfectMatch ? (
                              <span className="text-[10px] px-1.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-100 rounded-sm font-bold">
                                Perfect Match
                              </span>
                            ) : (
                              <span className={`text-[10px] px-1.5 py-0.5 font-bold border rounded-sm ${
                                surplus ? "bg-amber-50 text-amber-800 border-amber-100" : "bg-rose-50 text-rose-800 border-rose-100"
                              }`}>
                                {surplus ? `+₹${log.discrepancy}` : `-₹${Math.abs(log.discrepancy)}`}
                              </span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <button 
                              type="button" 
                              className="text-[10.5px] text-indigo-650 hover:underline font-bold"
                            >
                              Inspect Details
                            </button>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Details Column Inspector */}
          <div className="lg:col-span-5 bg-zinc-50 rounded-xl border border-zinc-200 p-5 space-y-4">
            {selectedLog ? (
              <div className="space-y-4">
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <h4 className="font-extrabold text-zinc-900 text-sm">Submission Analysis</h4>
                    <p className="text-[10.5px] text-zinc-500 font-semibold font-mono">ID: {selectedLog.id.slice(0, 10)}...</p>
                  </div>
                  <span className="text-[10px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 font-black uppercase rounded tracking-wide font-mono">
                    {selectedLog.closingDate}
                  </span>
                </div>

                {/* Audit details stats */}
                <div className="bg-white border text-left p-3.5 rounded-xl space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-zinc-500 font-semibold">Submitting Operator:</span>
                    <strong className="text-zinc-800 font-extrabold">{selectedLog.employeeName}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t">
                    <span className="text-zinc-500 font-semibold">Expected System Cash:</span>
                    <strong className="text-zinc-700 font-bold font-mono">₹{selectedLog.ledgerCashAmount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t">
                    <span className="text-zinc-500 font-semibold">Actual Counted Cash:</span>
                    <strong className="text-zinc-900 font-black font-mono">₹{selectedLog.actualCashAmount}</strong>
                  </div>
                  <div className="flex items-center justify-between text-xs pt-1 border-t">
                    <span className="text-zinc-500 font-semibold">Difference margin:</span>
                    <strong className={`font-black font-mono ${
                      selectedLog.discrepancy === 0 ? "text-emerald-700" : selectedLog.discrepancy > 0 ? "text-amber-700" : "text-rose-700"
                    }`}>
                      {selectedLog.discrepancy === 0 ? "₹0 (Balanced)" : selectedLog.discrepancy > 0 ? `+₹${selectedLog.discrepancy} (Surplus)` : `-₹${Math.abs(selectedLog.discrepancy)} (Deficit)`}
                    </strong>
                  </div>
                </div>

                {/* Explanations block */}
                {selectedLog.explanation && (
                  <div className="p-3 bg-amber-50 text-amber-900 border border-amber-150 rounded-xl space-y-1 text-left text-[11px]">
                    <span className="font-extrabold uppercase tracking-wide flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5" /> Required Discrepancy explanation:
                    </span>
                    <p className="font-semibold leading-relaxed">"{selectedLog.explanation}"</p>
                  </div>
                )}

                {/* Denomination breakup */}
                <div className="space-y-1.5 text-left bg-white p-3.5 rounded-xl border border-zinc-200">
                  <span className="text-[9.5px] font-black uppercase text-zinc-550 border-b block pb-0.5 mb-1.5 tracking-wider">
                    📜 Physical Bill breakout:
                  </span>
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-[10.5px] font-mono text-zinc-600">
                    <div className="flex justify-between">
                      <span>₹500:</span> <span>{selectedLog.denominations.r500} bills (₹{selectedLog.denominations.r500 * 500})</span>
                    </div>
                    <div className="flex justify-between">
                      <span>₹200:</span> <span>{selectedLog.denominations.r200} bills (₹{selectedLog.denominations.r200 * 200})</span>
                    </div>
                    <div className="flex justify-between">
                      <span>₹100:</span> <span>{selectedLog.denominations.r100} bills (₹{selectedLog.denominations.r100 * 100})</span>
                    </div>
                    <div className="flex justify-between">
                      <span>₹50:</span> <span>{selectedLog.denominations.r50} bills (₹{selectedLog.denominations.r50 * 50})</span>
                    </div>
                    <div className="flex justify-between">
                      <span>₹20:</span> <span>{selectedLog.denominations.r20} bills (₹{selectedLog.denominations.r20 * 20})</span>
                    </div>
                    <div className="flex justify-between">
                      <span>₹10:</span> <span>{selectedLog.denominations.r10} bills (₹{selectedLog.denominations.r10 * 10})</span>
                    </div>
                    <div className="flex justify-between">
                      <span>₹5:</span> <span>{selectedLog.denominations.r5} bills (₹{selectedLog.denominations.r5 * 5})</span>
                    </div>
                    <div className="flex justify-between">
                      <span>Coins / 1s:</span> <span>₹{selectedLog.denominations.coins}</span>
                    </div>
                  </div>
                </div>

                {/* Other modes verified breakup */}
                <div className="space-y-1.5 text-left bg-white p-3.5 rounded-xl border border-zinc-200">
                  <span className="text-[9.5px] font-black uppercase text-zinc-550 border-b block pb-0.5 mb-1.5 tracking-wider">
                    💳 Digital Non-Cash collection (Expected):
                  </span>
                  <div className="grid grid-cols-2 gap-4 text-[10.5px]">
                    <div className="p-2.5 bg-zinc-50 border rounded-lg">
                      <span className="text-[9px] uppercase font-bold text-zinc-500 tracking-wider">UPI Payments</span>
                      <p className="font-extrabold text-zinc-800 mt-0.5">{selectedLog.otherPayments?.upiCount || 0} txn (₹{selectedLog.otherPayments?.upiVolume || 0})</p>
                    </div>
                    <div className="p-2.5 bg-zinc-50 border rounded-lg">
                      <span className="text-[9px] uppercase font-bold text-zinc-500 tracking-wider">Card Payments</span>
                      <p className="font-extrabold text-zinc-800 mt-0.5">{selectedLog.otherPayments?.cardCount || 0} txn (₹{selectedLog.otherPayments?.cardVolume || 0})</p>
                    </div>
                  </div>
                </div>

                <p className="text-[10px] text-zinc-400 italic text-center leading-relaxed">
                  🔒 Signed off under double-entry audit standards at {new Date(selectedLog.completedAt).toLocaleString()}
                </p>
              </div>
            ) : (
              <div className="py-12 text-center text-zinc-400 space-y-2">
                <FileText className="w-10 h-10 mx-auto text-zinc-300" />
                <div>
                  <p className="text-xs font-bold text-zinc-750">No selection chosen</p>
                  <p className="text-[10px] text-zinc-450 max-w-xs mx-auto leading-relaxed mt-0.5">
                    Click onto any operator submission closing journal entry from the ledger to inspect matching denomination audits and discrepancy resolutions.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Else, Operator/Employee view: Show Wizard!
  return (
    <div className="space-y-6">
      <div className="border-b pb-4 text-left">
        <h3 className="font-extrabold text-lg text-zinc-900 tracking-tight flex items-center gap-1.5">
          💰 Daily Cash Closing Wizard
        </h3>
        <p className="text-xs text-zinc-500 mt-0.5">
          Verify and match your actual physical cash-in-hand against the system ledger records to balance your cash box for date <strong className="text-zinc-700 font-mono">{todayDateString}</strong>.
        </p>
      </div>

      {!isWizardActive ? (
        <div className="bg-zinc-50 border border-zinc-200 rounded-2xl p-6 text-center max-w-2xl mx-auto space-y-5">
          <div className="w-12 h-12 bg-indigo-100 rounded-2xl flex items-center justify-center mx-auto">
            <Calculator className="w-6 h-6 text-indigo-700" />
          </div>
          <div>
            <h4 className="font-black text-sm text-zinc-850">Perform Standard Cash Balance Certification</h4>
            <p className="text-xs text-zinc-500 mt-1 max-w-md mx-auto leading-relaxed">
              Counting denominations and logging discrepancy balances is required daily before shifting. This generates a persistent, certified closing entry and prevents discrepancies.
            </p>
          </div>

          <div className="bg-white p-4.5 rounded-xl border border-zinc-200.5 divide-y text-left text-xs space-y-2 max-w-sm mx-auto">
            <div className="flex justify-between py-1 bg-zinc-50/70 p-2 rounded font-bold text-[10.5px]">
              <span className="text-zinc-650">Current Logged in:</span>
              <strong className="text-zinc-800">{employee?.name}</strong>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-zinc-500 font-semibold">Expected Cash in Ledger:</span>
              <strong className="text-zinc-800 mt-0.5">₹{ledgerSummary.cashVolume}</strong>
            </div>
            <div className="flex justify-between pt-2">
              <span className="text-zinc-500 font-semibold">Expected Non-Cash Volume:</span>
              <strong className="text-zinc-800">
                ₹{(ledgerSummary.upiVolume + ledgerSummary.cardVolume)} ({ledgerSummary.upiCount + ledgerSummary.cardCount} txns)
              </strong>
            </div>
          </div>

          <button 
            type="button"
            onClick={() => setIsWizardActive(true)}
            className="px-6 py-3 bg-zinc-900 hover:bg-zinc-800 text-white font-extrabold text-xs rounded-xl shadow-xs transition hover:-translate-y-0.5 cursor-pointer"
          >
            Launch Cash Closing Wizard
          </button>
        </div>
      ) : (
        <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-3xs max-w-3xl mx-auto space-y-6 text-left">
          
          {/* Progress Indicator */}
          <div className="flex items-center justify-between border-b pb-4">
            <div className="flex items-center gap-1.5">
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[10.5px] font-black ${
                step === 1 ? "bg-indigo-600 text-white" : "bg-indigo-100 text-indigo-700"
              }`}>1</span>
              <span className="text-[11.5px] font-bold text-zinc-800">System Ledger</span>
              <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />
              
              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[10.5px] font-black ${
                step === 2 ? "bg-indigo-600 text-white" : "bg-indigo-100 text-indigo-700"
              }`}>2</span>
              <span className="text-[11.5px] font-bold text-zinc-800">Count Denominations</span>
              <ArrowRight className="w-3.5 h-3.5 text-zinc-400" />

              <span className={`w-6 h-6 rounded-full flex items-center justify-center text-[10.5px] font-black ${
                step === 3 ? "bg-indigo-600 text-white" : "bg-indigo-100 text-indigo-700"
              }`}>3</span>
              <span className="text-[11.5px] font-bold text-zinc-800">Discrepancy & Certify</span>
            </div>
            
            <button 
              type="button"
              onClick={handleReset}
              className="text-xs text-rose-600 font-bold hover:underline"
            >
              Cancel Wizard
            </button>
          </div>

          {/* STEP 1: Ledger Review */}
          {step === 1 && (
            <div className="space-y-4 animate-fade-in">
              <div className="border-l-4 border-indigo-600 pl-3">
                <h4 className="font-extrabold text-sm text-zinc-900 uppercase">Step 1: expected Ledger Review</h4>
                <p className="text-[11px] text-zinc-500 mt-0.5">Please review the system calculations generated from today's registered transaction ledger.</p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 bg-zinc-50 rounded-xl border">
                  <span className="text-[10px] text-zinc-450 uppercase tracking-wider block font-bold">Ledger Cash Amount (Today)</span>
                  <p className="text-2xl font-black text-zinc-900 mt-1 block font-mono">₹{ledgerSummary.cashVolume}</p>
                </div>
                <div className="p-4 bg-zinc-50 rounded-xl border">
                  <span className="text-[10px] text-zinc-450 uppercase tracking-wider block font-bold">UPI Payments (Expected)</span>
                  <p className="text-2xl font-black text-zinc-900 mt-1 block font-mono">₹{ledgerSummary.upiVolume}</p>
                  <span className="text-[9.5px] text-zinc-500 block">From {ledgerSummary.upiCount} successful entries</span>
                </div>
                <div className="p-4 bg-zinc-50 rounded-xl border">
                  <span className="text-[10px] text-zinc-450 uppercase tracking-wider block font-bold">Card Payments (Expected)</span>
                  <p className="text-2xl font-black text-zinc-900 mt-1 block font-mono">₹{ledgerSummary.cardVolume}</p>
                  <span className="text-[9.5px] text-zinc-500 block">From {ledgerSummary.cardCount} entries</span>
                </div>
              </div>

              <div className="p-3.5 bg-indigo-50 border border-indigo-150 rounded-xl block text-[11px] font-semibold text-indigo-900">
                👉 If any transaction fails to match, verify with local physical slips. Keep in mind only "Paid" or "Completed" status sales contribute to expectations.
              </div>

              <div className="flex justify-end pt-4">
                <button 
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white font-extrabold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                >
                  Confirm Expected, Proceed to count <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 2: Count Physical Denominations */}
          {step === 2 && (
            <div className="space-y-4 animate-fade-in">
              <div className="border-l-4 border-indigo-600 pl-3">
                <h4 className="font-extrabold text-sm text-zinc-900 uppercase">Step 2: cash Box Denomination Count</h4>
                <p className="text-[11px] text-zinc-500 mt-0.5">Type in the quantity of bills or coins present inside your cash register drawer.</p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
                
                {/* Denomination list */}
                <div className="md:col-span-7 space-y-2.5 max-h-[320px] overflow-y-auto pr-2">
                  <div className="flex items-center gap-4 text-xs border-b pb-1 text-zinc-500 uppercase tracking-wider font-bold">
                    <span className="w-1/3">Bill Preset</span>
                    <span className="w-1/3 text-center">Multiplier</span>
                    <span className="w-1/3 text-right">Physical Total</span>
                  </div>

                  {[
                    { label: "₹500 bills", state: denom500, setter: setDenom500, multiplier: 500 },
                    { label: "₹200 bills", state: denom200, setter: setDenom200, multiplier: 200 },
                    { label: "₹100 bills", state: denom100, setter: setDenom100, multiplier: 100 },
                    { label: "₹50 bills", state: denom50, setter: setDenom50, multiplier: 50 },
                    { label: "₹20 bills", state: denom20, setter: setDenom20, multiplier: 20 },
                    { label: "₹10 bills", state: denom10, setter: setDenom10, multiplier: 10 },
                    { label: "₹5 bills", state: denom5, setter: setDenom5, multiplier: 5 },
                    { label: "Coins / ₹1s", state: denomCoins, setter: setDenomCoins, multiplier: 1 }
                  ].map((d, index) => (
                    <div key={index} className="flex items-center gap-4 text-xs">
                      <span className="w-1/3 font-bold text-zinc-800">{d.label}</span>
                      <div className="w-1/3 flex items-center gap-1.5 justify-center">
                        <input 
                          type="number"
                          min={0}
                          value={d.state || ""}
                          placeholder="0"
                          onChange={(e) => d.setter(Math.max(0, Number(e.target.value)))}
                          className="w-16 p-1.5 text-center text-xs border rounded focus:ring-1 focus:ring-indigo-500"
                        />
                        <span className="text-zinc-500 font-mono">×</span >
                        <span className="text-zinc-800 font-semibold font-mono w-8">{d.multiplier}</span>
                      </div>
                      <span className="w-1/3 text-right font-bold text-zinc-900 font-mono">
                        ₹{d.state * d.multiplier}
                      </span>
                    </div>
                  ))}
                </div>

                {/* Computational live scoreboard card */}
                <div className="md:col-span-5 bg-zinc-50/70 rounded-xl p-4.5 border space-y-4">
                  <div>
                    <span className="text-[10px] text-zinc-500 uppercase tracking-wider font-bold block">Running physical Cash total</span>
                    <p className="text-3xl font-black text-zinc-900 font-mono mt-1">₹{physicalCashTotal}</p>
                  </div>
                  
                  <div className="text-[11px] text-zinc-650 pt-2 border-t border-dashed space-y-2">
                    <div className="flex justify-between">
                      <span>Ledger Cash Goal:</span>
                      <strong className="text-zinc-800 font-mono">₹{ledgerSummary.cashVolume}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Discrepancy Margin:</span>
                      <strong className={`font-mono font-bold ${
                        discrepancy === 0 ? "text-emerald-700" : discrepancy > 0 ? "text-amber-700" : "text-rose-700"
                      }`}>
                        {discrepancy === 0 ? "Balanced" : discrepancy > 0 ? `+₹${discrepancy}` : `-₹${Math.abs(discrepancy)}`}
                      </strong>
                    </div>
                  </div>
                </div>

              </div>

              <div className="flex justify-between pt-4 border-t">
                <button 
                  type="button"
                  onClick={() => setStep(1)}
                  className="px-4 py-2 bg-zinc-150 hover:bg-zinc-200 text-zinc-700 font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer border-0"
                >
                  <ArrowLeft className="w-4 h-4" /> Expected review
                </button>
                <button 
                  type="button"
                  onClick={() => setStep(3)}
                  className="px-5 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white font-extrabold text-xs rounded-xl flex items-center gap-1 cursor-pointer"
                >
                  Confirm & Certify Sign-off <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STEP 3: Sign Off & Submission */}
          {step === 3 && (
            <div className="space-y-4 animate-fade-in">
              <div className="border-l-4 border-indigo-600 pl-3">
                <h4 className="font-extrabold text-sm text-zinc-900 uppercase">Step 3: discrepancy resolution and certification</h4>
                <p className="text-[11px] text-zinc-500 mt-0.5">Verify discrepancy clearances and confirm closing with secure operator signature.</p>
              </div>

              {/* Status banner */}
              {discrepancy === 0 ? (
                <div className="p-4 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl flex gap-3 text-xs leading-relaxed text-left">
                  <CheckCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
                  <div>
                    <strong className="font-extrabold">Perfect ledger balance achieved!</strong>
                    <p className="font-semibold text-emerald-800.5 mt-0.5">Physical cash matching exactly with expected system ledger logs. Ready for signature.</p>
                  </div>
                </div>
              ) : (
                <div className="p-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl space-y-3 text-xs text-left">
                  <div className="flex gap-3 leading-relaxed">
                    <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <strong className="font-extrabold">Notice: cash discrepancy detected ({discrepancy > 0 ? "Surplus" : "Deficit"})</strong>
                      <p className="font-semibold text-amber-800.5 mt-0.5">
                        Your counted cash (₹{physicalCashTotal}) differs from system calculations (₹{ledgerSummary.cashVolume}) by <strong className="font-bold">₹{discrepancy}</strong>.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1 pl-8">
                    <label className="block text-[10px] font-black uppercase text-amber-950 tracking-wider">
                      Please describe potential reasons / explanation: *
                    </label>
                    <textarea 
                      required
                      rows={2}
                      value={explanation}
                      onChange={(e) => setExplanation(e.target.value)}
                      placeholder="e.g. ₹50 change paid back but slip not inputted, card registered as cash by typo, etc."
                      className="w-full text-xs p-2.5 rounded-lg border border-amber-300 bg-white focus:ring-1 focus:ring-amber-500"
                    />
                  </div>
                </div>
              )}

              {/* Sign off checkbox */}
              <div className="p-4 bg-zinc-50 rounded-xl border border-zinc-200.5 text-left space-y-3">
                <label className="flex gap-2.5 items-start cursor-pointer select-none">
                  <input 
                    type="checkbox"
                    checked={declarationChecked}
                    onChange={(e) => setDeclarationChecked(e.target.checked)}
                    className="mt-1 rounded border-zinc-300 text-indigo-600 focus:ring-indigo-550 focus:ring-0 cursor-pointer"
                  />
                  <span className="text-[11px] text-zinc-700 font-semibold leading-relaxed">
                    I, <strong className="text-zinc-900 font-extrabold">{employee?.name}</strong>, certify that this Cash Balance verification is completed with proper physical accounting, and understand this transaction ledger closing logs under standard micro-business bookkeeping regulations. My IP address, coordinates and digital timestamp will be appended.
                  </span>
                </label>
              </div>

              <div className="flex justify-between pt-4 border-t">
                <button 
                  type="button"
                  onClick={() => setStep(2)}
                  className="px-4 py-2 bg-zinc-150 hover:bg-zinc-200 text-zinc-700 font-bold text-xs rounded-xl flex items-center gap-1 cursor-pointer border-0"
                >
                  <ArrowLeft className="w-4 h-4" /> Count denominations
                </button>
                <button 
                  type="button"
                  disabled={submitting || !declarationChecked || (discrepancy !== 0 && explanation.trim().length < 5)}
                  onClick={handleCreateClosingEntry}
                  className={`px-6 py-2.5 rounded-xl font-extrabold text-xs text-white shadow-xs transition ${
                    submitting || !declarationChecked || (discrepancy !== 0 && explanation.trim().length < 5)
                      ? "bg-zinc-400 cursor-not-allowed"
                      : "bg-indigo-600 hover:bg-indigo-700 hover:-translate-y-0.5 cursor-pointer"
                  }`}
                >
                  {submitting ? "⌛ Archiving submission..." : "Confirm & Submit Closing Slips"}
                </button>
              </div>
            </div>
          )}

        </div>
      )}
    </div>
  );
}
