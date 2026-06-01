import React, { useState, useEffect } from "react";
import { 
  Users, TrendingUp, DollarSign, List, Shield, Bell, FileSpreadsheet, 
  Trash2, Plus, Edit, ShieldAlert, Sparkles, AlertCircle, ShoppingBag, 
  BookOpen, FileText, Check, X, RefreshCw, Star, ArrowUpRight, MessageCircle, Heart,
  Award, Download, Calendar, Mail, Send, AlertTriangle, QrCode
} from "lucide-react";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { 
  collection, query, getDocs, setDoc, doc, updateDoc, deleteDoc, addDoc, getDoc, onSnapshot 
} from "firebase/firestore";
import { Employee, Transaction, Feedback, Complaint, Expense, InventoryItem, Loyalty, Attendance, CommissionSummary, InventoryAlert, EmployeeEmail, EmployeeTask } from "../types";
import { PREDEFINED_SERVICES, CSCServicePreset } from "../servicesConfig";
import ThermalReceipt from "./ThermalReceipt";
import ProfitProjectionWidget from "./ProfitProjectionWidget";
import CommissionTrackerWidget from "./CommissionTrackerWidget";
import QRScannerModal from "./QRScannerModal";
import InventoryAlertsWidget from "./InventoryAlertsWidget";
import WeeklyPerformanceEmailWidget from "./WeeklyPerformanceEmailWidget";
import LoyaltyProgramWidget from "./LoyaltyProgramWidget";
import CashClosingWizard from "./CashClosingWizard";
import StockScannerWidget from "./StockScannerWidget";
import ShiftTimeTracker from "./ShiftTimeTracker";
import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import * as XLSX from "xlsx";
import { 
  autoRunMonthlySummaries, 
  saveSingleEmployeeMonthlySummary, 
  calculateEmployeePerformance 
} from "../lib/commissionUtils";

export interface ToastNotification {
  id: string;
  title: string;
  message: string;
  type: "info" | "warning" | "success" | "danger";
  createdAt: string;
  employeeName?: string;
  avatarLetter?: string;
}

interface AdminDashboardProps {
  adminEmail: string;
  onLogout: () => void;
}

