import React, { useEffect, useRef, useState, useMemo } from "react";
import { Html5Qrcode } from "html5-qrcode";
import { 
  Camera, CameraOff, AlertCircle, CheckCircle2, QrCode, ArrowRight,
  Plus, Sparkles, RefreshCw, Layers, ShieldCheck, Mail, Info, Trash2, ShoppingBag, 
  Package, TrendingUp, AlertTriangle, ArrowUpRight, ArrowDownRight, Check, Search, Pocket
} from "lucide-react";
import { InventoryItem } from "../types";
import { db } from "../firebase";
import { doc, setDoc, updateDoc } from "firebase/firestore";

interface StockScannerWidgetProps {
  inventory: InventoryItem[];
  onAddToast?: (toast: any) => void;
}

export default function StockScannerWidget({ 
  inventory,
  onAddToast 
}: StockScannerWidgetProps) {
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [successMsg, setSuccessMsg] = useState<string>("");
  const [processing, setProcessing] = useState(false);
  
  // Manual override lookup text
  const [manualText, setManualText] = useState("");

  // Scanned / focused item state
  const [scannedItem, setScannedItem] = useState<{
    id: string;
    name: string;
    stockIn: number;
    stockOut: number;
    minRequired: number;
    isExisting: boolean;
  } | null>(null);

  // Quick Enrollment Form states (if barcode/id is new)
  const [newName, setNewName] = useState("");
  const [newMinRequired, setNewMinRequired] = useState(10);
  const [newStockIn, setNewStockIn] = useState(25);

  const readerId = "stock-element-scanner-viewport";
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
    setSuccessMsg("");
    setIsScanning(true);
    setScannedItem(null);

    try {
      // Ensure any current instance is cleared
      await stopCameraScanner();

      const scanner = new Html5Qrcode(readerId);
      scannerInstanceRef.current = scanner;

      await scanner.start(
        { facingMode: "environment" },
        {
          fps: 10,
          qrbox: (width, height) => {
            const size = Math.min(width, height) * 0.75;
            return { width: size, height: size };
          }
        },
        (decodedText) => {
          handleOnCodeScanned(decodedText);
          stopCameraScanner();
        },
        () => {
          // Silent local scanner failures
        }
      );
    } catch (err: any) {
      console.warn("Camera scan initiation failure:", err);
      setErrorMsg(
        err?.message || 
        "Webcam request denied or unavailable. Please use the quick simulator search bar below to select/type and test barcode scans."
      );
      setIsScanning(false);
    }
  };

  // Perform item selection lookup on barcode action
  const handleOnCodeScanned = (rawCode: string) => {
    const trimmed = rawCode.trim();
    if (!trimmed) return;

    setScanResult(trimmed);
    setErrorMsg("");
    setSuccessMsg("Barcode captured: " + trimmed);

    // Look up in live inventory passed from dashboard
    const matched = inventory.find(
      (i) => i.id.toLowerCase() === trimmed.toLowerCase() || i.name.toLowerCase() === trimmed.toLowerCase()
    );

    if (matched) {
      setScannedItem({
        id: matched.id,
        name: matched.name,
        stockIn: matched.stockIn,
        stockOut: matched.stockOut,
        minRequired: matched.minRequired,
        isExisting: true
      });
    } else {
      // Not registered -> trigger enrollment assistant
      setScannedItem({
        id: trimmed,
        name: "",
        stockIn: 50,
        stockOut: 0,
        minRequired: 10,
        isExisting: false
      });
      setNewName("");
      setNewMinRequired(10);
      setNewStockIn(50);
    }
  };

  const handleManualSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualText.trim()) return;
    handleOnCodeScanned(manualText);
    setManualText("");
  };

  // Persist quick adjustments for Stock In or Stock Out
  const handleUpdateDatabaseQuantities = async (field: "stockIn" | "stockOut", changeAmount: number) => {
    if (!scannedItem || !scannedItem.id) return;
    setProcessing(true);
    setSuccessMsg("");
    setErrorMsg("");

    try {
      const itemRef = doc(db, "inventory", scannedItem.id);
      const currentVal = scannedItem[field] || 0;
      const targetVal = Math.max(0, currentVal + changeAmount);

      await updateDoc(itemRef, { [field]: targetVal });

      setScannedItem(prev => {
        if (!prev) return null;
        return {
          ...prev,
          [field]: targetVal
        };
      });

      setSuccessMsg(`Stock synchronized! Item '${scannedItem.name}' updated in Firestore.`);
      
      if (onAddToast) {
        onAddToast({
          id: `scan_${Date.now()}`,
          title: "📦 Stock Adjusted successfully",
          message: `${scannedItem.name} ${field === 'stockIn' ? 'received' : 'consumed'} by ${changeAmount} units.`,
          createdAt: new Date().toISOString()
        });
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg("Failed database update sync. Please retry.");
    } finally {
      setProcessing(false);
    }
  };

  // Enroll clean new barcode profile
  const handleEnrollNewItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!scannedItem || !scannedItem.id || !newName.trim()) return;
    setProcessing(true);
    setErrorMsg("");
    setSuccessMsg("");

    try {
      const itemToSave: InventoryItem = {
        id: scannedItem.id,
        name: newName.trim(),
        stockIn: Number(newStockIn),
        stockOut: 0,
        minRequired: Number(newMinRequired),
        createdAt: new Date().toISOString()
      };

      await setDoc(doc(db, "inventory", scannedItem.id), itemToSave);
      
      setScannedItem({
        id: scannedItem.id,
        name: newName.trim(),
        stockIn: Number(newStockIn),
        stockOut: 0,
        minRequired: Number(newMinRequired),
        isExisting: true
      });

      setSuccessMsg(`Successfully cataloged and enrolled '${newName.trim()}' into system stock!`);
      
      if (onAddToast) {
        onAddToast({
          id: `enroll_${Date.now()}`,
          title: "🎉 New Material Enrolled",
          message: `${newName.trim()} (SKU: ${scannedItem.id}) created with initial stock ${newStockIn}.`,
          createdAt: new Date().toISOString()
        });
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg("Failed creating new item document. Verify connection.");
    } finally {
      setProcessing(false);
    }
  };

  // Calculate dynamic current remaining quantity
  const computedCurrentStock = useMemo(() => {
    if (!scannedItem) return 0;
    return Math.max(0, scannedItem.stockIn - scannedItem.stockOut);
  }, [scannedItem]);

  const isBelowSafety = useMemo(() => {
    if (!scannedItem) return false;
    return computedCurrentStock <= scannedItem.minRequired;
  }, [scannedItem, computedCurrentStock]);

  return (
    <div className="space-y-6 text-left">
      {/* Header section with live badge */}
      <div className="border-b border-zinc-200 pb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-extrabold text-lg text-zinc-900 tracking-tight flex items-center gap-2">
            <Package className="w-5 h-5 text-indigo-650" /> Live Inventory Stock Scanner & Editor
          </h3>
          <p className="text-xs text-zinc-500 mt-0.5">
            Scan hardware barcodes or materials QR codes to examine real-time levels and adjust stock flows instantly
          </p>
        </div>
        
        {/* Connection status banner */}
        <span className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-100 font-bold px-2.5 py-1 rounded-full flex items-center gap-1">
          <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse inline-block"></span>
          Integrated with Firestore Real-time DB
        </span>
      </div>

      {/* Main content grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Column: Webcam Scanner Viewport & Manual Simulation lookup */}
        <div className="lg:col-span-5 space-y-4">
          
          {/* Main Visual Camera Viewport */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden relative shadow-md">
            
            {/* Viewport Box */}
            <div className="aspect-video w-full flex flex-col items-center justify-center relative">
              <div 
                id={readerId} 
                className={`w-full h-full object-cover ${!isScanning ? "hidden" : ""}`}
              />
              
              {!isScanning && (
                <div className="p-8 text-center space-y-3 z-10">
                  <div className="w-14 h-14 bg-zinc-800 rounded-full flex items-center justify-center mx-auto text-zinc-400">
                    <QrCode className="w-7 h-7" />
                  </div>
                  <div>
                    <h4 className="font-bold text-sm text-zinc-200">Device Webcam Off</h4>
                    <p className="text-xs text-zinc-550 max-w-xs mx-auto leading-relaxed mt-1">
                      Start the camera receiver to scan printed barcodes or test with the preset simulation chips below
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={startCameraScanner}
                    className="px-5 py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-extrabold text-xs rounded-xl shadow-sm transition hover:-translate-y-0.5 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" /> Start Camera Scan
                  </button>
                </div>
              )}

              {isScanning && (
                <div className="absolute top-3 right-3 z-20">
                  <button
                    type="button"
                    onClick={stopCameraScanner}
                    className="p-1.5 bg-zinc-800/80 hover:bg-zinc-800 text-zinc-200 rounded-lg text-xs font-bold transition flex items-center gap-1 cursor-pointer border-0"
                  >
                    <CameraOff className="w-3.5 h-3.5" /> Stop Camera
                  </button>
                </div>
              )}
            </div>

            {/* Scanning overlay guidelines */}
            {isScanning && (
              <div className="absolute inset-0 pointer-events-none border-2 border-indigo-500/40 rounded-2xl flex items-center justify-center">
                <div className="w-48 h-48 border-2 border-dashed border-indigo-400 rounded-xl relative opacity-80 animate-pulse">
                  <div className="absolute top-0 left-0 w-4 h-4 border-t-4 border-l-4 border-indigo-500"></div>
                  <div className="absolute top-0 right-0 w-4 h-4 border-t-4 border-r-4 border-indigo-500"></div>
                  <div className="absolute bottom-0 left-0 w-4 h-4 border-b-4 border-l-4 border-indigo-500"></div>
                  <div className="absolute bottom-0 right-0 w-4 h-4 border-b-4 border-r-4 border-indigo-500"></div>
                  <div className="absolute h-1 bg-red-500/80 w-full top-1/2 left-0 animate-bounce"></div>
                </div>
              </div>
            )}
          </div>

          {/* Quick Manual SKU LookUp Form */}
          <form onSubmit={handleManualSearch} className="bg-white border p-4.5 rounded-2xl shadow-3xs space-y-3">
            <h4 className="text-xs font-extrabold text-zinc-800 uppercase tracking-wide flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-zinc-500" /> Manual Barcode/SKU Key-In
            </h4>
            <div className="flex gap-2">
              <input
                type="text"
                value={manualText}
                onChange={(e) => setManualText(e.target.value)}
                placeholder="Type absolute element ID OR Item Name..."
                className="flex-1 p-2 border border-zinc-200 rounded-xl text-xs bg-zinc-50/50 focus:bg-white focus:ring-1 focus:ring-indigo-500 transition-colors"
                required
              />
              <button
                type="submit"
                className="px-4 py-2 bg-zinc-950 hover:bg-zinc-800 text-white rounded-xl text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
              >
                Scan/Search
              </button>
            </div>
          </form>

          {/* Preset Stock Items quick-test selector */}
          <div className="space-y-2">
            <span className="text-[10px] font-black uppercase text-zinc-500 tracking-wider block">
              💡 Interactive Quick Simulator presets:
            </span>
            <div className="grid grid-cols-2 gap-2">
              {inventory.slice(0, 4).map((item) => {
                const stock = Math.max(0, item.stockIn - item.stockOut);
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleOnCodeScanned(item.id)}
                    className="p-2.5 bg-zinc-50 border border-zinc-150 rounded-xl text-xs hover:border-indigo-400 text-left transition hover:bg-white group flex flex-col justify-between h-16 shadow-4xs cursor-pointer"
                  >
                    <div className="flex items-center justify-between w-full">
                      <span className="font-extrabold text-zinc-800 truncate block max-w-[120px]">{item.name}</span>
                      <ArrowRight className="w-3 h-3 text-zinc-300 group-hover:text-indigo-600 transition-colors" />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-zinc-450 mt-1 w-full">
                      <span className="font-mono">ID: {item.id.slice(0, 10)}</span>
                      <strong className={`font-black ${stock === 0 ? "text-rose-600" : "text-emerald-700"}`} >
                        {stock} units
                      </strong>
                    </div>
                  </button>
                );
              })}
              {inventory.length === 0 && (
                <div className="col-span-2 text-center text-[10.5px] p-4 text-zinc-400 bg-zinc-50 border border-zinc-200 border-dashed rounded-xl italic">
                  No active material catalog in database. Scanning will trigger clean enrollment.
                </div>
              )}
            </div>
          </div>

        </div>

        {/* Right Column: Scanned Item Stats & Actions panel */}
        <div className="lg:col-span-7 space-y-4">
          
          {/* Notifications area */}
          {successMsg && (
            <div className="p-3 bg-emerald-50 text-emerald-900 border border-emerald-250 rounded-xl flex gap-2.5 text-xs text-left">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
              <p className="font-medium leading-relaxed">{successMsg}</p>
            </div>
          )}

          {errorMsg && (
            <div className="p-3 bg-rose-50 text-rose-950 border border-rose-200 rounded-xl flex gap-2.5 text-xs text-left">
              <AlertCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <p className="font-medium leading-relaxed">{errorMsg}</p>
            </div>
          )}

          {scannedItem ? (
            scannedItem.isExisting ? (
              /* Scenario A: Scanned Item Exists! Show detailed visualizer and quick actions */
              <div className="space-y-4">
                
                {/* Active Focus Card */}
                <div className="bg-white border rounded-2xl p-5 shadow-3xs space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <span className="text-[9px] bg-indigo-100 text-indigo-800 px-1.5 py-0.5 font-black rounded uppercase tracking-wider">
                        📡 Active Scan Focus
                      </span>
                      <h4 className="font-black text-lg text-zinc-900 leading-snug">{scannedItem.name}</h4>
                      <p className="text-[10px] text-zinc-500 font-bold font-mono">
                        Hardware Barcode: <strong className="text-zinc-800">{scannedItem.id}</strong>
                      </p>
                    </div>

                    {/* Safety Levels Indicator */}
                    <div className="text-right">
                      <span className="text-[9px] text-zinc-400 font-extrabold uppercase tracking-wide block">Dynamic Balance</span>
                      <strong className={`text-2xl font-black font-mono block ${
                        isBelowSafety ? "text-rose-600 animate-pulse" : "text-emerald-700"
                      }`}>
                        {computedCurrentStock} <span className="text-xs font-semibold text-zinc-550">units</span>
                      </strong>
                    </div>
                  </div>

                  {/* Danger low stock alert panel if below minimum safety thresholds */}
                  {isBelowSafety && (
                    <div className="p-4 bg-rose-50 border border-rose-150 text-rose-900 rounded-xl flex gap-3 text-xs text-left leading-relaxed animate-pulse">
                      <AlertTriangle className="w-5 h-5 text-rose-600 shrink-0 mt-0.5" />
                      <div>
                        <strong className="font-extrabold">🚨 LOW SAFETY THRESHOLD ALERT</strong>
                        <p className="font-medium text-rose-800.5 mt-0.5">
                          Reminiscent levels ({computedCurrentStock} units) has violated the recommended stocking limits (Min. Required: {scannedItem.minRequired} units) configured in inventory. Standard SMTP supply mail logs are compiled.
                        </p>
                      </div>
                    </div>
                  )}

                  {/* Absolute numerical breakdowns */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    <div className="p-3 bg-zinc-50 rounded-xl border text-center">
                      <span className="text-[9px] text-zinc-450 uppercase tracking-wide block font-black">Stock In cumulative</span>
                      <p className="text-base font-black text-zinc-800 font-mono mt-0.5">+{scannedItem.stockIn} units</p>
                    </div>
                    <div className="p-3 bg-zinc-50 rounded-xl border text-center">
                      <span className="text-[9px] text-zinc-450 uppercase tracking-wide block font-black">Stock Out consumed</span>
                      <p className="text-base font-black text-zinc-800 font-mono mt-0.5">-{scannedItem.stockOut} units</p>
                    </div>
                    <div className="col-span-2 sm:col-span-1 p-3 bg-zinc-50 rounded-xl border text-center">
                      <span className="text-[9px] text-zinc-450 uppercase tracking-wide block font-black">Safety Limit</span>
                      <p className="text-base font-bold text-zinc-800 font-mono mt-0.5">{scannedItem.minRequired} units</p>
                    </div>
                  </div>
                </div>

                {/* Quick-update actions panel for operator */}
                <div className="bg-slate-900 text-white rounded-2xl p-5 shadow-sm space-y-4">
                  <div>
                    <h5 className="font-black text-xs uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                      <TrendingUp className="w-3.5 h-3.5 text-indigo-400" /> Fast adjustment stock dispatch
                    </h5>
                    <p className="text-[10.5px] text-slate-400 mt-1">
                      Quickly register material acquisitions (Stock In) or consumer usage (Stock Out) in the database with one click.
                    </p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    
                    {/* Panel section: Stock In (Supply Addition) */}
                    <div className="bg-slate-850 p-4 rounded-xl border border-slate-800 space-y-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-emerald-400 uppercase tracking-wide flex items-center gap-1">
                          <ArrowUpRight className="w-4 h-4 text-emerald-500" /> + Stock In (Receive Supply)
                        </span>
                        {processing && <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 5, 25, 50].map((num) => (
                          <button
                            key={num}
                            type="button"
                            disabled={processing}
                            onClick={() => handleUpdateDatabaseQuantities("stockIn", num)}
                            className="p-1 px-2.5 bg-slate-800 hover:bg-emerald-650 rounded text-xs font-black text-zinc-100 transition cursor-pointer text-center border-0"
                          >
                            +{num}
                          </button>
                        ))}
                      </div>
                      <p className="text-[9.5px] text-slate-400 italic">Adds units to overall acquired materials</p>
                    </div>

                    {/* Panel section: Stock Out (Consumption Addition) */}
                    <div className="bg-slate-850 p-4 rounded-xl border border-slate-800 space-y-3.5">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-rose-400 uppercase tracking-wide flex items-center gap-1">
                          <ArrowDownRight className="w-4 h-4 text-rose-500" /> - Stock Out (Consume / Sell)
                        </span>
                        {processing && <RefreshCw className="w-3.5 h-3.5 text-indigo-400 animate-spin" />}
                      </div>

                      <div className="grid grid-cols-4 gap-1.5">
                        {[1, 5, 10, 20].map((num) => (
                          <button
                            key={num}
                            type="button"
                            disabled={processing || computedCurrentStock < num}
                            onClick={() => handleUpdateDatabaseQuantities("stockOut", num)}
                            className={`p-1 px-2.5 rounded text-xs font-black transition text-center border-0 ${
                              computedCurrentStock < num 
                                ? "bg-slate-800 text-slate-600 cursor-not-allowed" 
                                : "bg-slate-800 text-zinc-100 hover:bg-rose-650 cursor-pointer"
                            }`}
                          >
                            -{num}
                          </button>
                        ))}
                      </div>
                      <p className="text-[9.5px] text-slate-400 italic">Increments dispatch consumption counts</p>
                    </div>

                  </div>
                </div>

              </div>
            ) : (
              /* Scenario B: Unrecognized SKU/Barcode! Show Enrollment Assistant */
              <div className="bg-white border text-left p-5 rounded-2xl shadow-3xs space-y-5 animate-fade-in">
                <div className="border-l-4 border-amber-500 pl-3">
                  <span className="text-[9px] bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded font-black uppercase tracking-wider block w-fit">
                    ⚠️ SKU Not Registered
                  </span>
                  <h4 className="font-extrabold text-base text-zinc-900 mt-1">Barcode Enrollment Assistant</h4>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    Barcode ID <strong className="text-zinc-800 font-mono font-bold">'{scannedItem.id}'</strong> is not associated with any material. Please supply enrollment data to register it.
                  </p>
                </div>

                <form onSubmit={handleEnrollNewItem} className="space-y-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">Barcode ID / SKU *</label>
                      <input
                        type="text"
                        disabled
                        value={scannedItem.id}
                        className="w-full text-xs p-2.5 border rounded-xl bg-zinc-100 font-mono font-bold text-zinc-500"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">Material Name *</label>
                      <input
                        type="text"
                        required
                        value={newName}
                        onChange={(e) => setNewName(e.target.value)}
                        placeholder="e.g. A4 Copying Rim, Laser Cartridge 12A..."
                        className="w-full text-xs p-2.5 border border-zinc-200 rounded-xl bg-zinc-50/30 focus:bg-white focus:ring-1 focus:ring-indigo-550 transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">Initial Stock Quantity *</label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={newStockIn}
                        onChange={(e) => setNewStockIn(Math.max(1, Number(e.target.value)))}
                        className="w-full text-xs p-2.5 border border-zinc-200 rounded-xl bg-zinc-50/30 focus:bg-white focus:ring-1 focus:ring-indigo-550 transition-colors"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-black uppercase text-zinc-600 mb-1">Min Required Safety Buffer *</label>
                      <input
                        type="number"
                        required
                        min={1}
                        value={newMinRequired}
                        onChange={(e) => setNewMinRequired(Math.max(1, Number(e.target.value)))}
                        className="w-full text-xs p-2.5 border border-zinc-200 rounded-xl bg-zinc-50/30 focus:bg-white focus:ring-1 focus:ring-indigo-550 transition-colors"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end pt-2">
                    <button
                      type="submit"
                      disabled={processing || !newName.trim()}
                      className={`px-5 py-2.5 rounded-xl text-xs font-extrabold text-white shadow-xs transition flex items-center gap-1.5 ${
                        processing || !newName.trim()
                          ? "bg-zinc-305 cursor-not-allowed"
                          : "bg-indigo-600 hover:bg-indigo-700 cursor-pointer"
                      }`}
                    >
                      {processing ? (
                        <>⌛ Cataloging Material...</>
                      ) : (
                        <>
                          <Check className="w-4 h-4" /> Enroll New Stock Material
                        </>
                      )}
                    </button>
                  </div>
                </form>
              </div>
            )
          ) : (
            /* Scenario C: No Active Scan Target */
            <div className="bg-zinc-50 border border-zinc-200 border-dashed rounded-3xl p-12 text-center space-y-3">
              <div className="w-12 h-12 bg-indigo-50 text-indigo-600 rounded-full flex items-center justify-center mx-auto">
                <Pocket className="w-6 h-6 animate-pulse" />
              </div>
              <div className="space-y-1">
                <h5 className="font-extrabold text-sm text-zinc-800">Awaiting Barcode Capture</h5>
                <p className="text-xs text-zinc-500 max-w-sm mx-auto leading-relaxed">
                  Start scanning with webcam or utilize the simulator click options to populate physical item inventories on-the-fly.
                </p>
              </div>
            </div>
          )}

          {/* Quick-Help Guide info card */}
          <div className="p-4 bg-indigo-50 text-indigo-950 border border-indigo-150 rounded-2xl flex gap-3 text-xs leading-relaxed text-left">
            <Info className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold">Fast-Update Workflow Guidelines:</strong>
              <p className="text-[11px] text-indigo-900 mt-1 leading-relaxed">
                Operators can register inventory items instantly. Changes made are reflected globally in the administrator dashboard metrics, trigger low-stock safety calculations, and keep storage levels synchronized. Use barcodes to check incoming supply orders or fast-adjust current stock out on consumption.
              </p>
            </div>
          </div>

        </div>

      </div>
    </div>
  );
}
