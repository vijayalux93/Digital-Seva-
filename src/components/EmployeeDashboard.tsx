import React, { useState, useEffect } from "react";
import { 
  Clock, CheckCircle, AlertCircle, FileText, User, 
  MapPin, Plus, List, Bookmark, ShieldAlert, FileMinus, 
  Calendar, Award, Sparkles, TrendingUp, DollarSign, LogOut, ArrowRight, UploadCloud, RefreshCw, Layers,
  QrCode, CheckSquare, Trash2, Mail, ChevronDown, ChevronUp, Package, Coffee
} from "lucide-react";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { 
  collection, query, where, getDocs, setDoc, doc, updateDoc, addDoc, getDoc, serverTimestamp, orderBy,
  onSnapshot, deleteDoc
} from "firebase/firestore";
import { Employee, Attendance, Transaction, Loyalty, EmployeeTask, EmployeeEmail } from "../types";
import { PREDEFINED_SERVICES, CSCServicePreset } from "../servicesConfig";
import UPIGatewaySimulator from "./UPIGatewaySimulator";
import ThermalReceipt from "./ThermalReceipt";
import QRScannerModal from "./QRScannerModal";
import LoyaltyProgramWidget from "./LoyaltyProgramWidget";
import CashClosingWizard from "./CashClosingWizard";
import StockScannerWidget from "./StockScannerWidget";
import ShiftTimeTracker from "./ShiftTimeTracker";

interface EmployeeDashboardProps {
  employee: Employee;
  onLogout: () => void;
}

