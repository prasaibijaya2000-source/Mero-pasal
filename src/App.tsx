import React, { useEffect, useState } from "react";
import { ArrowRight, Network, ScanBarcode, ShieldCheck, Wifi } from "lucide-react";
import { MART } from "./data/martData";
import { api, type LanInfoResponse } from "./utils/api";

export default function App() {
  const [lanInfo, setLanInfo] = useState<LanInfoResponse | null>(null);
  const [serverOnline, setServerOnline] = useState<boolean | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.health(), api.lanInfo()])
      .then(([, lan]) => {
        if (!active) return;
        setServerOnline(true);
        setLanInfo(lan);
      })
      .catch(() => {
        if (active) setServerOnline(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="min-h-screen bg-slate-900 text-slate-100 flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-4xl space-y-6">
        <header className="text-center space-y-2">
          <div className="inline-grid h-12 w-12 place-items-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white shadow-lg">
            {MART.shortCode}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {MART.name}
          </h1>
          <p className="text-sm text-slate-300">
            {MART.address} · Local Server &amp; LAN / Wi-Fi Network Apps
          </p>
        </header>

        {/* Two Separate Web Apps */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <a
            href="/pos"
            className="group bg-white text-slate-900 rounded-xl border border-slate-200 p-6 shadow-xl hover:border-emerald-500 transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="h-11 w-11 rounded-lg bg-emerald-50 text-emerald-700 grid place-items-center">
                  <ScanBarcode className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="font-mono text-xs font-semibold text-emerald-700">
                  /pos
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                POS Counter Terminal App
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Dedicated billing terminal for counter computers and tablets connected via LAN cable or Wi-Fi. Includes barcode scanning, cash &amp; QR checkout, and 80mm receipt printing.
              </p>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-emerald-700">
              <span>Launch POS Counter App</span>
              <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition" aria-hidden="true" />
            </div>
          </a>

          <a
            href="/admin"
            className="group bg-white text-slate-900 rounded-xl border border-slate-200 p-6 shadow-xl hover:border-emerald-500 transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="h-11 w-11 rounded-lg bg-slate-100 text-slate-800 grid place-items-center">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="font-mono text-xs font-semibold text-slate-600">
                  /admin
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                Admin Server Console App
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Dedicated back-office console running on the main server computer for inventory, barcode labels, supplier purchases, returns, vendor khata, expenses, Excel exports &amp; backups.
              </p>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-slate-900">
              <span>Launch Admin Console App</span>
              <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition" aria-hidden="true" />
            </div>
          </a>
        </div>

        {/* LAN & Wi-Fi Connectivity Panel */}
        <section
          aria-label="LAN network connectivity details"
          className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Network className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Local LAN &amp; Wi-Fi Server Status</span>
            </div>
            <span className="inline-flex items-center gap-1.5 text-xs font-mono text-slate-300">
              <Wifi
                className={`h-3.5 w-3.5 ${
                  serverOnline ? "text-emerald-400" : "text-amber-400"
                }`}
                aria-hidden="true"
              />
              <span>
                {serverOnline === null
                  ? "Checking server…"
                  : serverOnline
                  ? `Online (${lanInfo?.host ?? "0.0.0.0"}:${lanInfo?.port ?? 3000})`
                  : "Offline"}
              </span>
            </span>
          </div>

          {lanInfo && lanInfo.interfaces.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs font-mono">
              {lanInfo.interfaces.map((iface) => (
                <div
                  key={`${iface.interfaceName}-${iface.address}`}
                  className="rounded-lg bg-slate-900/80 border border-slate-700 px-3 py-2 text-slate-200"
                >
                  <div className="text-slate-400">{iface.interfaceName}</div>
                  <div className="mt-0.5">
                    POS: http://{iface.address}:{lanInfo.port}/pos
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
