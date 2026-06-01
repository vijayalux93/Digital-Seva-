import React, { useState, useEffect, useMemo, useRef } from "react";
import { 
  Clock, Coffee, Activity, AlertTriangle, ShieldCheck, PieChart as PieIcon,
  Timer, RotateCw, CheckCircle2, Moon, Play, Square, Info, Sparkles, LogIn, LogOut, ChevronRight
} from "lucide-react";
import { db } from "../firebase";
import { doc, getDoc, updateDoc, setDoc, arrayUnion, collection, getDocs, query, orderBy, where } from "firebase/firestore";
import { Attendance, Employee } from "../types";
import { ResponsiveContainer, PieChart, Pie, Cell, Tooltip } from "recharts";

interface ShiftTimeTrackerProps {
  employee?: Employee; // required in employee mode
  isAdminView: boolean;
  onAddToast?: (toast: any) => void;
}

export default function ShiftTimeTracker({
  employee,
  isAdminView,
  onAddToast
}: ShiftTimeTrackerProps) {
  // Common states
  const [loading, setLoading] = useState(false);
  const [attendanceToday, setAttendanceToday] = useState<Attendance | null>(null);

  // Operator states
  const [breakTimerActive, setBreakTimerActive] = useState(false);
  const [currentBreakType, setCurrentBreakType] = useState<"Lunch" | "Tea" | "Rest" | "Downtime">("Tea");
  const [breakElapsedSecs, setBreakElapsedSecs] = useState(0);

  // Automated Idle warning prompt active
  const [idlePromptActive, setIdlePromptActive] = useState(false);
  const [idleReason, setIdleReason] = useState("Serving local walk-in customer");
  const [idleStartTimestamp, setIdleStartTimestamp] = useState<string | null>(null);

  // Live total ticks
  const [shiftDurationSecs, setShiftDurationSecs] = useState(0);

  // Inactivity tracking (client-side)
  const lastActiveTimestampRef = useRef<number>(Date.now());
  const [inactivityTimerSecs, setInactivityTimerSecs] = useState(0);
  const [isCurrentlyIdle, setIsCurrentlyIdle] = useState(false);

  // Idle check settings
  const [idleTimeoutThreshold, setIdleTimeoutThreshold] = useState(45); // default 45 seconds of absolute stillness

  // Historical breaks for currently logged-in operator
  const [employeeHistoricBreaks, setEmployeeHistoricBreaks] = useState<Array<{
    date: string;
    type: "Lunch" | "Tea" | "Rest" | "Downtime";
    start: string;
    end?: string;
  }>>([]);
  const [loadingBreaks, setLoadingBreaks] = useState(false);

  const fetchEmployeeBreaksHistory = async () => {
    if (!employee) return;
    setLoadingBreaks(true);
    try {
      const q = query(
        collection(db, "attendance"),
        where("employeeId", "==", employee.id)
      );
      const snap = await getDocs(q);
      const allBreaks: Array<{
        date: string;
        type: "Lunch" | "Tea" | "Rest" | "Downtime";
        start: string;
        end?: string;
      }> = [];

      snap.forEach((docSnap) => {
        const attData = docSnap.data() as Attendance;
        if (attData.breaks && attData.breaks.length > 0) {
          attData.breaks.forEach((b) => {
            allBreaks.push({
              date: attData.date,
              type: b.type,
              start: b.start,
              end: b.end
            });
          });
        }
      });

      allBreaks.sort((a, b) => new Date(b.start).getTime() - new Date(a.start).getTime());
      setEmployeeHistoricBreaks(allBreaks);
    } catch (err) {
      console.error("Error fetching historical breaks for employee:", err);
    } finally {
      setLoadingBreaks(false);
    }
  };

  const totalHistoricalBreakMinutes = useMemo(() => {
    let totalMs = 0;
    employeeHistoricBreaks.forEach((b) => {
      const startMs = new Date(b.start).getTime();
      const endMs = b.end ? new Date(b.end).getTime() : Date.now();
      if (endMs > startMs) {
        totalMs += (endMs - startMs);
      }
    });
    return Math.round(totalMs / 60000);
  }, [employeeHistoricBreaks]);

  const formattedTotalHistoricalBreakTime = useMemo(() => {
    if (totalHistoricalBreakMinutes === 0) return "0 mins";
    const hrs = Math.floor(totalHistoricalBreakMinutes / 60);
    const mins = totalHistoricalBreakMinutes % 60;
    if (hrs > 0) {
      return `${hrs}h ${mins}m (${totalHistoricalBreakMinutes} mins)`;
    }
    return `${totalHistoricalBreakMinutes} mins`;
  }, [totalHistoricalBreakMinutes]);

  // Admin states
  const [adminDateFilter, setAdminDateFilter] = useState<string>(new Date().toISOString().split("T")[0]);
  const [attendanceHistoryList, setAttendanceHistoryList] = useState<Attendance[]>([]);
  const [selectedAuditLog, setSelectedAuditLog] = useState<Attendance | null>(null);

  const fetchTodayAttendance = async () => {
    if (!employee) return;
    try {
      const todayString = new Date().toISOString().split("T")[0];
      const docRef = doc(db, "attendance", `${employee.id}_${todayString}`);
      const snap = await getDoc(docRef);
      if (snap.exists()) {
        const data = snap.data() as Attendance;
        setAttendanceToday(data);

        // Check if there is currently an active break (broken break, i.e., end is missing)
        if (data.breaks && data.breaks.length > 0) {
          const lastBreak = data.breaks[data.breaks.length - 1];
          if (!lastBreak.end) {
            setBreakTimerActive(true);
            setCurrentBreakType(lastBreak.type);
            const diff = Math.floor((Date.now() - new Date(lastBreak.start).getTime()) / 1000);
            setBreakElapsedSecs(diff > 0 ? diff : 0);
          } else {
            setBreakTimerActive(false);
          }
        }
      } else {
        setAttendanceToday(null);
      }
    } catch (err) {
      console.warn("Failed retrieving attendance records inside shift tracker:", err);
    }
  };

  const fetchAllAttendanceLogs = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, "attendance"), orderBy("date", "desc"));
      const snap = await getDocs(q);
      const list: Attendance[] = [];
      snap.forEach((d) => {
        list.push({ id: d.id, ...d.data() } as Attendance);
      });
      setAttendanceHistoryList(list);
    } catch (err) {
      console.error("Error retrieving historical attendance:", err);
    } finally {
      setLoading(false);
    }
  };

  // On mount
  useEffect(() => {
    if (isAdminView) {
      fetchAllAttendanceLogs();
    } else {
      fetchTodayAttendance();
      fetchEmployeeBreaksHistory();
    }
  }, [isAdminView, employee]);

  // Operator Interval Tick: Live Shift clock, Active Break Clock & Automated activity listener
  useEffect(() => {
    if (isAdminView || !attendanceToday) return;

    const tickInterval = setInterval(() => {
      // 1. Live Shift Duration
      const loginEpoch = new Date(attendanceToday.loginTime).getTime();
      const logoutEpoch = attendanceToday.logoutTime ? new Date(attendanceToday.logoutTime).getTime() : Date.now();
      const diffShiftStr = Math.floor((logoutEpoch - loginEpoch) / 1000);
      setShiftDurationSecs(diffShiftStr > 0 ? diffShiftStr : 1);

      // 2. Active Break stopwatch
      if (breakTimerActive && attendanceToday.breaks && attendanceToday.breaks.length > 0) {
        const lastBreak = attendanceToday.breaks[attendanceToday.breaks.length - 1];
        if (!lastBreak.end) {
          const startEpoch = new Date(lastBreak.start).getTime();
          setBreakElapsedSecs(Math.floor((Date.now() - startEpoch) / 1000));
        }
      }

      // 3. Automated Inactivity Watcher (if not currently on active break and logged-in)
      if (!attendanceToday.logoutTime) {
        if (!breakTimerActive && !idlePromptActive) {
          const inactiveSecs = Math.floor((Date.now() - lastActiveTimestampRef.current) / 1000);
          setInactivityTimerSecs(inactiveSecs);

          // If reached threshold and not marked idle yet
          if (inactiveSecs >= idleTimeoutThreshold && !isCurrentlyIdle) {
            setIsCurrentlyIdle(true);
            setIdleStartTimestamp(new Date().toISOString());
            setIdlePromptActive(true);
          }
        }
      }
    }, 1000);

    return () => clearInterval(tickInterval);
  }, [attendanceToday, breakTimerActive, idlePromptActive, isCurrentlyIdle, idleTimeoutThreshold, isAdminView]);

  // Register physical mouse / key activities
  useEffect(() => {
    if (isAdminView || !attendanceToday || breakTimerActive || idlePromptActive) return;

    const resetInactivity = () => {
      lastActiveTimestampRef.current = Date.now();
      setInactivityTimerSecs(0);
      setIsCurrentlyIdle(false);
    };

    window.addEventListener("mousemove", resetInactivity);
    window.addEventListener("keypress", resetInactivity);
    window.addEventListener("click", resetInactivity);
    window.addEventListener("touchstart", resetInactivity);

    return () => {
      window.removeEventListener("mousemove", resetInactivity);
      window.removeEventListener("keypress", resetInactivity);
      window.removeEventListener("click", resetInactivity);
      window.removeEventListener("touchstart", resetInactivity);
    };
  }, [attendanceToday, breakTimerActive, idlePromptActive, isAdminView]);

  // Start Break trigger
  const handleStartBreak = async () => {
    if (!attendanceToday) return;
    try {
      const nowStr = new Date().toISOString();
      const newBreak = {
        start: nowStr,
        type: currentBreakType
      };

      const attendanceRef = doc(db, "attendance", attendanceToday.id);
      await updateDoc(attendanceRef, {
        breaks: arrayUnion(newBreak)
      });

      setBreakTimerActive(true);
      setBreakElapsedSecs(0);
      await fetchTodayAttendance();
      await fetchEmployeeBreaksHistory();

      if (onAddToast) {
        onAddToast({
          id: `break_start_${Date.now()}`,
          title: "☕ Break Mode Engaged",
          message: `Downtime registered: Starting ${currentBreakType} break. Work metrics paused temporarily.`,
          createdAt: nowStr
        });
      }
    } catch (err) {
      console.error("Failed to transition into break:", err);
      alert("Error starting break. Check internet link.");
    }
  };

  // End Break trigger
  const handleEndBreak = async () => {
    if (!attendanceToday || !attendanceToday.breaks) return;
    try {
      const currentBreaks = [...attendanceToday.breaks];
      if (currentBreaks.length === 0) return;

      const activeIdx = currentBreaks.findIndex(b => !b.end);
      if (activeIdx === -1) return;

      const nowStr = new Date().toISOString();
      currentBreaks[activeIdx].end = nowStr;

      // Calculate total cumulative break hours
      let bHours = 0;
      currentBreaks.forEach(b => {
        if (b.start && b.end) {
          const duration = (new Date(b.end).getTime() - new Date(b.start).getTime()) / (1000 * 3600);
          bHours += duration;
        }
      });

      const attendanceRef = doc(db, "attendance", attendanceToday.id);
      await updateDoc(attendanceRef, {
        breaks: currentBreaks,
        breakHours: Number(bHours.toFixed(3))
      });

      setBreakTimerActive(false);
      setBreakElapsedSecs(0);
      await fetchTodayAttendance();
      await fetchEmployeeBreaksHistory();

      if (onAddToast) {
        onAddToast({
          id: `break_end_${Date.now()}`,
          title: "🏁 Shift Break Closed",
          message: `Resumed active service. Break of ${(bHours * 60).toFixed(0)} aggregate mins logged.`,
          createdAt: nowStr
        });
      }
    } catch (err) {
      console.error("Failed finishing break session:", err);
      alert("Database unreachable.");
    }
  };

  // Handle Idle/Inactivity feedback resolution
  const handleSubmitIdleReason = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!attendanceToday || !idleStartTimestamp) return;

    try {
      const endStr = new Date().toISOString();
      const newIdlePeriod = {
        start: idleStartTimestamp,
        end: endStr,
        reason: idleReason.trim() || "No detailed reason saved"
      };

      const prevPeriods = attendanceToday.idlePeriods ? [...attendanceToday.idlePeriods] : [];
      const updatedPeriods = [...prevPeriods, newIdlePeriod];

      // Sum total cumulative idle hours
      let idleH = 0;
      updatedPeriods.forEach(p => {
        if (p.start && p.end) {
          const dur = (new Date(p.end).getTime() - new Date(p.start).getTime()) / (1000 * 3600);
          idleH += dur;
        }
      });

      const attendanceRef = doc(db, "attendance", attendanceToday.id);
      await updateDoc(attendanceRef, {
        idlePeriods: updatedPeriods,
        idleHours: Number(idleH.toFixed(3))
      });

      setIdlePromptActive(false);
      setIsCurrentlyIdle(false);
      setIdleStartTimestamp(null);
      lastActiveTimestampRef.current = Date.now(); // reset activity anchor
      setInactivityTimerSecs(0);
      await fetchTodayAttendance();

      if (onAddToast) {
        onAddToast({
          id: `idle_log_${Date.now()}`,
          title: "💤 Downtime Logged",
          message: `Logged ${Math.floor((new Date(endStr).getTime() - new Date(idleStartTimestamp).getTime()) / 1000)} secs of inactive time. Reason: ${idleReason}`,
          createdAt: endStr
        });
      }
    } catch (err) {
      console.error("Failed to commit idle status:", err);
    }
  };

  // Quick manual idle entry (e.g. offline client session, lunch offline)
  const handleQuickManualIdleLog = async (offlineMins: number, reasonText: string) => {
    if (!attendanceToday) return;
    try {
      const nowMs = Date.now();
      const startIso = new Date(nowMs - offlineMins * 60000).toISOString();
      const endIso = new Date(nowMs).toISOString();

      const newIdleItem = {
        start: startIso,
        end: endIso,
        reason: reasonText
      };

      const prevPeriods = attendanceToday.idlePeriods ? [...attendanceToday.idlePeriods] : [];
      const updatedPeriods = [...prevPeriods, newIdleItem];

      let idleH = 0;
      updatedPeriods.forEach(p => {
        if (p.start && p.end) {
          const dur = (new Date(p.end).getTime() - new Date(p.start).getTime()) / (1000 * 3600);
          idleH += dur;
        }
      });

      const attendanceRef = doc(db, "attendance", attendanceToday.id);
      await updateDoc(attendanceRef, {
        idlePeriods: updatedPeriods,
        idleHours: Number(idleH.toFixed(3))
      });

      await fetchTodayAttendance();
      alert(`Successfully logged manual offline shift block: ${offlineMins} mins, Reason: '${reasonText}'`);
    } catch (err) {
      console.error(err);
    }
  };

  // Format seconds to text: eg 1h 22m 30s
  const formatSecondsToText = (totalSecs: number) => {
    const hrs = Math.floor(totalSecs / 3600);
    const mins = Math.floor((totalSecs % 3600) / 60);
    const secs = totalSecs % 60;
    return `${hrs > 0 ? `${hrs}h ` : ""}${mins}m ${secs}s`;
  };

  // Helper calculating live allocation statistics
  const currentAllocationMetrics = useMemo(() => {
    if (!attendanceToday) return [];

    let totalBreakSecs = 0;
    if (attendanceToday.breaks) {
      attendanceToday.breaks.forEach((b) => {
        if (b.start && b.end) {
          totalBreakSecs += Math.floor((new Date(b.end).getTime() - new Date(b.start).getTime()) / 1000);
        }
      });
    }
    // append active running break
    if (breakTimerActive) {
      totalBreakSecs += breakElapsedSecs;
    }

    let totalIdleSecs = 0;
    if (attendanceToday.idlePeriods) {
      attendanceToday.idlePeriods.forEach((p) => {
        if (p.start && p.end) {
          totalIdleSecs += Math.floor((new Date(p.end).getTime() - new Date(p.start).getTime()) / 1000);
        }
      });
    }

    // Productive seconds is total shift duration minus breakdown
    const rawProductiveSecs = Math.max(0, shiftDurationSecs - totalBreakSecs - totalIdleSecs);

    const productivePercent = Math.max(0, (rawProductiveSecs / Math.max(1, shiftDurationSecs)) * 100);
    const breakPercent = Math.max(0, (totalBreakSecs / Math.max(1, shiftDurationSecs)) * 100);
    const idlePercent = Math.max(0, (totalIdleSecs / Math.max(1, shiftDurationSecs)) * 100);

    return [
      { name: "Productive Hours", value: Number(productivePercent.toFixed(1)), seconds: rawProductiveSecs, color: "#10b981" },
      { name: "Break / Downtime", value: Number(breakPercent.toFixed(1)), seconds: totalBreakSecs, color: "#eab308" },
      { name: "Idle Inactivity", value: Number(idlePercent.toFixed(1)), seconds: totalIdleSecs, color: "#ef4444" }
    ];
  }, [attendanceToday, shiftDurationSecs, breakTimerActive, breakElapsedSecs]);

  // Filtered attendance for Admin
  const filteredAttendanceLogs = useMemo(() => {
    return attendanceHistoryList.filter((log) => {
      if (adminDateFilter && log.date !== adminDateFilter) return false;
      return true;
    });
  }, [attendanceHistoryList, adminDateFilter]);

  if (isAdminView) {
    return (
      <div className="space-y-6">
        {/* Admin Header Tab */}
        <div className="border-b pb-4 flex flex-wrap items-center justify-between gap-3 text-left">
          <div>
            <h3 className="font-extrabold text-lg text-zinc-900 tracking-tight flex items-center gap-1.5">
              <Timer className="w-5 h-5 text-indigo-600" /> Shift Timeline & Downtime Auditor
            </h3>
            <p className="text-xs text-zinc-500 mt-0.5">
              Monitor operator logons, logouts, detailed rest breaks, client-side idle logs, and productivity distributions.
            </p>
          </div>
          <button 
            type="button"
            onClick={fetchAllAttendanceLogs}
            className="p-1 px-3 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 text-xs font-bold rounded-lg transition-colors border border-zinc-210 flex items-center gap-1.5 cursor-pointer border-0"
          >
            <RotateCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            Sync Shift Ledger
          </button>
        </div>

        {/* Filters and totals */}
        <div className="bg-zinc-50 pb-4.5 pt-4 px-4.5 rounded-xl border flex flex-wrap items-center justify-between gap-3 text-left">
          <div className="flex items-center gap-2">
            <span className="text-[10.5px] font-bold text-zinc-650 uppercase tracking-wide">Target Shift Date:</span>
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
                className="text-[10px] bg-zinc-200 hover:bg-zinc-300 text-zinc-700 px-2 py-1 rounded font-bold border-0 cursor-pointer"
              >
                Show All Dates
              </button>
            )}
          </div>
          <div className="text-[10.5px] text-zinc-500 font-semibold">
            Found <strong className="text-zinc-800">{filteredAttendanceLogs.length}</strong> shift entries
          </div>
        </div>

        {/* Admin Breakdown Split Grid */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Main Attendance List */}
          <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-3xs text-left">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-600 font-bold uppercase tracking-wider text-[10px]">
                    <th className="p-3">Staff Operator</th>
                    <th className="p-3">Login Details</th>
                    <th className="p-3">Shift Hrs (Work/Idle)</th>
                    <th className="p-3">Break Mins</th>
                    <th className="p-3 text-center">Inactivity</th>
                    <th className="p-3 text-center">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-100">
                  {loading ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-500 font-bold animate-pulse">
                        ⌛ Analyzing shift intervals and break logs...
                      </td>
                    </tr>
                  ) : filteredAttendanceLogs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-8 text-center text-zinc-500 italic font-semibold">
                        No operator shift entries saved for the selected date filters.
                      </td>
                    </tr>
                  ) : (
                    filteredAttendanceLogs.map((log) => {
                      const loginTimeText = new Date(log.loginTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
                      const logoutTimeText = log.logoutTime 
                        ? new Date(log.logoutTime).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
                        : "Active";

                      // Calculate breakdown totals
                      const idleHoursFormatted = log.idleHours || 0;
                      const breakHoursFormatted = log.breakHours || 0;
                      const totalShiftHours = log.workingHours || 0;

                      return (
                        <tr 
                          key={log.id}
                          onClick={() => setSelectedAuditLog(log)}
                          className={`hover:bg-zinc-50 cursor-pointer transition-colors ${selectedAuditLog?.id === log.id ? "bg-indigo-50/40 font-bold" : ""}`}
                        >
                          <td className="p-3">
                            <div className="font-extrabold text-zinc-900">{log.employeeName}</div>
                            <div className="text-[10px] text-zinc-450 font-semibold">{log.date}</div>
                          </td>
                          <td className="p-3 text-zinc-650 font-mono text-[10.5px]">
                            <div className="flex items-center gap-1">
                              <span className="text-emerald-700 bg-emerald-50 px-1 rounded text-[9.5px]">In: {loginTimeText}</span>
                              {log.logoutTime ? (
                                <span className="text-zinc-600 bg-zinc-100 px-1 rounded text-[9.5px]">Out: {logoutTimeText}</span>
                              ) : (
                                <span className="text-indigo-700 bg-indigo-50 font-bold animate-pulse px-1 rounded text-[9.5px]">LIVE</span>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-zinc-700 font-semibold font-mono">
                            {totalShiftHours ? `${totalShiftHours.toFixed(1)} hrs` : "Counting..."}
                            <div className="text-[9px] text-zinc-450 font-normal">
                              Idle: {idleHoursFormatted.toFixed(1)}h | Brk: {breakHoursFormatted.toFixed(1)}h
                            </div>
                          </td>
                          <td className="p-3">
                            <span className="px-1.5 py-0.5 bg-yellow-50 border border-yellow-200.5 text-yellow-800 rounded text-[10px] font-bold">
                              {(breakHoursFormatted * 60).toFixed(0)} min
                            </span>
                          </td>
                          <td className="p-3 text-center">
                            {log.idlePeriods && log.idlePeriods.length > 0 ? (
                              <span className="px-1.5 py-0.5 bg-rose-50 border border-rose-200.5 text-rose-800 rounded text-[10px] font-bold">
                                {log.idlePeriods.length} logs
                              </span>
                            ) : (
                              <span className="text-[10px] font-semibold text-zinc-400">Pristine</span>
                            )}
                          </td>
                          <td className="p-3 text-center">
                            <button 
                              type="button" 
                              className="text-[10.5px] text-indigo-600 hover:underline font-extrabold flex items-center gap-0.5 mx-auto border-0 cursor-pointer"
                            >
                              Timeline <ChevronRight className="w-3 h-3" />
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

          {/* Timeline Audit Viewer on Left select */}
          <div className="lg:col-span-5 bg-zinc-50 rounded-xl border border-zinc-200 p-5 space-y-4 text-left">
            {selectedAuditLog ? (
              <div className="space-y-4">
                
                {/* Visual statistics overview */}
                <div className="flex items-center justify-between border-b pb-3">
                  <div>
                    <h4 className="font-extrabold text-zinc-900 text-sm">{selectedAuditLog.employeeName} Status</h4>
                    <p className="text-[10px] text-zinc-500 font-semibold font-mono">Shift Ledger: {selectedAuditLog.date}</p>
                  </div>
                  <span className={`text-[9.5px] px-2 py-0.5 border font-black uppercase rounded ${
                    selectedAuditLog.logoutTime ? "bg-zinc-100 text-zinc-700" : "bg-emerald-50 text-emerald-800 border-emerald-150 animate-pulse"
                  }`}>
                    {selectedAuditLog.logoutTime ? "Closed Shift" : "Active / Working"}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-3 text-xs">
                  <div className="bg-white border rounded-lg p-2.5">
                    <span className="text-[9px] text-zinc-450 uppercase font-bold tracking-wide block">Logged In At</span>
                    <strong className="text-zinc-800 font-mono font-bold mt-0.5 block">
                      {new Date(selectedAuditLog.loginTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </strong>
                  </div>
                  <div className="bg-white border rounded-lg p-2.5">
                    <span className="text-[9px] text-zinc-450 uppercase font-bold tracking-wide block">Logged Out At</span>
                    <strong className="text-zinc-850 font-mono font-bold mt-0.5 block">
                      {selectedAuditLog.logoutTime 
                        ? new Date(selectedAuditLog.logoutTime).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })
                        : "Active Shift"}
                    </strong>
                  </div>
                </div>

                {/* Breaks journal timeline tree */}
                <div className="bg-white border p-3.5 rounded-xl space-y-3">
                  <span className="text-[9.5px] font-black uppercase text-zinc-500 border-b block pb-1 tracking-wider flex items-center gap-1">
                    <Coffee className="w-3.5 h-3.5 text-yellow-600" /> Tea & Lunch Break Details ({selectedAuditLog.breaks?.length || 0} times)
                  </span>
                  
                  {selectedAuditLog.breaks && selectedAuditLog.breaks.length > 0 ? (
                    <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                      {selectedAuditLog.breaks.map((b, idx) => {
                        const startObj = new Date(b.start);
                        const endObj = b.end ? new Date(b.end) : null;
                        const diffMins = endObj 
                          ? ((endObj.getTime() - startObj.getTime()) / 60000).toFixed(0)
                          : "Ongoing";

                        return (
                          <div key={idx} className="flex justify-between items-center text-xs p-2 bg-zinc-50 rounded-lg">
                            <div>
                              <strong className="font-extrabold text-zinc-800">{b.type} Shift Break</strong>
                              <p className="text-[10px] text-zinc-500 font-mono">
                                {startObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 
                                {endObj ? ` ➔ ${endObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : " (Present)"}
                              </p>
                            </div>
                            <span className={`text-[10px] px-1.5 py-0.5 rounded font-black ${
                              endObj ? "bg-yellow-100 text-yellow-800" : "bg-indigo-600 text-white animate-pulse"
                            }`}>
                              {diffMins} mins
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-400 italic">No shift rest breaks recorded today.</p>
                  )}
                </div>

                {/* Idle Intervals list */}
                <div className="bg-white border p-3.5 rounded-xl space-y-3">
                  <span className="text-[9.5px] font-black uppercase text-zinc-550 border-b block pb-1 tracking-wider flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 text-rose-500" /> Automated Inactivity / Idle Journals
                  </span>

                  {selectedAuditLog.idlePeriods && selectedAuditLog.idlePeriods.length > 0 ? (
                    <div className="space-y-2 max-h-36 overflow-y-auto pr-1">
                      {selectedAuditLog.idlePeriods.map((p, idx) => {
                        const sTime = new Date(p.start);
                        const eTime = p.end ? new Date(p.end) : null;
                        const durationSecs = eTime ? Math.floor((eTime.getTime() - sTime.getTime()) / 1000) : 0;

                        return (
                          <div key={idx} className="p-2 border bg-rose-50/40 border-rose-100 rounded-lg space-y-1">
                            <div className="flex justify-between text-[11px]">
                              <strong className="font-bold text-rose-900">Inactivity block logged</strong>
                              <span className="font-mono text-[10px] font-bold text-rose-700 bg-rose-100/30 px-1.5 rounded">
                                {durationSecs}s duration
                              </span>
                            </div>
                            <p className="text-[10.5px] text-zinc-600 leading-relaxed font-semibold">
                              &ldquo;{p.reason}&rdquo;
                            </p>
                            <span className="text-[9.5px] text-zinc-400 block font-mono">
                              Triggered at {sTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="text-[11px] text-zinc-400 italic">No automated idle incidents reported.</p>
                  )}
                </div>

                <p className="text-[9.5px] text-zinc-400 italic text-center">
                  🔐 Security and double-entry GPS audit trail active in system
                </p>

              </div>
            ) : (
              <div className="py-16 text-center text-zinc-450 space-y-2.5">
                <Clock className="w-10 h-10 text-zinc-300 mx-auto animate-pulse" />
                <div>
                  <h5 className="font-extrabold text-xs text-zinc-750">Select Session Logs</h5>
                  <p className="text-[10px] text-zinc-400 max-w-xs mx-auto leading-relaxed mt-0.5">
                    Choose any daily staff login journal row from the left list to review detailed inactivity periods, offline notes, GPS coordinates link, and break allocations.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  // Operator Active Clock Screen View
  return (
    <div className="space-y-6">
      
      {/* Downtime explanation dialogue (Full screen Modal style over card) */}
      {idlePromptActive && (
        <div className="fixed inset-0 bg-zinc-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white border rounded-2xl p-6 max-w-md w-full shadow-2xl text-left space-y-4 animate-fade-in animate-scale-up">
            <div className="flex items-center gap-2 text-rose-600 border-b pb-2">
              <AlertTriangle className="w-5 h-5 animate-bounce" />
              <h4 className="font-black text-sm tracking-tight">Operator Inactivity Status Flagged</h4>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs text-zinc-500 font-semibold leading-relaxed">
                You have been registered as absolutely inactive for over <strong className="text-zinc-800 font-extrabold">{idleTimeoutThreshold}s</strong> without mouse or keyboard inputs. 
              </p>
              <p className="text-xs text-zinc-750 font-bold">
                Please indicate your active operational reasons to record inside system logs:
              </p>
            </div>

            <form onSubmit={handleSubmitIdleReason} className="space-y-4">
              <div className="space-y-1.5">
                {[
                  "Serving a walk-in retail customer face-to-face",
                  "Off-screen manual file folding / scanning",
                  "Experiencing temporary computer/internet lag",
                  "Restocking stationeries / counting cash registers",
                  "Answering business phone calls offline",
                  "Counter was empty / no active clients waiting"
                ].map((reason, idx) => (
                  <label key={idx} className="flex gap-2 items-start text-xs text-zinc-700 font-semibold cursor-pointer select-none">
                    <input 
                      type="radio" 
                      name="idleSelector"
                      checked={idleReason === reason}
                      onChange={() => setIdleReason(reason)}
                      className="mt-0.5 border-zinc-300 text-indigo-600 focus:ring-0 cursor-pointer"
                    />
                    <span>{reason}</span>
                  </label>
                ))}
              </div>

              <div className="flex items-center gap-2 pt-1">
                <input 
                  type="text"
                  placeholder="Custom Reason (if not listed above)..."
                  value={idleReason}
                  onChange={(e) => setIdleReason(e.target.value)}
                  className="flex-1 text-xs p-2.5 border rounded-xl bg-zinc-50 focus:bg-white transition-all font-semibold"
                />
              </div>

              <div className="flex justify-end gap-2 border-t pt-3">
                <button
                  type="button"
                  onClick={() => {
                    setIdlePromptActive(false);
                    setIsCurrentlyIdle(false);
                    setInactivityTimerSecs(0);
                    lastActiveTimestampRef.current = Date.now();
                  }}
                  className="px-4 py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-720 text-xs font-bold rounded-xl border-0 cursor-pointer"
                >
                  Ignore / Resume Right Now
                </button>
                <button
                  type="submit"
                  disabled={!idleReason.trim()}
                  className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold rounded-xl shadow-xs border-0 cursor-pointer"
                >
                  Submit Active Reason
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Main layout */}
      <div className="border-b pb-4 text-left">
        <h3 className="font-extrabold text-lg text-zinc-900 tracking-tight flex items-center gap-2">
          <Activity className="w-5 h-5 text-indigo-600" /> Active Shift Time & Break Controller
        </h3>
        <p className="text-xs text-zinc-500 mt-0.5">
          Take personal breaks, log manual offline blocks, check inactivity times, and audit your daily shift proportions in real-time.
        </p>
      </div>

      {!attendanceToday ? (
        /* Scenario: Not Checked In yet */
        <div className="bg-zinc-50 border border-zinc-200 rounded-3xl p-8 max-w-xl mx-auto text-center space-y-4">
          <div className="w-12 h-12 bg-zinc-200 rounded-full flex items-center justify-center mx-auto text-zinc-500">
            <LogIn className="w-6 h-6 animate-pulse" />
          </div>
          <div>
            <h4 className="font-black text-sm text-zinc-800">Clock-In Attendance Required First</h4>
            <p className="text-xs text-zinc-500 leading-relaxed max-w-sm mx-auto mt-1">
              You must Clock In on the Attendance banner at the header of your employee workspace before tracking breaks, idle hours, and timeline allocations.
            </p>
          </div>
        </div>
      ) : (
        /* Scenario: Clocked-In and tracking! */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          
          <div className="lg:col-span-7 space-y-4">
            
            {/* Live Stats Scoreboard */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
              
              <div className="bg-white border rounded-2xl p-4.5 shadow-4xs space-y-1">
                <span className="text-[10px] text-zinc-450 uppercase font-bold tracking-wide">Aggregate Shift Tracker</span>
                <p className="text-2xl font-black text-zinc-900 font-mono tracking-tight">
                  {formatSecondsToText(shiftDurationSecs)}
                </p>
                <div className="flex justify-between text-[10px] text-zinc-500 pt-1 border-t border-dashed mt-1">
                  <span>Shift Date: {attendanceToday.date}</span>
                  <span className="text-emerald-700 font-bold flex items-center gap-0.5 animate-pulse">
                    <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span> Live Running
                  </span>
                </div>
              </div>

              <div className="bg-white border rounded-2xl p-4.5 shadow-4xs space-y-1">
                <span className="text-[10px] text-zinc-450 uppercase font-bold tracking-wide">Dynamic Client-Side Inactivity</span>
                <p className="text-2xl font-black text-zinc-900 font-mono tracking-tight flex items-center gap-1.5">
                  {inactivityTimerSecs}s <span className="text-xs text-zinc-400 font-sans font-normal"> / {idleTimeoutThreshold}s before idle flag</span>
                </p>
                <div className="text-[10px] text-zinc-500 pt-1 border-t border-dashed mt-1 flex justify-between">
                  <span>Status: {breakTimerActive ? "Paused (On Break)" : "Active Monitor"}</span>
                  <span className="font-semibold text-zinc-700">Trigger standard: {idleTimeoutThreshold}s idle detection</span>
                </div>
              </div>

            </div>

            {/* Break Timing Action Controller */}
            <div className="bg-white border rounded-2xl p-5 shadow-4xs text-left space-y-4">
              <h4 className="text-xs font-black uppercase text-zinc-800 tracking-wider flex items-center gap-1.5 border-b pb-2">
                <Coffee className="w-4 h-4 text-amber-600" /> Shift Rest/Break Controls
              </h4>

              {breakTimerActive ? (
                /* Currently on Break layout */
                <div className="bg-yellow-50/60 border border-yellow-200 rounded-xl p-5 text-center space-y-3.5 animate-pulse">
                  <div className="inline-flex py-1 px-3 bg-yellow-105 border rounded-full text-[10px] font-black uppercase tracking-wide text-yellow-800 gap-1 items-center">
                    <span className="w-2 h-2 rounded-full bg-yellow-500 animate-ping"></span>
                    Currently on active {currentBreakType} Break
                  </div>
                  
                  <div>
                    <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider block">ElapsedTime On Break</span>
                    <p className="text-4xl font-extrabold text-yellow-900 font-mono mt-1">{formatSecondsToText(breakElapsedSecs)}</p>
                  </div>

                  <p className="text-[11px] text-zinc-500 max-w-xs mx-auto">
                    Active workspace is paused. Remember to resume back on service counters to accurately sync operational times.
                  </p>

                  <button
                    type="button"
                    onClick={handleEndBreak}
                    className="w-full sm:w-auto px-6 py-2.5 bg-zinc-900 hover:bg-zinc-800 text-white rounded-xl text-xs font-extrabold flex items-center justify-center gap-1 mx-auto cursor-pointer border-0 shadow-sm"
                  >
                    <Square className="w-3.5 h-3.5 fill-current" /> End Break & Resume Shift
                  </button>
                </div>
              ) : (
                /* Out of break layout */
                <div className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-500 mb-1">Select Break category</label>
                      <select
                        value={currentBreakType}
                        onChange={(e) => setCurrentBreakType(e.target.value as any)}
                        className="w-full text-xs p-2 border rounded-xl bg-zinc-50 font-bold focus:ring-1 focus:ring-indigo-500 cursor-pointer"
                      >
                        <option value="Tea">☕ Quick Tea Break (15 mins)</option>
                        <option value="Lunch">🍱 Lunch Break (45 mins)</option>
                        <option value="Rest">🧘 Restroom / Health downtime</option>
                        <option value="Downtime">⚙️ System Issue / Offline log</option>
                      </select>
                    </div>
                    
                    <div className="flex items-end">
                      <button
                        type="button"
                        onClick={handleStartBreak}
                        className="w-full py-2 bg-yellow-500 hover:bg-yellow-600 text-slate-950 rounded-xl text-xs font-black flex items-center justify-center gap-1.5 transition-all shadow-4xs cursor-pointer border-0"
                      >
                        <Play className="w-4 h-4 fill-current" /> Take Break Now
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Quick manual idle logger (Useful for walk-ins/offline things) */}
            <div className="bg-white border rounded-2xl p-5 shadow-4xs text-left space-y-4">
              <h4 className="text-xs font-black uppercase text-zinc-800 tracking-wider block border-b pb-2">
                ✍️ Log Manual Offline / Downtime blocks
              </h4>
              <p className="text-[11px] text-zinc-550 leading-relaxed">
                Forgot to resume or was away on external document filings? Manually catalog downtime blocks in your shift history directly.
              </p>
              
              <div className="grid grid-cols-2 gap-2">
                {[
                  { label: "15m Offline filing", mins: 15, tag: "Filing offline forms" },
                  { label: "30m Client Help", mins: 30, tag: "Offline Client Counseling" },
                  { label: "45m System Setup", mins: 45, tag: "Repairing Counter PC" },
                  { label: "60m Clean Registries", mins: 60, tag: "Counting cash boxes" }
                ].map((preset, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => handleQuickManualIdleLog(preset.mins, preset.tag)}
                    className="p-2 bg-zinc-50 border hover:border-indigo-400 rounded-xl text-xs font-bold text-zinc-800 text-left transition hover:bg-white flex items-center justify-between cursor-pointer border-zinc-150"
                  >
                    <span>{preset.label}</span>
                    <ChevronRight className="w-3.5 h-3.5 text-zinc-400" />
                  </button>
                ))}
              </div>
            </div>

          </div>

          {/* Right Column: Allocation visualizers */}
          <div className="lg:col-span-5 space-y-4">
            
            {/* Break and Idle Pie Chart visualization */}
            <div className="bg-white border rounded-2xl p-5 text-center space-y-4 shadow-4xs">
              <span className="text-[10px] font-black uppercase text-zinc-500 tracking-wider block border-b pb-1.5 text-left">
                📊 Today's Shift Allocation Breakdown
              </span>

              <div className="h-44 w-full relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={currentAllocationMetrics}
                      cx="50%"
                      cy="50%"
                      innerRadius={45}
                      outerRadius={65}
                      paddingAngle={4}
                      dataKey="value"
                    >
                      {currentAllocationMetrics.map((entry, index) => (
                        <Cell key={`cell-${index}`} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip 
                      content={({ active, payload }) => {
                        if (active && payload && payload.length) {
                          const item = payload[0].payload;
                          return (
                            <div className="bg-zinc-900 border border-zinc-800 text-white p-2 rounded-lg text-[10px] space-y-0.5 text-left">
                              <p className="font-bold">{item.name}</p>
                              <p className="font-bold text-indigo-300">Share: {item.value}%</p>
                              <p className="text-zinc-400">Duration: {formatSecondsToText(item.seconds)}</p>
                            </div>
                          );
                        }
                        return null;
                      }}
                    />
                  </PieChart>
                </ResponsiveContainer>

                {/* Abs percentage marker in center */}
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none mt-1">
                  <span className="text-zinc-450 text-[8.5px] font-extrabold uppercase">Engagement</span>
                  <span className="text-lg font-black text-zinc-800 font-mono leading-none">
                    {currentAllocationMetrics[0]?.value}%
                  </span>
                </div>
              </div>

              {/* Legendary table */}
              <div className="space-y-1.5 text-left text-xs bg-zinc-50/70 rounded-xl p-3">
                {currentAllocationMetrics.map((m, idx) => (
                  <div key={idx} className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: m.color }} />
                      <span className="text-zinc-650 font-semibold">{m.name}</span>
                    </div>
                    <strong className="text-zinc-800 font-mono font-bold" >
                      {m.value}% ({formatSecondsToText(m.seconds)})
                    </strong>
                  </div>
                ))}
              </div>
            </div>

            {/* Historical Break List */}
            <div className="bg-white border text-left border-zinc-200 rounded-2xl p-5 space-y-4 shadow-4xs">
              <div className="flex items-center justify-between border-b border-zinc-100 pb-2">
                <h4 className="text-xs font-black uppercase text-zinc-800 tracking-wider flex items-center gap-1.5">
                  <Coffee className="w-4 h-4 text-amber-600 animate-pulse" /> Historical Break Logs
                </h4>
                <button
                  type="button"
                  onClick={fetchEmployeeBreaksHistory}
                  disabled={loadingBreaks}
                  className="text-[10px] text-indigo-600 hover:text-indigo-800 font-extrabold flex items-center gap-1 cursor-pointer border-0 disabled:opacity-50"
                >
                  <RotateCw className={`w-3 h-3 ${loadingBreaks ? "animate-spin" : ""}`} /> Refresh
                </button>
              </div>

              {!loadingBreaks && employeeHistoricBreaks.length > 0 && (
                <div id="total_break_duration_badge" className="flex items-center justify-between bg-amber-50 border border-amber-200 px-3 py-2 rounded-xl text-xs shadow-3xs">
                  <span className="font-extrabold text-amber-900 flex items-center gap-2">
                    <Timer className="w-3.5 h-3.5 text-amber-600 animate-pulse" /> Total Break Duration:
                  </span>
                  <span className="bg-amber-100/85 font-black text-amber-950 font-mono px-2 py-0.5 rounded-lg border border-amber-200">
                    {formattedTotalHistoricalBreakTime}
                  </span>
                </div>
              )}

              {loadingBreaks ? (
                <div className="text-center py-6 text-zinc-450 font-bold text-xs animate-pulse">
                  ⌛ Loading break history...
                </div>
              ) : employeeHistoricBreaks.length === 0 ? (
                <p className="text-[11px] text-zinc-405 italic text-center py-4">
                  No historical rest breaks recorded yet.
                </p>
              ) : (
                <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                  {employeeHistoricBreaks.map((b, idx) => {
                    const sTime = new Date(b.start);
                    const eTime = b.end ? new Date(b.end) : null;
                    const durationMins = eTime
                      ? ((eTime.getTime() - sTime.getTime()) / 60000).toFixed(0)
                      : "Ongoing";

                    return (
                      <div key={idx} className="p-2.5 bg-zinc-50 hover:bg-zinc-100/70 border border-zinc-150 rounded-xl space-y-1 transition-colors">
                        <div className="flex justify-between items-center text-xs">
                          <span className="font-extrabold text-zinc-900 flex items-center gap-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                            {b.type} Break
                          </span>
                          <span className={`text-[9.5px] px-1.5 py-0.5 rounded font-black font-mono ${
                            b.end ? "bg-amber-100 text-amber-800" : "bg-indigo-600 text-white animate-pulse"
                          }`}>
                            {b.end ? `${durationMins} mins` : "ACTIVE"}
                          </span>
                        </div>
                        <div className="text-[10px] text-zinc-500 font-semibold flex items-center justify-between">
                          <span>Date: {b.date}</span>
                          <span className="font-mono text-zinc-650">
                            {sTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} 
                            {eTime ? ` ➔ ${eTime.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}` : " (Present)"}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Custom check in thresholds info card */}
            <div className="p-4 bg-indigo-50 text-indigo-950 border border-indigo-150 rounded-2xl flex gap-3 text-xs leading-relaxed text-left">
              <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
              <div>
                <strong className="font-bold">Dynamic Activity Tracking Active:</strong>
                <p className="text-[11px] text-indigo-900 mt-1 leading-relaxed">
                  The application watches for lack of keys/mouse interactions. It is designed to preserve POS accountability. Toggle threshold below if needed for testing purposes.
                </p>
                <div className="mt-2.5 flex items-center justify-between border-t border-indigo-200 pt-2 gap-2">
                  <span className="text-[9.5px] font-semibold text-indigo-900">Idle Alert Timeout:</span>
                  <input 
                    type="range"
                    min={15}
                    max={120}
                    step={15}
                    value={idleTimeoutThreshold}
                    onChange={(e) => setIdleTimeoutThreshold(Number(e.target.value))}
                    className="w-24 accent-indigo-650"
                  />
                  <strong className="text-[10px] text-indigo-950 font-bold">{idleTimeoutThreshold}s</strong>
                </div>
              </div>
            </div>

          </div>

        </div>
      )}
    </div>
  );
}
