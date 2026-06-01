import React, { useState, useMemo } from "react";
import { 
  BellRing, AlertTriangle, Mail, Clock, Search, Filter, 
  Layers, ChevronDown, ChevronUp, CheckCircle, PackageOpen, AlertCircle
} from "lucide-react";
import { InventoryAlert } from "../types";

interface InventoryAlertsWidgetProps {
  alerts: InventoryAlert[];
}

export default function InventoryAlertsWidget({ alerts }: InventoryAlertsWidgetProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<"ALL" | "SENT" | "PENDING">("ALL");
  const [expandedAlertId, setExpandedAlertId] = useState<string | null>(null);

  // Filter alerts in memoized list
  const filteredAlerts = useMemo(() => {
    return alerts.filter((alert) => {
      const matchesSearch = alert.itemName.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            alert.emailSubject.toLowerCase().includes(searchQuery.toLowerCase()) ||
                            alert.id.toLowerCase().includes(searchQuery.toLowerCase());
      const matchesStatus = statusFilter === "ALL" || alert.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [alerts, searchQuery, statusFilter]);

  const toggleExpand = (id: string) => {
    setExpandedAlertId(expandedAlertId === id ? null : id);
  };

  const totalSent = alerts.filter(a => a.status === "SENT").length;
  const pendingCount = alerts.filter(a => a.status === "PENDING").length;

  return (
    <div className="bg-white border border-zinc-200 rounded-2xl p-5 shadow-3xs flex flex-col h-[520px]">
      {/* Header Panel */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 border-b border-zinc-150 pb-4">
        <div className="flex items-center gap-3">
          <div className="p-2.5 bg-rose-50 border border-rose-150 rounded-xl relative">
            <BellRing className="w-5 h-5 text-rose-600 animate-pulse" />
            <span className="absolute -top-1 -right-1 flex h-2.5 w-2.5">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-rose-400 opacity-75"></span>
              <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-rose-500"></span>
            </span>
          </div>
          <div>
            <h3 className="font-extrabold text-sm text-zinc-900 uppercase tracking-wide flex items-center gap-1.5">
              Inventory Alert & Dispatch Center
            </h3>
            <p className="text-xs text-zinc-500">Automated safety threshold breaches & supplier replenishment emails</p>
          </div>
        </div>

        {/* Quick badging analytics */}
        <div className="flex items-center gap-1.5 shrink-0 align-middle">
          <span className="px-2.5 py-1 text-[10px] font-mono font-bold rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200">
            ✉ {totalSent} Sent Logs
          </span>
          {pendingCount > 0 && (
            <span className="px-2.5 py-1 text-[10px] font-mono font-bold rounded-lg bg-amber-50 text-amber-700 border border-amber-200 animate-pulse">
              ⏳ {pendingCount} Pending Queue
            </span>
          )}
          <span className="px-2 py-1 text-[10px] font-mono font-bold rounded-lg bg-zinc-100 text-zinc-700 border border-zinc-200">
            📦 {alerts.length} Total Alerts
          </span>
        </div>
      </div>

      {/* Interactive Controls Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 py-3 border-b border-zinc-150 bg-zinc-50/50 -mx-5 px-5">
        {/* Search tool */}
        <div className="sm:col-span-7 relative">
          <Search className="absolute left-3 top-2.5 w-4 h-4 text-zinc-400 pointer-events-none" />
          <input
            type="text"
            placeholder="Filter alerts by stationery name, subject tag..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full text-xs pl-9 pr-3 py-2 border border-zinc-250 bg-white rounded-lg focus:outline-none focus:ring-1 focus:ring-indigo-500 font-semibold text-zinc-800 placeholder-zinc-400"
          />
        </div>

        {/* Filter segment */}
        <div className="sm:col-span-5 flex items-center justify-end gap-1 shrink-0">
          <Filter className="w-3.5 h-3.5 text-zinc-400 mr-1.5" />
          {(["ALL", "SENT", "PENDING"] as const).map((opt) => (
            <button
              key={opt}
              type="button"
              onClick={() => setStatusFilter(opt)}
              className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black transition-all cursor-pointer ${
                statusFilter === opt
                  ? "bg-zinc-800 text-white shadow-xs"
                  : "bg-white text-zinc-650 hover:bg-zinc-150 border border-zinc-200"
              }`}
            >
              {opt}
            </button>
          ))}
        </div>
      </div>

      {/* Alert Feed Container */}
      <div className="flex-1 overflow-y-auto pr-1 py-3.5 space-y-3 min-h-[300px]">
        {filteredAlerts.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center p-8 border border-dashed border-zinc-200 rounded-xl bg-zinc-50/50 space-y-2.5">
            <PackageOpen className="w-8 h-8 text-zinc-300" />
            <div>
              <p className="text-xs font-bold text-zinc-700">No procurement alerts registered</p>
              <p className="text-[11px] text-zinc-500 max-w-sm mx-auto mt-0.5">
                Apply a high stock-out or quick-scan item deduction to hit boundaries. Automated email logs reside in real-time here.
              </p>
            </div>
          </div>
        ) : (
          filteredAlerts.map((alert) => {
            const isExpanded = expandedAlertId === alert.id;
            const absolutePct = alert.minRequired > 0 
              ? Math.max(0, Math.min(100, Math.round((alert.currentStock / alert.minRequired) * 100))) 
              : 0;

            return (
              <div 
                key={alert.id}
                className={`border rounded-xl transition-all ${
                  isExpanded 
                    ? "bg-rose-50/30 border-rose-200 shadow-3xs" 
                    : "bg-white hover:bg-zinc-50/60 border-zinc-200"
                }`}
              >
                {/* Header row */}
                <div 
                  onClick={() => toggleExpand(alert.id)}
                  className="p-3.5 cursor-pointer flex items-start gap-3.5 select-none"
                >
                  {/* Status Indicator circle */}
                  <div className={`p-2 rounded-lg shrink-0 mt-0.5 ${
                    alert.currentStock <= 0 
                      ? "bg-rose-50 border border-rose-100 text-rose-500" 
                      : "bg-amber-50 border border-amber-100 text-amber-500"
                  }`}>
                    <AlertTriangle className="w-4 h-4" />
                  </div>

                  {/* Core details */}
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                      <span className="font-extrabold text-xs text-zinc-900 truncate">
                        {alert.itemName}
                      </span>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {/* Status Label badge */}
                        <span className={`inline-flex items-center gap-0.5 px-2 py-0.5 rounded text-[8px] font-mono font-extrabold uppercase tracking-wide border ${
                          alert.status === "SENT"
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-amber-50 text-amber-700 border-amber-200"
                        }`}>
                          ● {alert.status}
                        </span>
                        {/* Expanding Toggle */}
                        {isExpanded ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
                      </div>
                    </div>

                    {/* Safety Levels visual bars */}
                    <div className="flex items-center gap-2.5 py-0.5">
                      <div className="w-20 bg-zinc-150 h-2 rounded-full overflow-hidden shrink-0 border border-zinc-200">
                        <div 
                          className={`h-full ${absolutePct <= 25 ? "bg-rose-600" : "bg-amber-500"}`} 
                          style={{ width: `${absolutePct}%` }}
                        />
                      </div>
                      <span className="text-[10px] text-zinc-650 font-bold whitespace-nowrap">
                        Level: <strong className="text-zinc-900">{alert.currentStock}</strong> / {alert.minRequired} Left
                      </span>
                    </div>

                    {/* Summary snippet */}
                    <p className="text-[11px] text-zinc-600 font-medium truncate max-w-lg">
                      {alert.emailSubject}
                    </p>
                  </div>
                </div>

                {/* Expanded state rendering body info */}
                {isExpanded && (
                  <div className="px-4 pb-4.5 pt-1.5 border-t border-rose-150/40 bg-rose-50/10 space-y-3 mt-1.5">
                    {/* Timestamp log line */}
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-zinc-500 border-b border-zinc-200 pb-2">
                      <span className="flex items-center gap-1 font-semibold">
                        <Clock className="w-3.5 h-3.5" /> Dispatched: {new Date(alert.createdAt).toLocaleString()}
                      </span>
                      <span className="font-mono bg-zinc-100 px-1.5 py-0.5 rounded uppercase tracking-wider text-zinc-600 border border-zinc-200">
                        GUID: {alert.id}
                      </span>
                    </div>

                    {/* Email simulated envelope header info */}
                    <div className="bg-white border border-zinc-200 p-3 rounded-lg text-xs space-y-1.5">
                      <div>
                        <span className="text-[10px] font-black font-mono text-zinc-400 uppercase mr-1">To:</span> 
                        <span className="font-bold text-zinc-800">{alert.recipientEmail}</span>
                      </div>
                      <div>
                        <span className="text-[10px] font-black font-mono text-zinc-400 uppercase mr-1">Subject:</span> 
                        <span className="font-extrabold text-[#111827]">{alert.emailSubject}</span>
                      </div>
                      <div className="border-t border-zinc-150 pt-2.5 mt-2.5">
                        <span className="text-[10px] font-black font-mono text-rose-500 uppercase block mb-1.5 flex items-center gap-1">
                          <Mail className="w-3.5 h-3.5" /> Simulated Gateway Transmission Body
                        </span>
                        <div className="text-[11px] font-medium leading-relaxed font-mono whitespace-pre-wrap text-zinc-700 bg-zinc-50 border border-zinc-150 rounded p-2.5 block text-left">
                          {alert.emailBody}
                        </div>
                      </div>
                    </div>

                    {/* Helpful tips line */}
                    <p className="text-[10px] text-zinc-500 italic">
                      This procure alarm automatically replicates stock out parameters to trigger physical stationery checkouts and prevent operational slowdown.
                    </p>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
