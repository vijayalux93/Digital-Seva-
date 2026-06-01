import React, { useEffect, useRef, useState } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { 
  X, Camera, CameraOff, AlertCircle, CheckCircle2, QrCode, ArrowRight,
  Plus, Sparkles, RefreshCw, Layers, ShieldCheck, Mail, Info, Trash2, ShoppingBag, Landmark
} from "lucide-react";
import { InventoryItem } from "../types";
import { db } from "../firebase";
import { doc, setDoc, updateDoc, getDoc } from "firebase/firestore";

interface QRScannerModalProps {
  isOpen: boolean;
  onClose: () => void;
  inventory: InventoryItem[];
  fetchEverything: () => void;
  // A callback if the parent wants to auto-fill the form instead of doing direct DB persistence
  onPrefillForm?: (name: string, minReq: number, stockIn: number, stockOut: number) => void;
  isEmployeeView?: boolean;
  employeeId?: string;
  employeeName?: string;
}

export default function QRScannerModal({ 
  isOpen, 
  onClose, 
  inventory, 
  fetchEverything,
  onPrefillForm,
  isEmployeeView = false,
  employeeId = "",
  employeeName = ""
}: QRScannerModalProps) {
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [parsedItem, setParsedItem] = useState<{
    id?: string;
    name: string;
    minRequired: number;
    stockIn: number;
    stockOut: number;
    isExisting: boolean;
    existingItemReference?: InventoryItem;
  } | null>(null);

  const [simulatedPayload, setSimulatedPayload] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [successMsg, setSuccessMsg] = useState<string>("");
  const [processing, setProcessing] = useState(false);

  // Employee-specific Quick Sale Form states
  const [salePrice, setSalePrice] = useState<number>(50);
  const [custName, setCustName] = useState<string>("");
  const [custMobile, setCustMobile] = useState<string>("");
  const [payMode, setPayMode] = useState<"Cash" | "Card" | "UPI">("Cash");

  const readerId = "qr-reader-elem";
  const scannerInstanceRef = useRef<Html5Qrcode | null>(null);

  // Stop scanning on clean up
  useEffect(() => {
    return () => {
      stopCameraScanner();
    };
  }, []);

  const stopCameraScanner = async () => {
    if (scannerInstanceRef.current) {
      if (scannerInstanceRef.current.isScanning) {
        try {
          await scannerInstanceRef.current.stop();
        } catch (err) {
          console.error("Failed to stop scanner cleanly:", err);
        }
      }
      scannerInstanceRef.current = null;
    }
    setIsScanning(false);
  };

  const startCameraScanner = async () => {
    setErrorMsg("");
    setScanResult(null);
    setParsedItem(null);
    setIsScanning(true);

    try {
      // Ensure any current is cleared
      await stopCameraScanner();

      const scanner = new Html5Qrcode(readerId);
      scannerInstanceRef.current = scanner;

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: (width, height) => {
            const size = Math.min(width, height) * 0.7;
            return { width: size, height: size };
          }
        },
        (decodedText) => {
          handleSuccessfulScan(decodedText);
          stopCameraScanner();
        },
        () => {
          // Silent verbose scanner matching errors
        }
      );
    } catch (err: any) {
      console.warn("Camera scan initiation failure:", err);
      setErrorMsg(
        err?.message || 
        "Webcam request denied or unavailable. Please use the interactive 'QR Scanner simulator' beneath to test QR capture easily."
      );
      setIsScanning(false);
    }
  };

  // Process any scanned string (from webcam or simulator)
  const handleSuccessfulScan = (rawText: string) => {
    setScanResult(rawText);
    setErrorMsg("");
    setSuccessMsg("QR code captured!");

    try {
      // Try parsing as JSON first
      if (rawText.trim().startsWith("{") && rawText.trim().endsWith("}")) {
        const decoded = JSON.parse(rawText);
        if (decoded.name) {
          const matchedItem = inventory.find(
            (i) => i.id === decoded.id || i.name.toLowerCase() === decoded.name.toLowerCase()
          );

          setParsedItem({
            id: decoded.id || matchedItem?.id,
            name: decoded.name,
            minRequired: typeof decoded.minRequired === "number" ? decoded.minRequired : 10,
            stockIn: typeof decoded.stockIn === "number" ? decoded.stockIn : 10,
            stockOut: typeof decoded.stockOut === "number" ? decoded.stockOut : 0,
            isExisting: !!matchedItem,
            existingItemReference: matchedItem
          });
          return;
        }
      }

      // If it's a plain product ID or simple string
      const trimmedText = rawText.trim();
      const existingById = inventory.find((i) => i.id === trimmedText);
      const existingByName = inventory.find((i) => i.name.toLowerCase() === trimmedText.toLowerCase());
      const foundMatch = existingById || existingByName;

      if (foundMatch) {
        setParsedItem({
          id: foundMatch.id,
          name: foundMatch.name,
          minRequired: foundMatch.minRequired,
          stockIn: foundMatch.stockIn,
          stockOut: foundMatch.stockOut,
          isExisting: true,
          existingItemReference: foundMatch
        });
      } else {
        // Assume clean plain text template scan for a new item
        setParsedItem({
          id: trimmedText.startsWith("INV") ? trimmedText : `INV${Date.now()}`,
          name: trimmedText,
          minRequired: 10,
          stockIn: 5,
          stockOut: 0,
          isExisting: false
        });
      }
    } catch (err) {
      console.error("Error analyzing QR payload:", err);
      // Fallback
      setParsedItem({
        id: `INV${Date.now()}`,
        name: rawText,
        minRequired: 10,
        stockIn: 1,
        stockOut: 0,
        isExisting: false
      });
    }
  };

  // Immediate DB insertion / quick update
  const handleApplyImport = async () => {
    if (!parsedItem) return;
    setProcessing(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const itemId = parsedItem.id || `INV${Date.now()}`;
      
      const itemToSave: InventoryItem = {
        id: itemId,
        name: parsedItem.name,
        stockIn: parsedItem.stockIn,
        stockOut: parsedItem.stockOut,
        minRequired: parsedItem.minRequired,
        createdAt: parsedItem.existingItemReference?.createdAt || new Date().toISOString()
      };

      await setDoc(doc(db, "inventory", itemId), itemToSave);
      setSuccessMsg(`Successfully registered and updated '${parsedItem.name}' in the stock register!`);
      fetchEverything();
      
      // Clear capture states on success
      setTimeout(() => {
        setParsedItem(null);
        setScanResult(null);
      }, 3000);
    } catch (err: any) {
      console.error("Simulated QR DB import failure:", err);
      setErrorMsg("Failed database synchronization. Please verify Firestore connections.");
    } finally {
      setProcessing(false);
    }
  };

  // Fast adjust count trigger inside scanned item card
  const handleAdjustScanStock = async (field: "stockIn" | "stockOut", incrementValue: number) => {
    if (!parsedItem || !parsedItem.id) return;
    setProcessing(true);
    try {
      const itemRef = doc(db, "inventory", parsedItem.id);
      const currentVal = parsedItem[field] || 0;
      const targetVal = Math.max(0, currentVal + incrementValue);
      
      await updateDoc(itemRef, { [field]: targetVal });
      
      // Update local parsed copy for visual feedback
      setParsedItem(prev => {
        if (!prev) return null;
        return {
          ...prev,
          [field]: targetVal
        };
      });

      setSuccessMsg(`Directly adjusted ${field === "stockIn" ? "Stock In" : "Stock Out"} to ${targetVal} units!`);
      fetchEverything();
    } catch (err) {
      console.error("Quick adjuster error:", err);
      setErrorMsg("Failed adjusting stock. Permission denied.");
    } finally {
      setProcessing(false);
    }
  };

  // Method to handle quick sale on the Employee tracker
  const handleEmployeeQuickSale = async () => {
    if (!parsedItem || !parsedItem.id) return;
    setProcessing(true);
    setErrorMsg("");
    setSuccessMsg("");
    
    try {
      const finalPrice = Number(salePrice) || 0;
      const finalCustName = custName.trim() || "Walk-in Customer";
      const finalCustMobile = custMobile.trim() || "9999999999";
      
      const itemRef = doc(db, "inventory", parsedItem.id);
      const currentStockOut = parsedItem.stockOut || 0;
      const newStockOut = currentStockOut + 1;
      
      // 1. Log transaction
      const txnId = `TXN${Date.now()}`;
      const newTxn = {
        id: txnId,
        serviceId: "stationery_sale",
        serviceName: `Product Sale: ${parsedItem.name}`,
        customerName: finalCustName,
        customerMobile: finalCustMobile,
        serviceCharge: finalPrice,
        govtFee: 0,
        profitMargin: finalPrice,
        employeeId: employeeId || "unknown_emp",
        employeeName: employeeName || "Employee Staff",
        status: "Completed",
        paymentMode: payMode,
        paymentStatus: "Paid",
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      
      // Save Transaction
      await setDoc(doc(db, "transactions", txnId), newTxn);

      // Also update loyalty if mobile is set
      if (finalCustMobile !== "9999999999" && finalCustMobile.length === 10) {
        try {
          const loyaltyRef = doc(db, "loyalty", finalCustMobile);
          const loyaltyDoc = await getDoc(loyaltyRef);
          if (loyaltyDoc.exists()) {
            const curr = loyaltyDoc.data() as any;
            await setDoc(loyaltyRef, {
              id: finalCustMobile,
              customerName: finalCustName,
              points: (curr.points || 0) + 10,
              serviceCount: (curr.serviceCount || 0) + 1
            });
          } else {
            await setDoc(loyaltyRef, {
              id: finalCustMobile,
              customerName: finalCustName,
              points: 10,
              serviceCount: 1
            });
          }
        } catch (e) {
          console.warn("Loyalty save failed: ", e);
        }
      }
      
      // 2. Adjust inventory stock out (consumption)
      await updateDoc(itemRef, { stockOut: newStockOut });
      
      setSuccessMsg(`Successfully sold 1 units. Inventory stockOut incremented. Tracker synchronized!`);
      
      // Update local visual component
      setParsedItem(prev => {
        if (!prev) return null;
        return {
          ...prev,
          stockOut: newStockOut
        };
      });
      
      // Refresh parent datasets
      fetchEverything();
      
      // Clear capture states on success
      setTimeout(() => {
        setParsedItem(null);
        setScanResult(null);
        setCustName("");
        setCustMobile("");
        setSalePrice(50);
        setPayMode("Cash");
        setSuccessMsg("");
      }, 3500);
    } catch (err: any) {
      console.error("Employee quick sale capture failed:", err);
      setErrorMsg("Failed recording barcode transaction. Verification needed.");
    } finally {
      setProcessing(false);
    }
  };

  // Pre-fill fields on Parent Dashboard
  const handlePrefillFormFields = () => {
    if (!parsedItem || !onPrefillForm) return;
    onPrefillForm(parsedItem.name, parsedItem.minRequired, parsedItem.stockIn, parsedItem.stockOut);
    setSuccessMsg("Copied scanner attributes to inventory form! Feel free to customize before submitting.");
    onClose();
  };

  const handleSimulateClick = (payload: string) => {
    stopCameraScanner();
    handleSuccessfulScan(payload);
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-2xl border flex flex-col text-zinc-700 overflow-hidden my-4">
        {/* Modal Head */}
        <div className="bg-neutral-900 px-6 py-4 flex items-center justify-between text-white">
          <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-600 rounded-xl text-white">
              <QrCode className="w-5 h-5" />
            </div>
            <div>
              <h3 className="font-extrabold text-sm leading-tight">Barcode & QR Stock Scanner</h3>
              <p className="text-[10px] text-zinc-400">Instantly catalog and manage consumables using laser metrics</p>
            </div>
          </div>
          <button 
            type="button" 
            onClick={() => {
              stopCameraScanner();
              onClose();
            }}
            className="p-1 px-2.5 bg-neutral-800 hover:bg-neutral-700 rounded-lg text-zinc-400 hover:text-white transition-all text-xs font-bold flex items-center gap-1 cursor-pointer"
          >
            <X className="w-4 h-4" /> Close
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Main error or success banners */}
          {errorMsg && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-rose-800 text-xs flex gap-2.5 items-start">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div>
                <strong className="block font-bold">Webcam scanner issue:</strong>
                <p className="text-[11px] text-rose-700 mt-0.5">{errorMsg}</p>
              </div>
            </div>
          )}

          {successMsg && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-emerald-800 text-xs flex gap-2.5 items-center">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span className="font-bold">{successMsg}</span>
            </div>
          )}

          {/* QR Scan Display Layout */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            
            {/* LEFT SIDE: SCAN ENGINE (Active camera vs standby) */}
            <div className="space-y-4">
              <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider block">Scan Input Sensor</span>
              
              <div className="relative border-2 border-dashed border-zinc-200 rounded-2xl bg-zinc-950 aspect-square flex flex-col items-center justify-center p-4 overflow-hidden shadow-inner">
                {/* Visual Scanner Alignment Grid lines */}
                <div className="absolute inset-8 border border-white/20 rounded-xl pointer-events-none flex flex-col justify-between">
                  <div className="flex justify-between">
                    <div className="w-4 h-4 border-t-2 border-l-2 border-indigo-500"></div>
                    <div className="w-4 h-4 border-t-2 border-r-2 border-indigo-500"></div>
                  </div>
                  <div className="flex justify-between">
                    <div className="w-4 h-4 border-b-2 border-l-2 border-indigo-500"></div>
                    <div className="w-4 h-4 border-b-2 border-r-2 border-indigo-500"></div>
                  </div>
                </div>

                {isScanning && (
                  <div className="absolute top-0 left-0 w-full h-1 bg-red-500 shadow-[0_0_12px_rgba(239,68,68,1)] animate-bounce z-10"></div>
                )}

                {/* HTML5 Qr Code Target block */}
                <div 
                  id={readerId} 
                  className={`w-full h-full bg-transparent ${isScanning ? "block" : "hidden"}`}
                ></div>

                {!isScanning && (
                  <div className="text-center p-6 space-y-3 z-10">
                    <div className="mx-auto w-12 h-12 bg-neutral-900 border border-zinc-800 text-zinc-400 rounded-2xl flex items-center justify-center">
                      <Camera className="w-6 h-6" />
                    </div>
                    <div>
                      <h5 className="text-xs font-bold text-white">Device Camera Feed</h5>
                      <p className="text-[10px] text-zinc-500 max-w-[200px] leading-relaxed mx-auto mt-1">
                        Select start below to deploy dynamic live scan captures through physical webcam barcodes
                      </p>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2">
                {!isScanning ? (
                  <button
                    type="button"
                    onClick={startCameraScanner}
                    className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                  >
                    <Camera className="w-4 h-4" /> Initialize Webcam Scan
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={stopCameraScanner}
                    className="flex-1 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer shadow-xs transition-colors"
                  >
                    <CameraOff className="w-4 h-4" /> De-activate Camera
                  </button>
                )}
              </div>
            </div>

            {/* RIGHT SIDE: CAPTURED DATA ANALYSIS */}
            <div className="space-y-4 flex flex-col justify-between">
              <div className="space-y-3">
                <span className="text-[10px] uppercase font-bold text-zinc-400 tracking-wider block">Decoder Results Panel</span>

                {parsedItem ? (
                  <div className="border border-indigo-150 rounded-2xl p-4 bg-gradient-to-b from-indigo-50/40 via-white to-white space-y-4 shadow-3xs">
                    <div className="flex items-center justify-between border-b border-indigo-50 pb-2.5">
                      <div className="flex items-center gap-1.5">
                        <Layers className="w-4 h-4 text-indigo-600" />
                        <span className="font-extrabold text-xs text-indigo-950 uppercase tracking-wide">
                          {parsedItem.isExisting ? "Found Registry Asset Match" : "Decoded Brand New Material"}
                        </span>
                      </div>
                      <span className={`font-mono text-[9px] font-bold uppercase p-0.5 px-2 rounded-full ${parsedItem.isExisting ? "bg-emerald-50 text-emerald-700 border border-emerald-250" : "bg-amber-50 text-amber-700 border border-amber-200"}`}>
                        {parsedItem.isExisting ? "Matched" : "New Item QR"}
                      </span>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between text-xs py-1 border-b border-zinc-100">
                        <span className="text-zinc-500">Material Name:</span>
                        <span className="font-extrabold text-zinc-950 text-right">{parsedItem.name}</span>
                      </div>
                      
                      <div className="flex justify-between text-xs py-1 border-b border-zinc-100">
                        <span className="text-zinc-500">Unique Code:</span>
                        <code className="font-mono text-indigo-750 font-bold bg-indigo-50 px-1.5 py-0.5 rounded text-[10px] select-all">
                          {parsedItem.id || "AUTO-ASSIGN"}
                        </code>
                      </div>

                      <div className="flex justify-between text-xs py-1 border-b border-zinc-100">
                        <span className="text-zinc-500">Min Safety Limit:</span>
                        <span className="font-bold text-zinc-900">{parsedItem.minRequired} units</span>
                      </div>

                      <div className="flex justify-between text-xs py-1">
                        <span className="text-zinc-500">Stock In / Stock Out:</span>
                        <span className="font-mono font-bold text-zinc-900">{parsedItem.stockIn} In • {parsedItem.stockOut} Out</span>
                      </div>

                      {/* Current active stock estimation */}
                      <div className="p-2.5 rounded-xl bg-neutral-900 text-white flex items-center justify-between text-xs">
                        <div className="flex items-center gap-1">
                          <ShieldCheck className="w-3.5 h-3.5 text-indigo-400" />
                          <span>Calculated Available Stock:</span>
                        </div>
                        <span className="font-mono font-black text-xs text-indigo-300">
                          {parsedItem.stockIn - parsedItem.stockOut} units
                        </span>
                      </div>
                    </div>

                    {parsedItem.isExisting ? (
                      isEmployeeView ? (
                        <div className="space-y-3 border-t pt-3 border-zinc-150">
                          <span className="text-xs uppercase font-extrabold text-indigo-950 block mb-1">📝 Employee Direct Sales Checkout</span>
                          
                          <div className="space-y-2.5">
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-650 uppercase mb-0.5">Customer Name</label>
                              <input 
                                type="text"
                                placeholder="Walk-in Customer"
                                value={custName}
                                onChange={(e) => setCustName(e.target.value)}
                                className="w-full text-xs p-2 rounded-lg border border-zinc-250 bg-white"
                              />
                            </div>
                            
                            <div>
                              <label className="block text-[10px] font-bold text-zinc-650 uppercase mb-0.5">Customer Mobile</label>
                              <input 
                                type="tel"
                                maxLength={10}
                                placeholder="e.g. 9876543210"
                                value={custMobile}
                                onChange={(e) => setCustMobile(e.target.value.replace(/[^0-9]/g, ""))}
                                className="w-full text-xs p-2 rounded-lg border border-zinc-250 bg-white"
                              />
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                              <div>
                                <label className="block text-[10px] font-bold text-zinc-650 uppercase mb-0.5">Selling Price (₹)</label>
                                <input 
                                  type="number"
                                  min={0}
                                  value={salePrice}
                                  onChange={(e) => setSalePrice(Number(e.target.value))}
                                  className="w-full text-xs p-2 rounded-lg border border-zinc-250 bg-white font-semibold"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-bold text-zinc-650 uppercase mb-0.5">Payment Mode</label>
                                <select
                                  value={payMode}
                                  onChange={(e) => setPayMode(e.target.value as any)}
                                  className="w-full text-xs p-2 rounded-lg border border-zinc-250 bg-white font-semibold"
                                >
                                  <option value="Cash">💵 Cash</option>
                                  <option value="Card">💳 Card</option>
                                  <option value="UPI">📱 UPI QR</option>
                                </select>
                              </div>
                            </div>
                          </div>

                          <button
                            type="button"
                            disabled={processing || (parsedItem.stockIn - parsedItem.stockOut <= 0)}
                            onClick={handleEmployeeQuickSale}
                            className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl text-xs font-bold transition-all shadow-sm flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                          >
                            <ShoppingBag className="w-4 h-4" /> 
                            {parsedItem.stockIn - parsedItem.stockOut <= 0
                              ? "Out of Stock - Cannot Sell"
                              : processing
                                ? "Registering Sale..."
                                : `Complete Sale (₹${salePrice})`
                            }
                          </button>
                        </div>
                      ) : (
                        <div className="space-y-2 border-t pt-3 border-zinc-150">
                          <span className="text-[10px] uppercase font-bold text-zinc-500 block mb-1">Quick Action: Scan Stock Count Adjuster</span>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              disabled={processing}
                              onClick={() => handleAdjustScanStock("stockIn", 5)}
                              className="py-1.5 bg-emerald-50 hover:bg-emerald-100 border border-emerald-250 text-emerald-800 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" /> +5 Stock In
                            </button>
                            
                            <button
                              type="button"
                              disabled={processing}
                              onClick={() => handleAdjustScanStock("stockOut", 1)}
                              className="py-1.5 bg-rose-50 hover:bg-rose-100 border border-rose-250 text-rose-800 rounded-lg text-[10px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 opacity-80" /> Consume 1 Unit
                            </button>
                          </div>
                          <p className="text-[9px] text-zinc-400 mt-1">
                            Adjusting stocks will check scarcity limits in real-time and send auto-reminders if scarcity limits are violated.
                          </p>
                        </div>
                      )
                    ) : (
                      <div className="space-y-2 border-t pt-3 border-zinc-150">
                        <p className="text-[10px] text-indigo-900 leading-relaxed bg-indigo-50/50 p-2 border border-indigo-150 rounded-lg mb-2">
                          This product QR does not match existing materials. You can save it immediately to registry.
                        </p>
                        
                        <div className="flex flex-col gap-1.5">
                          <button
                            type="button"
                            disabled={processing}
                            onClick={handleApplyImport}
                            className="w-full py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-3xs"
                          >
                            <Plus className="w-3.5 h-3.5" /> Register Item Now
                          </button>

                          {onPrefillForm && (
                            <button
                              type="button"
                              onClick={handlePrefillFormFields}
                              className="w-full py-1.5 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 rounded-lg text-[11px] font-bold transition-all cursor-pointer"
                            >
                              Prefill Form Fields Instead
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                  </div>
                ) : (
                  <div className="border border-dashed border-zinc-200 rounded-2xl p-12 text-center bg-zinc-50/50 flex flex-col items-center justify-center h-[230px]">
                    <QrCode className="w-8 h-8 text-zinc-300 animate-pulse mb-2" />
                    <span className="text-xs text-zinc-400 font-extrabold">Waiting for scan trigger...</span>
                    <p className="text-[10px] text-zinc-400 max-w-[200px] mt-1 leading-relaxed">
                      Deploy the camera, drop a JPEG/PNG file, or use the instant simulation codes checklist.
                    </p>
                  </div>
                )}
              </div>

              {/* Raw payload footer block */}
              {scanResult && (
                <div className="bg-zinc-100 p-2.5 rounded-xl text-[9px] font-mono border border-zinc-200 mt-2">
                  <span className="text-zinc-500 font-bold block mb-0.5">Scanned Raw UTF-8 String Dump:</span>
                  <p className="break-all text-zinc-700 font-medium">{scanResult}</p>
                </div>
              )}
            </div>

          </div>

          {/* SIMULATOR SUITE FOR IFRAMES */}
          <div className="bg-amber-50/50 border border-amber-200 rounded-2xl p-5 space-y-4">
            <div className="flex items-center gap-2 border-b border-amber-200 pb-2">
              <Sparkles className="w-4 h-4 text-amber-600 animate-spin" />
              <div>
                <h4 className="font-extrabold text-amber-950 text-xs uppercase tracking-wider">Iframe Sandbox QR Code Simulator Panel</h4>
                <p className="text-[10px] text-amber-800">
                  Click any simulator card beneath to substitute camera inputs and test exactly how the scanner imports or updates tracker values.
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* Card 1: Existing match simulator */}
              <div 
                onClick={() => {
                  // select first item payload or standard
                  const fallbackId = inventory[0]?.id || "INV_STATION_A4";
                  const fallbackName = inventory[0]?.name || "A4 Xerox Paper Rim";
                  handleSimulateClick(fallbackId);
                }}
                className="bg-white border hover:border-amber-400 rounded-xl p-3 shadow-3xs cursor-pointer hover:shadow-2xs transition-all space-y-1 group"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] bg-sky-50 text-sky-700 px-1.5 py-0.5 rounded font-extrabold tracking-wide uppercase">
                    ID Search Scan
                  </span>
                  <ArrowRight className="w-3 h-3 text-zinc-300 group-hover:text-amber-500 transition-colors" />
                </div>
                <h5 className="font-bold text-zinc-950 text-xs">Simulate Existing Inventory Match</h5>
                <p className="text-[10px] text-zinc-500 leading-normal">
                  Fires a standard scan with the ID of your first database product inside the table block, opening fast-adjustment controls.
                </p>
              </div>

              {/* Card 2: JSON payload 1 */}
              <div 
                onClick={() => {
                  const payStr = JSON.stringify({
                    id: "INV_GLOSSY_ROLL",
                    name: "Premium Glossy Photo Roll 50m",
                    minRequired: 8,
                    stockIn: 60,
                    stockOut: 0
                  });
                  handleSimulateClick(payStr);
                }}
                className="bg-white border hover:border-amber-400 rounded-xl p-3 shadow-3xs cursor-pointer hover:shadow-2xs transition-all space-y-1 group"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] bg-emerald-50 text-emerald-700 px-1.5 py-0.5 rounded font-extrabold tracking-wide uppercase">
                    New Product JSON-A
                  </span>
                  <ArrowRight className="w-3 h-3 text-zinc-300 group-hover:text-amber-500 transition-colors" />
                </div>
                <h5 className="font-bold text-zinc-950 text-xs">Simulate Scan: Glossy Photo Roll QR</h5>
                <p className="text-[10px] text-zinc-500 leading-normal">
                  Automated scan payload parsing full specifications: ID, Name, Safety boundary, and initial quantities details.
                </p>
              </div>

              {/* Card 3: JSON payload 2 */}
              <div 
                onClick={() => {
                  const payStr = JSON.stringify({
                    id: "INV_TONER_CART",
                    name: "LaserJet LaserJet black-35A Toner",
                    minRequired: 5,
                    stockIn: 45,
                    stockOut: 1
                  });
                  handleSimulateClick(payStr);
                }}
                className="bg-white border hover:border-amber-400 rounded-xl p-3 shadow-3xs cursor-pointer hover:shadow-2xs transition-all space-y-1 group"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] bg-violet-50 text-violet-700 px-1.5 py-0.5 rounded font-extrabold tracking-wide uppercase">
                    New Product JSON-B
                  </span>
                  <ArrowRight className="w-3 h-3 text-zinc-300 group-hover:text-amber-500 transition-colors" />
                </div>
                <h5 className="font-bold text-zinc-950 text-xs">Simulate Scan: LaserJet 35A Black Toner</h5>
                <p className="text-[10px] text-zinc-500 leading-normal">
                  Transmits automated fields to instantly register HP LaserJet toners with safety parameters and preset quantities of 45.
                </p>
              </div>

              {/* Card 4: Normal named scan */}
              <div 
                onClick={() => handleSimulateClick("Laminating Pouch Film A4 (100 pack)")}
                className="bg-white border hover:border-amber-400 rounded-xl p-3 shadow-3xs cursor-pointer hover:shadow-2xs transition-all space-y-1 group"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-[9px] bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded font-extrabold tracking-wide uppercase">
                    Text Title Scan
                  </span>
                  <ArrowRight className="w-3 h-3 text-zinc-300 group-hover:text-amber-500 transition-colors" />
                </div>
                <h5 className="font-bold text-zinc-950 text-xs">Simulate Scan: Plain Text Label Barcode</h5>
                <p className="text-[10px] text-zinc-500 leading-normal">
                  Simulates decoding raw text values like 'Laminating Pouch Film A4' to test plain text translation workflows.
                </p>
              </div>

            </div>
          </div>

          <div className="bg-indigo-50 border border-indigo-200/50 rounded-2xl p-4 text-[11px] text-indigo-950 flex gap-3 items-start">
            <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold">Automatic Capturing Logic & Workspace Synchronization:</strong>
              When scanning QR codes, the system automatically detects structural attributes: JSON fields are translated, and text codes are query-matched against the live database inventory list. Fast-adjustment stock-out decrements trigger low-stock alerts and immediate automated SMTP procurement emails to CSC managers on safety violations.
            </div>
          </div>
        </div>

        <div className="bg-zinc-50 border-t px-6 py-4 flex justify-end gap-2.5">
          <button
            type="button"
            onClick={() => {
              stopCameraScanner();
              onClose();
            }}
            className="px-4 py-2 border font-bold hover:bg-zinc-100 rounded-xl text-xs cursor-pointer transition-colors"
          >
            Dismiss Scanner Panel
          </button>
        </div>
      </div>
    </div>
  );
}
