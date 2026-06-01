import React, { useState, useMemo } from "react";
import { 
  Mail, Send, Award, Calendar, DollarSign, CheckSquare, Star, 
  ChevronDown, ChevronUp, UserCheck, ShieldAlert, BadgeInfo, CheckCircle, Trash2 
} from "lucide-react";
import { db } from "../firebase";
import { collection, doc, setDoc, deleteDoc } from "firebase/firestore";
import { Employee, Transaction, Feedback, EmployeeTask, EmployeeEmail } from "../types";

interface WeeklyPerformanceEmailWidgetProps {
  employees: Employee[];
  transactions: Transaction[];
  feedbacks: Feedback[];
  tasks: EmployeeTask[];
  dispatchedEmails: EmployeeEmail[];
  onAddToast?: (toast: any) => void;
}

export default function WeeklyPerformanceEmailWidget({
  employees,
  transactions,
  feedbacks,
  tasks,
  dispatchedEmails,
  onAddToast
}: WeeklyPerformanceEmailWidgetProps) {
  const [selectedEmpId, setSelectedEmpId] = useState<string>("");
  const [customSubjectPrefix, setCustomSubjectPrefix] = useState("[CSC Weekly Digest]");
  const [submitting, setSubmitting] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [errorMsg, setErrorMsg] = useState("");
  const [expandedEmailId, setExpandedEmailId] = useState<string | null>(null);

  // Active dates calculated for last 7 days based on current system date (June 1st, 2026)
  const currentDate = new Date("2026-06-01T06:12:13Z");
  const sevenDaysAgo = React.useMemo(() => {
    const d = new Date(currentDate);
    d.setDate(d.getDate() - 7);
    return d;
  }, []);

  const selectedEmployee = useMemo(() => {
    return employees.find(emp => emp.id === selectedEmpId) || null;
  }, [selectedEmpId, employees]);

  // Compute stats for selected employee in the last 7 days
  const weeklyStats = useMemo(() => {
    if (!selectedEmployee) return null;

    // Filter transactions
    const weekTxList = transactions.filter(t => {
      if (t.employeeId !== selectedEmployee.id) return false;
      if (t.paymentStatus !== "Paid" && t.status !== "Completed") return false;
      const txDate = new Date(t.createdAt);
      return txDate >= sevenDaysAgo && txDate <= currentDate;
    });

    const totalRevenue = weekTxList.reduce((sum, t) => sum + (t.serviceCharge || 0), 0);
    const totalTransactionsAmount = weekTxList.reduce((sum, t) => sum + ((t.serviceCharge || 0) + (t.govtFee || 0)), 0);

    // Filter tasks
    const weekTasksList = tasks.filter(task => {
      if (task.employeeId !== selectedEmployee.id) return false;
      if (task.status !== "Completed") return false;
      // parse timestamp
      const taskDate = new Date(task.updatedAt || task.createdAt);
      return taskDate >= sevenDaysAgo && taskDate <= currentDate;
    });

    const completedTasksCount = weekTasksList.length;

    // Filter ratings
    const weekFeedbackList = feedbacks.filter(fb => {
      if (fb.employeeId !== selectedEmployee.id) return false;
      const fbDate = new Date(fb.createdAt);
      return fbDate >= sevenDaysAgo && fbDate <= currentDate;
    });

    const ratingsCount = weekFeedbackList.length;
    const averageRating = ratingsCount > 0 
      ? Number((weekFeedbackList.reduce((sum, fb) => sum + fb.rating, 0) / ratingsCount).toFixed(1))
      : 5.0; // default 5.0 standard if no negative/neutral feedback registered

    return {
      totalRevenue,
      totalTransactionsAmount,
      completedTasksCount,
      averageRating,
      ratingsCount,
      weekTxList,
      weekTasksList,
      weekFeedbackList
    };
  }, [selectedEmployee, transactions, tasks, feedbacks, sevenDaysAgo, currentDate]);

  // Handle email generation & storage dispatch
  const handleDispatchEmail = async () => {
    if (!selectedEmployee || !weeklyStats) {
      setErrorMsg("Please select a valid staff member first.");
      return;
    }

    setSubmitting(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const emailId = `EML_WEEKLY_${Date.now()}`;
      const recipientEmail = selectedEmployee.email || `${selectedEmployee.name.toLowerCase().replace(/\s+/g, "")}@csc-center.com`;
      
      const startDateStr = sevenDaysAgo.toISOString().split("T")[0];
      const endDateStr = currentDate.toISOString().split("T")[0];

      const subject = `${customSubjectPrefix} Weekly Performance Summary: ${selectedEmployee.name}`;
      
      const body = `Dear ${selectedEmployee.name},

Here is your Common Service Center (CSC) weekly performance summary email for the period ${startDateStr} to ${endDateStr}.

🏆 KEY PERFORMANCE INDICATORS (Last 7 Days):
=================================================
• Total Service Revenue Handled: ₹${weeklyStats.totalRevenue.toFixed(2)} (Net CSC Service Fee)
• Completed Administrative Tasks: ${weeklyStats.completedTasksCount} Assignments Finished
• Customer Satisfaction Quality Rating: ${weeklyStats.averageRating} ★ (${weeklyStats.ratingsCount} verified customer reviews)
=================================================

DETAILS SNAPSHOT:
- Total Customer Bill Billing: ₹${weeklyStats.totalTransactionsAmount.toFixed(2)}
- Registered Staff Role: ${selectedEmployee.role.toUpperCase()}
- Generated At: ${currentDate.toLocaleString()}

Thank you for your dedicated service in facilitating public digital services for citizens. Your contribution ensures high operational viability and client loyalty.

Best Regards,
Common Service Center Management Portal`;

      const emailVal: EmployeeEmail = {
        id: emailId,
        employeeId: selectedEmployee.id,
        employeeName: selectedEmployee.name,
        recipientEmail,
        subject,
        body,
        totalRevenue: weeklyStats.totalRevenue,
        completedTasksCount: weeklyStats.completedTasksCount,
        averageRating: weeklyStats.averageRating,
        startDate: startDateStr,
        endDate: endDateStr,
        status: "SENT",
        createdAt: currentDate.toISOString()
      };

      // Store in Firestore
      await setDoc(doc(db, "employee_emails", emailId), emailVal);

      setSuccessMsg(`Performance summary compiled and simulation email transmitted successfully to ${recipientEmail}!`);
      
      if (onAddToast) {
        onAddToast({
          id: `sys_weekly_email_${emailId}`,
          title: `📨 Performance Email Sent`,
          message: `Summary email dispatched to ${selectedEmployee.name} (${recipientEmail}).`,
          type: "success",
          createdAt: new Date().toLocaleTimeString(),
          employeeName: "System Mailer",
          avatarLetter: "S"
        });
      }

      // Reset
      setSelectedEmpId("");
    } catch (err: any) {
      console.error("Email save failed:", err);
      setErrorMsg("Security constraint or database connection interrupted.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleDeleteEmailLog = async (emailId: string) => {
    if (!window.confirm("Delete this historic weekly performance email log from record?")) return;
    try {
      await deleteDoc(doc(db, "employee_emails", emailId));
    } catch (err: any) {
      console.error("Failed deleting email log:", err);
      alert("Unauthorized operation.");
    }
  };

  return (
    <div className="mt-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
      {/* LEFT COLUMN: Compile & Trigger Dispatch Form */}
      <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-5 shadow-3xs flex flex-col justify-between">
        <div className="space-y-4">
          <div className="border-l-4 border-indigo-600 pl-3">
            <h3 className="font-extrabold text-zinc-900 text-sm uppercase tracking-wide flex items-center gap-1.5 text-indigo-950">
              <Mail className="w-4 h-4 text-indigo-600" /> Weekly Email Generator
            </h3>
            <p className="text-xs text-zinc-500">Formulate and dispatch consolidated performance cards to operator emails</p>
          </div>

          <p className="text-[11px] text-zinc-600 bg-indigo-50 border border-indigo-100 p-3 rounded-lg leading-relaxed font-semibold">
            ℹ️ This tool automatically queries CSC financial ledgers, completed assignments registry, and customer rating logs between{" "}
            <strong className="text-indigo-900 font-bold">{sevenDaysAgo.toLocaleDateString()}</strong> and{" "}
            <strong className="text-indigo-900 font-bold">{currentDate.toLocaleDateString()}</strong>.
          </p>

          {successMsg && (
            <div className="p-3.5 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold leading-relaxed animate-fade-in flex items-center gap-1.5">
              <CheckCircle className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          {errorMsg && (
            <div className="p-3.5 bg-rose-50 border border-rose-250 text-rose-800 rounded-xl text-xs font-bold leading-relaxed">
              {errorMsg}
            </div>
          )}

          {/* Form Controls */}
          <div className="space-y-3.5">
            <div>
              <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1 flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5" /> Select Employee Operator *
              </label>
              <select
                value={selectedEmpId}
                onChange={(e) => setSelectedEmpId(e.target.value)}
                className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:ring-1 focus:ring-indigo-500 font-extrabold text-zinc-800"
              >
                <option value="">-- Choose Operator --</option>
                {employees.map((emp) => (
                  <option key={emp.id} value={emp.id}>
                    👤 {emp.name} ({emp.role.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            {selectedEmployee && weeklyStats && (
              <div className="space-y-4 animate-fade-in">
                {/* Stats Sheet Preview */}
                <div className="border border-zinc-250 rounded-xl p-3.5 bg-zinc-50/50 space-y-2.5">
                  <span className="text-[9px] font-black tracking-wider text-indigo-950 uppercase block border-b pb-1 border-zinc-200">
                    📈 Metrics Audit (Last 7 Days)
                  </span>
                  
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="bg-white border rounded-lg p-2 flex flex-col justify-center">
                      <DollarSign className="w-4 h-4 text-emerald-600 mx-auto mb-1" />
                      <span className="text-[8px] font-black uppercase text-zinc-440">Revenue</span>
                      <strong className="text-xs font-black text-emerald-700 font-mono">₹{weeklyStats.totalRevenue}</strong>
                    </div>
                    <div className="bg-white border rounded-lg p-2 flex flex-col justify-center">
                      <CheckSquare className="w-4 h-4 text-indigo-600 mx-auto mb-1" />
                      <span className="text-[8px] font-black uppercase text-zinc-440">Completed</span>
                      <strong className="text-xs font-black text-indigo-850 font-mono">{weeklyStats.completedTasksCount}</strong>
                    </div>
                    <div className="bg-white border rounded-lg p-2 flex flex-col justify-center">
                      <Star className="w-4 h-4 text-amber-500 mx-auto mb-1 fill-amber-400" />
                      <span className="text-[8px] font-black uppercase text-zinc-440">Rating Rating</span>
                      <strong className="text-xs font-black text-zinc-900 font-mono">{weeklyStats.averageRating} ★</strong>
                    </div>
                  </div>

                  <div className="text-[10px] text-zinc-500 leading-relaxed space-y-1 bg-white border border-zinc-150 p-2 rounded-lg">
                    <div className="flex justify-between font-semibold">
                      <span>Total Forms Filed:</span> 
                      <span className="text-zinc-800 font-bold">{weeklyStats.weekTxList.length}</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>Total Billings:</span> 
                      <span className="text-zinc-800 font-bold">₹{weeklyStats.totalTransactionsAmount}</span>
                    </div>
                    <div className="flex justify-between font-semibold">
                      <span>Customer Reviews:</span> 
                      <span className="text-zinc-800 font-bold">{weeklyStats.ratingsCount} Feedback Entries</span>
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                    Subject Tag Customize
                  </label>
                  <input
                    type="text"
                    value={customSubjectPrefix}
                    onChange={(e) => setCustomSubjectPrefix(e.target.value)}
                    className="w-full text-xs p-2 rounded-lg border border-zinc-300 bg-white font-mono"
                  />
                </div>

                {/* Email Template Preview Card */}
                <div className="border border-rose-150/40 rounded-xl p-3 bg-rose-50/5/30 text-rose-950 space-y-1.5 text-left text-[11px] font-mono leading-relaxed">
                  <span className="text-[9px] font-black text-rose-500 tracking-wider block uppercase mb-1 animate-pulse">
                    📧 LIVE TEMPLATE OUTPUT PREVIEW:
                  </span>
                  <div className="bg-white p-2.5 rounded border border-zinc-200 text-[10px] space-y-1 text-zinc-700">
                    <p><strong>To:</strong> {selectedEmployee.email || `${selectedEmployee.name.toLowerCase().replace(/\s+/g, "")}@csc-center.com`}</p>
                    <p><strong>Subject:</strong> {customSubjectPrefix} Weekly Performance Summary: {selectedEmployee.name}</p>
                    <hr className="my-1.5" />
                    <p className="whitespace-pre-wrap leading-tight text-zinc-650 font-mono">
                      {`Dear ${selectedEmployee.name},
Here is your weekly performance summary email for the period ${sevenDaysAgo.toISOString().split("T")[0]} to ${currentDate.toISOString().split("T")[0]}...
Revenue: ₹${weeklyStats.totalRevenue.toFixed(2)}
Completed Tasks: ${weeklyStats.completedTasksCount}`}
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={handleDispatchEmail}
          disabled={submitting || !selectedEmployee}
          className="mt-5 w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
        >
          <Send className="w-3.5 h-3.5" />
          {submitting ? "Compiling performance indexes..." : "Dispatch Weekly Performance Email"}
        </button>
      </div>

      {/* RIGHT COLUMN: Chronic logs archive of Weekly Email notifications sent */}
      <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-5 shadow-3xs flex flex-col h-[520px]">
        <div className="flex items-center justify-between border-b border-zinc-150 pb-3 flex-wrap gap-2">
          <div className="border-l-4 border-zinc-800 pl-3">
            <h3 className="font-extrabold text-zinc-900 text-sm uppercase tracking-wide flex items-center gap-1.5">
               Dispatched Bulletins Spooler
            </h3>
            <p className="text-xs text-zinc-500">Audit trail of simulated weekly emails sent out</p>
          </div>
          <span className="text-[10px] font-bold px-2.5 py-1 bg-zinc-100 border border-zinc-200 rounded-lg text-zinc-700">
            {dispatchedEmails.length} Transmitted summaries
          </span>
        </div>

        <div className="flex-1 overflow-y-auto pr-1 py-3.5 space-y-3 min-h-[300px]">
          {dispatchedEmails.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 border border-dashed border-zinc-200 rounded-xl bg-zinc-50/50 space-y-2.5">
              <Mail className="w-8 h-8 text-zinc-300" />
              <div>
                <p className="text-xs font-bold text-zinc-700">No Weekly performance emails dispatched yet</p>
                <p className="text-[11px] text-zinc-500 max-w-sm mx-auto mt-0.5">
                  Select an operator in the compiler form to compute live ratings, service billings, and task completion metrics to trigger automated SMTP dispatches.
                </p>
              </div>
            </div>
          ) : (
            dispatchedEmails.map((email) => {
              const isExpanded = expandedEmailId === email.id;

              return (
                <div 
                  key={email.id}
                  className={`border rounded-xl transition-all ${
                    isExpanded 
                      ? "bg-slate-50 border-zinc-300 shadow-3xs" 
                      : "bg-white hover:bg-zinc-50/60 border-zinc-200"
                  }`}
                >
                  <div 
                    onClick={() => setExpandedEmailId(isExpanded ? null : email.id)}
                    className="p-3.5 cursor-pointer flex items-start gap-3 select-none"
                  >
                    <div className="p-2.5 bg-indigo-50 border border-indigo-100 text-indigo-600 rounded-xl mt-0.5 shrink-0">
                      <Mail className="w-4 h-4" />
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <strong className="text-xs font-extrabold text-zinc-900 truncate">
                          {email.employeeName}
                        </strong>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="text-[9px] bg-emerald-50 text-emerald-700 font-extrabold border border-emerald-150 rounded px-1.5">
                            ✓ SENT
                          </span>
                          {isExpanded ? <ChevronUp className="w-3.5 h-3.5 text-zinc-400" /> : <ChevronDown className="w-3.5 h-3.5 text-zinc-400" />}
                        </div>
                      </div>

                      <p className="text-[11px] text-zinc-550 font-bold truncate max-w-md">
                        {email.subject}
                      </p>

                      <div className="flex items-center gap-2.5 pt-0.5 text-[10px] text-zinc-450 font-mono font-bold">
                        <span>💰: ₹{email.totalRevenue}</span>
                        <span>•</span>
                        <span>✓: {email.completedTasksCount} Tasks</span>
                        <span>•</span>
                        <span>⭐: {email.averageRating}</span>
                      </div>
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-4 pb-4.5 pt-2 border-t border-zinc-200 bg-white space-y-3 mt-1 rounded-b-xl animate-fade-in">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500 border-b pb-1.5">
                        <span className="font-semibold">
                          📅 Audited Period: <strong>{email.startDate}</strong> to <strong>{email.endDate}</strong>
                        </span>
                        <div className="space-x-1.5 flex">
                          <span className="font-mono bg-zinc-100 px-1.5 py-0.5 rounded text-zinc-600 border text-[9px]">
                            ID: {email.id}
                          </span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeleteEmailLog(email.id);
                            }}
                            className="text-rose-600 hover:text-white hover:bg-rose-600 p-0.5 px-1 rounded text-[8px] transition-all font-bold border border-rose-200"
                          >
                            Delete
                          </button>
                        </div>
                      </div>

                      <div className="bg-zinc-50 rounded-lg p-3 text-[11px] font-mono leading-relaxed text-zinc-700 border border-zinc-150 whitespace-pre-wrap block text-left">
                        {email.body}
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
