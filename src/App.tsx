import React, { useEffect, useState } from "react";
import {
  ArrowRight,
  Cloud,
  Network,
  ScanBarcode,
  Server,
  ShieldCheck,
  Wifi,
} from "lucide-react";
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
      <div className="w-full max-w-5xl space-y-6">
        <header className="text-center space-y-2">
          <div className="inline-grid h-12 w-12 place-items-center rounded-xl bg-emerald-600 text-lg font-extrabold text-white shadow-lg">
            {MART.shortCode}
          </div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            {MART.name} · 3 Separate Apps + Shared Backend
          </h1>
          <p className="text-sm text-slate-300">
            Three independent standalone frontend applications connected over REST API to one shared backend
          </p>
        </header>

        {/* Three Independent Web Applications */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <a
            href="/saas"
            target="_blank"
            rel="noopener noreferrer"
            className="group bg-white text-slate-900 rounded-xl border border-slate-200 p-6 shadow-xl hover:border-emerald-500 transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="h-11 w-11 rounded-lg bg-emerald-50 text-emerald-700 grid place-items-center">
                  <Cloud className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="font-mono text-xs font-semibold text-emerald-700">
                  App 1 · :5171
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                SaaS Onboarding &amp; Licensing
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Standalone owner portal for registration, email verification, branded receipt setup, 30-day trials, activation keys, and central monitoring.
              </p>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-emerald-700">
              <span>Open SaaS App</span>
              <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition" aria-hidden="true" />
            </div>
          </a>

          <a
            href="/pos"
            target="_blank"
            rel="noopener noreferrer"
            className="group bg-white text-slate-900 rounded-xl border border-slate-200 p-6 shadow-xl hover:border-emerald-500 transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="h-11 w-11 rounded-lg bg-emerald-50 text-emerald-700 grid place-items-center">
                  <ScanBarcode className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="font-mono text-xs font-semibold text-emerald-700">
                  App 2 · :5172
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                POS Counter Terminal
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Standalone cashier billing terminal with Shop Code binding, license checks, barcode scanning, cash/QR checkout, and 80mm receipt printing.
              </p>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-emerald-700">
              <span>Open POS App</span>
              <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition" aria-hidden="true" />
            </div>
          </a>

          <a
            href="/admin"
            target="_blank"
            rel="noopener noreferrer"
            className="group bg-white text-slate-900 rounded-xl border border-slate-200 p-6 shadow-xl hover:border-emerald-500 transition flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between gap-3 mb-4">
                <div className="h-11 w-11 rounded-lg bg-slate-100 text-slate-800 grid place-items-center">
                  <ShieldCheck className="h-6 w-6" aria-hidden="true" />
                </div>
                <span className="font-mono text-xs font-semibold text-slate-600">
                  App 3 · :5173
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900">
                Shop Admin Console
              </h2>
              <p className="text-sm text-slate-600 mt-1.5 leading-relaxed">
                Standalone back-office app for stock entry, barcode labels, supplier purchases, returns, vendor khata, expenses, and Excel exports.
              </p>
            </div>
            <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between text-sm font-semibold text-slate-900">
              <span>Open Admin App</span>
              <ArrowRight className="h-4 w-4 group-hover:translate-x-0.5 transition" aria-hidden="true" />
            </div>
          </a>
        </div>

        {/* Shared Backend Connection & Standalone Commands */}
        <section
          aria-label="Shared backend connectivity details"
          className="bg-slate-800/80 border border-slate-700 rounded-xl p-4 sm:p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-white">
              <Server className="h-4 w-4 text-emerald-400" aria-hidden="true" />
              <span>Shared Backend API &amp; Standalone Deployment</span>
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
                  ? "Checking…"
                  : serverOnline
                  ? `API Online (:${lanInfo?.port ?? 3000})`
                  : "Offline"}
              </span>
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs font-mono">
            <div className="rounded-lg bg-slate-900/80 border border-slate-700 px-3 py-2 text-slate-200 space-y-1">
              <div className="text-slate-400">Run Backend + 3 Apps Separately</div>
              <div>API: npm run dev:api (port 4000)</div>
              <div>SaaS: npm run dev:saas (port 5171)</div>
              <div>POS: npm run dev:pos (port 5172)</div>
              <div>Admin: npm run dev:admin (port 5173)</div>
            </div>
            <div className="rounded-lg bg-slate-900/80 border border-slate-700 px-3 py-2 text-slate-200 space-y-1">
              <div className="text-slate-400 flex items-center gap-1.5">
                <Network className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                <span>LAN / Build Outputs (npm run build:separate)</span>
              </div>
              <div>dist-apps/saas · dist-apps/pos · dist-apps/admin</div>
              {lanInfo &&
                lanInfo.interfaces.slice(0, 2).map((iface) => (
                  <div key={`${iface.interfaceName}-${iface.address}`}>
                    {iface.interfaceName}: http://{iface.address}:{lanInfo.port}
                  </div>
                ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
