
import { NavLink } from "react-router-dom";
import {
  Home,
  Users,
  History,
  Settings
} from "lucide-react";

const navigation = [
  { name: "Home", path: "/", icon: Home },
  { name: "Contacts", path: "/contacts", icon: Users },
  { name: "History", path: "/history", icon: History },
  { name: "Settings", path: "/settings", icon: Settings },
];

export default function BottomNav() {
  return (
    <nav className="fixed bottom-0 left-0 w-full bg-white border-t border-gray-200 z-50">
      <div className="w-full flex justify-around py-3">

        {navigation.map((item) => {
          const Icon = item.icon;

          return (
            <NavLink
              key={item.path}
              to={item.path}
              className={({ isActive }) =>
                `flex flex-col items-center gap-1 text-xs transition ${
                  isActive
                    ? "text-emerald-800 font-semibold"
                    : "text-gray-500"
                }`
              }
            >
              <Icon size={22} />
              {item.name}
            </NavLink>
          );
        })}

      </div>
    </nav>
  );
}