export default function EmployeeDashboard({ employee, onLogout }: EmployeeDashboardProps) {
  const [activeTab, setActiveTab] = useState<"register" | "transactions" | "attendance" | "leave" | "tasks" | "performance_emails" | "loyalty" | "cashclosing" | "scanner" | "shift_timer" >("register");
  
  // States - Pending Tasks tracking
  const [tasks, setTasks] = useState<EmployeeTask[]>([]);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskDesc, setTaskDesc] = useState("");
  const [taskPriority, setTaskPriority] = useState<"Low" | "Medium" | "High">("Medium");
  const [taskCustName, setTaskCustName] = useState("");
  const [taskCustMobile, setTaskCustMobile] = useState("");
  const [taskNotes, setTaskNotes] = useState("");
  const [taskDueDate, setTaskDueDate] = useState("");
  const [taskSuccess, setTaskSuccess] = useState("");
  const [taskError, setTaskError] = useState("");
  const [submittingTask, setSubmittingTask] = useState(false);
  const [noteInputs, setNoteInputs] = useState<{ [taskId: string]: string }>({});

  // States - Performance Summaries
  const [employeeEmails, setEmployeeEmails] = useState<EmployeeEmail[]>([]);
  const [expandedEmailId, setExpandedEmailId] = useState<string | null>(null);

  // Real-time listener for employee performance emails
  useEffect(() => {
    const q = query(
      collection(db, "employee_emails"),
      where("employeeId", "==", employee.id)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: EmployeeEmail[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as EmployeeEmail);
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setEmployeeEmails(list);
    }, (err) => {
      console.error("Failed fetching employee performance emails:", err);
    });
    return () => unsubscribe();
  }, [employee.id]);

  // Real-time listener for tasks
  useEffect(() => {
    const q = query(
      collection(db, "tasks"),
      where("employeeId", "==", employee.id)
    );
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: EmployeeTask[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as EmployeeTask);
      });
      // Sort tasks by updated time descends
      list.sort((a, b) => new Date(b.updatedAt || b.createdAt).getTime() - new Date(a.updatedAt || a.createdAt).getTime());
      setTasks(list);
    }, (err) => {
      console.error("Failed fetching employee pending tasks:", err);
    });
    return () => unsubscribe();
  }, [employee.id]);

  // States - Inventory Catalog & Barcode Scanner
  const [inventory, setInventory] = useState<any[]>([]);
  const [showQRModal, setShowQRModal] = useState<boolean>(false);

  // Real-time listener for Inventory. Keeps items synchronized so employee barcode lookups work flawlessly
  useEffect(() => {
    const q = collection(db, "inventory");
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push(docSnap.data());
      });
      setInventory(list);
    }, (err) => {
      console.error("Employee view inventory snapshot failure:", err);
    });
    return () => unsubscribe();
  }, []);

  // States - Attendance
  const [attendanceToday, setAttendanceToday] = useState<Attendance | null>(null);
  const [gpsLoading, setGpsLoading] = useState<boolean>(false);
  const [gpsCoords, setGpsCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [attendanceHistory, setAttendanceHistory] = useState<Attendance[]>([]);
  const [loadingAttendance, setLoadingAttendance] = useState<boolean>(false);

  // States - Transactions Registration
  const [selectedPresetId, setSelectedPresetId] = useState<string>("aadhaar");
  const [customerName, setCustomerName] = useState<string>("");
  const [customerMobile, setCustomerMobile] = useState<string>("");
  const [serviceCharge, setServiceCharge] = useState<number>(150);
  const [govtFee, setGovtFee] = useState<number>(50);
  const [paymentMode, setPaymentMode] = useState<"Cash" | "Card" | "UPI">("UPI");
  const [uploadedDocName, setUploadedDocName] = useState<string>("");
  const [isSubmittingTxn, setIsSubmittingTxn] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(-1);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  // States - Customer loyalty check and redemption on-the-fly
  const [activeLoyaltyRecord, setActiveLoyaltyRecord] = useState<Loyalty | null>(null);
  const [checkingLoyalty, setCheckingLoyalty] = useState<boolean>(false);
  const [pointsToRedeem, setPointsToRedeem] = useState<number>(0);
  const [tierDiscountPercent, setTierDiscountPercent] = useState<number>(0);

  // Active transaction for payment gateway modal
  const [activeGatewayTxn, setActiveGatewayTxn] = useState<Transaction | null>(null);
  const [activeReceiptTxn, setActiveReceiptTxn] = useState<Transaction | null>(null);

  // States - History & Performance
  const [personalTransactions, setPersonalTransactions] = useState<Transaction[]>([]);
  const [loadingTxns, setLoadingTxns] = useState<boolean>(false);
  const [loyaltyMap, setLoyaltyMap] = useState<Record<string, Loyalty>>({});

  // States - Leaves List
  const [leaves, setLeaves] = useState<any[]>([]);
  const [leaveReason, setLeaveReason] = useState<string>("");
  const [leaveDays, setLeaveDays] = useState<number>(1);
  const [leaveStartDate, setLeaveStartDate] = useState<string>("");
  const [submittingLeave, setSubmittingLeave] = useState<boolean>(false);

  // Initialize data
  useEffect(() => {
    fetchTodayAttendance();
    fetchPersonalTxns();
    fetchAttendanceHistory();
    fetchLeaves();
  }, [employee.id]);

  // Handle on-the-fly check of customer mobile loyalty
  useEffect(() => {
    if (customerMobile.length === 10) {
      const checkClientLoyaltyStatus = async () => {
        setCheckingLoyalty(true);
        try {
          const docRef = doc(db, "loyalty", customerMobile);
          const snap = await getDoc(docRef);
          if (snap.exists()) {
            const data = snap.data() as Loyalty;
            setActiveLoyaltyRecord(data);
            if (!customerName || customerName.trim() === "") {
              setCustomerName(data.customerName);
            }
          } else {
            setActiveLoyaltyRecord(null);
          }
        } catch (err) {
          console.warn("Soft check loyalty failed:", err);
        } finally {
          setCheckingLoyalty(false);
        }
      };
      checkClientLoyaltyStatus();
    } else {
      setActiveLoyaltyRecord(null);
      setPointsToRedeem(0);
      setTierDiscountPercent(0);
    }
  }, [customerMobile]);

  const fetchTodayAttendance = async () => {
    try {
      const todayString = new Date().toISOString().split("T")[0];
      const docRef = doc(db, "attendance", `${employee.id}_${todayString}`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        setAttendanceToday(snap.data() as Attendance);
      } else {
        setAttendanceToday(null);
      }
    } catch (err) {
      console.error("Error fetching today attendance:", err);
    }
  };

  const fetchAttendanceHistory = async () => {
    setLoadingAttendance(true);
    try {
      const q = query(
        collection(db, "attendance"),
        where("employeeId", "==", employee.id)
      );
      const snap = await getDocs(q);
      const list: Attendance[] = [];
      snap.forEach((d) => {
        list.push(d.data() as Attendance);
      });
      // Sort in-memory to dodge indexing errors initially
      list.sort((a, b) => b.date.localeCompare(a.date));
      setAttendanceHistory(list);
    } catch (err) {
      console.error("Error fetching attendance records:", err);
    } finally {
      setLoadingAttendance(false);
    }
  };

  const fetchPersonalTxns = async () => {
    setLoadingTxns(true);
    try {
      const q = query(
        collection(db, "transactions"),
        where("employeeId", "==", employee.id)
      );
      const snap = await getDocs(q);
      const txs: Transaction[] = [];
      snap.forEach((doc) => {
        txs.push(doc.data() as Transaction);
      });
      txs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setPersonalTransactions(txs);
    } catch (err) {
      console.error("Error fetching personal transactions:", err);
    } finally {
      setLoadingTxns(false);
    }
  };

  const fetchLeaves = async () => {
    try {
      const q = query(
        collection(db, "leaves"),
        where("employeeId", "==", employee.id)
      );
      const snap = await getDocs(q);
      const list: any[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() });
      });
      list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      setLeaves(list);
    } catch (e) {
      console.error("Leaves fetching error: ", e);
    }
  };

  // Pre-fill preset prices when changed
  const handlePresetChange = (presetId: string) => {
    setSelectedPresetId(presetId);
    const preset = PREDEFINED_SERVICES.find((p) => p.id === presetId);
    if (preset) {
      setServiceCharge(preset.defaultCharge);
      setGovtFee(preset.defaultGovFee);
    }
  };

  // Clock In using Geolocation
  const handleClockIn = async () => {
    setGpsLoading(true);
    const getPosition = (): Promise<GeolocationPosition> => {
      return new Promise((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { timeout: 10000 });
      });
    };

    let lat = 18.5204; // default / simulated coordinates if blocked
    let lng = 73.8567;
    try {
      const pos = await getPosition();
      lat = pos.coords.latitude;
      lng = pos.coords.longitude;
      setGpsCoords({ lat, lng });
    } catch (err) {
      console.warn("Geolocation blocked/timed out. Recording standard simulated office coordinates.");
      setGpsCoords({ lat, lng });
    }

    try {
      const now = new Date();
      const timeStr = now.toTimeString().split(" ")[0]; // HH:MM:SS
      const hour = now.getHours();
      const statusValue = hour >= 10 ? "Late" : "On Time"; // standard shift starts at 10 AM

      const todayString = now.toISOString().split("T")[0];
      const attendanceId = `${employee.id}_${todayString}`;

      const data: Attendance = {
        id: attendanceId,
        employeeId: employee.id,
        employeeName: employee.name,
        date: todayString,
        loginTime: now.toISOString(),
        loginLocation: { lat, lng },
        status: statusValue
      };

      await setDoc(doc(db, "attendance", attendanceId), data);
      setAttendanceToday(data);
      alert(`Clocked In successfully at ${timeStr}. Status: ${statusValue}`);
      fetchAttendanceHistory();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, "attendance");
    } finally {
      setGpsLoading(false);
    }
  };

  // Clock Out
  const handleClockOut = async () => {
    if (!attendanceToday) return;
    setGpsLoading(true);

    let lat = 18.5204;
    let lng = 73.8567;
    try {
      navigator.geolocation.getCurrentPosition((pos) => {
        lat = pos.coords.latitude;
        lng = pos.coords.longitude;
      });
    } catch (e) {}

    try {
      const now = new Date();
      const loginTime = new Date(attendanceToday.loginTime);
      const hours = Number(((now.getTime() - loginTime.getTime()) / (1000 * 3600)).toFixed(2));

      const updated: Partial<Attendance> = {
        logoutTime: now.toISOString(),
        logoutLocation: { lat, lng },
        workingHours: hours > 0 ? hours : 0.1
      };

      await updateDoc(doc(db, "attendance", attendanceToday.id), updated);
      setAttendanceToday(prev => prev ? { ...prev, ...updated } : null);
      alert(`Clocked Out successfully. Shift recorded: ${updated.workingHours} hours.`);
      fetchAttendanceHistory();
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `attendance/${attendanceToday.id}`);
    } finally {
      setGpsLoading(false);
    }
  };

  // Drag-and-Drop Document upload
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      simulateFileUpload(e.dataTransfer.files[0].name);
    }
  };

  const simulateFileUpload = (fileName: string) => {
    setUploadedDocName("");
    setUploadProgress(0);
    const interval = setInterval(() => {
      setUploadProgress((prev) => {
        if (prev >= 100) {
          clearInterval(interval);
          setUploadedDocName(fileName);
          return -1;
        }
        return prev + 25;
      });
    }, 200);
  };

  // Task Tracker Actions
  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim() || !taskDesc.trim()) {
      setTaskError("Please fill out task title and description.");
      return;
    }
    setSubmittingTask(true);
    setTaskError("");
    setTaskSuccess("");
    try {
      const taskId = `TASK_${Date.now()}`;
      const taskVal: EmployeeTask = {
        id: taskId,
        title: taskTitle.trim(),
        description: taskDesc.trim(),
        status: "Pending",
        priority: taskPriority,
        employeeId: employee.id,
        employeeName: employee.name,
        dueDate: taskDueDate || undefined,
        notes: taskNotes.trim() ? `[${new Date().toLocaleDateString()}]: ${taskNotes.trim()}` : undefined,
        customerName: taskCustName.trim() || undefined,
        customerMobile: taskCustMobile.trim() || undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      
      await setDoc(doc(db, "tasks", taskId), taskVal);
      setTaskSuccess("Pending task recorded successfully!");
      // Reset form fields
      setTaskTitle("");
      setTaskDesc("");
      setTaskPriority("Medium");
      setTaskCustName("");
      setTaskCustMobile("");
      setTaskNotes("");
      setTaskDueDate("");
      
      // Auto clear message
      setTimeout(() => setTaskSuccess(""), 4000);
    } catch (err: any) {
      console.error("Task save failed:", err);
      setTaskError("Failed to save task. Security restriction.");
    } finally {
      setSubmittingTask(false);
    }
  };

  const handleUpdateTaskStatus = async (taskId: string, newStatus: "Pending" | "In Progress" | "Completed") => {
    try {
      const taskRef = doc(db, "tasks", taskId);
      await updateDoc(taskRef, {
        status: newStatus,
        updatedAt: new Date().toISOString()
      });
    } catch (err: any) {
      console.error("Failed updating task status:", err);
      alert("Failed to update status.");
    }
  };

  const handleAddTaskNote = async (taskId: string) => {
    const extraNote = noteInputs[taskId] || "";
    if (!extraNote.trim()) return;
    try {
      const taskRef = doc(db, "tasks", taskId);
      const docSnap = await getDoc(taskRef);
      if (docSnap.exists()) {
        const currentData = docSnap.data() as EmployeeTask;
        const existingNotes = currentData.notes || "";
        const formattedDate = new Date().toLocaleDateString() + " " + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        const updatedNotes = existingNotes 
          ? `${existingNotes}\n[${formattedDate}]: ${extraNote.trim()}` 
          : `[${formattedDate}]: ${extraNote.trim()}`;

        await updateDoc(taskRef, {
          notes: updatedNotes,
          updatedAt: new Date().toISOString()
        });

        setNoteInputs(prev => ({ ...prev, [taskId]: "" }));
      }
    } catch (err: any) {
      console.error("Failed appending task notes:", err);
      alert("Failed storing history note.");
    }
  };

  const handleDeleteTask = async (taskId: string) => {
    if (!window.confirm("Are you sure you want to dismiss or remove this pending task?")) return;
    try {
      await deleteDoc(doc(db, "tasks", taskId));
    } catch (err: any) {
      console.error("Failed deleting task:", err);
      alert("Failed deleting task. Access denied.");
    }
  };

  // Transaction submission
  const handleRegisterTransaction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!customerName.trim() || !customerMobile.trim()) {
      alert("Please fill in customer details.");
      return;
    }
    if (customerMobile.length < 10) {
      alert("Please enter a valid 10-digit mobile number.");
      return;
    }

    setIsSubmittingTxn(true);
    try {
      const selectedPreset = PREDEFINED_SERVICES.find((p) => p.id === selectedPresetId);
      const profitVal = serviceCharge - govtFee;
      const txnId = `TXN${Date.now()}`;

      const newTxn: Transaction = {
        id: txnId,
        serviceId: selectedPresetId,
        serviceName: selectedPreset?.name || "Other CSC Services",
        customerName: customerName.trim(),
        customerMobile: customerMobile.trim(),
        serviceCharge: Number(serviceCharge),
        govtFee: Number(govtFee),
        profitMargin: profitVal,
        employeeId: employee.id,
        employeeName: employee.name,
        status: paymentMode === "UPI" ? "Pending" : "Completed", // Completed if cash/card, Pending if UPI payment awaiting scan
        paymentMode: paymentMode,
        paymentStatus: paymentMode === "UPI" ? "Unpaid" : "Paid",
        documentName: uploadedDocName || undefined,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      // 1. Save Transaction to Firestore
      await setDoc(doc(db, "transactions", txnId), newTxn);

      // 2. Clear registration fields
      setCustomerName("");
      setCustomerMobile("");
      setUploadedDocName("");
      fetchPersonalTxns();

      // 3. Process payment loyalty sync helper or initiate UPI Modal flow
      if (paymentMode === "UPI") {
        setActiveGatewayTxn(newTxn);
      } else {
        // Immediate Loyalty Point allocation
        await processLoyaltyPoints(newTxn.customerMobile, newTxn.customerName);
        setActiveReceiptTxn(newTxn);
        alert(`Success! Transaction registered under CASH/CARD mode.`);
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "transactions");
    } finally {
      setIsSubmittingTxn(false);
    }
  };

  const processLoyaltyPoints = async (mobile: string, name: string) => {
    try {
      const loyaltyRef = doc(db, "loyalty", mobile);
      const snap = await getDoc(loyaltyRef);
      const netAdjustment = 10 - pointsToRedeem; // Earn standard 10, subtract pointsToRedeem if any
      
      if (snap.exists()) {
        const curr = snap.data() as Loyalty;
        const newPoints = Math.max(0, curr.points + netAdjustment);
        await setDoc(loyaltyRef, {
          id: mobile,
          customerName: name,
          points: newPoints,
          serviceCount: curr.serviceCount + 1
        });
      } else {
        const newPoints = Math.max(0, 10 - pointsToRedeem);
        await setDoc(loyaltyRef, {
          id: mobile,
          customerName: name,
          points: newPoints,
          serviceCount: 1
        });
      }
      
      // Reset redemption status states
      setPointsToRedeem(0);
      setTierDiscountPercent(0);
    } catch (e) {
      console.warn("Loyalty sync failed:", e);
    }
  };

  // Called when transaction completed in UPI Gateway Simulator
  const handleUpiPaymentCompleted = async (upiTxnId: string, upiApp: string) => {
    if (!activeGatewayTxn) return;
    try {
      const updatedTxn: Partial<Transaction> = {
        paymentStatus: "Paid",
        status: "Completed",
        upiTxnId,
        upiApp,
        updatedAt: new Date().toISOString()
      };

      await updateDoc(doc(db, "transactions", activeGatewayTxn.id), updatedTxn);
      const completedTxnObj = { ...activeGatewayTxn, ...updatedTxn } as Transaction;
      
      // Update Loyalty
      await processLoyaltyPoints(activeGatewayTxn.customerMobile, activeGatewayTxn.customerName);
      
      // Close Gateway and open Thermal Invoice Slip
      setActiveGatewayTxn(null);
      setActiveReceiptTxn(completedTxnObj);
      fetchPersonalTxns();
    } catch (err) {
      console.error("Error writing payment validation capture:", err);
    }
  };

  // Leave Submit
  const handleApplyLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveReason.trim() || !leaveStartDate) {
      alert("Please fill out leave start date and reason.");
      return;
    }
    setSubmittingLeave(true);
    try {
      const newLeave = {
        employeeId: employee.id,
        employeeName: employee.name,
        startDate: leaveStartDate,
        duration: Number(leaveDays),
        reason: leaveReason.trim(),
        status: "Pending",
        createdAt: new Date().toISOString()
      };
      await addDoc(collection(db, "leaves"), newLeave);
      setLeaveReason("");
      setLeaveStartDate("");
      fetchLeaves();
      alert("Leave application sent to Admin for approval.");
    } catch (err) {
      console.error(err);
    } finally {
      setSubmittingLeave(false);
    }
  };

  // Personal metrics aggregate
  const personalSalesToday = personalTransactions
    .filter((t) => t.createdAt.split("T")[0] === new Date().toISOString().split("T")[0] && t.paymentStatus === "Paid")
    .reduce((agg, cur) => agg + cur.serviceCharge, 0);

  const personalSalesMonth = personalTransactions
    .filter((t) => t.paymentStatus === "Paid")
    .reduce((agg, cur) => agg + cur.serviceCharge, 0);

  return (
    <div id="employee-dashboard-viewport" className="min-h-screen bg-zinc-50 pb-16">
      
      {/* Visual Header */}
      <div className="bg-slate-900 text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 py-5 sm:px-6 lg:px-8 flex flex-col md:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-600 rounded-xl">
              <User className="w-6 h-6 text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-white">{employee.name}</h1>
                <span className="bg-indigo-500/20 text-indigo-400 border border-indigo-500/30 font-bold px-2.5 py-0.5 rounded-full text-[10px] tracking-wide uppercase">
                  Staff Console
                </span>
              </div>
              <p className="text-xs text-zinc-400 mt-0.5">Mobile Access: {employee.mobile} • CSC Portal ID: {employee.id.slice(0, 8)}</p>
            </div>
          </div>

          <div className="flex items-center gap-3 w-full md:w-auto justify-end">
            {/* Quick check-in toggle */}
            {!attendanceToday ? (
              <button
                onClick={handleClockIn}
                disabled={gpsLoading}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Clock className="w-4 h-4 animate-pulse" /> {gpsLoading ? "Capturing GPS..." : "Clock In Attendance"}
              </button>
            ) : !attendanceToday.logoutTime ? (
              <button
                onClick={handleClockOut}
                disabled={gpsLoading}
                className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 shadow-sm cursor-pointer disabled:opacity-50"
              >
                <Clock className="w-4 h-4 shadow-xs" /> {gpsLoading ? "Capturing GPS..." : "Clock Out"}
              </button>
            ) : (
              <div className="px-3 py-1.5 bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 rounded-lg text-xs font-semibold flex items-center gap-1.5 select-none">
                <CheckCircle className="w-4 h-4" /> Shift Completed ({attendanceToday.workingHours} Hrs)
              </div>
            )}

            <button
              onClick={onLogout}
              className="px-3.5 py-2 border border-zinc-700 hover:bg-zinc-800 text-zinc-300 rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
            >
              <LogOut className="w-3.5 h-3.5" /> Sign Out
            </button>
          </div>
        </div>
      </div>

      {/* Stats Panel */}
      <div className="max-w-7xl mx-auto px-4 mt-6 sm:px-6 lg:px-8">
        <div id="stats-bento-grid" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Today's Transactions</span>
              <strong className="text-2xl font-bold text-zinc-950 mt-1 block">₹{personalSalesToday.toFixed(2)}</strong>
            </div>
            <div className="p-3 bg-emerald-50 text-emerald-600 rounded-xl">
              <DollarSign className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Total Completed (Month)</span>
              <strong className="text-2xl font-bold text-zinc-950 mt-1 block">₹{personalSalesMonth.toFixed(2)}</strong>
            </div>
            <div className="p-3 bg-indigo-50 text-indigo-600 rounded-xl">
              <TrendingUp className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Your Task Registries</span>
              <span className="text-2xl font-bold text-zinc-950 mt-1 block">{personalTransactions.length} Applications</span>
            </div>
            <div className="p-3 bg-sky-50 text-sky-600 rounded-xl">
              <Layers className="w-5 h-5" />
            </div>
          </div>

          <div className="bg-white p-4 rounded-xl border border-zinc-200 flex items-center justify-between shadow-xs">
            <div>
              <span className="text-zinc-500 text-xs font-semibold block">Today's Entry Status</span>
              <div className="mt-1 flex items-center gap-1.5 text-zinc-950 font-bold">
                {attendanceToday ? (
                  <span className={`text-xs px-2.5 py-0.5 rounded-full inline-block ${attendanceToday.status === "On Time" ? "bg-emerald-50 text-emerald-700 border border-emerald-200" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
                    Logged In ({attendanceToday.status})
                  </span>
                ) : (
                  <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                    Not Clocked In
                  </span>
                )}
              </div>
            </div>
            <div className="p-3 bg-zinc-50 text-zinc-600 rounded-xl">
              <Clock className="w-5 h-5" />
            </div>
          </div>
        </div>
      </div>

      {/* Main Working Tabs Panel */}
      <div className="max-w-7xl mx-auto px-4 mt-8 sm:px-6 lg:px-8">
        <div id="tabs-deck" className="bg-white rounded-xl shadow-xs border border-zinc-200 overflow-hidden">
          
          {/* Tab buttons */}
          <div className="border-b border-zinc-200 bg-zinc-50/50 px-6 py-2.5 flex items-center gap-1 overflow-x-auto">
            <button
              onClick={() => setActiveTab("register")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "register" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Plus className="w-4 h-4" /> Register New Service
            </button>
            <button
              onClick={() => setActiveTab("transactions")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "transactions" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <List className="w-4 h-4" /> Personal Ledger ({personalTransactions.length})
            </button>
            <button
              onClick={() => setActiveTab("attendance")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "attendance" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Calendar className="w-4 h-4" /> Attendance Log
            </button>
            <button
              onClick={() => setActiveTab("leave")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "leave" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <FileMinus className="w-4 h-4" /> Apply For Leave
            </button>
            <button
              onClick={() => setActiveTab("tasks")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "tasks" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <CheckSquare className="w-4 h-4" /> Pending Tasks ({tasks.filter(t => t.status !== "Completed").length})
            </button>
            <button
              onClick={() => setActiveTab("performance_emails")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "performance_emails" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Mail className="w-4 h-4" /> Weekly Performance Emails ({employeeEmails.length})
            </button>
            <button
              onClick={() => setActiveTab("loyalty")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "loyalty" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Award className="w-4 h-4" /> Customer Loyalty Program
            </button>
            <button
              onClick={() => setActiveTab("cashclosing")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "cashclosing" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <DollarSign className="w-4 h-4" /> Daily Cash Closing
            </button>
            <button
              onClick={() => setActiveTab("scanner")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "scanner" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Package className="w-4 h-4" /> Stock Scanner & Editor
            </button>
            <button
              onClick={() => setActiveTab("shift_timer")}
              className={`px-4 py-2 rounded-lg text-xs font-bold shrink-0 transition-colors cursor-pointer flex items-center gap-1.5 ${
                activeTab === "shift_timer" ? "bg-slate-900 text-white shadow-xs" : "text-zinc-600 hover:bg-zinc-100"
              }`}
            >
              <Coffee className="w-4 h-4 text-amber-500 animate-pulse" /> Shift & Inactivity Tracker
            </button>
          </div>

          <div className="p-6">
            
            {/* TAB: Register Service */}
            {activeTab === "register" && (
              <div>
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Left Column: QR Scan trigger and Service registration form */}
                  <div className="lg:col-span-7 space-y-5">
                    
                    {/* Barcode & QR Scanner deployment trigger */}
                    <div className="bg-gradient-to-r from-zinc-900 to-indigo-950 p-5 rounded-2xl border border-zinc-800 text-white space-y-3.5 shadow-md">
                      <div className="flex items-center gap-3">
                        <div className="p-2 bg-indigo-600/35 border border-indigo-500/30 rounded-xl">
                          <QrCode className="w-5 h-5 text-indigo-400 animate-pulse" />
                        </div>
                        <div>
                          <h4 className="font-extrabold text-xs text-white uppercase tracking-wider">Product Barcode Checker</h4>
                          <p className="text-[10px] text-zinc-400 mt-0.5">Scan physical stationery or item barcodes to automatically subtract quantity and register completed sales.</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowQRModal(true)}
                        className="w-full py-2.5 px-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs transition-all hover:-translate-y-0.5 cursor-pointer border-0"
                      >
                        <QrCode className="w-4 h-4 text-indigo-200" />
                        <span>Scan & Track Stationery Sale</span>
                      </button>
                    </div>

                    {/* Service register form */}
                    <form onSubmit={handleRegisterTransaction} className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-4 shadow-3xs">
                      <div className="border-l-4 border-indigo-600 pl-3">
                      <h3 className="font-bold text-zinc-900 text-base">New CSC Transaction Slip</h3>
                      <p className="text-xs text-zinc-500">Verify details with the client before saving</p>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">
                          CSC Service Item
                        </label>
                        <select
                          value={selectedPresetId}
                          onChange={(e) => handlePresetChange(e.target.value)}
                          className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                        >
                          {PREDEFINED_SERVICES.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">
                          Customer Phone Number
                        </label>
                        <input
                          type="tel"
                          required
                          maxLength={10}
                          placeholder="e.g. 9876543210"
                          value={customerMobile}
                          onChange={(e) => setCustomerMobile(e.target.value.replace(/[^0-9]/g, ""))}
                          className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500 focus:border-indigo-500"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">
                          Customer Name
                        </label>
                        <input
                          type="text"
                          required
                          placeholder="Full printable name"
                          value={customerName}
                          onChange={(e) => setCustomerName(e.target.value)}
                          className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      {/* Interactive Customer Loyalty check overlay */}
                      {checkingLoyalty ? (
                        <div className="sm:col-span-2 py-2 px-3 bg-zinc-50 border rounded-lg text-[10.5px] font-semibold text-zinc-500 animate-pulse flex items-center justify-between">
                          <span>🔍 Verifying client's loyalty account profile...</span>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin text-zinc-400" />
                        </div>
                      ) : activeLoyaltyRecord ? (
                        <div className="sm:col-span-2 bg-indigo-50/60 border border-indigo-150 p-3.5 rounded-xl space-y-2 text-left animate-fade-in">
                          <div className="flex items-center justify-between">
                            <span className="text-[9px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 rounded font-black uppercase tracking-wider block">
                              👋 Repeat Club Member Found!
                            </span>
                            <span className="text-[10px] text-zinc-450 block font-semibold">
                              Visits: <strong className="text-zinc-800">{activeLoyaltyRecord.serviceCount || 1}</strong> • Pool: <strong className="text-indigo-700">{activeLoyaltyRecord.points || 0} pts</strong>
                            </span>
                          </div>
                          
                          <div className="flex items-center justify-between flex-wrap gap-2 pt-1 border-t border-indigo-100/50">
                            <div>
                              <p className="text-[11px] text-zinc-700 leading-tight">
                                Member <strong className="text-zinc-900">{activeLoyaltyRecord.customerName}</strong> is eligible for loyalty conversions:
                              </p>
                              {pointsToRedeem > 0 && (
                                <p className="text-[10.5px] text-emerald-700 font-extrabold mt-0.5 animate-bounce">
                                  🎁 Redeemed 50 Points for immediate ₹50 discount!
                                </p>
                              )}
                              {tierDiscountPercent > 0 && (
                                <p className="text-[10.5px] text-indigo-700 font-extrabold mt-0.5 animate-bounce">
                                  ⚡ Applied Tier Discount: saving {tierDiscountPercent}% of service fee!
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {/* Apply tier discount button */}
                              {((activeLoyaltyRecord.points >= 500 ? 15 : activeLoyaltyRecord.points >= 300 ? 10 : activeLoyaltyRecord.points >= 150 ? 8 : activeLoyaltyRecord.points >= 50 ? 5 : 0)) > 0 && tierDiscountPercent === 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    const pct = (activeLoyaltyRecord.points >= 500 ? 15 : activeLoyaltyRecord.points >= 300 ? 10 : activeLoyaltyRecord.points >= 150 ? 8 : activeLoyaltyRecord.points >= 50 ? 5 : 0);
                                    setTierDiscountPercent(pct);
                                    const discValue = Math.round((serviceCharge * pct) / 100);
                                    setServiceCharge((prev) => Math.max(0, prev - discValue));
                                    alert(`Applied ${pct}% Tier Discount! Saved ₹${discValue} off Service Charge.`);
                                  }}
                                  className="px-2 py-1 bg-indigo-600 hover:bg-indigo-700 text-white rounded text-[9px] font-black uppercase tracking-wider transition cursor-pointer select-none border-0"
                                >
                                  Save {(activeLoyaltyRecord.points >= 500 ? 15 : activeLoyaltyRecord.points >= 300 ? 10 : activeLoyaltyRecord.points >= 150 ? 8 : activeLoyaltyRecord.points >= 50 ? 5 : 0)}%
                                </button>
                              )}

                              {/* Redeem points discount button */}
                              {activeLoyaltyRecord.points >= 50 && pointsToRedeem === 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPointsToRedeem(50);
                                    setServiceCharge((prev) => Math.max(0, prev - 50));
                                    alert("Redeemed 50 points! Service Charge reduced by ₹50.");
                                  }}
                                  className="px-2 py-1 bg-emerald-600 hover:bg-emerald-700 text-white rounded text-[9px] font-black uppercase tracking-wider transition cursor-pointer select-none border-0"
                                >
                                  Redeem 50 Pts (₹50)
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      ) : customerMobile.length === 10 ? (
                        <div className="sm:col-span-2 py-2.5 px-3.5 bg-zinc-50 border border-zinc-200 rounded-xl text-[10.5px] text-zinc-550 block text-left">
                          📢 <strong className="text-zinc-700 font-extrabold">Enrolling New Client:</strong> This customer is not in the loyalty club yet. Completing this transaction will auto-enroll them and award <strong className="text-indigo-650 font-bold">10 loyalty points</strong>!
                        </div>
                      ) : null}

                      <div>
                        <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">
                          Service Charge Fee (₹)
                        </label>
                        <input
                          type="number"
                          required
                          min={0}
                          value={serviceCharge}
                          onChange={(e) => setServiceCharge(Number(e.target.value))}
                          className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">
                          Government / Portal Fee (₹)
                        </label>
                        <input
                          type="number"
                          required
                          min={0}
                          value={govtFee}
                          onChange={(e) => setGovtFee(Number(e.target.value))}
                          className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                        />
                      </div>
                    </div>

                    <div className="p-3 bg-zinc-50 border border-zinc-100 rounded-lg flex items-center justify-between text-xs my-2">
                      <span className="text-zinc-500 font-semibold">Net Profit Calculation:</span>
                      <span className={`font-mono font-bold ${serviceCharge - govtFee >= 0 ? "text-emerald-600" : "text-rose-600"}`}>
                        ₹{(serviceCharge - govtFee).toFixed(2)}
                      </span>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-700 uppercase mb-1.5">
                        Payment Method Selection
                      </label>
                      <div className="grid grid-cols-3 gap-2">
                        {["UPI", "Cash", "Card"].map((mode) => (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => setPaymentMode(mode as any)}
                            className={`py-2 px-3 border rounded-lg text-xs font-bold transition-all text-center cursor-pointer ${
                              paymentMode === mode
                                ? "bg-slate-900 border-slate-900 text-white"
                                : "bg-white text-zinc-600 border-zinc-200 hover:bg-zinc-50"
                            }`}
                          >
                            {mode === "UPI" ? "📱 UPI QR Code" : mode === "Cash" ? "💵 Cash Box" : "💳 Card POS"}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Drag-and-Drop file mock */}
                    <div>
                      <label className="block text-xs font-bold text-zinc-700 uppercase mb-1">
                        Attachment / Document Upload
                      </label>
                      <div
                        onDragOver={handleDragOver}
                        onDragLeave={handleDragLeave}
                        onDrop={handleDrop}
                        className={`border-2 border-dashed rounded-xl p-4 text-center cursor-pointer transition-all ${
                          isDragging ? "border-indigo-500 bg-indigo-50/20" : "border-zinc-300 hover:border-zinc-400 bg-zinc-50/30"
                        }`}
                        onClick={() => {
                          const mockFiles = [
                            "Aadhaar_Demographics_Correction_Copy.pdf",
                            "PAN_Receipt_Copy_Signed.jpg",
                            "Applicant_VoterRegistry_Proof.pdf",
                            "Income_Filing_Signed_Affidavit.xml"
                          ];
                          const randomName = mockFiles[Math.floor(Math.random() * mockFiles.length)];
                          simulateFileUpload(randomName);
                        }}
                      >
                        {uploadProgress >= 0 ? (
                          <div className="space-y-2">
                            <RefreshCw className="w-7.5 h-7.5 text-indigo-500 animate-spin mx-auto" />
                            <div className="text-xs font-bold text-indigo-600">Uploading verification data ({uploadProgress}%)</div>
                            <div className="w-full bg-zinc-200 h-1 rounded-full overflow-hidden">
                              <div className="bg-indigo-600 h-full transition-all duration-300" style={{ width: `${uploadProgress}%` }}></div>
                            </div>
                          </div>
                        ) : uploadedDocName ? (
                          <div className="text-center text-emerald-600">
                            <FileText className="w-8 h-8 mx-auto mb-1" />
                            <p className="text-xs font-bold">{uploadedDocName}</p>
                            <p className="text-[10px] text-zinc-500 mt-0.5">Click to mock scan a different file</p>
                          </div>
                        ) : (
                          <div className="space-y-1 text-zinc-500">
                            <UploadCloud className="w-9 h-9 mx-auto text-zinc-400" />
                            <p className="text-xs font-semibold">Drag & Drop client document, or click to mock upload</p>
                            <p className="text-[10px] text-zinc-400">PDF, JPG, PNG (Simulated limits: max 4MB)</p>
                          </div>
                        )}
                      </div>
                    </div>

                    <button
                      type="submit"
                      disabled={isSubmittingTxn || !attendanceToday}
                      className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs shrink-0 cursor-pointer disabled:opacity-50"
                    >
                      {!attendanceToday 
                        ? "⚠️ Clock-In Attendance Required First" 
                        : isSubmittingTxn 
                          ? "Saving To Secure Database..." 
                          : paymentMode === "UPI" 
                            ? "Register & Generate Payment QR" 
                            : "Register Transaction & Generate Receipt"
                      }
                    </button>
                  </form>
                  </div>

                  {/* Pricing tips / description info */}
                  <div className="lg:col-span-5 space-y-4">
                    <div className="bg-zinc-50 p-4 border border-zinc-100 rounded-xl">
                      <h4 className="font-bold text-zinc-900 text-xs uppercase tracking-wider mb-2 text-indigo-600">
                        Service Guide & Margin Standards
                      </h4>
                      {PREDEFINED_SERVICES.find((e) => e.id === selectedPresetId) ? (
                        <div className="text-xs space-y-1.5">
                          <p className="font-bold text-zinc-800 text-sm">
                            {PREDEFINED_SERVICES.find((e) => e.id === selectedPresetId)?.name}
                          </p>
                          <p className="text-zinc-600 leading-relaxed">
                            {PREDEFINED_SERVICES.find((e) => e.id === selectedPresetId)?.description}
                          </p>
                          <div className="border-t border-zinc-200 mt-2.5 pt-2 text-zinc-500">
                            <div className="flex justify-between py-0.5">
                              <span>Standard Charge:</span>
                              <strong className="text-zinc-800">₹{PREDEFINED_SERVICES.find((e) => e.id === selectedPresetId)?.defaultCharge}</strong>
                            </div>
                            <div className="flex justify-between py-0.5">
                              <span>Government Stamp:</span>
                              <strong className="text-zinc-800">₹{PREDEFINED_SERVICES.find((e) => e.id === selectedPresetId)?.defaultGovFee}</strong>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <p className="text-xs text-zinc-500">Select a service to verify the charging guidelines.</p>
                      )}
                    </div>

                    <div className="bg-amber-50 rounded-xl p-4 border border-amber-200 text-xs text-amber-900 space-y-1.5">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Award className="w-4 h-4 text-amber-700" /> CSC LOYALTY CLUB
                      </div>
                      <p className="leading-relaxed">
                        Every completed portal service awards the customer <strong className="text-amber-800">10 loyalty points</strong>! Repeat visits generate special rate discounts and top-performing rewards.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB: Ledger List */}
            {activeTab === "transactions" && (
              <div>
                <div className="flex items-center justify-between mb-4">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Personal Application Registry</h3>
                    <p className="text-xs text-zinc-500">List of transactions handled by you in this browser session</p>
                  </div>
                  <button
                    onClick={fetchPersonalTxns}
                    className="p-1.5 text-zinc-500 hover:text-zinc-900 bg-zinc-100 hover:bg-zinc-200 rounded-md transition-all cursor-pointer text-[11px] font-bold flex items-center gap-1"
                  >
                    <RefreshCw className="w-3.5 h-3.5" /> Refresh Records
                  </button>
                </div>

                {loadingTxns ? (
                  <div className="py-8 text-center text-zinc-500 text-xs">Querying cloud ledger database...</div>
                ) : personalTransactions.length === 0 ? (
                  <div className="py-8 border-2 border-dashed border-zinc-200 rounded-xl text-center text-zinc-500 text-xs flex flex-col items-center justify-center">
                    <FileText className="w-8 h-8 text-zinc-300 mb-1" />
                    No registered services recorded for your account. Start by logging a client record!
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="bg-zinc-50 text-zinc-600 font-bold border-b border-zinc-200">
                          <th className="p-3">Reference / Date</th>
                          <th className="p-3">Client</th>
                          <th className="p-3">Service Type</th>
                          <th className="p-3">Amount</th>
                          <th className="p-3">Mode</th>
                          <th className="p-3">Payment</th>
                          <th className="p-3 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-200">
                        {personalTransactions.map((tx) => (
                          <tr key={tx.id} className="hover:bg-zinc-50/50">
                            <td className="p-3">
                              <span className="font-mono text-zinc-900 font-bold block">{tx.id}</span>
                              <span className="text-[10px] text-zinc-500">{new Date(tx.createdAt).toLocaleDateString()}</span>
                            </td>
                            <td className="p-3">
                              <strong className="text-zinc-900 block">{tx.customerName}</strong>
                              <span className="text-[10px] text-zinc-500">{tx.customerMobile}</span>
                            </td>
                            <td className="p-3 font-semibold text-zinc-900">{tx.serviceName}</td>
                            <td className="p-3">
                              <span className="font-bold text-zinc-950">₹{tx.serviceCharge}</span>
                              <span className="text-[9px] text-zinc-400 block">Gov: ₹{tx.govtFee}</span>
                            </td>
                            <td className="p-3">
                              <span className="px-2 py-0.5 rounded-md bg-zinc-100 text-zinc-700 font-semibold text-[10px]">
                                {tx.paymentMode}
                              </span>
                            </td>
                            <td className="p-3">
                              <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                tx.paymentStatus === "Paid" 
                                  ? "bg-emerald-50 text-emerald-700 border border-emerald-200"
                                  : "bg-amber-50 text-amber-700 border border-amber-200 animate-pulse"
                              }`}>
                                {tx.paymentStatus}
                              </span>
                            </td>
                            <td className="p-3 text-right">
                              <button
                                onClick={() => setActiveReceiptTxn(tx)}
                                className="px-2.5 py-1 text-indigo-600 hover:text-white hover:bg-indigo-600 border border-indigo-200 hover:border-indigo-600 rounded-md transition-all text-[10px] font-bold cursor-pointer"
                              >
                                Print Slip
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* TAB: Attendance records */}
            {activeTab === "attendance" && (
              <div>
                <div className="border-l-4 border-indigo-600 pl-3 mb-5">
                  <h3 className="font-bold text-zinc-900 text-sm">Attendance logs</h3>
                  <p className="text-xs text-zinc-500">Monthly GPS clock-in logs and calculated working hours</p>
                </div>

                {loadingAttendance ? (
                  <div className="py-6 text-center text-zinc-500 text-xs">Fetching log records...</div>
                ) : attendanceHistory.length === 0 ? (
                  <div className="py-6 text-center text-zinc-500 text-xs border border-dashed rounded-lg">
                    No attendance logins recorded for you yet. Click "Clock In" on the head toolbar.
                  </div>
                ) : (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                      <div className="p-4 rounded-xl border bg-emerald-50/20 border-emerald-100">
                        <span className="text-[10px] text-emerald-800 uppercase font-bold tracking-wider block">Arrival Performance</span>
                        <div className="flex justify-between items-center mt-1">
                          <span className="text-zinc-600 text-xs">On-Time Days:</span>
                          <strong className="text-emerald-700 text-sm">
                            {attendanceHistory.filter((a) => a.status === "On Time").length} / {attendanceHistory.length} Days
                          </strong>
                        </div>
                      </div>
                      <div className="p-4 rounded-xl border bg-amber-50/20 border-amber-100">
                        <span className="text-[10px] text-amber-800 uppercase font-bold tracking-wider block">Working Summary</span>
                        <div className="flex justify-between items-center mt-1">
                          <span className="text-zinc-600 text-xs">Shift Hours Completed:</span>
                          <strong className="text-zinc-950 text-sm">
                            {attendanceHistory.reduce((acc, curr) => acc + (curr.workingHours || 0), 0).toFixed(1)} Hrs
                          </strong>
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs border-collapse">
                        <thead>
                          <tr className="bg-zinc-50 text-zinc-600 font-bold border-b border-zinc-200">
                            <th className="p-2.5">Date</th>
                            <th className="p-2.5">Clock In</th>
                            <th className="p-2.5">Clock Out</th>
                            <th className="p-2.5">Total Hours</th>
                            <th className="p-2.5">Geo Tag info</th>
                            <th className="p-2.5">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-200 text-zinc-800">
                          {attendanceHistory.map((att) => (
                            <tr key={att.id} className="hover:bg-zinc-50/20">
                              <td className="p-2.5 font-semibold text-zinc-950">
                                {new Date(att.date).toLocaleDateString(undefined, { weekday: "short", year: "numeric", month: "short", day: "numeric" })}
                              </td>
                              <td className="p-2.5 font-mono text-[11px]">
                                {new Date(att.loginTime).toLocaleTimeString()}
                              </td>
                              <td className="p-2.5 font-mono text-[11px]">
                                {att.logoutTime ? new Date(att.logoutTime).toLocaleTimeString() : "--:--:--"}
                              </td>
                              <td className="p-2.5 font-bold">
                                {att.workingHours ? `${att.workingHours} Hrs` : "Active now"}
                              </td>
                              <td className="p-2.5 text-zinc-500">
                                <div className="flex items-center gap-1 text-[10px]">
                                  <MapPin className="w-3 h-3 text-zinc-400 shrink-0" />
                                  <span>
                                    {att.loginLocation?.lat?.toFixed(4)}, {att.loginLocation?.lng?.toFixed(4)}
                                  </span>
                                </div>
                              </td>
                              <td className="p-2.5">
                                <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                  att.status === "On Time" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"
                                }`}>
                                  {att.status}
                                </span>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB: Leaves application */}
            {activeTab === "leave" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                <form onSubmit={handleApplyLeave} className="lg:col-span-5 space-y-4">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Request Leave Out</h3>
                    <p className="text-xs text-zinc-500">File leave requests for corporate admin review</p>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                      Start Date
                    </label>
                    <input
                      type="date"
                      required
                      value={leaveStartDate}
                      onChange={(e) => setLeaveStartDate(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                      Duration (Days)
                    </label>
                    <input
                      type="number"
                      required
                      min={1}
                      max={30}
                      value={leaveDays}
                      onChange={(e) => setLeaveDays(Number(e.target.value))}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                      Reason for Leave Application
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="e.g. personal health medical checkup, emergency travel"
                      value={leaveReason}
                      onChange={(e) => setLeaveReason(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingLeave}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    {submittingLeave ? "Submitting Request..." : "File Application"}
                  </button>
                </form>

                <div className="lg:col-span-7 space-y-4">
                  <div className="border-l-4 border-zinc-700 pl-3">
                    <h3 className="font-bold text-zinc-900 text-sm">Application History</h3>
                    <p className="text-xs text-zinc-500">Review status of submitted leaves</p>
                  </div>

                  {leaves.length === 0 ? (
                    <p className="text-xs text-zinc-500 border border-dashed rounded-lg p-6 text-center">
                      No filed leaves found in system records.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {leaves.map((l) => (
                        <div key={l.id} className="p-3 rounded-lg border border-zinc-200 bg-white shadow-xs flex items-center justify-between text-xs">
                          <div>
                            <div className="flex items-center gap-1.5">
                              <span className="font-bold text-zinc-900">Start: {l.startDate}</span>
                              <span className="text-zinc-500">• duration: {l.duration} Days</span>
                            </div>
                            <p className="text-zinc-600 mt-1 italic font-serif">"{l.reason}"</p>
                          </div>
                          <div>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              l.status === "Approved" 
                                ? "bg-emerald-50 text-emerald-700 border border-emerald-100" 
                                : l.status === "Declined"
                                  ? "bg-rose-50 text-rose-700 border border-rose-100"
                                  : "bg-amber-50 text-amber-700 border border-amber-100 animate-pulse"
                            }`}>
                              {l.status}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* TAB: Pending Tasks */}
            {activeTab === "tasks" && (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                
                {/* Left Column: Create Task Form */}
                <form onSubmit={handleCreateTask} className="lg:col-span-5 space-y-4 bg-zinc-50 border border-zinc-200 rounded-2xl p-5 shadow-3xs">
                  <div className="border-l-4 border-indigo-600 pl-3">
                    <h3 className="font-extrabold text-zinc-900 text-sm uppercase tracking-wide">Record New Pending Task</h3>
                    <p className="text-xs text-zinc-500">Track files, customer applications, or offline pending jobs</p>
                  </div>

                  {taskSuccess && (
                    <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-xl text-xs font-bold leading-relaxed animate-fade-in">
                      {taskSuccess}
                    </div>
                  )}

                  {taskError && (
                    <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 rounded-xl text-xs font-bold leading-relaxed">
                      {taskError}
                    </div>
                  )}

                  <div>
                    <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                      Task Title *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Aadhaar Correction (Amit Kumar)"
                      value={taskTitle}
                      onChange={(e) => setTaskTitle(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:ring-1 focus:ring-indigo-500 font-semibold"
                    />
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                      Description & Work Checklist *
                    </label>
                    <textarea
                      required
                      rows={3}
                      placeholder="Detailed work description, missing documents, or action items..."
                      value={taskDesc}
                      onChange={(e) => setTaskDesc(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-3.5">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                        Priority Level
                      </label>
                      <select
                        value={taskPriority}
                        onChange={(e) => setTaskPriority(e.target.value as any)}
                        className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:ring-1 focus:ring-indigo-500 font-bold"
                      >
                        <option value="Low">🟢 Low</option>
                        <option value="Medium">🟡 Medium</option>
                        <option value="High">🔴 High</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                        Target/Due Date
                      </label>
                      <input
                        type="date"
                        value={taskDueDate}
                        onChange={(e) => setTaskDueDate(e.target.value)}
                        className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white focus:ring-1 focus:ring-indigo-500"
                      />
                    </div>
                  </div>

                  <div className="border-t border-zinc-200 pt-3.5 space-y-3.5">
                    <span className="text-[10px] font-black text-indigo-950 uppercase tracking-widest block">📎 Linked Client details (Optional)</span>
                    
                    <div className="grid grid-cols-2 gap-3.5">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                          Client Name
                        </label>
                        <input
                          type="text"
                          placeholder="Amit Kumar"
                          value={taskCustName}
                          onChange={(e) => setTaskCustName(e.target.value)}
                          className="w-full text-xs p-2 rounded-lg border border-zinc-300 bg-white"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                          Client Mobile
                        </label>
                        <input
                          type="tel"
                          maxLength={10}
                          placeholder="10-digit number"
                          value={taskCustMobile}
                          onChange={(e) => setTaskCustMobile(e.target.value.replace(/[^0-9]/g, ""))}
                          className="w-full text-xs p-2 rounded-lg border border-zinc-300 bg-white"
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[10px] font-bold text-zinc-600 uppercase mb-1">
                      Starting Progress Note (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. customer submitted photo, biometric token scheduled"
                      value={taskNotes}
                      onChange={(e) => setTaskNotes(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 bg-white"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={submittingTask}
                    className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-black uppercase tracking-wider transition-all shadow-md active:translate-y-0.5 cursor-pointer"
                  >
                    {submittingTask ? "Saving Tracker..." : "Record Active Task"}
                  </button>
                </form>

                {/* Right Column: Pending tasks tracking sheets */}
                <div className="lg:col-span-7 space-y-5">
                  <div className="flex items-center justify-between border-l-4 border-zinc-800 pl-3">
                    <div>
                      <h3 className="font-extrabold text-zinc-900 text-sm uppercase tracking-wide">Live Pending Tracker</h3>
                      <p className="text-xs text-zinc-500">Add logs, update state, or dismiss recorded entries</p>
                    </div>
                    <span className="text-[10px] bg-indigo-50 border border-indigo-150 text-indigo-700 font-bold uppercase rounded-lg px-2.5 py-1">
                       {tasks.filter(t => t.status !== "Completed").length} Active
                    </span>
                  </div>

                  {tasks.length === 0 ? (
                    <div className="border border-dashed border-zinc-250 bg-zinc-50/50 rounded-2xl p-10 text-center text-zinc-500 space-y-2">
                      <CheckSquare className="w-8 h-8 text-zinc-300 mx-auto" />
                      <h4 className="font-bold text-xs text-zinc-700">Clear Workspace!</h4>
                      <p className="text-[11px]">No pending operations are currently registered under your docket.</p>
                    </div>
                  ) : (
                    <div className="space-y-4 max-h-[600px] overflow-y-auto pr-1">
                      {tasks.map((task) => (
                        <div key={task.id} className="p-4 bg-white border border-zinc-200 rounded-2xl shadow-3xs hover:shadow-2xs transition-all space-y-3">
                          
                          {/* Task Header info */}
                          <div className="flex items-start justify-between gap-2.5">
                            <div className="space-y-1">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider ${
                                task.priority === "High" 
                                  ? "bg-rose-50 text-rose-700 border border-rose-200"
                                  : task.priority === "Medium"
                                    ? "bg-amber-50 text-amber-700 border border-amber-200"
                                    : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              }`}>
                                {task.priority} Priority
                              </span>
                              <h4 className="font-extrabold text-sm text-zinc-900">{task.title}</h4>
                              <p className="text-xs text-zinc-650 leading-relaxed whitespace-pre-wrap">{task.description}</p>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleDeleteTask(task.id)}
                              className="p-1 px-2 text-[10px] text-zinc-500 hover:text-rose-600 rounded-lg bg-zinc-50 hover:bg-rose-50 border border-zinc-200 hover:border-rose-200 transition-colors shrink-0"
                              title="Delete Task"
                            >
                              Dismiss
                            </button>
                          </div>

                          {/* Client details / Due dates info */}
                          {(task.dueDate || task.customerName) && (
                            <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-200 grid grid-cols-2 gap-2.5 text-[11px] text-zinc-600">
                              {task.customerName && (
                                <div>
                                  <span className="font-semibold block text-[9px] text-zinc-400 uppercase">Linked Client</span>
                                  <p className="font-bold text-zinc-850">{task.customerName} {task.customerMobile && `(${task.customerMobile})`}</p>
                                </div>
                              )}
                              {task.dueDate && (
                                <div>
                                  <span className="font-semibold block text-[9px] text-zinc-400 uppercase">Target Due Date</span>
                                  <p className="font-bold text-indigo-950 flex items-center gap-1">
                                    <Calendar className="w-3.5 h-3.5" /> {task.dueDate}
                                  </p>
                                </div>
                              )}
                            </div>
                          )}

                          {/* Task status transitions */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-t border-zinc-150 pt-3">
                            <div className="flex items-center gap-1 overflow-x-auto pb-1 sm:pb-0">
                              <span className="text-[10px] font-bold text-zinc-400 uppercase tracking-wide mr-1 shrink-0 align-middle">Progress:</span>
                              {(["Pending", "In Progress", "Completed"] as const).map((statusOption) => (
                                <button
                                  key={statusOption}
                                  type="button"
                                  onClick={() => handleUpdateTaskStatus(task.id, statusOption)}
                                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold transition-all border shrink-0 cursor-pointer ${
                                    task.status === statusOption
                                      ? statusOption === "Completed"
                                        ? "bg-emerald-600 text-white border-emerald-600"
                                        : statusOption === "In Progress"
                                          ? "bg-indigo-600 text-white border-indigo-600 animate-pulse"
                                          : "bg-slate-700 text-white border-slate-700"
                                      : "bg-slate-50 text-zinc-600 border-zinc-200 hover:bg-zinc-150"
                                  }`}
                                >
                                  {statusOption === "Completed" ? "✔ Completed" : statusOption === "In Progress" ? "⏳ In Progress" : "💤 Pending"}
                                </button>
                              ))}
                            </div>

                            <span className="text-[10px] text-zinc-400">
                              Updated: {new Date(task.updatedAt || task.createdAt).toLocaleDateString()}
                            </span>
                          </div>

                          {/* Historical Progression Notes logs */}
                          <div className="space-y-2 bg-zinc-50 p-3 rounded-xl border border-zinc-200">
                            <span className="text-[9px] font-extrabold text-zinc-700 uppercase tracking-widest block">📜 Work Progression History</span>
                            
                            {task.notes ? (
                              <div className="text-[11px] text-zinc-600 bg-white border border-zinc-200 p-2.5 rounded-lg space-y-1 whitespace-pre-wrap font-mono leading-relaxed max-h-[120px] overflow-y-auto">
                                {task.notes}
                              </div>
                            ) : (
                              <p className="text-[10px] text-zinc-450 italic">No notes added. Log starting milestones below.</p>
                            )}

                            {/* Append new line note log */}
                            <div className="flex items-center gap-2 mt-2">
                              <input
                                type="text"
                                placeholder="Log progress update..."
                                value={noteInputs[task.id] || ""}
                                onChange={(e) => setNoteInputs(prev => ({ ...prev, [task.id]: e.target.value }))}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") {
                                    handleAddTaskNote(task.id);
                                  }
                                }}
                                className="w-full text-[11px] p-2 rounded-lg border border-zinc-300 bg-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleAddTaskNote(task.id)}
                                className="px-3 py-2 bg-zinc-900 text-white text-[10px] font-bold hover:bg-indigo-600 rounded-lg shrink-0 transition-colors cursor-pointer"
                              >
                                Log
                              </button>
                            </div>
                          </div>

                        </div>
                      ))}
                    </div>
                  )}
                </div>

              </div>
            )}

            {/* TAB: Performance Emails */}
            {activeTab === "performance_emails" && (
              <div className="space-y-6 animate-fade-in">
                <div className="border-l-4 border-indigo-600 pl-3">
                  <h3 className="font-extrabold text-zinc-900 text-sm uppercase tracking-wide flex items-center gap-1.5 text-indigo-950">
                    <Mail className="w-4 h-4 text-indigo-600" /> Weekly Summary Bulletins
                  </h3>
                  <p className="text-xs text-zinc-500">Official performance audits dispatched by CSC administration trackers</p>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
                  {/* Left Column: Email Index */}
                  <div className="lg:col-span-5 space-y-3">
                    <span className="text-[10px] font-black tracking-wider text-zinc-400 uppercase block">
                      📥 Bulletins Inbox ({employeeEmails.length})
                    </span>

                    {employeeEmails.length === 0 ? (
                      <div className="flex flex-col items-center justify-center text-center p-8 border border-dashed border-zinc-200 rounded-xl bg-zinc-50/50 space-y-2.5">
                        <Mail className="w-8 h-8 text-zinc-300" />
                        <div>
                          <p className="text-xs font-bold text-zinc-700 font-sans">No performance emails yet</p>
                          <p className="text-[10px] text-zinc-500 max-w-xs mx-auto mt-0.5 font-semibold">
                            Once CSC Management publishes your performance audits (Revenue, Ratings, and Tasks), you will find them detailed here.
                          </p>
                        </div>
                      </div>
                    ) : (
                      <div className="space-y-2.5 max-h-[500px] overflow-y-auto pr-1">
                        {employeeEmails.map((email) => {
                          const isSelected = expandedEmailId === email.id;
                          return (
                            <div
                              key={email.id}
                              onClick={() => setExpandedEmailId(email.id)}
                              className={`p-3.5 border rounded-xl transition-all cursor-pointer text-left select-none ${
                                isSelected 
                                  ? "bg-slate-900 text-white border-slate-950 shadow-md"
                                  : "bg-white hover:bg-zinc-50 hover:border-zinc-300 text-zinc-800 border-zinc-150"
                              }`}
                            >
                              <div className="flex items-start gap-3">
                                <div className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                                  isSelected ? "bg-slate-800 text-indigo-400" : "bg-indigo-50 text-indigo-600"
                                }`}>
                                  <Mail className="w-3.5 h-3.5" />
                                </div>
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center justify-between gap-1">
                                    <span className={`text-[9px] font-black uppercase ${
                                      isSelected ? "text-zinc-400" : "text-zinc-500"
                                    }`}>
                                      Period: {email.startDate} - {email.endDate}
                                    </span>
                                    <span className="text-[8px] font-mono shrink-0">
                                      {new Date(email.createdAt).toLocaleDateString()}
                                    </span>
                                  </div>
                                  <h4 className="text-xs font-black truncate mt-1 leading-snug">
                                    {email.subject}
                                  </h4>
                                  <div className="flex items-center gap-3 mt-2 text-[10px] font-mono font-bold">
                                    <span className={isSelected ? "text-zinc-300" : "text-zinc-550/80"}>💰 ₹{email.totalRevenue}</span>
                                    <span className={isSelected ? "text-zinc-300" : "text-zinc-550/80"}>✓ {email.completedTasksCount} Tasks</span>
                                    <span className={isSelected ? "text-indigo-300" : "text-indigo-600"}>★ {email.averageRating}</span>
                                  </div>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Right Column: Selected Email Full Details Panel */}
                  <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-5 shadow-3xs flex flex-col min-h-[400px]">
                    {expandedEmailId && employeeEmails.find(e => e.id === expandedEmailId) ? (
                      (() => {
                        const email = employeeEmails.find(e => e.id === expandedEmailId)!;
                        return (
                          <div className="space-y-4 animate-fade-in flex-1 flex flex-col justify-between">
                            <div className="space-y-4">
                              <div className="flex items-center justify-between border-b border-zinc-150 pb-3 flex-wrap gap-2 text-left">
                                <div>
                                  <span className="text-[9px] bg-indigo-50 border border-indigo-150 text-indigo-700 px-1.5 py-0.5 rounded font-black uppercase tracking-wider">
                                    Weekly Digest Report
                                  </span>
                                  <h3 className="font-extrabold text-zinc-900 text-sm mt-1.5">
                                    {email.subject}
                                  </h3>
                                  <p className="text-[10px] text-zinc-450 mt-0.5 font-bold">
                                    Sent: {new Intl.DateTimeFormat('en-IN', { dateStyle: 'full', timeStyle: 'short' }).format(new Date(email.createdAt))}
                                  </p>
                                </div>
                              </div>

                              {/* Interactive Metric Indicators */}
                              <div className="grid grid-cols-3 gap-3 text-center">
                                <div className="bg-emerald-50/70 border border-emerald-150 rounded-xl p-3">
                                  <DollarSign className="w-5 h-5 text-emerald-600 mx-auto mb-1" />
                                  <span className="text-[9px] font-black uppercase text-emerald-800">Net Revenue</span>
                                  <p className="text-sm font-black text-emerald-950 font-mono mt-0.5">₹{email.totalRevenue.toFixed(2)}</p>
                                </div>
                                <div className="bg-indigo-50/70 border border-indigo-150 rounded-xl p-3">
                                  <CheckSquare className="w-5 h-5 text-indigo-600 mx-auto mb-1" />
                                  <span className="text-[9px] font-black uppercase text-indigo-800">Completed Jobs</span>
                                  <p className="text-sm font-black text-indigo-950 font-mono mt-0.5">{email.completedTasksCount} Tasks</p>
                                </div>
                                <div className="bg-amber-50/70 border border-amber-150 rounded-xl p-3">
                                  <Award className="w-5 h-5 text-amber-600 mx-auto mb-1 fill-amber-300" />
                                  <span className="text-[9px] font-black uppercase text-amber-800">Quality Rating</span>
                                  <p className="text-sm font-black text-zinc-900 font-mono mt-0.5">{email.averageRating} ★</p>
                                </div>
                              </div>

                              <div className="space-y-1.5 text-left bg-zinc-50 border border-zinc-200 p-4 rounded-xl">
                                <span className="text-[9px] font-black text-zinc-400 tracking-wider block uppercase mb-1.5">
                                  📨 Simulated SMTP Email Source Layout:
                                </span>
                                <div className="text-[11px] font-mono leading-relaxed text-zinc-700 whitespace-pre-wrap max-h-[250px] overflow-y-auto pr-1">
                                  {email.body}
                                </div>
                              </div>
                            </div>

                            <p className="text-[10px] text-zinc-450 border-t pt-2.5 text-center leading-relaxed font-semibold">
                              🔒 This summary index constitutes official performance analytics. Please contact CSC business supervisor if you report any discrepancies.
                            </p>
                          </div>
                        );
                      })()
                    ) : (
                      <div className="flex-1 flex flex-col items-center justify-center text-center p-8 space-y-2.5 bg-zinc-50/40 rounded-xl border border-dashed border-zinc-200">
                        <Mail className="w-10 h-10 text-zinc-300" />
                        <div>
                          <p className="text-xs font-bold text-zinc-750">No selection chosen</p>
                          <p className="text-[10px] text-zinc-500 max-w-xs mt-0.5 leading-relaxed font-semibold">
                            Select a performance bulletin summary email from the inbox list to read full stats analysis and metrics.
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* TAB: Loyalty Program */}
            {activeTab === "loyalty" && (
              <div className="space-y-6 animate-fade-in bg-white border border-zinc-200 rounded-2xl p-6 shadow-3xs text-left">
                <LoyaltyProgramWidget 
                  isAdminMode={false}
                  transactions={personalTransactions}
                  onAddToast={(toast) => {
                    alert(`${toast.title}\n\n${toast.message}`);
                  }}
                />
              </div>
            )}

            {/* TAB: Cash Box closing wizard */}
            {activeTab === "cashclosing" && (
              <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-3xs">
                <CashClosingWizard 
                  employee={employee}
                  isAdminView={false}
                  transactions={personalTransactions}
                />
              </div>
            )}

            {/* TAB: Dedicated Stock Scanner Widget */}
            {activeTab === "scanner" && (
              <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-3xs">
                <StockScannerWidget 
                  inventory={inventory}
                  onAddToast={(toast) => {
                    alert(`✅ ${toast.title}\n${toast.message}`);
                  }}
                />
              </div>
            )}

            {/* TAB: Shift Time & Break Tracker */}
            {activeTab === "shift_timer" && (
              <div className="bg-white border border-zinc-200 rounded-2xl p-6 shadow-3xs">
                <ShiftTimeTracker 
                  employee={employee}
                  isAdminView={false}
                  onAddToast={(toast) => {
                    alert(`⏰ ${toast.title}\n${toast.message}`);
                  }}
                />
              </div>
            )}

          </div>
        </div>
      </div>

      {/* MODAL: UPI QR GATEWAY SIMULATOR */}
      {activeGatewayTxn && (
        <UPIGatewaySimulator
          transaction={activeGatewayTxn}
          onPaymentSuccess={handleUpiPaymentCompleted}
          onClose={() => {
            alert("Payment simulation closed. Transaction retained as Pending (Unpaid).");
            setActiveGatewayTxn(null);
          }}
        />
      )}

      {/* MODAL: PRINT INVOICE SLIP */}
      {activeReceiptTxn && (
        <ThermalReceipt
          transaction={activeReceiptTxn}
          onClose={() => setActiveReceiptTxn(null)}
        />
      )}

      {/* MODAL: BARCODE & QR SCANNER */}
      <QRScannerModal
        isOpen={showQRModal}
        onClose={() => setShowQRModal(false)}
        inventory={inventory}
        fetchEverything={fetchPersonalTxns}
        isEmployeeView={true}
        employeeId={employee.id}
        employeeName={employee.name}
      />

    </div>
  );
}
