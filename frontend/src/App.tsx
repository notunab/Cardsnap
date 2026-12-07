
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { useEffect } from "react";

import Navbar from "./components/Navbar";
import BottomNav from "./components/BottomNav";

import Home from "./pages/Home";
import Contacts from "./pages/Contacts";
import History from "./pages/History";
import Settings from "./pages/Settings";

import { supabase } from "./services/supabase";

function App() {
  useEffect(() => {
    const checkSupabase = async () => {
      try {
        // Test 1: Supabase Auth connection
        const { data: authData, error: authError } =
          await supabase.auth.getSession();

        if (authError) {
          console.error("Auth connection failed:", authError.message);
        } else {
          console.log("Supabase Auth connection successful!");
          console.log("Current session:", authData.session);
        }

      } catch (err) {
        console.error("Supabase test error:", err);
      }
    };

    checkSupabase();
  }, []);

  return (
    <BrowserRouter>
      <div className="min-h-screen bg-[#F7F8F5]">
        <Navbar />

        <Routes>
          <Route path="/" element={<Home />} />
          <Route path="/contacts" element={<Contacts />} />
          <Route path="/history" element={<History />} />
          <Route path="/settings" element={<Settings />} />
        </Routes>

        <BottomNav />
      </div>
    </BrowserRouter>
  );
}

export default App;
