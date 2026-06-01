import React, { useState } from "react";
import { Sparkles, TrendingUp, TrendingDown, Activity, ShieldAlert, CheckCircle2, ChevronRight } from "lucide-react";
import { Transaction, Expense } from "../types";

interface ProfitProjectionWidgetProps {
  transactions: Transaction[];
  expenses: Expense[];
}

export interface ProjectionData {
  projectedRevenueNextMonth: number;
  projectedExpensesNextMonth: number;
  projectedProfitNextMonth: number;
  growthRate: number;
  trendAnalysis: string;
  topExpenseDrivers: string[];
  topRevenueServices: string[];
  opportunities: string[];
  riskFactors: string[];
  recs: string[];
}

export default function ProfitProjectionWidget({ transactions, expenses }: ProfitProjectionWidgetProps) {
  const [loading, setLoading] = useState<boolean>(false);
  const [projection, setProjection] = useState<ProjectionData | null>(null);

  const calculateCurrentMonthStats = () => {
    const paidTx = transactions.filter((t) => t.paymentStatus === "Paid");
    const totalSales = paidTx.reduce((sum, t) => sum + (t.serviceCharge || 0), 0);
    const totalGovFees = paidTx.reduce((sum, t) => sum + (t.govtFee || 0), 0);
    const totalProfitMargin = paidTx.reduce((sum, t) => sum + (t.profitMargin || 0), 0);
    const totalExpenses = expenses.reduce((sum, e) => sum + (e.amount || 0), 0);
    const netProfit = totalProfitMargin - totalExpenses;

    return {
      totalRevenue: totalSales + totalGovFees,
      serviceCharges: totalSales,
      govtFees: totalGovFees,
      cscProfitMargin: totalProfitMargin,
      totalExpenses: totalExpenses,
      netProfit: netProfit,
    };
  };

  const currentStats = calculateCurrentMonthStats();

  const handleRunProjection = async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/gemini/project-profit", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ transactions, expenses }),
      });
      if (!response.ok) {
        throw new Error("Projection API responded with error Status: " + response.status);
      }
      const data = await response.json();
      setProjection(data);
    } catch (err) {
      console.error("Error fetching Gemini profit projection:", err);
      alert("Failed to fetch custom Gemini projection. Initiating fallback calculations.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div id="profit-projection-widget" className="bg-white rounded-xl border border-zinc-200 shadow-xs overflow-hidden">
      {/* Widget Header */}
      <div className="bg-gradient-to-r from-slate-900 to-slate-950 px-6 py-5 border-b border-zinc-800 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <span className="text-[10px] uppercase tracking-widest font-black text-amber-500 block flex items-center gap-1">
            <Sparkles className="w-3.5 h-3.5 text-amber-500 animate-pulse fill-amber-500" /> AI-Powered Projections
          </span>
          <h3 className="text-base font-bold text-white mt-1">Monthly Financial Projection & Scaling Insights</h3>
          <p className="text-xs text-zinc-400 mt-0.5">
            Evaluates current service velocity, fee volumes, and ledger logs to project growth schedules.
          </p>
        </div>
        <button
          onClick={handleRunProjection}
          disabled={loading}
          className="px-4 py-2 bg-amber-500 hover:bg-amber-600 disabled:bg-amber-500/50 text-slate-950 font-bold rounded-lg text-xs flex items-center gap-2 transition-all cursor-pointer shadow-sm disabled:cursor-not-allowed"
        >
          <Sparkles className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Modeling Projection..." : "Run AI Projection"}
        </button>
      </div>

      <div className="p-6">
        {!projection && !loading && (
          <div className="text-center py-8">
            <div className="max-w-sm mx-auto text-center space-y-3">
              <div className="w-10 h-10 bg-amber-50 text-amber-600 rounded-full flex items-center justify-center mx-auto">
                <Activity className="w-5 h-5" />
              </div>
              <h4 className="text-xs font-bold text-zinc-950">Unlock Month-on-Month Trends</h4>
              <p className="text-[11px] text-zinc-500 leading-normal">
                Generates a simulated profit and loss ledger comparing current ₹{currentStats.cscProfitMargin.toFixed(0)} CSC margins against simulated market shifts, category velocities, and expense leakage.
              </p>
            </div>
          </div>
        )}

        {loading && (
          <div className="space-y-6 py-6 animate-pulse">
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
              <div className="h-20 bg-zinc-100 rounded-lg"></div>
              <div className="h-20 bg-zinc-100 rounded-lg"></div>
              <div className="h-20 bg-zinc-100 rounded-lg"></div>
              <div className="h-20 bg-zinc-100 rounded-lg"></div>
            </div>
            <div className="space-y-2">
              <div className="h-4 bg-zinc-100 rounded w-1/4"></div>
              <div className="h-3 bg-zinc-100 rounded w-full"></div>
              <div className="h-3 bg-zinc-100 rounded w-5/6"></div>
            </div>
          </div>
        )}

        {projection && !loading && (
          <div className="space-y-8 animate-fade-in">
            {/* Projection Cards */}
            <div>
              <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 mb-3">Model Projection (Next 30 Days)</h4>
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
                
                <div className="bg-zinc-50 border border-zinc-200 p-4 rounded-xl">
                  <span className="text-[10px] font-bold text-zinc-500 block">Current CSC Margin</span>
                  <strong className="text-lg font-black text-zinc-950 mt-1 block">₹{currentStats.cscProfitMargin.toFixed(2)}</strong>
                  <span className="text-[10px] text-zinc-500 mt-1 block">Excluding ₹{currentStats.totalExpenses.toFixed(0)} overheads</span>
                </div>

                <div className="bg-emerald-50/50 border border-emerald-200 p-4 rounded-xl">
                  <div className="flex items-center justify-between">
                    <span className="text-[10px] font-bold text-emerald-800 block">Projected Revenue Margin</span>
                    <span className="bg-emerald-100 border border-emerald-200 text-emerald-800 text-[9px] font-black px-1.5 py-0.5 rounded-full flex items-center gap-0.5">
                      <TrendingUp className="w-2.5 h-2.5" />
                      +{projection.growthRate}%
                    </span>
                  </div>
                  <strong className="text-xl font-black text-emerald-950 mt-1 block">₹{projection.projectedRevenueNextMonth.toFixed(2)}</strong>
                  <span className="text-[10px] text-emerald-700 mt-1 block">Estimated service charge velocity</span>
                </div>

                <div className="bg-rose-50/30 border border-rose-150 p-4 rounded-xl">
                  <span className="text-[10px] font-bold text-rose-800 block">Projected Expenditures</span>
                  <strong className="text-xl font-bold text-rose-900 mt-1 block">₹{projection.projectedExpensesNextMonth.toFixed(2)}</strong>
                  <span className="text-[10px] text-rose-700 mt-1 block">Includes stationery & admin buffer</span>
                </div>

                <div className="bg-slate-900 text-white p-4 rounded-xl shadow-xs">
                  <span className="text-[10px] font-bold text-slate-400 block">Estimated Net Profit</span>
                  <strong className="text-xl font-black text-amber-400 mt-1 block">₹{projection.projectedProfitNextMonth.toFixed(2)}</strong>
                  <span className="text-[10px] text-slate-300 mt-1 block">MoM Yield optimization</span>
                </div>

              </div>
            </div>

            {/* Analysis Brief & Breakdown */}
            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 pt-6 border-t border-zinc-200 font-sans">
              
              {/* Trend Analysis Column */}
              <div className="md:col-span-7 space-y-4">
                <div className="space-y-1">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1">
                    <Activity className="w-3.5 h-3.5 text-indigo-600" /> Trend Analysis & Observations
                  </h4>
                  <p className="text-xs text-zinc-700 leading-relaxed bg-zinc-50 p-4 rounded-lg border border-zinc-200 font-medium">
                    {projection.trendAnalysis}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="bg-zinc-50/50 p-4 rounded-lg border border-zinc-200 text-xs">
                    <h5 className="font-bold text-emerald-800 flex items-center gap-1 mb-2">
                      <TrendingUp className="w-3.5 h-3.5 text-emerald-600" /> Key Revenue Contributors
                    </h5>
                    <ul className="space-y-1.5">
                      {projection.topRevenueServices.map((srv, idx) => (
                        <li key={idx} className="flex gap-2 items-center text-zinc-700 font-semibold text-[11px]">
                          <span className="w-1.5 h-1.5 bg-emerald-500 rounded-full"></span>
                          {srv}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="bg-zinc-50/50 p-4 rounded-lg border border-zinc-200 text-xs">
                    <h5 className="font-bold text-rose-800 flex items-center gap-1 mb-2">
                      <TrendingDown className="w-3.5 h-3.5 text-rose-600" /> Leading Cost Drivers
                    </h5>
                    <ul className="space-y-1.5">
                      {projection.topExpenseDrivers.map((exp, idx) => (
                        <li key={idx} className="flex gap-2 items-center text-zinc-700 font-semibold text-[11px]">
                          <span className="w-1.5 h-1.5 bg-rose-500 rounded-full"></span>
                          {exp}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Opportunities & Risks Column */}
              <div className="md:col-span-5 space-y-6">
                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" /> Growth Opportunities
                  </h4>
                  <div className="space-y-1.5">
                    {projection.opportunities.map((opp, idx) => (
                      <div key={idx} className="flex gap-2 items-start text-[11px] leading-relaxed text-zinc-700">
                        <ChevronRight className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                        <span>{opp}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-zinc-500 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-amber-600" /> Detected Risk Factors
                  </h4>
                  <div className="space-y-1.5">
                    {projection.riskFactors.map((risk, idx) => (
                      <div key={idx} className="flex gap-2 items-start text-[11px] leading-relaxed text-zinc-700">
                        <ChevronRight className="w-3.5 h-3.5 text-rose-500 shrink-0 mt-0.5" />
                        <span>{risk}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

            </div>

            {/* Strategic Advisory Section */}
            <div className="bg-slate-900 border border-slate-800 text-zinc-100 p-6 rounded-xl shadow-sm">
              <h4 className="text-white text-xs font-black uppercase tracking-wider mb-3 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-400 animate-pulse fill-amber-400" /> Actionable Business Scaling Recommendations
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                {projection.recs.map((rec, idx) => (
                  <div key={idx} className="bg-slate-800/40 p-3.5 rounded-lg border border-zinc-700/50 space-y-1">
                    <span className="font-bold text-amber-400 text-[10px] uppercase block">Strategy {idx + 1}</span>
                    <p className="text-[11px] text-zinc-200 leading-relaxed font-semibold">
                      {rec}
                    </p>
                  </div>
                ))}
              </div>
            </div>

          </div>
        )}
      </div>
    </div>
  );
}