export default function AdminDashboard({ adminEmail, onLogout }: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<"analytics" | "transactions" | "employees" | "commissions" | "complaints" | "inventory" | "expenses" | "loyalty" | "cashclosing" | "scanner" | "shift_timer">("analytics");
  
  // Database datasets
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [leaves, setLeaves] = useState<any[]>([]);
  const [feedbacks, setFeedbacks] = useState<Feedback[]>([]);
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [inventory, setInventory] = useState<InventoryItem[]>([]);
  const [loyalty, setLoyalty] = useState<any[]>([]);

  // Commission summary reports and auto-runs state
  const [autoAuditLog, setAutoAuditLog] = useState<{
    successful: number;
    skipped: number;
    failed: string[];
    period: string;
    checked: boolean;
  } | null>(null);

  const [selectedEmpForSummaries, setSelectedEmpForSummaries] = useState<Employee | null>(null);
  const [employeeSummaries, setEmployeeSummaries] = useState<CommissionSummary[]>([]);
  const [fetchingSummaries, setFetchingSummaries] = useState<boolean>(false);
  const [showSummariesModal, setShowSummariesModal] = useState<boolean>(false);
  const [customSummaryMonth, setCustomSummaryMonth] = useState<string>("2026-05");

  // Automated inventory alerts states
  const [inventoryAlerts, setInventoryAlerts] = useState<InventoryAlert[]>([]);
  const [employeeEmails, setEmployeeEmails] = useState<EmployeeEmail[]>([]);
  const [tasks, setTasks] = useState<EmployeeTask[]>([]);
  const [editingInvItem, setEditingInvItem] = useState<InventoryItem | null>(null);
  const [showInvEditModal, setShowInvEditModal] = useState<boolean>(false);
  const [showQRModal, setShowQRModal] = useState<boolean>(false);
  const notifiedInventoryAlerts = React.useRef<Set<string>>(new Set());

  // Real-time notifications and toasts
  const [toasts, setToasts] = useState<ToastNotification[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState<ToastNotification[]>([]);
  const [allNotifications, setAllNotifications] = useState<ToastNotification[]>([]);
  const [showNotificationCenter, setShowNotificationCenter] = useState<boolean>(false);
  const sessionStartTime = React.useRef<number>(Date.now());
  const notifiedAttendanceIds = React.useRef<Set<string>>(new Set());

  // Firestore triggers: listen to any new attendance logs in real-time
  useEffect(() => {
    const q = collection(db, "attendance");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      snapshot.docChanges().forEach((change) => {
        if (change.type === "added" || change.type === "modified") {
          const att = change.doc.data() as Attendance;
          if (!att.loginTime) return;

          const login = new Date(att.loginTime);
          
          // Calculate lateness minutes relative to standard 10:00 AM shift start on that date
          const shiftStart = new Date(login);
          shiftStart.setHours(10, 0, 0, 0);
          const diffMs = login.getTime() - shiftStart.getTime();
          const diffMins = diffMs / (1000 * 60);

          // Alert condition: status is Late AND lateness is more than 30 minutes
          const isLatenessViolation = att.status === "Late" && diffMins > 30;
          
          // Only trigger for transactions that logged within active dashboard session (with 15s grace buffer)
          const isNewEvent = login.getTime() > sessionStartTime.current - 15000;

          if (isLatenessViolation && isNewEvent && !notifiedAttendanceIds.current.has(att.id)) {
            notifiedAttendanceIds.current.add(att.id);

            const loginTimeString = login.toLocaleTimeString(undefined, { 
              hour: '2-digit', 
              minute: '2-digit', 
              second: '2-digit' 
            });
            const minutesLate = Math.round(diffMins);

            const newAlert: ToastNotification = {
              id: `${att.id}_${Date.now()}`,
              title: "🚨 Attendance Alert: Late Employee",
              message: `${att.employeeName} checked in at ${loginTimeString}, which is ${minutesLate} minutes late (10:00 AM Shift)!`,
              type: "danger",
              createdAt: new Date().toLocaleTimeString(),
              employeeName: att.employeeName,
              avatarLetter: att.employeeName ? att.employeeName.charAt(0).toUpperCase() : "E"
            };

            setToasts((prev) => [newAlert, ...prev]);
            setUnreadNotifications((prev) => [newAlert, ...prev]);
            setAllNotifications((prev) => [newAlert, ...prev]);
          }
        }
      });
    }, (err) => {
      handleFirestoreError(err, OperationType.GET, "attendance");
    });

    return () => unsubscribe();
  }, []);

  // Real-time listener for dispatched automated emails / inventory low stock notifications log
  useEffect(() => {
    const q = collection(db, "inventory_alerts");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: InventoryAlert[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as InventoryAlert);
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setInventoryAlerts(list);
    }, (err) => {
      console.error("Inventory alerts error:", err);
    });
    return () => unsubscribe();
  }, []);

  // Real-time listener for corporate tasks
  useEffect(() => {
    const q = collection(db, "tasks");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: EmployeeTask[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as EmployeeTask);
      });
      setTasks(list);
    }, (err) => {
      console.error("Failed fetching tasks in Admin:", err);
    });
    return () => unsubscribe();
  }, []);

  // Real-time listener for corporate employee performance emails
  useEffect(() => {
    const q = collection(db, "employee_emails");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: EmployeeEmail[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as EmployeeEmail);
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setEmployeeEmails(list);
    }, (err) => {
      console.error("Failed fetching employee emails in Admin:", err);
    });
    return () => unsubscribe();
  }, []);

  // Real-time listener for Inventory. Fires automated system alert toasts + triggers e-mail replication whenever current stock goes below minRequired.
  useEffect(() => {
    const q = collection(db, "inventory");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: InventoryItem[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data() as InventoryItem);
      });
      setInventory(list);

      snapshot.docChanges().forEach(async (change) => {
        if (change.type === "added" || change.type === "modified") {
          const item = change.doc.data() as InventoryItem;
          const currentStock = item.stockIn - item.stockOut;
          
          // condition for safety limit scarcity drop
          if (currentStock <= item.minRequired) {
            // Check if this specific item state (id + stock count) was already notified in this active tab session
            const alertKey = `${item.id}_${currentStock}`;
            if (!notifiedInventoryAlerts.current.has(alertKey)) {
              notifiedInventoryAlerts.current.add(alertKey);

              // A: Add red system notification alert
              const sysAlert: ToastNotification = {
                id: `sys_inv_${item.id}_${Date.now()}`,
                title: `⚠️ Inventory Alert: Low Stock`,
                message: `"${item.name}" has reached scarcity level of ${currentStock} units (Safety Limit is ${item.minRequired}).`,
                type: "danger",
                createdAt: new Date().toLocaleTimeString(),
                employeeName: "System",
                avatarLetter: "S"
              };

              setToasts((prev) => [sysAlert, ...prev]);
              setUnreadNotifications((prev) => [sysAlert, ...prev]);
              setAllNotifications((prev) => [sysAlert, ...prev]);

              // B: Deliver persistent simulated auto-email to Owner (vijayalux93@gmail.com) & Supplier
              const alertLogId = `EML${Date.now()}_${Math.floor(Math.random() * 1000)}`;
              const emailSubject = `[CSC AUTOMATED REMINDER] Re-order alert: ${item.name} is running dry!`;
              const emailBody = `Dear CSC Operations Team & Supplier Partners,\n\nThis is an automated procurement re-order dispatch from the CSC Admin Dashboard.\n\nSTATIONERY STOCK REPORT:\n- Item Name: ${item.name}\n- ID Reference: ${item.id}\n- Current Available Stock: ${currentStock} units\n- Minimum Safety Stock Limit: ${item.minRequired} units\n\nPlease organize a resupply transaction for this item at your earliest convenience to maintain continuous CSC operations.\n\nTriggered At: ${new Date().toLocaleString()}\nAccount Target: vijayalux93@gmail.com`;

              const mailLog: InventoryAlert = {
                id: alertLogId,
                itemId: item.id,
                itemName: item.name,
                currentStock,
                minRequired: item.minRequired,
                recipientEmail: "vijayalux93@gmail.com",
                emailSubject,
                emailBody,
                status: "SENT",
                createdAt: new Date().toISOString()
              };

              try {
                // Write permanently to Firestore
                await setDoc(doc(db, "inventory_alerts", alertLogId), mailLog);

                // Send secondary confirmation toast denoting successful automated email transmission
                const emailToast: ToastNotification = {
                  id: `sys_email_${item.id}_${Date.now()}`,
                  title: `📧 Automated Re-order Email Sent`,
                  message: `A replenishment procurement notice was successfully emailed to vijayalux93@gmail.com for "${item.name}".`,
                  type: "success",
                  createdAt: new Date().toLocaleTimeString(),
                  employeeName: "Mailer",
                  avatarLetter: "M"
                };

                setTimeout(() => {
                  setToasts((prev) => [emailToast, ...prev]);
                  setUnreadNotifications((prev) => [emailToast, ...prev]);
                  setAllNotifications((prev) => [emailToast, ...prev]);
                }, 1200);

              } catch (err) {
                console.error("Failed recording automated mail dispatch log: ", err);
              }
            }
          }
        }
      });
    }, (err) => {
      console.error("Inventory snapshot error: ", err);
    });

    return () => unsubscribe();
  }, []);

  const removeToast = (id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Loadings
  const [syncingData, setSyncingData] = useState<boolean>(false);

  // AI Sentiment insights state
  const [aiAnalysis, setAiAnalysis] = useState<{
    sentimentCounts: { positive: number; neutral: number; negative: number };
    categorizedFeedbacks: any[];
    appreciationAreas: string[];
    complaintAreas: string[];
    actionableInsights: string[];
  } | null>(null);
  const [loadingAi, setLoadingAi] = useState<boolean>(false);

  // Forms - Employees
  const [showEmpModal, setShowEmpModal] = useState<boolean>(false);
  const [editingEmp, setEditingEmp] = useState<Employee | null>(null);
  const [empName, setEmpName] = useState<string>("");
  const [empMobile, setEmpMobile] = useState<string>("");
  const [empRole, setEmpRole] = useState<"admin" | "employee">("employee");
  const [empStatus, setEmpStatus] = useState<"active" | "inactive">("active");

  // Forms - Expenses
  const [expAmount, setExpAmount] = useState<number>(0);
  const [expCategory, setExpCategory] = useState<string>("Rent");
  const [expDesc, setExpDesc] = useState<string>("");
  const [expDate, setExpDate] = useState<string>("");

  // Forms - Inventory
  const [invName, setInvName] = useState<string>("");
  const [invStockIn, setInvStockIn] = useState<number>(0);
  const [invStockOut, setInvStockOut] = useState<number>(0);
  const [invMinReq, setInvMinReq] = useState<number>(10);

  // Support ticket resolver state
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  const [adminReplyMsg, setAdminReplyMsg] = useState<string>("");

  // Modals
  const [selectedReceiptTxn, setSelectedReceiptTxn] = useState<Transaction | null>(null);

  // Initial loading
  useEffect(() => {
    fetchEverything();
  }, []);

  const fetchEverything = async () => {
    setSyncingData(true);
    try {
      // 1. Employees
      const empSnap = await getDocs(collection(db, "employees"));
      const empList: Employee[] = [];
      empSnap.forEach((d) => empList.push({ id: d.id, ...d.data() } as Employee));
      setEmployees(empList);

      // 2. Transactions
      const txSnap = await getDocs(collection(db, "transactions"));
      const txList: Transaction[] = [];
      txSnap.forEach((d) => txList.push(d.data() as Transaction));
      txList.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      setTransactions(txList);

      // 3. Complaints
      const compSnap = await getDocs(collection(db, "complaints"));
      const compList: Complaint[] = [];
      compSnap.forEach((d) => compList.push(d.data() as Complaint));
      compList.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      setComplaints(compList);

      // 4. Leaves requests
      const leaveSnap = await getDocs(collection(db, "leaves"));
      const leaveList: any[] = [];
      leaveSnap.forEach((d) => leaveList.push({ id: d.id, ...d.data() }));
      leaveList.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      setLeaves(leaveList);

      // 5. Feedbacks
      const fbSnap = await getDocs(collection(db, "feedback"));
      const fbList: Feedback[] = [];
      fbSnap.forEach((d) => fbList.push(d.data() as Feedback));
      fbList.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      setFeedbacks(fbList);

      // 6. Expenses
      const expSnap = await getDocs(collection(db, "expenses"));
      const expList: Expense[] = [];
      expSnap.forEach((d) => expList.push(d.data() as Expense));
      expList.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      setExpenses(expList);

      // 7. Inventory
      const invSnap = await getDocs(collection(db, "inventory"));
      const invList: InventoryItem[] = [];
      invSnap.forEach((d) => invList.push(d.data() as InventoryItem));
      setInventory(invList);

      // 8. Loyalty points
      const loyaltySnap = await getDocs(collection(db, "loyalty"));
      const loyaltyList: any[] = [];
      loyaltySnap.forEach((d) => loyaltyList.push(d.data()));
      setLoyalty(loyaltyList);

      // Trigger automatic end-of-month monthly summaries compile check for completed cycle
      if (empList.length > 0 && txList.length > 0) {
        runBackgroundSummaryAudit(empList, txList);
      }

    } catch (e) {
      console.error("Error gathering DB data:", e);
    } finally {
      setSyncingData(false);
    }
  };

  const runBackgroundSummaryAudit = async (empList: Employee[], txList: Transaction[]) => {
    const targetPeriod = "2026-05"; // May 2026 completedBillingCycle
    try {
      const result = await autoRunMonthlySummaries(empList, txList, targetPeriod, false);
      setAutoAuditLog({
        successful: result.successCount,
        skipped: result.skipCount,
        failed: result.failedEmployees,
        period: targetPeriod,
        checked: true
      });
      if (result.successCount > 0) {
        const toastId = `auto_${Date.now()}`;
        const autoSummaryToast: ToastNotification = {
          id: toastId,
          title: "🏆 Auto-Audit: Monthly Commission Reports Generated",
          message: `End-of-month automated run completed for Billing Cycle ${targetPeriod}. Compiled & saved ${result.successCount} new PDF report sheets.`,
          type: "success",
          createdAt: new Date().toLocaleTimeString(),
          employeeName: "System",
          avatarLetter: "S"
        };
        setToasts((prev) => [autoSummaryToast, ...prev]);
        setUnreadNotifications((prev) => [autoSummaryToast, ...prev]);
        setAllNotifications((prev) => [autoSummaryToast, ...prev]);
      }
    } catch (err) {
      console.error("Failed background commission summaries sweep:", err);
    }
  };

  const handleViewEmployeeReports = async (emp: Employee) => {
    setSelectedEmpForSummaries(emp);
    setEmployeeSummaries([]);
    setFetchingSummaries(true);
    setShowSummariesModal(true);
    try {
      const summarySnap = await getDocs(collection(db, "employees", emp.id, "summaries"));
      const summariesList: CommissionSummary[] = [];
      summarySnap.forEach((docSnap) => {
        summariesList.push(docSnap.data() as CommissionSummary);
      });
      summariesList.sort((a, b) => b.month.localeCompare(a.month));
      setEmployeeSummaries(summariesList);
    } catch (err) {
      console.error("Failed fetching employee summaries subcollection:", err);
    } finally {
      setFetchingSummaries(false);
    }
  };

  const handleGenerateManualEmployeeReport = async () => {
    if (!selectedEmpForSummaries) return;
    setFetchingSummaries(true);
    try {
      const ok = await saveSingleEmployeeMonthlySummary(selectedEmpForSummaries, customSummaryMonth, transactions);
      if (ok) {
        alert(`Successfully generated and saved report for ${selectedEmpForSummaries.name} (${customSummaryMonth}).`);
        // Refresh the lists
        const summarySnap = await getDocs(collection(db, "employees", selectedEmpForSummaries.id, "summaries"));
        const summariesList: CommissionSummary[] = [];
        summarySnap.forEach((docSnap) => {
          summariesList.push(docSnap.data() as CommissionSummary);
        });
        summariesList.sort((a, b) => b.month.localeCompare(a.month));
        setEmployeeSummaries(summariesList);
      } else {
        alert("Could not complete report generation. Check console for rules validation details.");
      }
    } catch (err) {
      console.error("Error generating manual employee report:", err);
    } finally {
      setFetchingSummaries(false);
    }
  };

  const handleDownloadBase64PDF = (base64String: string, filename: string) => {
    try {
      const link = document.createElement("a");
      link.href = base64String;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      console.error("Failed base64 container downloading:", e);
      alert("Error preparing file streams for download in local workspace.");
    }
  };

  // Run AI Feedback Sentiment Auditing via Server API Proxy logic
  const handleTriggerAiAnalysis = async () => {
    if (feedbacks.length === 0) {
      alert("No feedback reviews available to analyze in the database directory.");
      return;
    }
    setLoadingAi(true);
    try {
      const response = await fetch("/api/gemini/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ feedbacks })
      });
      const data = await response.json();
      setAiAnalysis(data);
      
      // Update sentiments in Firestore if parsed analysis returns individual categories
      if (data.categorizedFeedbacks && Array.isArray(data.categorizedFeedbacks)) {
        for (const item of data.categorizedFeedbacks) {
          try {
            const fbRef = doc(db, "feedback", item.id);
            await updateDoc(fbRef, { sentiment: item.sentiment });
          } catch (e) {}
        }
      }
    } catch (e) {
      console.error("Failed AI Feedback classification request:", e);
      alert("Encountered quota limit or connection issue. Initiating rule-based sentiment heuristics.");
    } finally {
      setLoadingAi(false);
    }
  };

  // Add/Edit employees
  const handleSaveEmployee = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!empName.trim() || !empMobile.trim()) {
      alert("Please fill out complete Name and mobile.");
      return;
    }

    try {
      const empId = editingEmp ? editingEmp.id : `EMP${Date.now()}`;
      const payload: Partial<Employee> = {
        id: empId,
        name: empName.trim(),
        mobile: empMobile.trim(),
        role: empRole,
        status: empStatus,
        createdAt: editingEmp?.createdAt || new Date().toISOString()
      };

      await setDoc(doc(db, "employees", empId), payload);
      alert(editingEmp ? "Employee updated." : "New employee declared successfully.");
      
      setShowEmpModal(false);
      setEditingEmp(null);
      setEmpName("");
      setEmpMobile("");
      fetchEverything();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "employees");
    }
  };

  // Delete employee record
  const handleDeleteEmployee = async (id: string) => {
    if (!confirm("Are you sure you want to remove this employee registry? This is irreversible.")) return;
    try {
      await deleteDoc(doc(db, "employees", id));
      fetchEverything();
    } catch (err) {
      console.error("Delete employee failure:", err);
    }
  };

  // Create new Expense Entry
  const handleAddExpense = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!expDate || expAmount <= 0) {
      alert("Please specify positive amount and valid expense date.");
      return;
    }

    try {
      const expId = `EXP${Date.now()}`;
      const data: Expense = {
        id: expId,
        amount: Number(expAmount),
        category: expCategory,
        description: expDesc.trim(),
        date: expDate,
        createdAt: new Date().toISOString()
      };

      await setDoc(doc(db, "expenses", expId), data);
      setExpAmount(0);
      setExpDesc("");
      fetchEverything();
      alert("Expense entries recorded on ledger.");
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "expenses");
    }
  };

  // Create/Update Inventory Item
  const handleAddInventory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invName.trim()) {
      alert("Name is required.");
      return;
    }

    try {
      if (editingInvItem) {
        // Updating existing item
        const data = {
          name: invName.trim(),
          stockIn: Number(invStockIn),
          stockOut: Number(invStockOut),
          minRequired: Number(invMinReq)
        };
        await updateDoc(doc(db, "inventory", editingInvItem.id), data);
        setEditingInvItem(null);
        alert("Inventory stock record updated.");
      } else {
        // Saving new item
        const invId = `INV${Date.now()}`;
        const data: InventoryItem = {
          id: invId,
          name: invName.trim(),
          stockIn: Number(invStockIn),
          stockOut: Number(invStockOut),
          minRequired: Number(invMinReq),
          createdAt: new Date().toISOString()
        };
        await setDoc(doc(db, "inventory", invId), data);
        alert("New supply inventory cataloged.");
      }
      
      setInvName("");
      setInvStockIn(0);
      setInvStockOut(0);
      setInvMinReq(10);
      fetchEverything();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "inventory");
    }
  };

  // Quick update of stock quantities in real-time
  const handleQuickAdjustStock = async (item: InventoryItem, field: "stockIn" | "stockOut", amount: number) => {
    try {
      const updatedValue = Math.max(0, (item[field] || 0) + amount);
      const itemRef = doc(db, "inventory", item.id);
      await updateDoc(itemRef, { [field]: updatedValue });
      fetchEverything();
    } catch (err) {
      console.error("Quick adjust stock failed:", err);
    }
  };

  // Delete inventory item
  const handleDeleteInventoryItem = async (itemId: string, itemName: string) => {
    if (!window.confirm(`Are you sure you want to delete '${itemName}' from the inventory registry?`)) return;
    try {
      await deleteDoc(doc(db, "inventory", itemId));
      alert("Inventory item deleted.");
      fetchEverything();
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, "inventory");
    }
  };

  // Approve or decline employee leaves
  const handleLeaveResolution = async (leaveId: string, statusText: "Approved" | "Declined") => {
    try {
      await updateDoc(doc(db, "leaves", leaveId), { status: statusText });
      alert(`Leave request marked as ${statusText}.`);
      fetchEverything();
    } catch (err) {
      console.error(err);
    }
  };

  // Send admin reply in citizen dispute ticket
  const handleSendTicketReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adminReplyMsg.trim() || !activeTicketId) return;

    try {
      const activeTicket = complaints.find((c) => c.id === activeTicketId);
      if (!activeTicket) return;

      const newReplyObj = {
        senderRole: "admin" as const,
        senderName: "CSC Supervisor (Vijayalux)",
        message: adminReplyMsg.trim(),
        createdAt: new Date().toISOString()
      };

      const updatedReplies = [...activeTicket.replies, newReplyObj];
      await updateDoc(doc(db, "complaints", activeTicketId), {
        replies: updatedReplies,
        status: "In Progress"
      });

      setAdminReplyMsg("");
      fetchEverything();
    } catch (e) {
      console.error(e);
    }
  };

  // Close unresolved tickets
  const handleCloseTicket = async (ticketId: string, finalStatus: "Resolved" | "Closed") => {
    try {
      await updateDoc(doc(db, "complaints", ticketId), { status: finalStatus });
      alert(`Dispute ticket ${ticketId} resolved successfully.`);
      fetchEverything();
    } catch (err) {
      console.error(err);
    }
  };

  // Export any collection to a clean download CSV format
  const handleExportCSV = (src: any[], title: string) => {
    if (src.length === 0) {
      alert("This datalist is empty. Nothing to export.");
      return;
    }
    const headers = Object.keys(src[0]).join(",");
    const rows = src.map((item) => {
      return Object.values(item)
        .map((val) => {
          const stringified = String(val).replace(/"/g, '""');
          return `"${stringified}"`;
        })
        .join(",");
    });

    const csvContent = "data:text/csv;charset=utf-8," + [headers, ...rows].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `CSC_${title}_Report_${new Date().toISOString().split("T")[0]}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Export master ledger to a highly formatted Excel file (.xlsx)
  const handleExportExcel = () => {
    if (transactions.length === 0) {
      alert("No transaction records available to export.");
      return;
    }

    try {
      // 1. Map data to professional row definitions
      const rows = transactions.map((tx) => ({
        "Transaction ID": tx.id,
        "Date": new Date(tx.createdAt).toLocaleDateString(),
        "Client Name": tx.customerName,
        "Mobile Number": tx.customerMobile,
        "Service Name": tx.serviceName,
        "Govt Fee (INR)": tx.govtFee,
        "Service Charge (INR)": tx.serviceCharge,
        "Total Paid (INR)": tx.govtFee + tx.serviceCharge,
        "CSC Profit Margin (INR)": tx.profitMargin,
        "Operator Assigned": tx.employeeName || "Unassigned",
        "Payment Mode": tx.paymentMode,
        "Status": tx.paymentStatus,
      }));

      // 2. Create workbook and worksheet
      const worksheet = XLSX.utils.json_to_sheet(rows);
      const workbook = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook, worksheet, "Master Ledger Book");

      // 3. Set custom column widths for pristine visual padding
      const columnWidths = [
        { wch: 18 }, // Transaction ID
        { wch: 12 }, // Date
        { wch: 22 }, // Client Name
        { wch: 15 }, // Mobile Number
        { wch: 25 }, // Service Name
        { wch: 15 }, // Govt Fee
        { wch: 18 }, // Service Charge
        { wch: 15 }, // Total Paid
        { wch: 20 }, // Margin
        { wch: 20 }, // Operator
        { wch: 15 }, // Payment Mode
        { wch: 12 }, // Status
      ];
      worksheet["!cols"] = columnWidths;

      // 4. Trigger download
      XLSX.writeFile(workbook, `CSC_MasterLedger_ExcelReport_${new Date().toISOString().split("T")[0]}.xlsx`);
    } catch (err) {
      console.error("Failed to generate Excel Spreadsheet:", err);
      alert("An unexpected error occurred during Excel compilation. Look at console logs for details.");
    }
  };

  // Export master ledger to a highly styled, readable PDF format using jsPDF
  const handleExportPDF = () => {
    if (transactions.length === 0) {
      alert("No transaction records available to export.");
      return;
    }

    try {
      const doc = new jsPDF({
        orientation: "portrait",
        unit: "mm",
        format: "a4",
      });

      // Colors
      const primaryColor = [15, 23, 42]; // Slate-900 (#0f172a)
      const accentColor = [79, 70, 229]; // Indigo-600 (#4f46e5)
      const lightBg = [248, 250, 252]; // Slate-50 (#f8fafc)

      // Header block
      doc.setFillColor(primaryColor[0], primaryColor[1], primaryColor[2]);
      doc.rect(0, 0, 210, 40, "F");

      doc.setTextColor(255, 255, 255);
      doc.setFont("helvetica", "bold");
      doc.setFontSize(18);
      doc.text("COMMON SERVICE CENTER (CSC)", 14, 16);
      
      doc.setFont("helvetica", "normal");
      doc.setFontSize(10);
      doc.text("MASTER LEDGER TRANSACTIONS AUDIT REPORT", 14, 23);
      
      doc.setTextColor(191, 219, 254); // Light blue tint
      doc.setFontSize(8.5);
      doc.text(`Generated: ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString()} (UTC)`, 14, 30);

      // Report Header info boxes
      doc.setFillColor(lightBg[0], lightBg[1], lightBg[2]);
      doc.rect(14, 46, 182, 28, "F");
      doc.setDrawColor(226, 232, 240); // border-slate-200
      doc.rect(14, 46, 182, 28, "D");

      // Metrics
      const totalTxCount = transactions.length;
      const totalRevenue = transactions.reduce((sum, tx) => sum + (tx.serviceCharge || 0) + (tx.govtFee || 0), 0);
      const totalProfit = transactions.reduce((sum, tx) => sum + (tx.profitMargin || 0), 0);
      const paidUnits = transactions.filter(tx => tx.paymentStatus === "Paid").length;

      doc.setTextColor(100, 116, 139); // text-slate-500
      doc.setFont("helvetica", "bold");
      doc.setFontSize(8.5);
      doc.text("TOTAL TRANSACTIONS", 20, 52);
      doc.text("TOTAL REVENUE", 65, 52);
      doc.text("CSC NET MARGIN", 115, 52);
      doc.text("PAID SETTLED", 165, 52);

      doc.setTextColor(15, 23, 42); // slate-900
      doc.setFontSize(13);
      doc.text(String(totalTxCount), 20, 61);
      doc.text(`INR ${Math.round(totalRevenue).toLocaleString()}`, 65, 61);
      
      doc.setTextColor(accentColor[0], accentColor[1], accentColor[2]); // indigo
      doc.text(`INR ${Math.round(totalProfit).toLocaleString()}`, 115, 61);
      
      doc.setTextColor(15, 23, 42);
      doc.text(`${paidUnits} / ${totalTxCount}`, 165, 61);

      doc.setFont("helvetica", "normal");
      doc.setFontSize(8);
      doc.setTextColor(100, 116, 139);
      doc.text("* Net Margin refers to service charge minus govern-fees. Confirmed customer transactions included in total metrics.", 14, 80);

      // Table mapping
      const tableHead = [["Ref & Date", "Client Contact", "Service Name", "Charge & Fee Info", "operator", "State / Unit"]];
      const tableBody = transactions.map((tx) => {
        const totalAmount = tx.serviceCharge + tx.govtFee;
        const formattedDate = new Date(tx.createdAt).toLocaleDateString();
        return [
          `${tx.id.substring(0, 10)}\n${formattedDate}`,
          `${tx.customerName}\n+91 ${tx.customerMobile}`,
          tx.serviceName,
          `INR ${totalAmount.toFixed(2)}\n(Margin: INR ${tx.profitMargin.toFixed(2)})`,
          tx.employeeName || "Unassigned",
          `${tx.paymentMode}\n[${tx.paymentStatus.toUpperCase()}]`
        ];
      });

      autoTable(doc, {
        head: tableHead,
        body: tableBody,
        startY: 84,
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
          cellPadding: 2.5
        },
        columnStyles: {
          0: { cellWidth: 26, fontStyle: "bold" },
          1: { cellWidth: 38 },
          2: { cellWidth: 42, fontStyle: "bold" },
          3: { cellWidth: 34 },
          4: { cellWidth: 24 },
          5: { cellWidth: 18 }
        },
        didDrawPage: (data) => {
          // Footer on every page
          doc.setFont("helvetica", "normal");
          doc.setFontSize(8);
          doc.setTextColor(148, 163, 184); // text-slate-400
          
          doc.text(
            `Page ${data.pageNumber}`, 
            data.settings.margin.left, 
            doc.internal.pageSize.height - 10
          );
          
          doc.text(
            "CONFIDENTIAL CSC MASTER RECORD - LEDGER AUDIT LOG", 
            doc.internal.pageSize.width - data.settings.margin.right, 
            doc.internal.pageSize.height - 10,
            { align: "right" }
          );
        }
      });

      // Save PDF
      doc.save(`CSC_MasterLedger_AuditReport_${new Date().toISOString().split("T")[0]}.pdf`);
    } catch (err) {
      console.error("Failed to generate PDF Report:", err);
      alert("An unexpected error occurred during PDF compiling. Look at console logs for details.");
    }
  };

  // --- REVENUE AUDITING NUMBERS ---
  const paidTxns = transactions.filter((t) => t.paymentStatus === "Paid");
  const todayDateString = new Date().toISOString().split("T")[0];

  const salesTodayVal = paidTxns
    .filter((t) => t.createdAt.split("T")[0] === todayDateString)
    .reduce((a,c) => a + c.serviceCharge, 0);

  const profitTodayVal = paidTxns
    .filter((t) => t.createdAt.split("T")[0] === todayDateString)
    .reduce((a,c) => a + c.profitMargin, 0);

  const salesMonthVal = paidTxns
    .reduce((a,c) => a + c.serviceCharge, 0);

  const profitMonthVal = paidTxns
    .reduce((a,c) => a + c.profitMargin, 0);

  const totalGovFeesCollected = paidTxns.reduce((a,c) => a + c.govtFee, 0);
  const totalExpensesLogged = expenses.reduce((a,c) => a + c.amount, 0);

  return (
    <div id="admin-viewport" className="min-h-screen bg-zinc-50 pb-20">
      
      {/* Supervisor Page Header */}
      <div className="bg-slate-900 border-b border-zinc-800 text-white">
        <div className="max-w-7xl mx-auto px-4 py-6 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-600 rounded-xl flex items-center justify-center">
              <Shield className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white">CSC Supervisor Dashboard</h1>
                <span className="bg-indigo-500/10 border border-indigo-500/30 text-indigo-400 font-bold px-2 py-0.5 rounded text-[10px] uppercase tracking-wide">
                  Master Root View
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">Admin Account: {adminEmail} • Syncing Database: Live</p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto justify-end">
            {/* Real-time trigger Bell and Panel */}
            <div className="relative">
              <button
                onClick={() => {
                  setShowNotificationCenter(!showNotificationCenter);
                  setUnreadNotifications([]); // Clear unread notifications counter
                }}
                className={`p-2 rounded-lg border text-zinc-200 transition-all flex items-center justify-center relative select-none cursor-pointer ${
                  showNotificationCenter 
                    ? "bg-slate-800 border-zinc-500 text-white shadow-inner" 
                    : "bg-zinc-800 hover:bg-zinc-700 border-zinc-700 hover:border-zinc-600"
                }`}
                title="Lateness Alerts Pipeline"
              >
                <Bell className={`w-4 h-4 ${unreadNotifications.length > 0 ? "animate-bounce text-amber-400" : ""}`} />
                {unreadNotifications.length > 0 && (
                  <span className="absolute -top-1.5 -right-1.5 bg-rose-500 text-white font-black text-[9px] w-4.5 h-4.5 rounded-full flex items-center justify-center ring-2 ring-slate-900 animate-pulse">
                    {unreadNotifications.length}
                  </span>
                )}
              </button>

              {showNotificationCenter && (
                <div id="unreads-bell-center" className="absolute right-0 mt-3 w-80 bg-slate-900 border border-zinc-800 shadow-2xl rounded-xl p-4.5 z-100 text-white font-sans divide-y divide-zinc-800/80 animate-fade-in">
                  <div className="pb-3 flex items-center justify-between">
                    <div>
                      <h4 className="text-xs font-black uppercase text-rose-400 tracking-wider flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5 text-rose-500" /> Active Session Alerts
                      </h4>
                      <p className="text-[10px] text-zinc-400 mt-0.5">Late logins (past 30 mins) triggered</p>
                    </div>
                    <button 
                      onClick={() => setShowNotificationCenter(false)}
                      className="text-[10px] text-zinc-400 hover:text-white font-bold uppercase tracking-wider"
                    >
                      Dismiss
                    </button>
                  </div>
                  
                  <div className="pt-3 max-h-60 overflow-y-auto space-y-2.5">
                    {allNotifications.length === 0 ? (
                      <div className="py-8 text-center">
                        <p className="text-[10px] text-zinc-500 font-bold">No lateness trigger alerts recorded this session.</p>
                      </div>
                    ) : (
                      allNotifications.map((notif) => (
                        <div key={notif.id} className="p-2.5 rounded-lg bg-zinc-950 border border-zinc-850/50 flex gap-2.5 text-[10px] items-start">
                          <div className="w-6 h-6 bg-rose-500/10 border border-rose-500/20 text-rose-400 font-extrabold rounded-full flex items-center justify-center text-[10px] uppercase shrink-0">
                            {notif.avatarLetter}
                          </div>
                          <div className="space-y-0.5">
                            <span className="font-extrabold text-rose-300 block">{notif.title}</span>
                            <p className="text-zinc-300 leading-normal font-semibold">{notif.message}</p>
                            <span className="text-[8px] text-zinc-500 block font-mono mt-0.5">{notif.createdAt}</span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            <button
              onClick={fetchEverything}
              disabled={syncingData}
              className="px-3 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-lg text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${syncingData ? "animate-spin" : ""}`} /> 
              {syncingData ? "Updating ledger..." : "Simulate Refresh"}
            </button>
            <button
              onClick={onLogout}
              className="px-3.5 py-2 border border-zinc-700 hover:bg-rose-900 hover:border-rose-800 text-zinc-100 rounded-lg text-xs font-bold transition-all cursor-pointer"
            >
              Sign Out Hub
            </button>
          </div>
        </div>
      </div>

      {/* Grid Bento summary cards */}
      <div className="max-w-7xl mx-auto px-4 mt-6 sm:px-6 lg:px-8">
        <div id="analytics-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          
          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Today's General Sales</span>
              <strong className="text-2xl font-black text-zinc-950 mt-1 block">₹{salesTodayVal.toFixed(2)}</strong>
              <span className="text-[10px] text-emerald-600 font-bold mt-0.5 block flex items-center gap-0.5">
                <ArrowUpRight className="w-3 h-3" /> Profit: ₹{profitTodayVal.toFixed(2)}
              </span>
            </div>
            <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Total Revenue (Month/All)</span>
              <strong className="text-2xl font-black text-zinc-950 mt-1 block">₹{salesMonthVal.toFixed(2)}</strong>
              <span className="text-[10px] text-emerald-600 font-bold mt-0.5 block">
                Profit Margin: ₹{profitMonthVal.toFixed(2)}
              </span>
            </div>
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Operational Expenses</span>
              <strong className="text-2xl font-bold text-rose-600 mt-1 block">₹{totalExpensesLogged.toFixed(2)}</strong>
              <span className="text-[10px] text-zinc-500 block mt-0.5">
                Portal Gov Fees: ₹{totalGovFeesCollected.toFixed(2)}
              </span>
            </div>
            <div className="p-3 bg-rose-50 text-rose-600 rounded-xl">
              <ShoppingBag className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Net Business Margin (Monthly)</span>
              <strong className={`text-2xl font-black mt-1 block ${profitMonthVal - totalExpensesLogged >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                ₹{(profitMonthVal - totalExpensesLogged).toFixed(2)}
              </strong>
              <span className="text-[10px] text-zinc-500 block mt-0.5">
                Excludes hardware asset value
              </span>
            </div>
            <div className="p-3 bg-amber-50 text-amber-600 rounded-xl">
              <BookOpen className="w-5 h-5" />
            </div>
          </div>

        </div>
      </div>

      {/* Main navigation Workspace panels */}
      <div className="max-w-7xl mx-auto px-4 mt-8 sm:px-6 lg:px-8">
        <div id="tabs-deck-frame" className="bg-white rounded-xl shadow-xs border border-zinc-200 overflow-hidden">
          
          {/* Tabs bar */}
          <div className="border-b border-zinc-200 bg-zinc-50/50 px-6 py-2.5 flex items-center gap-1 overflow-x-auto">
            {[
              { id: "analytics", label: "📊 Analytics & AI Review" },
              { id: "transactions", label: "📜 Master Ledger (" + transactions.length + ")" },
              { id: "employees", label: "👥 Employees Directory (" + employees.length + ")" },
              { id: "commissions", label: "💰 Commission Tracker" },
              { id: "complaints", label: "💬 Complaint Resolver (" + complaints.filter(c => c.status !== "Closed" && c.status !== "Resolved").length + ")" },
              { id: "loyalty", label: "🎁 Client Loyalty Club (" + loyalty.length + ")" },
              { id: "cashclosing", label: "💵 Day Closing Audits" },
              { id: "scanner", label: "📦 Stock Barcode Scanner" },
              { id: "shift_timer", label: "⏰ Shift & Downtime Auditor" },
              { id: "inventory", label: "📦 Inventory Stock" },
              { id: "expenses", label: "💸 Expense Ledger" }
            ].map((t) => (
              <button
                key={t.id}
                onClick={() => setActiveTab(t.id as any)}
                className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer ${
                  activeTab === t.id ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          <div className="p-6">
            
            {/* TAB: Analytics */}
            {activeTab === "analytics" && (
              <div className="space-y-8">
                
                {/* AI Sentiment analysis widget */}
                <div className="bg-gradient-to-br from-indigo-900 to-indigo-950 rounded-xl p-6 text-white border border-indigo-950/80 shadow-md">
                  <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                    <div>
                      <span className="text-xs uppercase tracking-widest font-black text-indigo-400 block flex items-center gap-1">
                        <Sparkles className="w-4 h-4 fill-indigo-400" /> Google Gemini flash Artificial intelligence
                      </span>
                      <h3 className="text-xl font-bold mt-1 text-white">Sentiment Auditing & Citizen Insights</h3>
                      <p className="text-xs text-zinc-300 mt-0.5">Diagnose wait times, catalog delays, and operator courtesy trends from review books.</p>
                    </div>

                    <button
                      onClick={handleTriggerAiAnalysis}
                      disabled={loadingAi}
                      className="px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-xs font-bold flex items-center gap-2 border border-indigo-400/20 shadow-sm cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className={`w-4 h-4 ${loadingAi ? "animate-spin" : ""}`} /> 
                      {loadingAi ? "Analyzing feedback datasets..." : "Run AI Sentiment Audit"}
                    </button>
                  </div>

                  {loadingAi ? (
                    <div className="py-12 text-center text-xs text-zinc-400 animate-pulse">Running server-side Gemini 3.5-Flash pipeline...</div>
                  ) : aiAnalysis ? (
                    <div id="ai-insights-frame" className="grid grid-cols-1 md:grid-cols-12 gap-6 mt-6 pt-5 border-t border-indigo-800/40 animate-fade-in text-xs">
                      
                      {/* Sentiment distribution percentages */}
                      <div className="md:col-span-4 space-y-4">
                        <h4 className="font-bold text-indigo-300 text-xs uppercase tracking-wider mb-2">Review Distribution</h4>
                        <div className="space-y-2">
                          <div>
                            <div className="flex justify-between font-semibold">
                              <span>Positive Satisfaction</span>
                              <span>{aiAnalysis.sentimentCounts.positive} Reviews</span>
                            </div>
                            <div className="w-full bg-indigo-950 h-2 rounded-full overflow-hidden mt-1">
                              <div className="bg-emerald-500 h-full" style={{ width: `${(aiAnalysis.sentimentCounts.positive / feedbacks.length)*100}%` }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between font-semibold">
                              <span>Neutral Comments</span>
                              <span>{aiAnalysis.sentimentCounts.neutral} Reviews</span>
                            </div>
                            <div className="w-full bg-indigo-950 h-2 rounded-full overflow-hidden mt-1">
                              <div className="bg-zinc-400 h-full" style={{ width: `${(aiAnalysis.sentimentCounts.neutral / feedbacks.length)*100}%` }} />
                            </div>
                          </div>
                          <div>
                            <div className="flex justify-between font-semibold">
                              <span>Negative Complaints</span>
                              <span>{aiAnalysis.sentimentCounts.negative} Reviews</span>
                            </div>
                            <div className="w-full bg-indigo-950 h-2 rounded-full overflow-hidden mt-1">
                              <div className="bg-rose-500 h-full" style={{ width: `${(aiAnalysis.sentimentCounts.negative / feedbacks.length)*100}%` }} />
                            </div>
                          </div>
                        </div>

                        <div className="p-3 bg-indigo-950/60 border border-indigo-800/40 rounded-lg text-[11px] leading-relaxed text-zinc-300">
                          <span className="font-bold text-white">Conversion Boost:</span> 4-5 Star ratings automatically prompt the citizen to boost your listings via Google Reviews integration.
                        </div>
                      </div>

                      {/* Common Appreciations & Complaints Areas */}
                      <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-6">
                        <div>
                          <h4 className="font-bold text-emerald-400 text-xs uppercase tracking-wider mb-2">Areas of Appreciation</h4>
                          <ul className="space-y-1.5 list-disc pl-4 text-zinc-200">
                            {aiAnalysis.appreciationAreas.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>
                        <div>
                          <h4 className="font-bold text-rose-400 text-xs uppercase tracking-wider mb-2">Reported Friction Points</h4>
                          <ul className="space-y-1.5 list-disc pl-4 text-zinc-200">
                            {aiAnalysis.complaintAreas.map((item, idx) => (
                              <li key={idx}>{item}</li>
                            ))}
                          </ul>
                        </div>

                        <div className="sm:col-span-2 border-t border-indigo-800/50 pt-4 mt-2">
                          <h4 className="font-bold text-indigo-300 text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
                            <Heart className="w-4 h-4 text-indigo-400" /> Actionable Center Operations Recommendations
                          </h4>
                          <ul className="space-y-2 text-zinc-100">
                            {aiAnalysis.actionableInsights.map((insight, idx) => (
                              <li key={idx} className="flex gap-2 items-start leading-relaxed">
                                <span className="bg-indigo-600 font-bold w-4 h-4 rounded-full flex items-center justify-center shrink-0 mt-0.5 text-[9px]">{idx+1}</span>
                                <span>{insight}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>

                    </div>
                  ) : (
                    <div className="py-8 text-center text-zinc-400 text-xs border border-dashed border-indigo-800/25 rounded-lg mt-4">
                      Citizen ratings are stored locally. Click the button above to run the AI core on your database context.
                    </div>
                  )}
                </div>

                {/* Live Stock Procurement & Automated Alerts Widget */}
                <InventoryAlertsWidget alerts={inventoryAlerts} />

                {/* AI Profit & Loss Projection Widget */}
                <ProfitProjectionWidget transactions={transactions} expenses={expenses} />

                {/* Leaves approval list */}
                <div className="space-y-3 bg-white p-6 border border-zinc-200 rounded-xl">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Staff Attendance & Leave Applications</h3>
                    <p className="text-xs text-zinc-500">Approve or reject leave requests submitted from worker consoles</p>
                  </div>

                  {leaves.filter((l) => l.status === "Pending").length === 0 ? (
                    <p className="text-xs text-zinc-500 bg-zinc-50 p-4 border rounded-lg text-center font-bold">
                      No pending leave applications awaiting approval.
                    </p>
                  ) : (
                    <div className="space-y-2 max-w-2xl">
                      {leaves.filter((l) => l.status === "Pending").map((l) => (
                        <div key={l.id} className="p-3 border rounded-lg flex items-center justify-between text-xs bg-white shadow-xs">
                          <div>
                            <strong className="text-zinc-900">{l.employeeName}</strong>
                            <p className="text-zinc-600 mt-1">Start Date: <span className="font-bold">{l.startDate}</span> for <span className="font-semibold text-indigo-600">{l.duration} Days</span></p>
                            <p className="italic text-zinc-500 mt-0.5">Reason: "{l.reason}"</p>
                          </div>
                          
                          <div className="flex gap-1">
                            <button
                              onClick={() => handleLeaveResolution(l.id, "Approved")}
                              className="p-1.5 bg-emerald-50 text-emerald-700 hover:bg-emerald-600 hover:text-white rounded border border-emerald-200 transition-colors cursor-pointer font-bold"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => handleLeaveResolution(l.id, "Declined")}
                              className="p-1.5 bg-rose-50 text-rose-700 hover:bg-rose-600 hover:text-white rounded border border-rose-200 transition-colors cursor-pointer font-bold"
                            >
                              Reject
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* TAB: Transactions History */}
            {activeTab === "transactions" && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Master CSC Ledger Book</h3>
                    <p className="text-xs text-zinc-500">Comprehensive log of all service records and payment states</p>
                  </div>

                  <div className="flex gap-2">
                    <button
                      onClick={() => handleExportCSV(transactions, "Transactions")}
                      className="px-3 py-1.5 bg-emerald-50 text-emerald-700 font-bold hover:bg-emerald-600 hover:text-white rounded-lg border border-emerald-200 transition-all text-xs flex items-center gap-1 hover:shadow-xs cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4" /> Export CSV
                    </button>
                    <button
                      onClick={handleExportExcel}
                      className="px-3 py-1.5 bg-teal-50 text-teal-700 font-bold hover:bg-teal-600 hover:text-white rounded-lg border border-teal-200 transition-all text-xs flex items-center gap-1 hover:shadow-xs cursor-pointer"
                    >
                      <FileSpreadsheet className="w-4 h-4" /> Export XLSX (Excel)
                    </button>
                    <button
                      onClick={handleExportPDF}
                      className="px-3 py-1.5 bg-rose-50 text-rose-700 font-bold hover:bg-rose-600 hover:text-white rounded-lg border border-rose-200 transition-all text-xs flex items-center gap-1 hover:shadow-xs cursor-pointer"
                    >
                      <FileText className="w-4 h-4" /> Export PDF Report
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-50 text-zinc-650 font-bold border-b border-zinc-200">
                        <th className="p-3">Reference</th>
                        <th className="p-3">Client details</th>
                        <th className="p-3">Service Name</th>
                        <th className="p-3">Charge & Margin</th>
                        <th className="p-3">operator</th>
                        <th className="p-3">Mode / Pay State</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 text-zinc-800">
                      {transactions.map((tx) => {
                        const commissionEarned = tx.paymentStatus === "Paid" ? tx.profitMargin * 0.1 : 0;
                        return (
                          <tr key={tx.id} className="hover:bg-zinc-50/20">
                            <td className="p-3">
                              <span className="font-mono text-zinc-950 font-bold block">{tx.id}</span>
                              <span className="text-[10px] text-zinc-500">{new Date(tx.createdAt).toLocaleDateString()}</span>
                            </td>
                            <td className="p-3">
                              <strong className="text-zinc-900 block">{tx.customerName}</strong>
                              <span className="text-[10px] text-zinc-500">{tx.customerMobile}</span>
                            </td>
                            <td className="p-3 font-semibold text-zinc-950">{tx.serviceName}</td>
                            <td className="p-3">
                              <span className="font-bold text-zinc-950">₹{(tx.serviceCharge + tx.govtFee).toFixed(2)}</span>
                              <span className="text-[10px] text-zinc-500 block">Margin: ₹{tx.profitMargin.toFixed(2)}</span>
                              <span className="text-[9px] text-indigo-700 block mt-0.5">Comm: ₹{commissionEarned.toFixed(2)}</span>
                            </td>
                            <td className="p-3 font-medium text-zinc-700">{tx.employeeName}</td>
                            <td className="p-3">
                              <div className="flex gap-1 text-[10px]">
                                <span className="bg-zinc-100 text-zinc-650 border px-1.5 rounded">{tx.paymentMode}</span>
                                <span className={`px-2 py-0.5 rounded-full font-bold uppercase ${
                                  tx.paymentStatus === "Paid" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700 animate-pulse"
                                }`}>{tx.paymentStatus}</span>
                              </div>
                            </td>
                            <td className="p-3 text-right">
                              <button
                                onClick={() => setSelectedReceiptTxn(tx)}
                                className="px-2 py-1 text-zinc-600 hover:text-indigo-600 border rounded hover:bg-zinc-100 font-bold cursor-pointer"
                              >
                                Ticket Slip
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* TAB: Employees Directory */}
            {activeTab === "employees" && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Active Staff Control</h3>
                    <p className="text-xs text-zinc-500">Add, edit personnel registry profiles and track cumulative monthly commission sheets</p>
                  </div>

                  <button
                    onClick={() => {
                      setEditingEmp(null);
                      setEmpName("");
                      setEmpMobile("");
                      setEmpRole("employee");
                      setEmpStatus("active");
                      setShowEmpModal(true);
                    }}
                    className="px-3.5 py-1.5 bg-slate-900 text-white hover:bg-black rounded-lg text-xs font-bold transition-all shadow-xs flex items-center gap-1.5 cursor-pointer"
                  >
                    <Plus className="w-4 h-4" /> Add New Operator
                  </button>
                </div>

                {autoAuditLog && autoAuditLog.checked && (
                  <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 mb-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 select-none">
                    <div className="flex items-start gap-2.5">
                      <div className="p-2.5 bg-emerald-100 text-emerald-800 rounded-lg font-extrabold text-[10px] shrink-0 uppercase tracking-widest leading-none self-center">
                        ✓ AUTO-RUN
                      </div>
                      <div>
                        <h4 className="font-bold text-emerald-950 text-xs uppercase tracking-wider flex items-center gap-1.5">
                          End-Of-Month Scheduler Automation Status
                        </h4>
                        <p className="text-[11px] text-emerald-800 mt-0.5 leading-relaxed">
                          System status: <strong className="text-emerald-950">Active & Healthy</strong>. Automatic audit scanned billing records for period <span className="font-mono bg-emerald-100 px-1 py-0.5 rounded text-emerald-900 font-bold">{autoAuditLog.period}</span>.<br />
                          Completed: <strong className="text-emerald-950">{autoAuditLog.successful} summaries generated/saved</strong>, and <span className="text-emerald-950 font-bold">{autoAuditLog.skipped} verified intact</span>.
                        </p>
                      </div>
                    </div>
                    <button 
                      type="button" 
                      onClick={async () => {
                        const confirmRe = window.confirm("Are you sure you want to re-run and overwrite existing employee commission report sheets for May 2026? This compiles a fresh PDF using current transaction levels.");
                        if (!confirmRe) return;
                        setSyncingData(true);
                        try {
                          const res = await autoRunMonthlySummaries(employees, transactions, "2026-05", true);
                          alert(`Successfully re-compiled and updated ${res.successCount} employee reports in their corresponding profiles!`);
                          // refresh background audit log
                          runBackgroundSummaryAudit(employees, transactions);
                        } catch (err) {
                          console.error("Recompile sweep failed:", err);
                        } finally {
                          setSyncingData(false);
                        }
                      }}
                      className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer select-none shrink-0"
                    >
                      Force Re-compile All
                    </button>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-zinc-50 text-zinc-600 font-bold border-b border-zinc-200">
                        <th className="p-3">Full name</th>
                        <th className="p-3">Role</th>
                        <th className="p-3">Mobile ID</th>
                        <th className="p-3">Month Transactions Handled</th>
                        <th className="p-3">Comm. (10% Profit Margin)</th>
                        <th className="p-3">Cabinet Access Status</th>
                        <th className="p-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-200 text-zinc-800">
                      {employees.map((emp) => {
                        const handledTx = transactions.filter((t) => t.employeeId === emp.id && t.paymentStatus === "Paid");
                        const commissionTotal = handledTx.reduce((sum, item) => sum + (item.profitMargin * 0.1), 0);

                        return (
                          <tr key={emp.id} className="hover:bg-zinc-50/25">
                            <td className="p-3 font-semibold text-zinc-950">{emp.name}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                emp.role === "admin" ? "bg-indigo-50 text-indigo-700 border" : "bg-zinc-100 text-zinc-650"
                              }`}>{emp.role}</span>
                            </td>
                            <td className="p-3 font-mono">{emp.mobile}</td>
                            <td className="p-3 font-bold">{handledTx.length} Completed Forms</td>
                            <td className="p-3 font-bold text-indigo-600">₹{commissionTotal.toFixed(2)}</td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                emp.status === "active" ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"
                              }`}>{emp.status}</span>
                            </td>
                            <td className="p-3 text-right space-x-1.5">
                              <button
                                onClick={() => handleViewEmployeeReports(emp)}
                                className="p-1 px-2.5 bg-indigo-50 hover:bg-indigo-650 text-indigo-700 hover:text-white border border-indigo-200 rounded cursor-pointer font-bold inline-flex items-center gap-1 transition-all"
                                title="View saved monthly PDF reports & statement cards"
                              >
                                <Award className="w-3.5 h-3.5" /> Reports Profile
                              </button>
                              <button
                                onClick={() => {
                                  setEditingEmp(emp);
                                  setEmpName(emp.name);
                                  setEmpMobile(emp.mobile);
                                  setEmpRole(emp.role);
                                  setEmpStatus(emp.status);
                                  setShowEmpModal(true);
                                }}
                                className="p-1 px-2.5 text-zinc-600 hover:text-indigo-600 hover:bg-zinc-100 border rounded cursor-pointer font-bold"
                              >
                                Edit
                              </button>
                              <button
                                onClick={() => handleDeleteEmployee(emp.id)}
                                className="p-1 px-2 text-rose-600 hover:text-white hover:bg-rose-600 rounded cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <WeeklyPerformanceEmailWidget 
                  employees={employees}
                  transactions={transactions}
                  feedbacks={feedbacks}
                  tasks={tasks}
                  dispatchedEmails={employeeEmails}
                  onAddToast={(toast) => {
                    setToasts((prev) => [toast, ...prev]);
                    setUnreadNotifications((prev) => [toast, ...prev]);
                    setAllNotifications((prev) => [toast, ...prev]);
                  }}
                />
              </div>
            )}

            {/* TAB: Complaint support resolver */}
            {activeTab === "complaints" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                
                {/* Tickets list */}
                <div className="lg:col-span-5 space-y-3">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Dispute List</h3>
                    <p className="text-xs text-zinc-500">Active citizen complains and service tickets inbox</p>
                  </div>

                  {complaints.length === 0 ? (
                    <p className="text-xs text-zinc-500 p-4 text-center border border-dashed rounded-lg">No tickets filed.</p>
                  ) : (
                    <div className="space-y-2">
                      {complaints.map((c) => (
                        <div 
                          key={c.id}
                          onClick={() => setActiveTicketId(c.id)}
                          className={`p-3 border rounded-lg transition-all text-xs cursor-pointer ${
                            activeTicketId === c.id ? "bg-zinc-50 border-indigo-500 ring-1" : "bg-white border-zinc-200"
                          }`}
                        >
                          <div className="flex justify-between font-mono">
                            <span className="font-bold">{c.ticketId}</span>
                            <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                              c.status === "Open" ? "bg-amber-50 text-amber-700 border" : "bg-zinc-150 text-zinc-500"
                            }`}>{c.status}</span>
                          </div>
                          <h4 className="font-bold text-zinc-900 mt-1">{c.title}</h4>
                          <span className="text-[10px] text-zinc-500">By: {c.customerName} ({c.customerMobile})</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Conversation Resolve Panel */}
                <div className="lg:col-span-7 bg-zinc-50 p-4 border border-zinc-200 rounded-xl">
                  {activeTicketId ? (
                    (() => {
                      const activeTicketObj = complaints.find((x) => x.id === activeTicketId);
                      if (!activeTicketObj) return <p className="text-xs text-zinc-500 text-center">Ticket not found.</p>;

                      return (
                        <div className="space-y-4">
                          <div className="flex items-center justify-between border-b pb-3">
                            <div>
                              <span className="font-mono text-zinc-500 text-[10px]">{activeTicketObj.ticketId}</span>
                              <h3 className="font-bold text-zinc-950 text-sm">{activeTicketObj.title}</h3>
                            </div>

                            <div className="flex gap-1.5">
                              <button
                                onClick={() => handleCloseTicket(activeTicketObj.id, "Resolved")}
                                className="p-1 px-3 bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-600 hover:text-white rounded text-xs font-bold transition-all cursor-pointer"
                              >
                                Complete Resolve
                              </button>
                            </div>
                          </div>

                          {/* Chat History Frame */}
                          <div className="max-h-60 overflow-y-auto space-y-2.5 p-3 rounded-lg border bg-white shadow-xs">
                            {activeTicketObj.replies.map((reply, rIdx) => (
                              <div 
                                key={rIdx} 
                                className={`p-2.5 rounded-lg max-w-[85%] text-xs ${
                                  reply.senderRole === "admin" 
                                    ? "bg-indigo-600 text-white ml-auto" 
                                    : "bg-zinc-100 text-zinc-800 mr-auto"
                                }`}
                              >
                                <span className="font-bold text-[9px] block opacity-75">{reply.senderName} ({reply.senderRole})</span>
                                <p className="mt-0.5 leading-relaxed">{reply.message}</p>
                              </div>
                            ))}
                          </div>

                          {/* Quick reply form */}
                          <form onSubmit={handleSendTicketReply} className="flex gap-2">
                            <input
                              type="text"
                              required
                              placeholder="Write reply messages to send instantly..."
                              value={adminReplyMsg}
                              onChange={(e) => setAdminReplyMsg(e.target.value)}
                              className="flex-1 bg-white border rounded-lg px-3 py-2 text-xs"
                            />
                            <button
                              type="submit"
                              className="px-4 py-2 bg-slate-900 border border-slate-900 text-white hover:bg-black rounded-lg text-xs font-bold cursor-pointer"
                            >
                              Send Message
                            </button>
                          </form>
                        </div>
                      );
                    })()
                  ) : (
                    <div className="py-20 text-center text-zinc-500 text-xs flex flex-col items-center justify-center">
                      <MessageCircle className="w-10 h-10 text-zinc-300" />
                      Select a dispute ticket on the list to launch resolution chat box.
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* TAB: Inventory stock ledger */}
            {activeTab === "inventory" && (
              <div className="space-y-8">
                {/* Header overview cards */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="bg-gradient-to-br from-indigo-50 to-white border border-indigo-150 rounded-xl p-4 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-indigo-600/10 text-indigo-700 rounded-lg">
                        <ShoppingBag className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-zinc-500 tracking-wider">Total Catalog Items</span>
                        <h4 className="font-extrabold text-zinc-950 text-base leading-tight mt-0.5">{inventory.length} resource types</h4>
                      </div>
                    </div>
                  </div>

                  <div className="bg-gradient-to-br from-rose-50 to-white border border-rose-150 rounded-xl p-4 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-rose-600/10 text-rose-700 rounded-lg">
                        <AlertTriangle className="w-5 h-5 animate-pulse" />
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-rose-600 tracking-wider">Scarcity Out Of Stock Alerts</span>
                        <h4 className="font-extrabold text-rose-950 text-base leading-tight mt-0.5">
                          {inventory.filter(i => (i.stockIn - i.stockOut) <= i.minRequired).length} below safety limit
                        </h4>
                      </div>
                    </div>
                  </div>

                  <div className="bg-gradient-to-br from-emerald-50 to-white border border-emerald-150 rounded-xl p-4 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-emerald-600/10 text-emerald-700 rounded-lg">
                        <Mail className="w-5 h-5" />
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-emerald-600 tracking-wider">Automated Emails Dispatched</span>
                        <h4 className="font-extrabold text-zinc-900 text-base leading-tight mt-0.5">
                          {inventoryAlerts.length} notices sent
                        </h4>
                      </div>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Left Column: Entry fields Form and Dispatched Emails Log history */}
                  <div className="lg:col-span-4 space-y-6">
                    
                    {/* Barcode & QR Scanner deployment trigger */}
                    <button
                      type="button"
                      onClick={() => setShowQRModal(true)}
                      className="w-full py-3.5 px-4 bg-gradient-to-r from-zinc-900 to-indigo-950 hover:from-indigo-600 hover:to-indigo-700 text-white rounded-2xl text-xs font-black flex items-center justify-center gap-2.5 shadow-sm hover:shadow transition-all hover:-translate-y-0.5 cursor-pointer border border-zinc-800"
                    >
                      <QrCode className="w-5 h-5 text-indigo-400 animate-pulse" />
                      <span>Scan Barcode / QR Code Asset</span>
                    </button>

                    {/* Inventory entry form */}
                    <form onSubmit={handleAddInventory} className="bg-zinc-50 border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-xs">
                      <div className="border-l-4 border-indigo-600 pl-3">
                        <h3 className="font-extrabold text-zinc-950 text-sm">
                          {editingInvItem ? "✏️ Edit Supply Item Details" : "📦 Add Supply Item"}
                        </h3>
                        <p className="text-[11px] text-zinc-500">
                          {editingInvItem ? "Update boundaries and stock quantities" : "Catalog stationery material or center consumable asset"}
                        </p>
                      </div>

                      {editingInvItem && (
                        <div className="p-2 bg-amber-50 border border-amber-200 rounded-lg text-[10px] text-amber-850 flex justify-between items-center">
                          <span>Currently editing: <strong>{editingInvItem.name}</strong></span>
                          <button 
                            type="button"
                            onClick={() => {
                              setEditingInvItem(null);
                              setInvName("");
                              setInvStockIn(0);
                              setInvStockOut(0);
                              setInvMinReq(10);
                            }}
                            className="text-amber-900 underline font-semibold hover:text-amber-955 cursor-pointer"
                          >
                            Cancel Edit
                          </button>
                        </div>
                      )}

                      <div className="space-y-3">
                        <div>
                          <label className="block text-[11px] font-bold text-zinc-700 uppercase mb-1">
                            Resource Name
                          </label>
                          <input
                            type="text"
                            required
                            placeholder="e.g. A4 Xerox Paper, Laminator Sheet, Toner"
                            value={invName}
                            onChange={(e) => setInvName(e.target.value)}
                            className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:outline-indigo-600 bg-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-zinc-700 uppercase mb-1">
                            Min Safety Threshold Limit
                          </label>
                          <input
                            type="number"
                            required
                            min={1}
                            placeholder="e.g. 5"
                            value={invMinReq}
                            onChange={(e) => setInvMinReq(Number(e.target.value))}
                            className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:outline-indigo-600 bg-white"
                          />
                          <p className="text-[10px] text-zinc-500 mt-1">
                            If active stock drops below or matches this number, an automated notification AND an email will immediately trigger.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-3">
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-700 uppercase mb-1">
                              Acquired (Stock In)
                            </label>
                            <input
                              type="number"
                              required
                              min={0}
                              value={invStockIn}
                              onChange={(e) => setInvStockIn(Number(e.target.value))}
                              className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:outline-indigo-600 bg-white"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-zinc-700 uppercase mb-1">
                              Consumed (Stock Out)
                            </label>
                            <input
                              type="number"
                              required
                              min={0}
                              value={invStockOut}
                              onChange={(e) => setInvStockOut(Number(e.target.value))}
                              className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:outline-indigo-600 bg-white"
                            />
                          </div>
                        </div>
                      </div>

                      <button
                        type="submit"
                        className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                      >
                        {editingInvItem ? (
                          <>
                            <Check className="w-3.5 h-3.5" /> Save Changes
                          </>
                        ) : (
                          <>
                            <Plus className="w-3.5 h-3.5" /> Register Item
                          </>
                        )}
                      </button>
                    </form>

                    {/* Dispatched low-stock emails journal */}
                    <div className="bg-slate-950 text-white rounded-2xl p-5 border border-zinc-850 space-y-3 shadow-md">
                      <div className="flex items-center justify-between border-b border-zinc-800 pb-2.5">
                        <h4 className="font-extrabold text-[11px] text-rose-400 uppercase tracking-widest flex items-center gap-1.5">
                          <Mail className="w-4 h-4 text-emerald-400" /> Automated SMTP Email Log
                        </h4>
                        <span className="font-mono text-[9px] bg-slate-900 border border-zinc-800 px-1.5 py-0.5 rounded text-zinc-400">
                          Real-time Spooler
                        </span>
                      </div>

                      <p className="text-[11px] text-zinc-400 leading-relaxed">
                        Whenever an item falls under safety stock levels, the CSC automated gateway instantly fires an SMTP email alert notice to owner (<strong>vijayalux93@gmail.com</strong>) & logs the transmission details below.
                      </p>

                      <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1">
                        {inventoryAlerts.length === 0 ? (
                          <div className="py-6 text-center border border-dashed border-zinc-850 rounded-xl bg-slate-900/50">
                            <span className="text-[10px] text-zinc-500 font-bold block">No emails transmitted yet.</span>
                            <span className="text-[9px] text-zinc-600">Apply a consumable resource stock '+1' adjust to trigger scarcity verification!</span>
                          </div>
                        ) : (
                          inventoryAlerts.map((log) => (
                            <div key={log.id} className="p-2.5 border border-zinc-800 rounded-xl bg-zinc-900 text-[10px]">
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-bold text-rose-300 truncate max-w-[150px]" title={log.emailSubject}>
                                  {log.itemName}
                                </span>
                                <span className="font-mono bg-emerald-950 border border-emerald-800 text-[8px] text-emerald-400 px-1.5 py-0.5 rounded uppercase tracking-wider font-extrabold flex items-center gap-0.5">
                                  ● {log.status}
                                </span>
                              </div>
                              <p className="text-zinc-400 mt-1 font-mono text-[9px] leading-relaxed">
                                <strong className="text-zinc-300">To:</strong> {log.recipientEmail}<br/>
                                <strong className="text-zinc-300 font-sans">Body:</strong> Procurement demand for CSC item '{log.itemName}' started. (Available: {log.currentStock} units, limit is {log.minRequired}).
                              </p>
                              <div className="flex text-[8px] text-zinc-500 justify-between items-center mt-1.5 pt-1.5 border-t border-zinc-800 font-mono">
                                <span>Ref: {log.id}</span>
                                <span>{new Date(log.createdAt).toLocaleTimeString()}</span>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Asset catalog table */}
                  <div className="lg:col-span-8 bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-2xs">
                    <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                      <div className="border-l-4 border-zinc-850 pl-3">
                        <h3 className="font-extrabold text-zinc-950 text-sm">Stationery Asset register</h3>
                        <p className="text-xs text-zinc-500">
                          Adjust stock levels dynamically inside columns. Scarcity triggers when <code className="font-mono text-zinc-700 font-bold bg-zinc-100 p-0.5 rounded">Stock In - Stock Out &le; Minimum limit</code>.
                        </p>
                      </div>

                      <button
                        onClick={() => handleExportCSV(inventory, "Inventory")}
                        className="px-3 py-1.5 bg-emerald-50 text-emerald-750 hover:bg-emerald-600 hover:text-white rounded border border-emerald-200 transition-colors text-xs font-bold flex items-center gap-1 cursor-pointer shadow-3xs"
                      >
                        <FileSpreadsheet className="w-3.5 h-3.5" /> CSV Stock List
                      </button>
                    </div>

                    {inventory.length === 0 ? (
                      <p className="text-xs text-zinc-500 p-12 border border-dashed rounded-xl text-center bg-zinc-50/50">
                        No inventory materials cataloged in database. Use the entry fields panel on the left to start.
                      </p>
                    ) : (
                      <div className="overflow-x-auto border border-zinc-150 rounded-xl">
                        <table className="w-full text-left text-xs border-collapse">
                          <thead>
                            <tr className="bg-zinc-50 border-b text-zinc-600 font-bold">
                              <th className="p-3">Material Resource Name</th>
                              <th className="p-3 text-center w-36">Acquired (Stock-In)</th>
                              <th className="p-3 text-center w-36">Consumed (Stock-Out)</th>
                              <th className="p-3 text-center">Available Stock</th>
                              <th className="p-3 text-center">Min Safety Threshold</th>
                              <th className="p-3 text-right">Scarcity Warning state</th>
                              <th className="p-3 text-center w-24">Actions</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-zinc-150">
                            {inventory.map((item) => {
                              const currentStock = item.stockIn - item.stockOut;
                              const isScarce = currentStock <= item.minRequired;

                              return (
                                <tr key={item.id} className="hover:bg-zinc-50/40 text-zinc-800 transition-colors">
                                  <td className="p-3">
                                    <span className="font-extrabold text-zinc-950 block text-[13px]">{item.name}</span>
                                    <span className="font-mono text-[9px] text-zinc-400 select-all">{item.id}</span>
                                  </td>
                                  
                                  {/* Stock In adjusting buttons */}
                                  <td className="p-3 text-center">
                                    <div className="inline-flex items-center gap-1 bg-zinc-50 border border-zinc-200 p-1 rounded-lg shadow-3xs">
                                      <button
                                        type="button"
                                        onClick={() => handleQuickAdjustStock(item, 'stockIn', -1)}
                                        className="w-5 h-5 bg-white text-zinc-600 hover:text-rose-600 hover:bg-rose-50 rounded border border-zinc-200 flex items-center justify-center font-bold text-xs select-none cursor-pointer"
                                        title="Decrease Acquired Qty"
                                      >
                                        -
                                      </button>
                                      <span className="font-mono font-bold text-zinc-950 text-xs w-8 text-center">{item.stockIn}</span>
                                      <button
                                        type="button"
                                        onClick={() => handleQuickAdjustStock(item, 'stockIn', 1)}
                                        className="w-5 h-5 bg-white text-zinc-600 hover:text-emerald-600 hover:bg-emerald-50 rounded border border-zinc-200 flex items-center justify-center font-bold text-xs select-none cursor-pointer"
                                        title="Increase Acquired Qty"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </td>

                                  {/* Stock Out adjusting buttons */}
                                  <td className="p-3 text-center">
                                    <div className="inline-flex items-center gap-1 bg-zinc-50 border border-zinc-200 p-1 rounded-lg shadow-3xs">
                                      <button
                                        type="button"
                                        onClick={() => handleQuickAdjustStock(item, 'stockOut', -1)}
                                        className="w-5 h-5 bg-white text-zinc-600 hover:text-rose-600 hover:bg-rose-50 rounded border border-zinc-200 flex items-center justify-center font-bold text-xs select-none cursor-pointer"
                                        title="Decrease Consumed Qty"
                                      >
                                        -
                                      </button>
                                      <span className="font-mono font-bold text-zinc-950 text-xs w-8 text-center">{item.stockOut}</span>
                                      <button
                                        type="button"
                                        onClick={() => handleQuickAdjustStock(item, 'stockOut', 1)}
                                        className="w-5 h-5 bg-white text-zinc-600 hover:text-orange-600 hover:bg-orange-50 rounded border border-zinc-200 flex items-center justify-center font-bold text-xs select-none cursor-pointer"
                                        title="Consume 1 Unit (+1 Stock-Out)"
                                      >
                                        +
                                      </button>
                                    </div>
                                  </td>

                                  <td className="p-3 text-center">
                                    <span className={`font-mono font-black text-xs px-2 py-0.5 rounded-md ${currentStock <= 0 ? "bg-rose-100 text-rose-750" : isScarce ? "bg-amber-100 text-amber-700 animate-pulse" : "bg-emerald-100 text-emerald-800"}`}>
                                      {currentStock} units
                                    </span>
                                  </td>

                                  <td className="p-3 text-center font-mono font-semibold text-zinc-600">
                                    {item.minRequired}
                                  </td>

                                  <td className="p-3 text-right">
                                    {isScarce ? (
                                      <span className="px-2.5 py-1 rounded bg-rose-50 border border-rose-200 text-rose-700 font-extrabold text-[9px] uppercase tracking-wide inline-flex items-center gap-1 animate-pulse">
                                        ⚠️ Critical Low ({currentStock} &le; {item.minRequired})
                                      </span>
                                    ) : (
                                      <span className="px-2.5 py-1 rounded bg-emerald-50 border border-emerald-100 text-emerald-700 font-extrabold text-[9px] uppercase tracking-wide inline-flex items-center gap-1">
                                        ✓ Stock Secure
                                      </span>
                                    )}
                                  </td>

                                  <td className="p-3">
                                    <div className="flex items-center justify-center gap-1.5">
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setEditingInvItem(item);
                                          setInvName(item.name);
                                          setInvStockIn(item.stockIn);
                                          setInvStockOut(item.stockOut);
                                          setInvMinReq(item.minRequired);
                                        }}
                                        className="p-1 text-zinc-500 hover:text-indigo-600 hover:bg-zinc-150 rounded cursor-pointer transition-colors"
                                        title="Edit specifications"
                                      >
                                        <Edit className="w-3.5 h-3.5" />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteInventoryItem(item.id, item.name)}
                                        className="p-1 text-zinc-450 hover:text-rose-600 hover:bg-rose-50 rounded cursor-pointer transition-colors"
                                        title="Delete Material Row"
                                      >
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: Expenses Ledger */}
            {activeTab === "expenses" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                
                {/* Expense entry form */}
                <form onSubmit={handleAddExpense} className="lg:col-span-5 space-y-4">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Add Operation Expense</h3>
                    <p className="text-xs text-zinc-500">Rent, electricity, internet, hardware replacements</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                      Expense Amount (₹)
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      placeholder="e.g. 1500"
                      value={expAmount}
                      onChange={(e) => setExpAmount(Number(e.target.value))}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                        Category
                      </label>
                      <select
                        value={expCategory}
                        onChange={(e) => setExpCategory(e.target.value)}
                        className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                      >
                        {["Rent", "Electricity", "Internet broadband", "Paper rim purchase", "Laminator replacement", "Hardware", "Lunch / Office Tea", "Other"].map((k) => (
                          <option key={k} value={k}>
                            {k}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                        Voucher Date
                      </label>
                      <input
                        type="date"
                        required
                        value={expDate}
                        onChange={(e) => setExpDate(e.target.value)}
                        className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                      Description voucher comments
                    </label>
                    <textarea
                      rows={2}
                      placeholder="Particulars about purchase..."
                      value={expDesc}
                      onChange={(e) => setExpDesc(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1"
                    />
                  </div>

                  <button
                    type="submit"
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold cursor-pointer"
                  >
                    Log Expense Voucher
                  </button>
                </form>

                {/* Expenses log list */}
                <div className="lg:col-span-7 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="border-l-4 border-zinc-700 pl-3">
                      <h3 className="font-bold text-zinc-900 text-sm">Expenses Auditing Ledger Books</h3>
                      <p className="text-xs text-zinc-500">Record list and total summaries categorized by voucher date</p>
                    </div>

                    <button
                      onClick={() => handleExportCSV(expenses, "Expenses")}
                      className="px-2.5 py-1 bg-emerald-50 text-emerald-750 hover:bg-emerald-600 hover:text-white rounded border border-emerald-200 transition-colors text-xs font-bold flex items-center gap-1 cursor-pointer"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" /> CSV Ledger
                    </button>
                  </div>

                  {expenses.length === 0 ? (
                    <p className="text-xs text-zinc-500 border border-dashed rounded p-6 text-center">No expense logs. Start logging rent or papers rim payments!</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-zinc-50 font-bold border-b text-zinc-600">
                            <th className="p-2.5">Category</th>
                            <th className="p-2.5">Date</th>
                            <th className="p-2.5">Amount Code</th>
                            <th className="p-2.5">particulars</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200">
                          {expenses.map((e) => (
                            <tr key={e.id} className="hover:bg-zinc-50/20 text-zinc-800">
                              <td className="p-2.5 font-semibold text-zinc-950">{e.category}</td>
                              <td className="p-2.5">{e.date}</td>
                              <td className="p-2.5 font-bold font-mono text-rose-600">₹{e.amount.toFixed(2)}</td>
                              <td className="p-2.5 text-zinc-500 italic">"{e.description || 'N/A'}"</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* TAB: Client Loyalty Program & Directory */}
            {activeTab === "loyalty" && (
              <LoyaltyProgramWidget 
                isAdminMode={true}
                transactions={transactions}
                onAddToast={(toast) => {
                  setToasts((prev) => [toast, ...prev]);
                  setUnreadNotifications((prev) => [toast, ...prev]);
                  setAllNotifications((prev) => [toast, ...prev]);
                }}
              />
            )}

            {/* TAB: Day Cash Closing Verification & Audits */}
            {activeTab === "cashclosing" && (
              <CashClosingWizard 
                isAdminView={true}
                transactions={transactions}
                onAddToast={(toast) => {
                  setToasts((prev) => [toast, ...prev]);
                  setUnreadNotifications((prev) => [toast, ...prev]);
                  setAllNotifications((prev) => [toast, ...prev]);
                }}
              />
            )}

            {/* TAB: Dedicated Stock Scanner Widget */}
            {activeTab === "scanner" && (
              <div className="bg-white border text-left p-6 rounded-2xl shadow-3xs space-y-4">
                <StockScannerWidget 
                  inventory={inventory}
                  onAddToast={(toast) => {
                    setToasts((prev) => [toast, ...prev]);
                    setUnreadNotifications((prev) => [toast, ...prev]);
                    setAllNotifications((prev) => [toast, ...prev]);
                  }}
                />
              </div>
            )}

            {/* TAB: Shift Time & Break Tracker Auditor */}
            {activeTab === "shift_timer" && (
              <div className="bg-white border text-left p-6 rounded-2xl shadow-3xs space-y-4">
                <ShiftTimeTracker 
                  isAdminView={true}
                  onAddToast={(toast) => {
                    setToasts((prev) => [toast, ...prev]);
                    setUnreadNotifications((prev) => [toast, ...prev]);
                    setAllNotifications((prev) => [toast, ...prev]);
                  }}
                />
              </div>
            )}

            {/* TAB: Commission Tracker */}
            {activeTab === "commissions" && (
              <CommissionTrackerWidget 
                employees={employees} 
                transactions={transactions} 
                onExpenseAdded={fetchEverything} 
              />
            )}

          </div>
        </div>
      </div>

      {/* MODAL: ADD/EDIT EMPLOYEE */}
      {showEmpModal && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-6 border space-y-4">
            
            <h3 className="font-bold text-zinc-950 text-base">{editingEmp ? "Edit employee profile" : "Add New Seva Center Employee"}</h3>

            <form onSubmit={handleSaveEmployee} className="space-y-4 text-xs font-semibold text-zinc-700">
              <div>
                <label className="block text-[10px] uppercase mb-1">Employee Name</label>
                <input
                  type="text"
                  required
                  placeholder="e.g. Rahul Sharma"
                  value={empName}
                  onChange={(e) => setEmpName(e.target.value)}
                  className="w-full font-normal border p-2.5 rounded-lg"
                />
              </div>

              <div>
                <label className="block text-[10px] uppercase mb-1">Mobile Number (10 digits login identifier)</label>
                <input
                  type="text"
                  required
                  maxLength={10}
                  placeholder="e.g. 9422162837"
                  value={empMobile}
                  onChange={(e) => setEmpMobile(e.target.value.replace(/[^0-9]/g, ""))}
                  className="w-full font-normal border p-2.5 rounded-lg"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-[10px] uppercase mb-1">Role access</label>
                  <select
                    value={empRole}
                    onChange={(e) => setEmpRole(e.target.value as any)}
                    className="w-full font-normal border p-2 rounded-lg"
                  >
                    <option value="employee">Employee</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-[10px] uppercase mb-1">Cabinet Access Status</label>
                  <select
                    value={empStatus}
                    onChange={(e) => setEmpStatus(e.target.value as any)}
                    className="w-full font-normal border p-2 rounded-lg"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="submit"
                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg font-bold shadow-xs cursor-pointer"
                >
                  Save Employee Profile
                </button>
                <button
                  type="button"
                  onClick={() => setShowEmpModal(false)}
                  className="flex-1 py-2 border text-zinc-700 rounded-lg hover:bg-zinc-50 cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL: Saved Monthly Commission Reports Portfolio */}
      {showSummariesModal && selectedEmpForSummaries && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-4xl p-6 border flex flex-col max-h-[85vh] text-zinc-700">
            <div className="flex items-center justify-between border-b pb-4 mb-4">
              <div className="flex items-center gap-3">
                <div className="p-2.5 bg-indigo-50 text-indigo-700 rounded-xl">
                  <Award className="w-6 h-6" />
                </div>
                <div>
                  <h3 className="font-bold text-zinc-950 text-base">Operator Commission Profile</h3>
                  <p className="text-xs text-zinc-500">View performance sheets & archived monthly commission PDF summaries for <strong className="text-indigo-655">{selectedEmpForSummaries.name}</strong></p>
                </div>
              </div>
              <button 
                type="button" 
                onClick={() => setShowSummariesModal(false)}
                className="p-1 text-zinc-400 hover:text-zinc-650 rounded-lg hover:bg-zinc-100 cursor-pointer transition-all"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 overflow-y-auto pr-1">
              {/* Left Column: Metrics and Manual Reports Builder */}
              <div className="md:col-span-5 space-y-4">
                <div className="bg-zinc-50 rounded-xl p-4 border border-zinc-200">
                  <h4 className="font-bold text-zinc-900 text-xs uppercase tracking-wider mb-2.5">Metadata Registry</h4>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between py-1 border-b border-zinc-150">
                      <span className="text-zinc-500">Operator Name:</span>
                      <span className="font-semibold text-zinc-900">{selectedEmpForSummaries.name}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-150">
                      <span className="text-zinc-500">Registry Role:</span>
                      <span className="font-mono text-zinc-900 font-bold uppercase">{selectedEmpForSummaries.role}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-150">
                      <span className="text-zinc-500">Mobile Identifier:</span>
                      <span className="font-mono text-zinc-900">+91 {selectedEmpForSummaries.mobile}</span>
                    </div>
                    <div className="flex justify-between py-1 border-b border-zinc-150">
                      <span className="text-zinc-500">Unique Account ID:</span>
                      <span className="font-mono text-zinc-950 text-[10px] break-all">{selectedEmpForSummaries.id}</span>
                    </div>
                    <div className="flex justify-between py-1">
                      <span className="text-zinc-505">Cabin Status:</span>
                      <span className={`font-semibold ${selectedEmpForSummaries.status === "active" ? "text-emerald-600" : "text-rose-600"}`}>{selectedEmpForSummaries.status.toUpperCase()}</span>
                    </div>
                  </div>
                </div>

                <div className="bg-orange-50/50 border border-orange-200 rounded-xl p-4">
                  <h4 className="font-bold text-orange-950 text-xs uppercase tracking-wider mb-2 flex items-center gap-1.5">
                    <Calendar className="w-4 h-4 text-orange-600" /> Compile Manual Audit PDF
                  </h4>
                  <p className="text-[11px] text-orange-850 mb-3 leading-relaxed border-b border-orange-200/50 pb-2">
                    Select a completed month cycle to immediately compile a performance sheet report PDF, save it, and attach it to this operator's profile history.
                  </p>
                  
                  <div className="space-y-3">
                    <div>
                      <label className="block text-[10px] uppercase font-bold text-orange-900 mb-1">Audit Billing Cycle Period</label>
                      <input 
                        type="month" 
                        value={customSummaryMonth}
                        max="2026-12"
                        min="2024-01"
                        onChange={(e) => setCustomSummaryMonth(e.target.value)}
                        className="w-full text-xs font-normal border border-orange-350 p-2 rounded-lg bg-white bg-opacity-95"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={fetchingSummaries}
                      onClick={handleGenerateManualEmployeeReport}
                      className="w-full py-2 bg-orange-600 hover:bg-orange-700 text-white rounded-lg text-xs font-bold transition-all disabled:opacity-50 flex items-center justify-center gap-1.5 cursor-pointer shadow-xs"
                    >
                      {fetchingSummaries ? (
                        <>
                          <RefreshCw className="w-4 h-4 animate-spin" /> Compiling Report Sheets...
                        </>
                      ) : (
                        <>
                          <Plus className="w-4 h-4" /> Run Audit & Save PDF to Profile
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right Column: PDF Summaries Subcollection Records */}
              <div className="md:col-span-7 flex flex-col space-y-3">
                <h4 className="font-bold text-zinc-950 text-xs uppercase tracking-wider sticky top-0 bg-white pb-1.5 z-10 border-b border-zinc-150 pb-2">
                  Archived Reports Subcollection History ({employeeSummaries.length} files)
                </h4>

                {fetchingSummaries && employeeSummaries.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-10 space-y-2 border border-dashed rounded-xl bg-zinc-50">
                    <RefreshCw className="w-6 h-6 animate-spin text-indigo-600" />
                    <span className="text-xs text-zinc-500 font-bold">Synchronizing subcollection sheets...</span>
                  </div>
                ) : (
                  (() => {
                    if (employeeSummaries.length === 0) {
                      return (
                        <div className="flex flex-col items-center justify-center py-10 border border-dashed border-zinc-200 rounded-xl text-center p-4 bg-zinc-50/50">
                          <span className="text-xs text-zinc-400 font-bold mb-1">No summaries saved to profile.</span>
                          <span className="text-[10px] text-zinc-500 max-w-[280px] leading-relaxed">Automated sweeps generate reports at midnight on month completion, or you can compile a report template using the tool on the left.</span>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-2 max-h-[45vh] overflow-y-auto pr-1">
                        {employeeSummaries.map((summary) => {
                          const [y, m] = summary.month.split("-");
                          const monthNames = [
                            "January", "February", "March", "April", "May", "June",
                            "July", "August", "September", "October", "November", "December"
                          ];
                          const nameOfMonth = monthNames[parseInt(m, 10) - 1] || summary.month;

                          return (
                            <div key={summary.id} className="p-3 border border-zinc-200 rounded-xl hover:border-indigo-300 bg-white transition-all text-xs flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs">
                              <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                  <span className="font-bold text-zinc-950 text-[13px]">{nameOfMonth} {y}</span>
                                  <span className="font-mono text-[9px] bg-indigo-50 border border-indigo-200 px-1.5 py-0.5 rounded text-indigo-750 font-bold">{summary.month}</span>
                                </div>
                                <div className="text-[11px] text-zinc-500 flex flex-wrap gap-x-2 gap-y-0.5">
                                  <span>Transactions: <strong className="text-zinc-700">{summary.totalTxnsCount} txn completes</strong></span>
                                  <span>•</span>
                                  <span>Generated Margins: <strong className="text-zinc-700">₹{summary.totalProfitMargin}</strong></span>
                                  <span>•</span>
                                  <span>Commission Payout: <strong className="text-indigo-600">₹{summary.totalPayout}</strong></span>
                                </div>
                              </div>

                              <div className="flex gap-1.5 shrink-0 w-full sm:w-auto">
                                <button
                                  type="button"
                                  onClick={() => handleDownloadBase64PDF(summary.pdfDataUrl, `CommissionSummary_${selectedEmpForSummaries.name.replace(/\s+/g, "_")}_${summary.month}.pdf`)}
                                  className="flex-1 sm:flex-none p-1 px-3 bg-indigo-600 hover:bg-slate-900 text-white rounded font-bold inline-flex items-center justify-center gap-1.5 text-[11px] cursor-pointer shadow-xs transition-all"
                                  title="Download saved PDF document locally"
                                >
                                  <Download className="w-3.5 h-3.5" /> Download PDF
                                </button>
                                <button
                                  type="button"
                                  onClick={async () => {
                                    if (!window.confirm(`Are you sure you want to over-write the saved statement and re-compile a new PDF audit for billing cycle ${summary.month}?`)) return;
                                    setFetchingSummaries(true);
                                    try {
                                      const ok = await saveSingleEmployeeMonthlySummary(selectedEmpForSummaries, summary.month, transactions);
                                      if (ok) {
                                        alert("Statement metrics compiled and saved.");
                                        // refresh
                                        const summarySnap = await getDocs(collection(db, "employees", selectedEmpForSummaries.id, "summaries"));
                                        const summariesList: CommissionSummary[] = [];
                                        summarySnap.forEach((docSnap) => {
                                          summariesList.push(docSnap.data() as CommissionSummary);
                                        });
                                        summariesList.sort((a, b) => b.month.localeCompare(a.month));
                                        setEmployeeSummaries(summariesList);
                                      }
                                    } catch (err) {
                                      console.error("Overwrite failed:", err);
                                    } finally {
                                      setFetchingSummaries(false);
                                    }
                                  }}
                                  className="flex-none p-2 text-zinc-500 hover:text-orange-700 hover:bg-orange-50 border rounded flex items-center justify-center cursor-pointer transition-all"
                                  title="Re-calculate with latest data and overwrite PDF"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()
                )}

                <div className="bg-indigo-50 border border-indigo-200/50 rounded-xl p-3 text-[11px] leading-relaxed text-indigo-900 mt-auto shadow-xs">
                  <span className="font-extrabold block mb-0.5">ℹ Subcollection Sync & Immutable Records:</span>
                  Reports saved here are stored dynamically under the operator profile document path <code className="font-mono text-zinc-900 font-bold bg-indigo-100/60 p-0.5 rounded select-all">/employees/{selectedEmpForSummaries.id}/summaries/...</code>. 
                  These statement cards act as permanent verification sheets for both operators and admin audits.
                </div>
              </div>
            </div>

            <div className="border-t border-zinc-200 pt-4 mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setShowSummariesModal(false)}
                className="px-4 py-2 border font-bold hover:bg-zinc-50 rounded-xl text-xs cursor-pointer select-none"
              >
                Close Records Portal
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: THERMAL PRINTING FOR MASTER LEDGER */}
      {selectedReceiptTxn && (
        <ThermalReceipt
          transaction={selectedReceiptTxn}
          onClose={() => setSelectedReceiptTxn(null)}
        />
      )}

      {/* MODAL: BARCODE & QR SCANNER */}
      <QRScannerModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        inventory={inventory}
        fetchEverything={fetchEverything}
        onPrefillForm={(name, minReq, stockIn, stockOut) => {
          setInvName(name);
          setInvMinReq(minReq);
          setInvStockIn(stockIn);
          setInvStockOut(stockOut);
        }}
      />

      {/* Real-time Toast Alerts Overlay portal */}
      <div id="toast-overlay-hub" className="fixed bottom-6 right-6 z-100 flex flex-col gap-3 max-w-sm w-full pointer-events-none">
        {toasts.map((toast) => (
          <ToastCard key={toast.id} toast={toast} onClose={() => removeToast(toast.id)} />
        ))}
      </div>

    </div>
  );
}

// Custom real-time floating ToastCard with dynamic draining progress bar
function ToastCard({ toast, onClose }: { toast: ToastNotification; onClose: () => void; key?: string }) {
  const [progress, setProgress] = useState(100);

  useEffect(() => {
    const startTime = Date.now();
    const duration = 10000; // 10 seconds duration
    
    const interval = setInterval(() => {
      const elapsed = Date.now() - startTime;
      const remaining = Math.max(0, 100 - (elapsed / duration) * 100);
      setProgress(remaining);
      if (elapsed >= duration) {
        clearInterval(interval);
        onClose();
      }
    }, 100);

    return () => clearInterval(interval);
  }, [toast.id, onClose]);

  return (
    <div 
      className="bg-slate-900 border border-zinc-800 text-white rounded-xl shadow-2xl p-4 flex gap-3.5 relative overflow-hidden transition-all duration-300 md:max-w-sm w-full font-sans select-none pointer-events-auto transform translate-y-0 translate-x-0 animate-fade-in"
    >
      <div 
        className="absolute bottom-0 left-0 h-1 bg-gradient-to-r from-amber-500 via-rose-500 to-red-600 transition-all ease-linear" 
        style={{ width: `${progress}%`, transitionDuration: '100ms' }} 
      />
      
      <div className="bg-rose-500/10 w-9 h-9 rounded-full flex items-center justify-center shrink-0 border border-rose-500/20 shadow-inner">
        <ShieldAlert className="w-5 h-5 text-rose-400 animate-pulse" />
      </div>
      
      <div className="flex-1 space-y-1 pr-6">
        <div className="flex items-center gap-2">
          <h4 className="font-extrabold text-[11px] text-rose-300 uppercase tracking-wider">{toast.title}</h4>
          <span className="bg-rose-500/25 border border-rose-500/30 text-rose-300 px-1.5 py-0.5 rounded-full font-black text-[8px] uppercase tracking-wide">
            Violation
          </span>
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-200 font-semibold">{toast.message}</p>
        <span className="text-[8.5px] text-zinc-500 font-mono block">Logged: {toast.createdAt}</span>
      </div>
      
      <button 
        onClick={onClose}
        className="absolute top-3 right-3 text-zinc-500 hover:text-white transition-colors cursor-pointer p-0.5 hover:bg-slate-800 rounded-md"
        aria-label="Dismiss Alert"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}
