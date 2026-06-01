import React, { useState, useEffect } from "react";
import { Check, QrCode, AlertCircle, Smartphone, Bell, ShieldAlert } from "lucide-react";
import { Transaction } from "../types";

interface UPIGatewaySimulatorProps {
  transaction: Transaction;
  onPaymentSuccess: (upiTxnId: string, upiApp: string) => void;
  onClose: () => void;
}

export default function UPIGatewaySimulator({ transaction, onPaymentSuccess, onClose }: UPIGatewaySimulatorProps) {
  const [selectedApp, setSelectedApp] = useState<string>("PhonePe");
  const [isSimulatingPayment, setIsSimulatingPayment] = useState<boolean>(false);
  const [paymentStep, setPaymentStep] = useState<"qr" | "scanned" | "authorized" | "captured">("qr");
  const [simulatedTxnId, setSimulatedTxnId] = useState<string>("");
  const [notificationBanner, setNotificationBanner] = useState<{
    show: boolean;
    app: string;
    amount: number;
    message: string;
  } | null>(null);

  const apps = [
    { name: "PhonePe", color: "bg-purple-600 text-white", logo: "PP" },
    { name: "Google Pay", color: "bg-blue-600 text-white", logo: "GPay" },
    { name: "Paytm", color: "bg-sky-500 text-white", logo: "Paytm" },
    { name: "BharatPe", color: "bg-indigo-900 text-white", logo: "BP" },
  ];

  // Auto generate UPI Txn ID
  useEffect(() => {
    const randomTxn = `TXN${Date.now()}${Math.floor(1000 + Math.random() * 9000)}`;
    setSimulatedTxnId(randomTxn);
  }, []);

  const handleSimulateScan = () => {
    setPaymentStep("scanned");
  };

  const handleAuthorizePayment = () => {
    setIsSimulatingPayment(true);
    setTimeout(() => {
      setIsSimulatingPayment(false);
      setPaymentStep("authorized");
      
      // Trigger auto-capture push notification simulation
      setNotificationBanner({
        show: true,
        app: selectedApp,
        amount: transaction.serviceCharge,
        message: `Notification Captured: ₹${transaction.serviceCharge} received from ${transaction.customerName} on ${selectedApp} via Business SDK Parser.`
      });

      // Auto-transition to final captured state after a delay
      setTimeout(() => {
        setPaymentStep("captured");
        // Pass info up
        onPaymentSuccess(simulatedTxnId, selectedApp);
      }, 3000);
    }, 1500);
  };

  return (
    <div id="upi-gateway-container" className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50">
      {/* Visual Notification Alert floating on top */}
      {notificationBanner?.show && (
        <div id="simulated-payment-notification" className="absolute top-4 left-1/2 -translate-x-1/2 bg-slate-900 border border-emerald-500 text-white rounded-lg shadow-2xl p-4 flex items-start gap-3 w-full max-w-md animate-bounce">
          <div className="p-2 bg-emerald-500/10 text-emerald-400 rounded-full">
            <Bell className="w-5 h-5 animate-pulse" />
          </div>
          <div className="flex-1">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">
                System Auto-Capture Status
              </span>
              <span className="text-[10px] text-zinc-400">Just Now</span>
            </div>
            <p className="text-sm font-semibold mt-1">{notificationBanner.message}</p>
            <div className="text-xs text-zinc-400 mt-1 flex items-center gap-1">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
              Ledger synchronized instantly.
            </div>
          </div>
        </div>
      )}

      <div id="upi-modal-body" className="bg-white rounded-2xl shadow-xl w-full max-w-4xl overflow-hidden grid grid-cols-1 md:grid-cols-12">
        
        {/* Left Side: Merchant QR & Details */}
        <div className="p-6 md:col-span-7 border-b md:border-b-0 md:border-r border-zinc-100 flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-2 mb-4">
              <div className="p-2 bg-indigo-50 text-indigo-600 rounded-lg">
                <QrCode className="w-6 h-6" />
              </div>
              <div>
                <h3 className="font-bold text-zinc-900">CSC UPI Payment Portal</h3>
                <p className="text-xs text-zinc-500">Real-time payment generation & gateway sync</p>
              </div>
            </div>

            <div className="bg-zinc-50 rounded-xl p-4 mb-5 border border-zinc-100 text-sm">
              <div className="flex justify-between py-1 text-zinc-500">
                <span>Customer</span>
                <span className="font-medium text-zinc-900">{transaction.customerName} ({transaction.customerMobile})</span>
              </div>
              <div className="flex justify-between py-1 text-zinc-500">
                <span>Service Type</span>
                <span className="font-medium text-zinc-900">{transaction.serviceName}</span>
              </div>
              <div className="flex justify-between py-1 text-zinc-500">
                <span>Service Charge</span>
                <span className="font-medium text-zinc-900">₹{transaction.serviceCharge.toFixed(2)}</span>
              </div>
              <div className="flex justify-between py-1 text-zinc-500 border-t border-dashed border-zinc-200 mt-2 pt-2">
                <span className="font-semibold text-zinc-900">Amount Due</span>
                <span className="font-bold text-indigo-600 text-md">₹{transaction.serviceCharge.toFixed(2)}</span>
              </div>
            </div>

            {/* Simulated Dynamic QR Code */}
            <div className="flex flex-col items-center justify-center p-4 border-2 border-zinc-100 rounded-2xl bg-white mb-4">
              {paymentStep === "qr" ? (
                <>
                  <div className="relative p-3 bg-zinc-50 rounded-lg border border-zinc-200">
                    {/* Simulated elegant QR pixels with SVG */}
                    <svg className="w-44 h-44 text-zinc-900" viewBox="0 0 100 100" fill="currentColor">
                      <rect x="0" y="0" width="25" height="25" />
                      <rect x="5" y="5" width="15" height="15" fill="white" />
                      <rect x="9" y="9" width="7" height="7" />
                      <rect x="75" y="0" width="25" height="25" />
                      <rect x="80" y="5" width="15" height="15" fill="white" />
                      <rect x="84" y="9" width="7" height="7" />
                      <rect x="0" y="75" width="25" height="25" />
                      <rect x="5" y="80" width="15" height="15" fill="white" />
                      <rect x="9" y="84" width="7" height="7" />
                      {/* Random pixels */}
                      <rect x="40" y="10" width="5" height="5" />
                      <rect x="50" y="20" width="10" height="5" />
                      <rect x="30" y="40" width="15" height="10" />
                      <rect x="60" y="50" width="5" height="15" />
                      <rect x="45" y="70" width="15" height="5" />
                      <rect x="80" y="40" width="10" height="10" />
                      <rect x="40" y="80" width="5" height="15" />
                      <rect x="55" y="30" width="5" height="5" />
                      <rect x="20" y="20" width="5" height="10" />
                      <rect x="10" y="50" width="5" height="5" />
                      {/* Center logo indicator */}
                      <rect x="40" y="40" width="20" height="20" fill="white" />
                      <circle cx="50" cy="50" r="6" fill="#4f46e5" />
                    </svg>
                  </div>
                  <p className="text-xs text-zinc-500 mt-3 flex items-center gap-1.5 bg-zinc-100 px-3 py-1 rounded-full text-center">
                    <span className="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-ping"></span>
                    Scan using high-security UPI Apps to complete payment
                  </p>
                </>
              ) : paymentStep === "scanned" ? (
                <div className="py-8 text-center flex flex-col items-center justify-center">
                  <Smartphone className="w-16 h-16 text-zinc-400 mb-2 animate-bounce animate-duration-1000" />
                  <p className="font-semibold text-zinc-900">QR Scanned successfully!</p>
                  <p className="text-xs text-zinc-500 max-w-xs mt-1">Waiting for customer authorization in their mobile wallet</p>
                </div>
              ) : paymentStep === "authorized" ? (
                <div className="py-8 text-center flex flex-col items-center justify-center text-emerald-600">
                  <div className="w-16 h-16 rounded-full bg-emerald-50 flex items-center justify-center mb-2">
                    <Check className="w-8 h-8 text-emerald-600 animate-scale-up" />
                  </div>
                  <p className="font-bold text-lg">Authorizing Payment...</p>
                  <p className="text-xs text-zinc-500 max-w-xs mt-1">Capturing business notification push event...</p>
                </div>
              ) : (
                <div className="py-8 text-center flex flex-col items-center justify-center text-emerald-600">
                  <div className="w-16 h-16 rounded-full bg-emerald-500 text-white flex items-center justify-center mb-2">
                    <Check className="w-9 h-9" />
                  </div>
                  <p className="font-bold text-lg text-zinc-900">Payment Capture Confirmed</p>
                  <p className="text-xs text-emerald-600 font-semibold mt-1">Transaction logged into Google Cloud Firestore</p>
                </div>
              )}
            </div>

            <div className="flex gap-2 text-[11px] text-zinc-500 bg-amber-50 p-3 rounded-lg border border-amber-200">
              <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0" />
              <div>
                <span className="font-bold text-amber-800">Compliance & Trust Notice:</span> Standard third-party apps do not expose device SMS directly. We demonstrate an enterprise business webhook notification hook matching API standards of BharatPe & PhonePe Business API.
              </div>
            </div>
          </div>

          <button
            onClick={onClose}
            className="mt-4 w-full py-2 border border-zinc-200 rounded-lg text-zinc-700 hover:bg-zinc-50 transition-colors text-sm font-semibold cursor-pointer"
          >
            Cancel Payment Simulation
          </button>
        </div>

        {/* Right Side: Interactive Simulator Control Centre */}
        <div className="p-6 md:col-span-5 bg-zinc-900 text-white flex flex-col justify-between">
          <div>
            <h4 className="font-bold text-indigo-400 mb-1 tracking-wide uppercase text-xs">Simulator Console</h4>
            <h3 className="text-lg font-bold mb-4">Customer Handset Sandbox</h3>
            <p className="text-xs text-zinc-400 mb-5">
              Interact as the customer here to simulate standard actions on their smartphone.
            </p>

            <div className="bg-zinc-800 rounded-xl p-4 border border-zinc-700/60 mb-5">
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-2">
                1. Select Wallet App
              </label>
              <div className="grid grid-cols-2 gap-2">
                {apps.map((app) => (
                  <button
                    key={app.name}
                    onClick={() => {
                      if (paymentStep === "qr") setSelectedApp(app.name);
                    }}
                    disabled={paymentStep !== "qr"}
                    className={`flex items-center gap-2 p-2 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                      selectedApp === app.name
                        ? "bg-indigo-600 border-indigo-400 text-white"
                        : "bg-zinc-900 border-zinc-700 text-zinc-400 hover:text-white"
                    } ${paymentStep !== "qr" ? "opacity-50 cursor-not-allowed" : ""}`}
                  >
                    <span className="w-4 h-4 rounded px-1 flex items-center justify-center text-[8px] bg-white/20">
                      {app.logo}
                    </span>
                    {app.name}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-zinc-800 rounded-xl p-4 border border-zinc-700/60 mb-4">
              <label className="block text-xs font-semibold text-zinc-300 uppercase mb-2">
                2. Run Action Flow
              </label>

              {paymentStep === "qr" && (
                <button
                  onClick={handleSimulateScan}
                  className="w-full py-2.5 bg-indigo-500 text-white rounded-lg font-bold text-xs hover:bg-indigo-600 transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Smartphone className="w-4 h-4" /> Simulate Customer Scanning QR
                </button>
              )}

              {paymentStep === "scanned" && (
                <div className="space-y-2">
                  <div className="text-xs text-amber-400 p-2 bg-amber-500/10 border border-amber-500/30 rounded-lg flex items-center gap-1.5">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    Interactive: Authorize payment on mock wallet
                  </div>
                  <button
                    onClick={handleAuthorizePayment}
                    disabled={isSimulatingPayment}
                    className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg font-bold text-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isSimulatingPayment ? "Authorizing via UPI Secure PIN..." : "Pay ₹" + transaction.serviceCharge + " instantly"}
                  </button>
                </div>
              )}

              {paymentStep === "authorized" && (
                <div className="text-center p-4">
                  <div className="spinner border-2 border-indigo-400 border-t-transparent w-6 h-6 rounded-full animate-spin mx-auto mb-2"></div>
                  <p className="text-xs text-zinc-300">Listening to incoming merchant broadcast...</p>
                </div>
              )}

              {paymentStep === "captured" && (
                <div className="bg-emerald-950/40 border border-emerald-900 text-emerald-400 rounded-lg p-3 text-xs flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 font-bold">
                    <Check className="w-4 h-4" /> AUTOMATICALLY RECORDED
                  </div>
                  <div>
                    <p className="text-zinc-400">Captured payment of <strong className="text-white">₹{transaction.serviceCharge}</strong></p>
                    <p className="text-zinc-400">App: <strong className="text-white">{selectedApp}</strong></p>
                    <p className="text-zinc-400">Txn ID: <strong className="font-mono text-white text-[10px]">{simulatedTxnId}</strong></p>
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="text-[10px] text-zinc-500 border-t border-zinc-800 pt-4">
            Authorized merchant loop matching. In development console preview, standard network events are piped through the local API layers.
          </div>
        </div>
      </div>
    </div>
  );
}
