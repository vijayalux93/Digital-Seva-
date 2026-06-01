import React, { useState, useMemo, useEffect } from "react";
import { 
  Award, Search, ShieldCheck, User, Star, Flame, Ticket, Plus, Minus, CheckCircle, 
  RefreshCw, History, DollarSign, Tag, TrendingUp, Sparkles, Filter, Gift 
} from "lucide-react";
import { db } from "../firebase";
import { collection, doc, setDoc, query, getDocs, updateDoc, where } from "firebase/firestore";
import { Loyalty, Transaction } from "../types";
import { 
  ResponsiveContainer, LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip 
} from "recharts";

interface LoyaltyProgramWidgetProps {
  isAdminMode: boolean;
  transactions?: Transaction[]; // past transactions to build full client history index
  onAddToast?: (toast: any) => void;
}

export default function LoyaltyProgramWidget({
  isAdminMode,
  transactions = [],
  onAddToast
}: LoyaltyProgramWidgetProps) {
  const [loyaltyList, setLoyaltyList] = useState<Loyalty[]>([]);
  const [loading, setLoading] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedMobile, setSelectedMobile] = useState<string | null>(null);
  const [pointsAdjustment, setPointsAdjustment] = useState<number>(10);
  const [adjustmentReason, setAdjustmentReason] = useState("Loyalty Bonus Award");
  const [submittingAction, setSubmittingAction] = useState(false);
  const [filterTier, setFilterTier] = useState<string>("All");

  const [fetchedTransactions, setFetchedTransactions] = useState<Transaction[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);

  // Dynamic search across all business transactions for the selected loyalty client
  useEffect(() => {
    if (!selectedMobile) {
      setFetchedTransactions([]);
      return;
    }
    const loadSelectedClientHistory = async () => {
      setLoadingHistory(true);
      try {
        const q = query(
          collection(db, "transactions"),
          where("customerMobile", "==", selectedMobile)
        );
        const snapshot = await getDocs(q);
        const list: Transaction[] = [];
        snapshot.forEach((docSnap) => {
          list.push(docSnap.data() as Transaction);
        });
        list.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
        setFetchedTransactions(list);
      } catch (err) {
        console.warn("Failed loading company-wide client transactions:", err);
      } finally {
        setLoadingHistory(false);
      }
    };
    loadSelectedClientHistory();
  }, [selectedMobile]);

  // Load loyalty entries in real-time or via manual reload
  const fetchLoyaltyDatabase = async () => {
    setLoading(true);
    try {
      const q = query(collection(db, "loyalty"));
      const snapshot = await getDocs(q);
      const list: Loyalty[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Loyalty);
      });
      setLoyaltyList(list);
    } catch (err) {
      console.error("Failed fetching loyalty club records:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchLoyaltyDatabase();
  }, []);

  // Determine Tier logic based on points
  const getTierDetails = (points: number) => {
    if (points >= 500) return { name: "VIP Elite", color: "text-rose-600 bg-rose-50 border-rose-200", iconStyle: "fill-rose-500 text-rose-600", discount: 15 };
    if (points >= 300) return { name: "Platinum", color: "text-purple-600 bg-purple-50 border-purple-200", iconStyle: "fill-purple-500 text-purple-600", discount: 10 };
    if (points >= 150) return { name: "Gold Status", color: "text-amber-600 bg-amber-50 border-amber-200", iconStyle: "fill-amber-400 text-amber-600", discount: 8 };
    if (points >= 50) return { name: "Silver Tier", color: "text-slate-600 bg-slate-50 border-slate-200", iconStyle: "fill-slate-300 text-slate-500", discount: 5 };
    return { name: "Bronze Starter", color: "text-emerald-600 bg-emerald-50 border-emerald-100", iconStyle: "text-emerald-500", discount: 0 };
  };

  // Grouped historical transactions based on client mobile (merging local + dynamic global query)
  const clientTransactions = useMemo(() => {
    if (!selectedMobile) return [];
    const combined = [...fetchedTransactions];
    const incomingList = transactions.filter((t) => t.customerMobile === selectedMobile);
    for (const tx of incomingList) {
      if (!combined.some((c) => c.id === tx.id)) {
        combined.push(tx);
      }
    }
    return combined.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [selectedMobile, transactions, fetchedTransactions]);

  const selectedClient = useMemo(() => {
    if (!selectedMobile) return null;
    return loyaltyList.find((c) => c.id === selectedMobile) || null;
  }, [selectedMobile, loyaltyList]);

  // General computed stats for selected client
  const clientStats = useMemo(() => {
    if (!selectedClient) return null;
    const history = clientTransactions;
    const totalTransactions = history.length;
    const completedTransactions = history.filter((t) => t.status === "Completed" || t.paymentStatus === "Paid").length;
    
    const totalSpend = history.reduce((sum, tx) => sum + (tx.serviceCharge || 0) + (tx.govtFee || 0), 0);
    const completedSpend = history
      .filter((t) => t.status === "Completed" || t.paymentStatus === "Paid")
      .reduce((sum, tx) => sum + (tx.serviceCharge || 0), 0);
      
    return {
      totalTransactions,
      completedTransactions,
      totalSpend,
      completedSpend
    };
  }, [selectedClient, clientTransactions]);

  // Point accumulation trend over the last 10 transactions
  const chartData = useMemo(() => {
    if (!selectedClient || clientTransactions.length === 0) return [];

    // Slice to get the up to 10 latest transactions
    const last10Desc = clientTransactions.slice(0, 10);
    
    let currentAnchor = selectedClient.points;
    const items: { date: string; service: string; points: number }[] = [];

    for (let i = 0; i < last10Desc.length; i++) {
      const tx = last10Desc[i];
      items.push({
        date: new Date(tx.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" }),
        service: tx.serviceName,
        points: currentAnchor
      });

      // Step point balance backward before this transaction
      // Each completed service counts as +10 points
      currentAnchor = Math.max(0, currentAnchor - 10);
    }

    // Reverse to map oldest -> newest chronologically for a correct trend graph
    return items.reverse();
  }, [selectedClient, clientTransactions]);

  // Render lists with search/filter applied
  const processedClientsList = useMemo(() => {
    return loyaltyList.filter((client) => {
      const matchSearch = 
        client.customerName.toLowerCase().includes(searchTerm.toLowerCase()) || 
        client.id.includes(searchTerm);
      
      if (!matchSearch) return false;
      if (filterTier === "All") return true;

      const tier = getTierDetails(client.points).name;
      return tier.toLowerCase().includes(filterTier.toLowerCase());
    }).sort((a, b) => b.points - a.points); // Rank highest points first
  }, [loyaltyList, searchTerm, filterTier]);

  // Frequent high-value buyers metrics
  const highValueStats = useMemo(() => {
    const totalClientsCount = loyaltyList.length;
    const totalPointsCircle = loyaltyList.reduce((sum, c) => sum + (c.points || 0), 0);
    const avgPoints = totalClientsCount > 0 ? Math.round(totalPointsCircle / totalClientsCount) : 0;
    
    const vipsCount = loyaltyList.filter((c) => c.points >= 150).length;
    const totalSrvCount = loyaltyList.reduce((sum, c) => sum + (c.serviceCount || 0), 0);

    return {
      totalClientsCount,
      totalPointsCircle,
      avgPoints,
      vipsCount,
      totalSrvCount
    };
  }, [loyaltyList]);

  // Adjust points operation (Reward/Redeem)
  const handlePointsOperation = async (operation: "ADD" | "REDEEM") => {
    if (!selectedClient) return;
    const multiplier = operation === "ADD" ? 1 : -1;
    const finalPointsChange = Number(pointsAdjustment) * multiplier;
    
    // Safety check for negative redeem results
    const resultingPoints = selectedClient.points + finalPointsChange;
    if (resultingPoints < 0) {
      alert("Insufficient points! Balance cannot drop below zero.");
      return;
    }

    setSubmittingAction(true);
    try {
      const clientRef = doc(db, "loyalty", selectedClient.id);
      
      // Update
      await updateDoc(clientRef, {
        points: resultingPoints,
        // increment service count slightly if manual action mimics a physical service visit
        serviceCount: selectedClient.serviceCount + (adjustmentReason.toLowerCase().includes("visit") ? 1 : 0)
      });

      // Show toast confirmation
      if (onAddToast) {
        onAddToast({
          id: `loyalty_adjust_${selectedClient.id}_${Date.now()}`,
          title: operation === "ADD" ? `🌟 Points Awarded Successfully` : `🎟️ Points Redeemed`,
          message: `${Math.abs(finalPointsChange)} loyalty points ${operation === "ADD" ? "added to" : "redeemed from"} client ${selectedClient.customerName}. Reason: ${adjustmentReason}`,
          type: "success",
          createdAt: new Date().toLocaleTimeString(),
          employeeName: "Loyalty Gateway",
          avatarLetter: "L"
        });
      }

      // Re-trigger load
      await fetchLoyaltyDatabase();
      setPointsAdjustment(10);
      setAdjustmentReason("Loyalty Reward Bonus");
    } catch (err) {
      console.error("Failed adjusting loyalty record:", err);
      alert("Unauthorized transaction update.");
    } finally {
      setSubmittingAction(false);
    }
  };

  // Fast redeem coupon discount process
  const triggerFastDiscountRedeem = async () => {
    if (!selectedClient) return;
    if (selectedClient.points < 50) {
      alert("Client needs at least 50 points to generate cash savings voucher.");
      return;
    }

    setSubmittingAction(true);
    try {
      const clientRef = doc(db, "loyalty", selectedClient.id);
      const pointsToDeduct = 50;
      const finalVal = selectedClient.points - pointsToDeduct;

      await updateDoc(clientRef, {
        points: finalVal
      });

      if (onAddToast) {
        onAddToast({
          id: `promo_redeem_${selectedClient.id}_${Date.now()}`,
          title: "🎉 Discount Voucher Generated!",
          message: `Redeemed 50 points from ${selectedClient.customerName} (₹50 discount logic authorized for manual billing entry).`,
          type: "success",
          createdAt: new Date().toLocaleTimeString(),
          employeeName: "Loyalty Portal",
          avatarLetter: "V"
        });
      }

      await fetchLoyaltyDatabase();
    } catch (err) {
      console.error("Coupon generation error:", err);
    } finally {
      setSubmittingAction(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between border-b border-zinc-150 pb-4.5 flex-wrap gap-2 text-left">
        <div className="border-l-4 border-indigo-600 pl-3">
          <h2 className="font-extrabold text-zinc-900 text-lg uppercase tracking-wide flex items-center gap-1.5 text-indigo-950">
            <Award className="w-5 h-5 text-indigo-600" /> Digital Customer Loyalty & Retention Center
          </h2>
          <p className="text-xs text-zinc-500">Track repeating clients, verify historical business value, and award strategic discount tiers</p>
        </div>

        <button
          onClick={fetchLoyaltyDatabase}
          disabled={loading}
          className="px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 border border-zinc-250 rounded-lg text-xs font-bold text-zinc-700 transition flex items-center gap-1 cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} /> Refresh Loyalty Database
        </button>
      </div>

      {/* Stats Summary Panel */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3.5 text-center">
        <div className="bg-white border rounded-xl p-3.5 shadow-3xs">
          <span className="text-[9px] font-black uppercase text-zinc-400 block mb-0.5">Enrolled Club Members</span>
          <strong className="text-xl font-bold text-zinc-900">{highValueStats.totalClientsCount}</strong>
          <span className="text-[9px] text-zinc-500 block mt-0.5">Registered citizens</span>
        </div>
        <div className="bg-white border rounded-xl p-3.5 shadow-3xs">
          <span className="text-[9px] font-black uppercase text-zinc-400 block mb-0.5">Total Points Issued</span>
          <strong className="text-xl font-black text-indigo-600">{highValueStats.totalPointsCircle} pts</strong>
          <span className="text-[9px] text-zinc-500 block mt-0.5">Aggregate pool</span>
        </div>
        <div className="bg-white border rounded-xl p-3.5 shadow-3xs">
          <span className="text-[9px] font-black uppercase text-zinc-400 block mb-0.5">Average Club Points</span>
          <strong className="text-xl font-bold text-amber-600">{highValueStats.avgPoints} pts</strong>
          <span className="text-[9px] text-zinc-500 block mt-0.5">Per-customer scale</span>
        </div>
        <div className="bg-white border rounded-xl p-3.5 shadow-3xs">
          <span className="text-[9px] font-black uppercase text-rose-500 block mb-0.5">Frequent VIPs (150+ pts)</span>
          <strong className="text-xl font-extrabold text-rose-600">{highValueStats.vipsCount} Members</strong>
          <span className="text-[9px] text-rose-400 block mt-0.5">High repeat loyalty</span>
        </div>
        <div className="bg-white border rounded-xl p-3.5 shadow-3xs col-span-2 md:col-span-1">
          <span className="text-[9px] font-black uppercase text-zinc-400 block mb-0.5">Total Cumulative Visits</span>
          <strong className="text-xl font-bold text-emerald-600">{highValueStats.totalSrvCount} visits</strong>
          <span className="text-[9px] text-zinc-500 block mt-0.5">Across registered database</span>
        </div>
      </div>

      {/* Main interactive split workflow */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* LEFT COLUMN: Customer Search & Directory Table */}
        <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-4.5 shadow-3xs space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <h3 className="font-extrabold text-xs text-zinc-800 uppercase tracking-widest flex items-center gap-1">
              👥 Customer Directory Directory & Points Rank
            </h3>
            
            {/* Filter controls */}
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-zinc-400" />
              <select
                value={filterTier}
                onChange={(e) => setFilterTier(e.target.value)}
                className="text-[10px] p-1 border rounded bg-white text-zinc-700 font-bold focus:outline-none focus:ring-1 focus:ring-indigo-550"
              >
                <option value="All">All Tiers/Ranks</option>
                <option value="VIP">VIP Elite (500+)</option>
                <option value="Platinum">Platinum (300-499)</option>
                <option value="Gold">Gold Status (150-299)</option>
                <option value="Silver">Silver Tier (50-149)</option>
                <option value="Bronze">Bronze Starter (&lt;50)</option>
              </select>
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-3 w-4 h-4 text-zinc-400" />
            <input
              type="text"
              placeholder="Search customers by name or 10-digit mobile phone number..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full text-xs pl-9 pr-4 py-2.5 rounded-xl border border-zinc-300 focus:outline-none focus:ring-1 focus:ring-indigo-600 bg-white"
            />
          </div>

          <div className="overflow-x-auto border rounded-xl">
            {loading ? (
              <div className="py-12 text-center text-xs text-zinc-500 font-bold animate-pulse">
                Accessing persistent Loyalty indices...
              </div>
            ) : processedClientsList.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-500 border-2 border-dashed border-zinc-100 rounded-xl m-2 bg-zinc-50/50">
                No repeat visitors match the current criteria.
              </div>
            ) : (
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-zinc-50 border-b border-zinc-200 text-zinc-500 font-extrabold">
                    <th className="p-3">Rank / Customer</th>
                    <th className="p-3">Verified Contact</th>
                    <th className="p-3 text-center">Service Visits</th>
                    <th className="p-3 text-right">Points Pool</th>
                    <th className="p-3 text-right">Loyalty Tier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-200">
                  {processedClientsList.map((client, idx) => {
                    const tierDetails = getTierDetails(client.points);
                    const isSelected = selectedMobile === client.id;
                    const customerTxCount = transactions.filter(t => t.customerMobile === client.id).length;

                    return (
                      <tr 
                        key={client.id}
                        onClick={() => setSelectedMobile(client.id)}
                        className={`cursor-pointer transition ${
                          isSelected 
                            ? "bg-indigo-50/70 hover:bg-indigo-100/70 border-l-4 border-indigo-600" 
                            : "hover:bg-zinc-50/60"
                        }`}
                      >
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-[9px] font-bold text-zinc-400 w-4">
                              #{idx + 1}
                            </span>
                            <div>
                              <strong className="text-zinc-900 block font-bold">{client.customerName}</strong>
                              <span className="text-[9.5px] text-zinc-500">
                                First registered: {clientTransactions.length > 0 ? new Date(clientTransactions[clientTransactions.length - 1].createdAt).toLocaleDateString() : "Prior system epoch"}
                              </span>
                            </div>
                          </div>
                        </td>
                        <td className="p-3 font-mono font-semibold text-zinc-700">
                          {client.id}
                        </td>
                        <td className="p-3 text-center">
                          <span className="inline-flex items-center gap-1 font-bold bg-zinc-100 text-zinc-800 px-2.5 py-1 rounded-md text-[10.5px]">
                            <Flame className={`w-3 h-3 ${customerTxCount > 3 ? "text-orange-500 fill-orange-500" : "text-zinc-400"}`} />
                            {customerTxCount || client.serviceCount || 0} Visits
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <span className="font-black text-indigo-700 bg-indigo-50 px-2 py-0.5 rounded border border-indigo-100 font-mono text-[11px]">
                            {client.points} pts
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <span className={`inline-block text-[9.5px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full border ${tierDetails.color}`}>
                            {tierDetails.name}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </div>
        </div>

        {/* RIGHT COLUMN: Customer Details, Service & Payment History Timeline OR Manual Adjuster */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-4.5 shadow-3xs flex flex-col justify-between min-h-[500px]">
          {selectedClient && clientStats ? (
            <div className="space-y-4 text-left animate-fade-in flex flex-col justify-between h-full">
              <div className="space-y-4">
                {/* Client Profile Header Badge layout */}
                <div className="border border-zinc-250 rounded-xl p-3 bg-zinc-50 flex items-start justify-between gap-3 flex-wrap">
                  <div>
                    <span className="text-[9px] bg-indigo-100 text-indigo-800 px-1.5 rounded font-black uppercase block w-max">
                      Selected Member
                    </span>
                    <h3 className="font-extrabold text-zinc-900 text-sm mt-1">
                      {selectedClient.customerName}
                    </h3>
                    <p className="font-mono text-zinc-550 text-[11px] font-semibold">
                      Phone Contact: <strong className="text-zinc-800 font-bold">{selectedClient.id}</strong>
                    </p>
                  </div>
                  
                  {/* Visual Loyalty Card representation badge */}
                  <div className={`p-2.5 rounded-xl border text-center ${getTierDetails(selectedClient.points).color} shrink-0`}>
                    <span className="text-[8px] font-black uppercase block opacity-85">Loyalty Level</span>
                    <strong className="text-xs font-black uppercase tracking-wider block">
                      {getTierDetails(selectedClient.points).name}
                    </strong>
                    <span className="text-[10px] font-mono font-semibold block mt-0.5">
                      ⭐ {selectedClient.points} Points Available
                    </span>
                  </div>
                </div>

                {/* Client metrics summary */}
                <div className="grid grid-cols-2 gap-2.5">
                  <div className="bg-slate-50 border border-slate-150 rounded-lg p-2.5">
                    <span className="text-[8.5px] text-zinc-500 font-bold uppercase block mb-0.5">Total Bills Recorded</span>
                    <strong className="text-xs font-black text-zinc-800 font-mono">
                      {clientStats.totalTransactions} Files ({clientStats.completedTransactions} Paid)
                    </strong>
                  </div>
                  <div className="bg-slate-50 border border-slate-150 rounded-lg p-2.5">
                    <span className="text-[8.5px] text-zinc-500 font-bold uppercase block mb-0.5">Lifetime Billings Spent</span>
                    <strong className="text-xs font-black text-emerald-700 font-mono">
                      ₹{clientStats.totalSpend.toFixed(2)}
                    </strong>
                  </div>
                </div>

                {/* Points Accumulation Trend Line Chart */}
                <div className="bg-zinc-50/50 border border-zinc-200 rounded-xl p-3.5 space-y-2">
                  <span className="text-[10px] font-bold tracking-wider text-zinc-650 uppercase flex items-center gap-1 border-b pb-1 font-sans">
                    <TrendingUp className="w-3.5 h-3.5 text-indigo-600 animate-pulse" /> Point Accumulation Trend (Last 10 Transactions)
                  </span>
                  {chartData.length === 0 ? (
                    <div className="py-6 text-center text-[10.5px] text-zinc-400 italic">
                      No point history available for trend visualization
                    </div>
                  ) : (
                    <div className="h-36 w-full mt-1">
                      <ResponsiveContainer width="100%" height="100%">
                        <LineChart
                          data={chartData}
                          margin={{ top: 5, right: 10, left: -25, bottom: 0 }}
                        >
                          <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e4e4e7" />
                          <XAxis
                            dataKey="date"
                            tickLine={false}
                            axisLine={false}
                            stroke="#71717a"
                            fontSize={9}
                            fontWeight="bold"
                          />
                          <YAxis
                            tickLine={false}
                            axisLine={false}
                            stroke="#71717a"
                            fontSize={9}
                            fontWeight="bold"
                            domain={['auto', 'auto']}
                          />
                          <Tooltip
                            content={({ active, payload }) => {
                              if (active && payload && payload.length) {
                                const data = payload[0].payload;
                                return (
                                  <div className="bg-zinc-900 border border-zinc-800 text-white p-2 rounded-lg text-[10px] space-y-0.5 shadow-md text-left">
                                    <p className="font-bold text-zinc-400">Date: {data.date}</p>
                                    <p className="text-indigo-300 font-bold">
                                      Points Balance: <span className="text-white text-xs">{data.points} pts</span>
                                    </p>
                                    <p className="text-zinc-500 leading-tight truncate max-w-[170px]" title={data.service}>
                                      Service: <span className="text-zinc-300">{data.service}</span>
                                    </p>
                                  </div>
                                );
                              }
                              return null;
                            }}
                          />
                          <Line
                            type="monotone"
                            dataKey="points"
                            stroke="#4f46e5"
                            strokeWidth={2}
                            activeDot={{ r: 5, strokeWidth: 1, stroke: "#ffffff" }}
                            dot={{ r: 3, fill: "#4f46e5", strokeWidth: 1, stroke: "#ffffff" }}
                          />
                        </LineChart>
                      </ResponsiveContainer>
                    </div>
                  )}
                </div>

                {/* Tab like toggle or layout split: Historical services & payment timeline */}
                <div className="space-y-2">
                  <span className="text-[10px] font-bold tracking-wider text-zinc-600 uppercase flex items-center justify-between mb-1 border-b pb-1">
                    <span className="flex items-center gap-1">
                      <History className="w-3.5 h-3.5 text-zinc-500" /> Customer Service & Payment History
                    </span>
                    {loadingHistory && <RefreshCw className="w-3 h-3 text-indigo-600 animate-spin" />}
                  </span>

                  <div className="space-y-2 max-h-[160px] overflow-y-auto pr-1">
                    {clientTransactions.length === 0 ? (
                      <p className="text-[10.5px] text-zinc-500 text-center py-4 bg-zinc-50/50 rounded-lg border border-dashed">
                        No transactions registered under this mobile number in this session's ledger database.
                      </p>
                    ) : (
                      clientTransactions.map((tx) => (
                        <div key={tx.id} className="p-2 border border-zinc-200 rounded-lg text-[10px] space-y-1 bg-white hover:bg-zinc-50/50">
                          <div className="flex items-center justify-between font-bold text-zinc-800">
                            <span className="truncate max-w-[150px]" title={tx.serviceName}>🛠️ {tx.serviceName}</span>
                            <span className="font-mono text-[9px] text-zinc-500">{new Date(tx.createdAt).toLocaleDateString()}</span>
                          </div>
                          
                          <div className="flex items-center justify-between text-zinc-500 text-[9.5px]">
                            <span>Charges: <strong className="text-zinc-700">₹{tx.serviceCharge}</strong> {tx.govtFee > 0 && `(Gov: ₹${tx.govtFee})`}</span>
                            <div className="flex items-center gap-1 font-semibold">
                              <span className="bg-zinc-100 text-zinc-600 px-1 rounded uppercase min-w-[30px] text-center text-[8px]">
                                {tx.paymentMode}
                              </span>
                              <span className={`px-1 rounded uppercase text-[8px] text-center ${
                                tx.paymentStatus === "Paid" 
                                  ? "bg-emerald-100 text-emerald-800" 
                                  : tx.paymentStatus === "Refunded"
                                  ? "bg-rose-100 text-rose-800"
                                  : "bg-amber-100 text-amber-800"
                              }`}>
                                {tx.paymentStatus}
                              </span>
                            </div>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                {/* Offering Points Adjustment Controls */}
                <div className="bg-indigo-50/30 p-3.5 border border-indigo-150/50 rounded-xl space-y-3">
                  <span className="text-[10px] font-bold tracking-wider text-indigo-950 uppercase flex items-center gap-1">
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600 animate-pulse" /> Manual Privilege Ajuster (Points/Discounts)
                  </span>

                  <div className="grid grid-cols-12 gap-2">
                    <div className="col-span-4">
                      <label className="block text-[8.5px] font-bold text-zinc-500 uppercase mb-0.5">Points Value</label>
                      <input
                        type="number"
                        min="1"
                        max="200"
                        value={pointsAdjustment}
                        onChange={(e) => setPointsAdjustment(Math.max(1, Number(e.target.value)))}
                        className="w-full text-xs p-1.5 rounded-lg border border-zinc-300 bg-white focus:outline-none focus:ring-1 focus:ring-indigo-550 font-bold"
                      />
                    </div>
                    <div className="col-span-8">
                      <label className="block text-[8.5px] font-bold text-zinc-500 uppercase mb-0.5">Adjustment Reason / Notes</label>
                      <input
                        type="text"
                        placeholder="e.g. Compensation, Visit Bonus"
                        value={adjustmentReason}
                        onChange={(e) => setAdjustmentReason(e.target.value)}
                        className="w-full text-xs p-1.5 rounded-lg border border-zinc-300 bg-white text-zinc-800 font-semibold focus:outline-none"
                      />
                    </div>
                  </div>

                  {/* Actions buttons */}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handlePointsOperation("ADD")}
                      disabled={submittingAction}
                      className="py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-[10.5px] font-black uppercase text-center flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Plus className="w-3 h-3" /> Grant Points
                    </button>
                    <button
                      type="button"
                      onClick={() => handlePointsOperation("REDEEM")}
                      disabled={submittingAction}
                      className="py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-lg text-[10.5px] font-black uppercase text-center flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Minus className="w-3 h-3" /> Redeem Points
                    </button>
                  </div>
                </div>

                {/* Instant discount coupon redemption option */}
                <div className="bg-emerald-50/20 border border-emerald-150/40 p-3 rounded-xl flex items-center justify-between gap-3">
                  <div className="text-left">
                    <strong className="text-emerald-800 text-[11px] font-bold block flex items-center gap-1">
                      <Ticket className="w-3.5 h-3.5" /> Convert Points to Cash Rebate
                    </strong>
                    <span className="text-[9.5px] text-zinc-450 block font-semibold leading-tight">
                      Redeem <strong className="text-zinc-800 font-extrabold">50 points</strong> instantly for a flat service fee waiver of <strong className="text-emerald-800 font-extrabold">₹50</strong>.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={triggerFastDiscountRedeem}
                    disabled={submittingAction || selectedClient.points < 50}
                    className="p-1 px-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[9.5px] rounded-lg font-black uppercase shrink-0 transition-colors disabled:opacity-40 select-none cursor-pointer"
                  >
                    Redeem ₹50
                  </button>
                </div>
              </div>

              <div className="border-t pt-3 p-1.5 text-center leading-relaxed">
                <span className="text-[9px] text-zinc-400 font-bold block">
                  ⚙️ Active Tier Rates: Bronze (₹0) • Silver (5% Disc) • Gold (8% Disc) • Plat (10% Disc) • VIP (15% Disc)
                </span>
              </div>
            </div>
          ) : (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-3 border border-dashed border-zinc-200 rounded-2xl bg-zinc-50/40 self-stretch my-auto">
              <Gift className="w-10 h-10 text-indigo-400 animate-bounce" />
              <div>
                <p className="text-xs font-bold text-zinc-700 font-sans">No customer selection highlighted</p>
                <p className="text-[10px] text-zinc-500 max-w-xs mt-0.5 leading-relaxed font-semibold">
                  Highlight a repeat client name or mobile card from the directory list on the left to verify transaction history and apply manual point concessions.
                </p>
              </div>
            </div>
          )}
        </div>

      </div>
    </div>
  );
}
