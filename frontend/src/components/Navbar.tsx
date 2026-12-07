
import { ScanLine, UserRound } from "lucide-react";

export default function Navbar() {
  return (
    <header className="w-full bg-white border-b border-gray-100">
      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between">

        {/* Brand */}
        <div className="flex items-center gap-3">
          <div className="bg-emerald-900 text-white p-3 rounded-xl">
            <ScanLine size={25} />
          </div>

          <div>
            <h1 className="text-xl font-bold text-emerald-950">
              CardSnap
            </h1>
            <p className="text-xs text-gray-500">
              Scan • Extract • Organize
            </p>
          </div>
        </div>

        {/* Profile */}
        <button className="p-3 bg-gray-50 rounded-full hover:bg-gray-100">
          <UserRound size={21} />
        </button>

      </div>
    </header>
  );
}
