import React, { useRef } from "react";
import { Printer, X, Download } from "lucide-react";
import { Transaction } from "../types";

interface ThermalReceiptProps {
  transaction: Transaction;
  onClose: () => void;
}

export default function ThermalReceipt({ transaction, onClose }: ThermalReceiptProps) {
  const printAreaRef = useRef<HTMLDivElement>(null);

  const handlePrint = () => {
    const printContent = printAreaRef.current?.innerHTML;
    const originalContent = document.body.innerHTML;

    if (printContent) {
      // Open a clean simple print window to look like a small slip
      const printWindow = window.open("", "_blank");
      if (printWindow) {
        printWindow.document.write(`
          <html>
            <head>
              <title>CSC_Receipt_${transaction.id}</title>
              <style>
                @page { size: 80mm auto; margin: 0; }
                body {
                  font-family: 'Courier New', Courier, monospace;
                  width: 72mm;
                  margin: 0 auto;
                  padding: 5mm;
                  font-size: 11px;
                  color: #000;
                  line-height: 1.2;
                }
                .text-center { text-align: center; }
                .text-right { text-align: right; }
                .bold { font-weight: bold; }
                .dashed-line { border-top: 1px dashed #000; margin: 5px 0; }
                .double-dashed-line { border-top: 2px dashed #000; margin: 5px 0; }
                .header { font-size: 13px; font-weight: bold; margin-bottom: 2px; }
                .item-table { width: 100%; border-collapse: collapse; margin: 5px 0; }
                .item-table td { padding: 2px 0; }
                .footer { font-size: 10px; margin-top: 15px; text-align: center; }
                @media print {
                  body { width: 100%; margin: 0; padding: 10px; }
                }
              </style>
            </head>
            <body>
              ${printContent}
              <script>
                window.onload = function() {
                  window.print();
                  setTimeout(() => window.close(), 500);
                }
              </script>
            </body>
          </html>
        `);
        printWindow.document.close();
      }
    }
  };

  const gstPercentage = 18;
  const taxableAmount = (transaction.serviceCharge / (1 + (gstPercentage / 100)));
  const calculatedGst = transaction.serviceCharge - taxableAmount;

  return (
    <div id="receipt-modal-container" className="fixed inset-0 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 z-50 overflow-y-auto">
      <div id="receipt-modal-card" className="bg-white rounded-2xl shadow-xl w-full max-w-md overflow-hidden border border-zinc-200">
        
        {/* Modal Toolbar */}
        <div className="bg-zinc-50 border-b border-zinc-100 px-6 py-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-2.5 h-2.5 bg-indigo-600 rounded-full"></span>
            <h3 className="font-bold text-zinc-900 text-sm">Receipt & Thermal Billing</h3>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-zinc-200 rounded-lg text-zinc-500 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Outer Receipt Paper Container */}
        <div className="p-6 bg-zinc-100 flex justify-center">
          
          {/* Thermal Slip Content Frame */}
          <div 
            ref={printAreaRef}
            id="receipt-print-area" 
            className="w-[280px] bg-white border border-zinc-300 shadow-sm p-4 text-zinc-900 font-mono text-[11px] leading-relaxed relative flex flex-col"
            style={{ fontFamily: "'Courier New', Courier, monospace" }}
          >
            {/* Thermal paper notches mock */}
            <div className="absolute top-0 left-0 right-0 h-1.5 bg-zinc-200 flex overflow-hidden opacity-50">
              {Array.from({ length: 28 }).map((_, i) => (
                <div key={i} className="w-2.5 h-2.5 bg-white rotate-45 shrink-0 -translate-y-1.5" />
              ))}
            </div>

            <div className="text-center mt-3">
              <span className="header select-none block text-[13px] font-bold">DIGITAL CSC EXPRESS</span>
              <p className="text-[10px] text-zinc-600">CENTRE CODE: CSC-IN-038290</p>
              <p className="text-[10px] text-zinc-600">VIJAYALUX DIGITAL SEVA CENTRE</p>
              <p className="text-[9px] text-zinc-500">Contact: +91 9422162837</p>
            </div>

            <div className="dashed-line border-t border-dashed border-zinc-400 my-2"></div>

            <div className="text-left space-y-1 text-zinc-800 text-[10px]">
              <div><strong>TXN ID:</strong> {transaction.id}</div>
              <div><strong>DATE:</strong> {new Date(transaction.createdAt).toLocaleString()}</div>
              <div><strong>CUST NAME:</strong> {transaction.customerName}</div>
              <div><strong>MOBILE:</strong> {transaction.customerMobile}</div>
              <div><strong>OPERATOR:</strong> {transaction.employeeName}</div>
            </div>

            <div className="dashed-line border-t border-dashed border-zinc-400 my-2"></div>

            {/* Service Rows */}
            <table className="w-full text-left border-collapse item-table">
              <thead>
                <tr className="font-bold border-b border-dashed border-zinc-400">
                  <th className="pb-1">Service Description</th>
                  <th className="pb-1 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr className="align-top text-zinc-800">
                  <td className="py-1">
                    {transaction.serviceName}
                    <div className="text-[9px] text-zinc-500">Includes 18% GST Compliance</div>
                  </td>
                  <td className="py-1 text-right font-medium">₹{transaction.serviceCharge.toFixed(2)}</td>
                </tr>
                {transaction.govtFee > 0 && (
                  <tr className="align-top text-zinc-800">
                    <td className="py-1">Portal / Govt processing fee</td>
                    <td className="py-1 text-right font-medium">₹{transaction.govtFee.toFixed(2)}</td>
                  </tr>
                )}
              </tbody>
            </table>

            <div className="dashed-line border-t border-dashed border-zinc-400 my-2"></div>

            {/* Calculations summaries */}
            <div className="space-y-1 text-[10px] text-zinc-800">
              <div className="flex justify-between">
                <span>Taxable Amount (Excl. 18% GST):</span>
                <span>₹{taxableAmount.toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>CGST (9.0%):</span>
                <span>₹{(calculatedGst / 2).toFixed(2)}</span>
              </div>
              <div className="flex justify-between">
                <span>SGST (9.0%):</span>
                <span>₹{(calculatedGst / 2).toFixed(2)}</span>
              </div>
              <div className="flex justify-between font-bold text-zinc-900 pt-1 border-t border-dotted border-zinc-300">
                <span>TOTAL AMOUNT:</span>
                <span>₹{(transaction.serviceCharge + transaction.govtFee).toFixed(2)}</span>
              </div>
            </div>

            <div className="dashed-line border-t border-dashed border-zinc-400 my-2"></div>

            <div className="text-zinc-800 text-[10px]">
              <div><strong>PAYMENT STATUS:</strong> <span className="font-bold underline">{transaction.paymentStatus.toUpperCase()}</span></div>
              <div><strong>MODE:</strong> {transaction.paymentMode.toUpperCase()}</div>
              {transaction.upiTxnId && (
                <div className="break-all"><strong>UPI TXN ID:</strong> {transaction.upiTxnId}</div>
              )}
              {transaction.upiApp && (
                <div><strong>UPI APP:</strong> {transaction.upiApp}</div>
              )}
            </div>

            <div className="double-dashed-line border-t-2 border-dashed border-zinc-400 my-3"></div>

            <div className="text-center font-bold text-[9px] text-zinc-600 footer">
              <p>*** VALID CSC SEVA RECEIPT ***</p>
              <p className="mt-1">Thanks for choice of Service!</p>
              <p>Verify status online via Portal</p>
              <p className="mt-1 font-normal text-[8px] text-zinc-400">Powered by Google Workspace Cloud Sync</p>
            </div>
            
            {/* Bottom notches mock */}
            <div className="absolute bottom-0 left-0 right-0 h-1.5 bg-zinc-200 flex overflow-hidden opacity-50">
              {Array.from({ length: 28 }).map((_, i) => (
                <div key={i} className="w-2.5 h-2.5 bg-white rotate-45 shrink-0 translate-y-1" />
              ))}
            </div>
          </div>

        </div>

        {/* Print controls */}
        <div className="px-6 py-4 bg-zinc-50 border-t border-zinc-100 flex gap-2">
          <button 
            onClick={handlePrint}
            className="flex-1 py-2 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
          >
            <Printer className="w-4 h-4" /> Print Thermal Slip
          </button>
          
          <button 
            onClick={onClose}
            className="flex-1 py-2 border border-zinc-200 hover:bg-zinc-100 text-zinc-700 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
          >
            Done
          </button>
        </div>

      </div>
    </div>
  );
}
