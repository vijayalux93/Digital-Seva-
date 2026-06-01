import React, { useState, useEffect } from "react";
import { 
  Search, ShieldCheck, Star, FileText, Send, Clock, CheckCircle2, 
  AlertCircle, AlertTriangle, Sparkles, MessageCircle, RefreshCw, 
  Compass, Gift, Award, HelpCircle, Eye, LogOut 
} from "lucide-react";
import { db, handleFirestoreError, OperationType } from "../firebase";
import { 
  collection, query, where, getDocs, setDoc, doc, updateDoc, addDoc, getDoc, serverTimestamp, arrayUnion 
} from "firebase/firestore";
import { Transaction, Feedback, Complaint, Loyalty, ComplaintReply } from "../types";
import ThermalReceipt from "./ThermalReceipt";

interface CustomerPortalProps {
  customerMobile: string;
  onLogout: () => void;
}

export default function CustomerPortal({ customerMobile, onLogout }: CustomerPortalProps) {
  const [activePortalTab, setActivePortalTab] = useState<"services" | "loyalty" | "complaints">("services");
  
  // Loading & Database collections
  const [loadingTransactions, setLoadingTransactions] = useState<boolean>(true);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loyalty, setLoyalty] = useState<Loyalty | null>(null);
  
  // Complaint state
  const [complaints, setComplaints] = useState<Complaint[]>([]);
  const [loadingComplaints, setLoadingComplaints] = useState<boolean>(true);
  const [compTitle, setCompTitle] = useState<string>("");
  const [compDesc, setCompDesc] = useState<string>("");
  const [makingComplaint, setMakingComplaint] = useState<boolean>(false);
  const [activeTicketIdChat, setActiveTicketIdChat] = useState<string | null>(null);
  const [chatMessage, setChatMessage] = useState<string>("");

  // Feedback states
  const [activeFeedbackTxn, setActiveFeedbackTxn] = useState<Transaction | null>(null);
  const [rating, setRating] = useState<number>(5);
  const [comments, setComments] = useState<string>("");
  const [isSubmittingFeedback, setIsSubmittingFeedback] = useState<boolean>(false);
  const [showGoogleReviewPrompt, setShowGoogleReviewPrompt] = useState<boolean>(false);
  
  // Handlers
  const [viewedReceiptTxn, setViewedReceiptTxn] = useState<Transaction | null>(null);

  useEffect(() => {
    fetchCustomerData();
  }, [customerMobile]);

  const fetchCustomerData = async () => {
    setLoadingTransactions(true);
    setLoadingComplaints(true);
    try {
      // 1. Fetch transactions
      const txQuery = query(
        collection(db, "transactions"),
        where("customerMobile", "==", customerMobile)
      );
      const txSnap = await getDocs(txQuery);
      const txList: Transaction[] = [];
      txSnap.forEach((d) => {
        txList.push(d.data() as Transaction);
      });
      txList.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      setTransactions(txList);

      // 2. Fetch loyalty points
      const loyaltyRef = doc(db, "loyalty", customerMobile);
      const loyaltySnap = await getDoc(loyaltyRef);
      if (loyaltySnap.exists()) {
        setLoyalty(loyaltySnap.data() as Loyalty);
      } else {
        setLoyalty(null);
      }

      // 3. Fetch complaints
      const compQuery = query(
        collection(db, "complaints"),
        where("customerMobile", "==", customerMobile)
      );
      const compSnap = await getDocs(compQuery);
      const compList: Complaint[] = [];
      compSnap.forEach((d) => {
        compList.push(d.data() as Complaint);
      });
      compList.sort((a,b) => b.createdAt.localeCompare(a.createdAt));
      setComplaints(compList);

    } catch (err) {
      console.error("Error loading customer dataset:", err);
    } finally {
      setLoadingTransactions(false);
      setLoadingComplaints(false);
    }
  };

  // Submit Rating Feedback (1-5 stars)
  const handleSubmitFeedback = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeFeedbackTxn) return;
    setIsSubmittingFeedback(true);

    try {
      // Pre-calculate sentiment on client side to be instantly displayed
      let sentimentValue: "Positive" | "Neutral" | "Negative" = "Neutral";
      if (rating >= 4) sentimentValue = "Positive";
      else if (rating <= 2) sentimentValue = "Negative";

      const fbId = `FB_${activeFeedbackTxn.id}`;
      const newFeedback: Feedback = {
        id: fbId,
        transactionId: activeFeedbackTxn.id,
        customerName: activeFeedbackTxn.customerName,
        rating: Number(rating),
        comments: comments.trim(),
        sentiment: sentimentValue,
        employeeId: activeFeedbackTxn.employeeId,
        employeeName: activeFeedbackTxn.employeeName,
        createdAt: new Date().toISOString()
      };

      // Store in firestore rules mapping collection
      await setDoc(doc(db, "feedback", fbId), newFeedback);
      
      // Update local storage representation to show rated status helper
      setTransactions(prev => prev.map(t => t.id === activeFeedbackTxn.id ? { ...t, status: t.status } : t));

      setIsSubmittingFeedback(false);
      
      if (rating >= 4) {
        setShowGoogleReviewPrompt(true);
      } else {
        alert("Thank you for your valuable feedback! We continually strive to improve.");
        setActiveFeedbackTxn(null);
        setComments("");
      }
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `feedback_${activeFeedbackTxn.id}`);
    } finally {
      setIsSubmittingFeedback(false);
    }
  };

  // Raised complaints ticket helper
  const handleRaiseComplaint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!compTitle.trim() || !compDesc.trim()) {
      alert("Please fill out complete Title and Description.");
      return;
    }
    setMakingComplaint(true);

    try {
      const ticketRawId = `COMP-${Date.now().toString().slice(6,12)}`;
      const newComplaint: Complaint = {
        id: ticketRawId,
        ticketId: ticketRawId,
        customerName: transactions[0]?.customerName || "Customer",
        customerMobile: customerMobile,
        title: compTitle.trim(),
        description: compDesc.trim(),
        status: "Open",
        replies: [
          {
            senderRole: "customer",
            senderName: transactions[0]?.customerName || "Customer",
            message: compDesc.trim(),
            createdAt: new Date().toISOString()
          }
        ],
        createdAt: new Date().toISOString()
      };

      await setDoc(doc(db, "complaints", ticketRawId), newComplaint);
      setCompTitle("");
      setCompDesc("");
      fetchCustomerData();
      alert(`Ticket raised successfully! Check ID ${ticketRawId}. Status: Open.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, "complaints");
    } finally {
      setMakingComplaint(false);
    }
  };

  // Add message chat thread response
  const handleAddChatReply = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatMessage.trim() || !activeTicketIdChat) return;

    try {
      const compRef = doc(db, "complaints", activeTicketIdChat);
      const activeObj = complaints.find(c => c.id === activeTicketIdChat);
      if (!activeObj) return;

      const newReply: ComplaintReply = {
        senderRole: "customer",
        senderName: activeObj.customerName,
        message: chatMessage.trim(),
        createdAt: new Date().toISOString()
      };

      const updatedReplies = [...activeObj.replies, newReply];
      await updateDoc(compRef, { replies: updatedReplies });
      
      setChatMessage("");
      fetchCustomerData();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div id="customer-portal-theme" className="min-h-screen bg-zinc-50 pb-12">
      
      {/* Outer Page Header */}
      <div className="bg-gradient-to-r from-indigo-900 to-indigo-950 text-white shadow-md">
        <div className="max-w-7xl mx-auto px-4 py-8 sm:px-6 lg:px-8">
          <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-3 bg-white/10 text-white rounded-2xl backdrop-blur-md border border-white/20 shadow-sm animate-pulse">
                <Compass className="w-8 h-8" />
              </div>
              <div>
                <span className="text-indigo-400 font-bold uppercase tracking-wider text-[10px] block">
                  Digital Service Center Seva Portal
                </span>
                <h1 className="text-2xl font-black text-white leading-tight">Welcome, Citizen Client</h1>
                <p className="text-xs text-zinc-300 mt-1">Mobile Ledger Account: {customerMobile}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={fetchCustomerData}
                className="px-3.5 py-2 hover:bg-white/10 text-white rounded-lg text-xs font-bold border border-white/10 transition-colors cursor-pointer flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" /> Synchronize Status
              </button>
              <button
                onClick={onLogout}
                className="px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold transition-colors cursor-pointer flex items-center gap-1"
              >
                <LogOut className="w-3.5 h-3.5" /> Leaving Panel
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Main Container Section */}
      <div className="max-w-7xl mx-auto px-4 mt-8 sm:px-6 lg:px-8 grid grid-cols-1 lg:grid-cols-12 gap-8">
        
        {/* Left column navigation bar (Bento structure) */}
        <div className="lg:col-span-3 space-y-4">
          <div className="bg-white border border-zinc-200 rounded-xl overflow-hidden shadow-xs">
            <div className="bg-zinc-50 border-b border-zinc-100 px-4 py-3">
              <h3 className="font-bold text-zinc-900 text-xs uppercase tracking-wider">My Seva Navigation</h3>
            </div>
            
            <nav className="p-2 space-y-1">
              <button
                onClick={() => setActivePortalTab("services")}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                  activePortalTab === "services" 
                    ? "bg-indigo-600 text-white" 
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                <span className="flex items-center gap-2"><Clock className="w-4 h-4" /> Application History</span>
                <span className="px-1.5 py-0.5 roundedbg-current text-[10px] bg-indigo-500/10 font-bold">{transactions.length}</span>
              </button>

              <button
                onClick={() => setActivePortalTab("loyalty")}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                  activePortalTab === "loyalty" 
                    ? "bg-indigo-600 text-white" 
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                <span className="flex items-center gap-2"><Award className="w-4 h-4" /> Loyalty Club Benefits</span>
                {loyalty && <span className="text-[10px] font-mono font-bold bg-amber-500/10 text-amber-600 px-2 rounded">{loyalty.points} Pts</span>}
              </button>

              <button
                onClick={() => setActivePortalTab("complaints")}
                className={`w-full text-left px-3 py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-between cursor-pointer ${
                  activePortalTab === "complaints" 
                    ? "bg-indigo-600 text-white" 
                    : "text-zinc-600 hover:bg-zinc-100"
                }`}
              >
                <span className="flex items-center gap-2"><MessageCircle className="w-4 h-4" /> Complaint Support tickets</span>
                <span className="text-[10px] bg-zinc-100 text-zinc-600 font-bold px-1.5 py-0.5 rounded-full">{complaints.length}</span>
              </button>
            </nav>
          </div>

          {/* Loyalty details preview cards */}
          <div className="bg-amber-50 pr-4 pl-4 pt-5 pb-5 border border-amber-200 rounded-xl space-y-3">
            <div className="flex items-center gap-2 text-amber-900 font-bold text-xs uppercase tracking-wider">
              <Gift className="w-5 h-5 text-amber-700" /> Reward Tier
            </div>
            {loyalty ? (
              <div className="space-y-1">
                <div className="text-2xl font-black text-amber-900 font-mono">{loyalty.points} Pts</div>
                <p className="text-[11px] text-amber-800">
                  You successfully verified <strong className="text-amber-950">{loyalty.serviceCount} applications</strong>. Red_eem points next time with Operator!
                </p>
              </div>
            ) : (
              <div className="space-y-1">
                <div className="text-lg font-bold text-amber-950">No points yet</div>
                <p className="text-[10px] text-amber-800">
                  Complete your first catalog request to acquire immediate loyalty credit!
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Right column main viewport workspace */}
        <div className="lg:col-span-9 bg-white rounded-xl border border-zinc-200 p-6 min-h-[460px] shadow-xs">
          
          {/* TAB: Application Tracker */}
          {activePortalTab === "services" && (
            <div>
              <div className="border-l-4 border-indigo-600 pl-3 mb-6">
                <h3 className="font-bold text-zinc-900 text-base">Application Tracker & Invoices</h3>
                <p className="text-xs text-zinc-500">Live timeline matching application reference records from database</p>
              </div>

              {loadingTransactions ? (
                <div className="py-8 text-center text-xs text-zinc-500 animate-pulse">Syncing transactions live...</div>
              ) : transactions.length === 0 ? (
                <div className="py-12 text-center text-zinc-500 text-xs border border-dashed rounded-xl">
                  <Eye className="w-10 h-10 text-zinc-300 mx-auto mb-2" />
                  No record found matching mobile {customerMobile} within database directory. Make sure staff has registered your current visit profile details.
                </div>
              ) : (
                <div className="space-y-6">
                  {transactions.map((txn, index) => (
                    <div 
                      key={txn.id} 
                      className="p-5 border border-zinc-200 hover:border-zinc-300 transition-all rounded-xl shadow-xs space-y-4"
                    >
                      {/* Top bar header */}
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-zinc-100 pb-3">
                        <div>
                          <span className="text-[10px] uppercase font-bold text-zinc-400">Transaction ID</span>
                          <h4 className="font-mono font-bold text-sm text-zinc-900">{txn.id}</h4>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider flex items-center gap-1 ${
                            txn.status === "Completed" 
                              ? "bg-emerald-50 text-emerald-700 border border-emerald-100" 
                              : txn.status === "In Progress"
                                ? "bg-blue-50 text-blue-700 border border-blue-100 animate-pulse"
                                : "bg-amber-50 text-amber-700 border border-amber-100 animate-bounce"
                          }`}>
                            {txn.status === "Completed" ? <CheckCircle2 className="w-3.5 h-3.5" /> : <Clock className="w-3.5 h-3.5" />}
                            {txn.status}
                          </span>

                          <button
                            onClick={() => setViewedReceiptTxn(txn)}
                            className="p-1 px-3 bg-zinc-100 hover:bg-zinc-200 text-zinc-800 rounded-md text-xs font-bold transition-all cursor-pointer flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" /> Receipt
                          </button>
                        </div>
                      </div>

                      {/* Info grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
                        <div>
                          <p className="text-zinc-500 font-medium">Service Requested</p>
                          <strong className="text-zinc-900 mt-1 block text-sm">{txn.serviceName}</strong>
                        </div>
                        <div>
                          <p className="text-zinc-500 font-medium font-sans">Payment Summary</p>
                          <strong className="text-zinc-900 mt-1 block">₹{txn.serviceCharge}</strong>
                        </div>
                        <div>
                          <p className="text-zinc-500 font-medium">Logged Operator</p>
                          <strong className="text-zinc-900 mt-1 block">{txn.employeeName}</strong>
                        </div>
                      </div>

                      {/* Linear timeline */}
                      <div className="pt-2">
                        <div className="relative w-full max-w-sm flex items-center justify-between text-[11px] font-bold text-zinc-500">
                          {/* absolute connector line */}
                          <div className="absolute left-[5%] right-[5%] top-1/2 -translate-y-1/2 h-1 bg-zinc-200 -z-10">
                            <div 
                              className="h-full bg-indigo-600 transition-all duration-500" 
                              style={{ width: txn.status === "Completed" ? "100%" : txn.status === "In Progress" ? "50%" : "5%" }}
                            />
                          </div>
                          
                          <div className="flex flex-col items-center">
                            <div className="w-6 h-6 rounded-full bg-indigo-600 text-white flex items-center justify-center text-[10px] shadow-sm">1</div>
                            <span className="mt-1 text-indigo-800">Pending</span>
                          </div>

                          <div className="flex flex-col items-center">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] shadow-sm ${
                              txn.status !== "Pending" ? "bg-indigo-600 text-white" : "bg-white border-2 border-zinc-200"
                            }`}>2</div>
                            <span className={txn.status !== "Pending" ? "mt-1 text-indigo-800" : "mt-1"}>In Progress</span>
                          </div>

                          <div className="flex flex-col items-center">
                            <div className={`w-6 h-6 rounded-full flex items-center justify-center text-[10px] shadow-sm ${
                              txn.status === "Completed" ? "bg-emerald-600 text-white animate-scale-up" : "bg-white border-2 border-zinc-200"
                            }`}>3</div>
                            <span className={txn.status === "Completed" ? "mt-1 text-emerald-800 font-bold" : "mt-1"}>Completed</span>
                          </div>
                        </div>
                      </div>

                      {/* Request instant feedback prompt after completion */}
                      {txn.status === "Completed" && (
                        <div className="bg-indigo-50 border border-indigo-100 rounded-lg p-3.5 flex items-center justify-between gap-3 text-xs">
                          <div>
                            <p className="font-bold text-indigo-950 flex items-center gap-1">
                              <Star className="w-4 h-4 text-amber-500 fill-amber-400" /> Share your service feedback!
                            </p>
                            <p className="text-zinc-600 mt-1">Reviewing your visit helps us keep the service center compliant and satisfying.</p>
                          </div>
                          
                          <button
                            onClick={() => {
                              setActiveFeedbackTxn(txn);
                            }}
                            className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white font-bold rounded-lg transition-colors cursor-pointer text-xs shrink-0"
                          >
                            Submit Review
                          </button>
                        </div>
                      )}

                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* TAB: Loyalty information and tiers */}
          {activePortalTab === "loyalty" && (
            <div className="space-y-6">
              <div className="border-l-4 border-indigo-600 pl-3">
                <h3 className="font-bold text-zinc-900 text-base">Loyalty Club Perks</h3>
                <p className="text-xs text-zinc-500">How reward points work and available catalog discounts</p>
              </div>

              <div className="p-5 border bg-zinc-50/50 rounded-xl space-y-3">
                <h4 className="font-bold text-zinc-900 text-sm">My Points Standings</h4>
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-indigo-100 text-indigo-600 rounded-full flex items-center justify-center font-bold">
                    <Award className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-xs text-zinc-500">Awaiting Red_emption Balance</span>
                    <strong className="text-xl font-bold font-mono text-indigo-900 block">{loyalty?.points || 0} Points</strong>
                  </div>
                </div>

                <div className="p-3.5 bg-white border border-zinc-200 rounded-xl text-xs space-y-1.5 leading-relaxed text-zinc-650">
                  <p>🔹 <strong>Points conversion rate:</strong> 10 Loyalty Points = ₹10 Flat cash credit voucher.</p>
                  <p>🔹 <strong>How to claim:</strong> Present your mobile phone on the desk during service charge checks. The operator will enter a discount matching your status balance.</p>
                  <p>🔹 <strong>Milestone award:</strong> Earn 50 Points and climb to Silver Tier to unlock completely free passport booking checks!</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="p-4 border rounded-xl shadow-xs space-y-2">
                  <strong className="text-zinc-950 font-bold text-xs uppercase tracking-wider block text-indigo-505">Tier level status</strong>
                  <div className="text-xl font-black text-zinc-900 font-sans">
                    {Number(loyalty?.points || 0) >= 100 ? "Gold Platinum Member" : Number(loyalty?.points || 0) >= 30 ? "Silver Member Status" : "Standard Seva Client"}
                  </div>
                  <p className="text-[11px] text-zinc-500">Climb up point levels to achieve priority registration lanes!</p>
                </div>
                <div className="p-4 border rounded-xl shadow-xs space-y-2">
                  <strong className="text-zinc-950 font-bold text-xs uppercase tracking-wider block">Service history count</strong>
                  <div className="text-xl font-black text-zinc-900 font-sans">{loyalty?.serviceCount || 0} Successful visits</div>
                  <p className="text-[11px] text-zinc-500">Automatic validation database tracking repeat registrations.</p>
                </div>
              </div>
            </div>
          )}

          {/* TAB: Dispute and Complaint Tickets */}
          {activePortalTab === "complaints" && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              
              {/* Left Column: Complaint ticket intake form */}
              <div className="lg:col-span-5 space-y-4">
                <div className="border-l-4 border-indigo-600 pl-3">
                  <h3 className="font-bold text-zinc-900 text-sm">Submit New Support Ticket</h3>
                  <p className="text-xs text-zinc-500">Issues regarding delays, mistakes, or billing disputes</p>
                </div>

                <form onSubmit={handleRaiseComplaint} className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                      Support Subject Title
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="e.g. Passport submission delay"
                      value={compTitle}
                      onChange={(e) => setCompTitle(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1">
                      Description of issue
                    </label>
                    <textarea
                      required
                      rows={5}
                      placeholder="Provide application reference ID, service date, charge values and details of failure..."
                      value={compDesc}
                      onChange={(e) => setCompDesc(e.target.value)}
                      className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                    />
                  </div>

                  <button
                    type="submit"
                    disabled={makingComplaint}
                    className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                  >
                    {makingComplaint ? "Opening Ticket..." : "File Complaint"}
                  </button>
                </form>
              </div>

              {/* Right Column: Complaint ticket tracker & Chat lists */}
              <div className="lg:col-span-7 space-y-4">
                <div className="border-l-4 border-zinc-700 pl-3">
                  <h3 className="font-bold text-zinc-900 text-sm">Dispute Register & Chat</h3>
                  <p className="text-xs text-zinc-500">Select any ticket to chat with the operator in real-time</p>
                </div>

                {loadingComplaints ? (
                  <div className="text-center p-4 text-xs text-zinc-500 animate-pulse">Syncing tickets database...</div>
                ) : complaints.length === 0 ? (
                  <p className="text-xs text-zinc-500 border border-dashed rounded-lg p-6 text-center">
                    No support tickets found registered under your phone account.
                  </p>
                ) : (
                  <div className="space-y-3">
                    {complaints.map((c) => (
                      <div 
                        key={c.id} 
                        className={`p-3 rounded-lg border transition-all text-xs cursor-pointer ${
                          activeTicketIdChat === c.id 
                            ? "bg-zinc-50 border-indigo-500 ring-1 ring-indigo-500" 
                            : "bg-white border-zinc-200 hover:border-zinc-300"
                        }`}
                        onClick={() => setActiveTicketIdChat(c.id)}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono font-bold text-zinc-900">{c.ticketId}</span>
                          <span className={`px-2 py-0.5 rounded-full text-[9px] uppercase font-bold ${
                            c.status === "Resolved" || c.status === "Closed"
                              ? "bg-emerald-50 text-emerald-700 border"
                              : "bg-amber-50 text-amber-700 border border-amber-200"
                          }`}>
                            {c.status}
                          </span>
                        </div>
                        <h4 className="font-bold text-zinc-900 mt-1 block">{c.title}</h4>
                        <p className="text-zinc-500 mt-0.5 line-clamp-2">{c.description}</p>
                        
                        {/* Nested interactive chat module */}
                        {activeTicketIdChat === c.id && (
                          <div id="nested-support-chat" className="mt-3 border-t border-zinc-200 pt-3 space-y-3" onClick={(e) => e.stopPropagation()}>
                            <div className="max-h-40 overflow-y-auto space-y-2 p-2 bg-zinc-100/50 rounded-lg">
                              {c.replies.map((r, rIdx) => (
                                <div 
                                  key={rIdx} 
                                  className={`p-2 rounded-lg max-w-[85%] ${
                                    r.senderRole === "customer" 
                                      ? "bg-indigo-600 text-white ml-auto" 
                                      : "bg-zinc-200 text-zinc-800 mr-auto"
                                  }`}
                                >
                                  <div className="text-[9px] opacity-75 font-bold mb-0.5">{r.senderName} ({r.senderRole})</div>
                                  <p className="text-xs leading-relaxed">{r.message}</p>
                                </div>
                              ))}
                            </div>
                            
                            <form onSubmit={handleAddChatReply} className="flex gap-1.5">
                              <input
                                type="text"
                                required
                                placeholder="Write reply to center manager..."
                                value={chatMessage}
                                onChange={(e) => setChatMessage(e.target.value)}
                                className="flex-1 bg-white border border-zinc-300 rounded-lg px-2.5 py-1 text-xs"
                              />
                              <button
                                type="submit"
                                className="p-1 px-3 bg-indigo-600 text-white hover:bg-indigo-700 transition-colors rounded-lg font-bold text-[10px]"
                              >
                                <Send className="w-3.5 h-3.5" />
                              </button>
                            </form>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* FEEDBACK INTAKE MODAL */}
      {activeFeedbackTxn && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md p-6 border space-y-4">
            
            <div className="text-center">
              <div className="w-12 h-12 bg-amber-50 text-amber-500 rounded-full flex items-center justify-center mx-auto mb-2">
                <Star className="w-6 h-6 fill-amber-400" />
              </div>
              <h3 className="font-bold text-zinc-950 text-base">Rate our CSC Services</h3>
              <p className="text-xs text-zinc-500 mt-1">Transaction Ref: {activeFeedbackTxn.id}</p>
            </div>

            <form onSubmit={handleSubmitFeedback} className="space-y-4">
              <div className="flex justify-center gap-1.5">
                {[1, 2, 3, 4, 5].map((star) => (
                  <button
                    key={star}
                    type="button"
                    onClick={() => setRating(star)}
                    className="p-1 text-zinc-300 hover:text-amber-500 hover:scale-115 transition-all cursor-pointer"
                  >
                    <Star className={`w-8 h-8 ${star <= rating ? "text-amber-500 fill-amber-400" : ""}`} />
                  </button>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 uppercase mb-1 text-left">
                  Comments & Suggestions
                </label>
                <textarea
                  required
                  rows={3}
                  placeholder="Tell us what you liked, or where the staff could improve..."
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  className="w-full text-xs p-2.5 rounded-lg border border-zinc-300 focus:ring-1 focus:ring-indigo-500"
                />
              </div>

              <div className="flex gap-2">
                <button
                  type="submit"
                  disabled={isSubmittingFeedback}
                  className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  {isSubmittingFeedback ? "Submitting..." : "Submit Review"}
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFeedbackTxn(null)}
                  className="flex-1 py-2 border border-zinc-200 text-zinc-700 rounded-lg text-xs font-semibold hover:bg-zinc-50 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* COMPLIANT GOOGLE REVIEW BOOSTER PORTAL */}
      {showGoogleReviewPrompt && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-sm p-6 text-center space-y-4 border border-zinc-100">
            <div className="w-12 h-12 bg-emerald-50 text-emerald-600 rounded-full flex items-center justify-center mx-auto">
              <Sparkles className="w-6 h-6 animate-pulse" />
            </div>
            
            <h3 className="font-bold text-zinc-950 text-base">You rate us 5 Stars! ⭐</h3>
            <p className="text-xs text-zinc-650 leading-relaxed">
              We are delighted to learn that our front-desk operator <strong className="text-zinc-900">{activeFeedbackTxn?.employeeName}</strong> served you with excellence!
            </p>
            <p className="text-xs text-zinc-500 font-medium">
              Would you take 10 seconds to share this same review on Google to help other citizens find us?
            </p>

            <div className="flex flex-col gap-2">
              <a
                href="https://google.com/search?q=vijayalux+digital+csc+seva+center"
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  // Track simple simulation conversion rating
                  setShowGoogleReviewPrompt(false);
                  setActiveFeedbackTxn(null);
                  setComments("");
                  alert("Thank you! Review redirect launched. Visit loyalty perks tab to see bonus rewards.");
                }}
                className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold block transition-colors"
              >
                ⭐⭐ Yes, Write on Google Review! ⭐⭐
              </a>
              <button
                type="button"
                onClick={() => {
                  setShowGoogleReviewPrompt(false);
                  setActiveFeedbackTxn(null);
                  setComments("");
                }}
                className="w-full py-2 border border-zinc-200 text-zinc-700 hover:bg-zinc-50 rounded-lg text-xs font-semibold cursor-pointer"
              >
                No, maybe later
              </button>
            </div>
          </div>
        </div>
      )}

      {/* THERMAL SLIP INVOICE BILL PREVIEW */}
      {viewedReceiptTxn && (
        <ThermalReceipt
          transaction={viewedReceiptTxn}
          onClose={() => setViewedReceiptTxn(null)}
        />
      )}

    </div>
  );
}
