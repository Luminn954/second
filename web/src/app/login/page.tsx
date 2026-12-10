"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  AtSign,
  CheckCircle2,
  ChevronDown,
  Eye,
  EyeOff,
  Lock,
  MapPin,
} from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import TriCylinderSculpture from "@/components/TriCylinderSculpture";
import PageTransitionOverlay, {
  ShutterPhase,
} from "@/components/PageTransitionOverlay";
import { SecondApiError, getApiOrigin, secondApi } from "@/lib/apiClient";
import { hydrateAllFromBackend } from "@/lib/backendSync";
import { clearUserAccountCache, setDashboardTarget } from "@/lib/appStore";

type AuthTab = "login" | "register";
type ViewState = "form" | "forgot" | "forgot_sent" | "success";

interface StoredDemoAccount {
  name: string;
  username: string;
  city: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
}

const DEMO_ACCOUNT: StoredDemoAccount = {
  name: "Demo User",
  username: "user",
  city: "Bandung",
};
const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD ?? "";

const TICKER_ITEMS = [
  "PEMBAYARAN LANGSUNG",
  "PRE-MODERASI KURATOR",
  "CHAT NEGO 2-ARAH",
  "J&T & KURIR + PAJAK 10RB",
  "PELACAKAN PENJUAL → PEMBELI",
];

export default function LoginPage() {
  const router = useRouter();
  const [entered, setEntered] = useState(false);
  const [shutterPhase, setShutterPhase] = useState<ShutterPhase>("revealing");
  const [focusedField, setFocusedField] = useState(false);
  const [jakartaTime, setJakartaTime] = useState("--:--");
  const [mousePos, setMousePos] = useState({ x: 32, y: 48 });

  // Auth form state — Pure Username & Password
  const [authTab, setAuthTab] = useState<AuthTab>("login");
  const [view, setView] = useState<ViewState>("form");

  // Fields
  const [fullName, setFullName] = useState("");
  const [city, setCity] = useState("Jakarta Selatan");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remainInSystem, setRemainInSystem] = useState(true);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [authReason, setAuthReason] = useState<
    "sell" | "dashboard" | "cart" | "chat" | null
  >(null);
  const [signedInUser, setSignedInUser] = useState<StoredDemoAccount | null>(
    null
  );

  // Detect redirect intent from Landing or blocked Dashboard/Cart
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const restrictedNotice = window.sessionStorage.getItem("second_restricted_notice");
      if (restrictedNotice) {
        setErrorMsg(restrictedNotice);
        window.sessionStorage.removeItem("second_restricted_notice");
      }
      const params = new URLSearchParams(window.location.search);
      const fromUrl = params.get("next");
      const fromIntent = window.sessionStorage.getItem("bekas_post_login_intent");
      const intent = fromUrl || fromIntent;
      if (
        intent === "sell" ||
        intent === "dashboard" ||
        intent === "cart" ||
        intent === "chat"
      ) {
        setAuthReason(intent);
      }
    } catch {
      // ignore
    }
  }, []);

  // Subtle ambient pointer spotlight glow matching Hero & Dashboard aura
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const x = Math.round((e.clientX / Math.max(1, window.innerWidth)) * 100);
      const y = Math.round((e.clientY / Math.max(1, window.innerHeight)) * 100);
      setMousePos({ x, y });
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => window.removeEventListener("pointermove", onMove);
  }, []);

  // Live WIB Clock
  useEffect(() => {
    const tick = () => {
      try {
        const formatted = new Intl.DateTimeFormat("id-ID", {
          timeZone: "Asia/Jakarta",
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(new Date());
        setJakartaTime(formatted.replace(".", ":"));
      } catch {
        const d = new Date();
        setJakartaTime(
          `${String(d.getHours()).padStart(2, "0")}:${String(
            d.getMinutes()
          ).padStart(2, "0")}`
        );
      }
    };
    tick();
    const id = setInterval(tick, 15000);
    return () => clearInterval(id);
  }, []);

  // Keep local account registry seeded silently
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("bekas_demo_accounts");
      const accounts: Record<string, StoredDemoAccount> = raw
        ? JSON.parse(raw)
        : {};
      if (accounts["demo.bekas"]?.name === "Demo Bekas") {
        delete accounts["demo.bekas"];
      }
      if (!accounts[DEMO_ACCOUNT.username]) {
        accounts[DEMO_ACCOUNT.username] = DEMO_ACCOUNT;
      }
      window.localStorage.setItem(
        "bekas_demo_accounts",
        JSON.stringify(accounts)
      );
    } catch {
      // ignore when browser storage is unavailable
    }
  }, []);

  // Continuous 2-phase shutter reveal
  useEffect(() => {
    let fromLanding = false;
    try {
      fromLanding =
        window.sessionStorage.getItem("bekas_transition") === "to-login";
      window.sessionStorage.removeItem("bekas_transition");
    } catch {
      // ignore
    }
    if (!fromLanding) {
      setShutterPhase("idle");
      const raf = requestAnimationFrame(() =>
        setTimeout(() => setEntered(true), 40)
      );
      return () => cancelAnimationFrame(raf);
    }
    const timer = setTimeout(() => setEntered(true), 160);
    return () => clearTimeout(timer);
  }, []);

  const handleRevealDone = useCallback(() => {
    setShutterPhase("idle");
  }, []);

  const navigateWithTransition = (href: string) => {
    setShutterPhase("closing");
    try {
      if (href.startsWith("/dashboard")) {
        window.sessionStorage.setItem("bekas_transition", "to-dashboard");
      } else {
        window.sessionStorage.setItem("bekas_transition", "to-home");
        window.sessionStorage.setItem("bekas_home_reveal", "1");
      }
    } catch {
      // ignore
    }
    setTimeout(() => {
      router.push(href);
    }, 660);
  };

  const sanitizeUsername = (val: string) =>
    val.toLowerCase().replace(/^@+/, "").replace(/[^a-z0-9._]/g, "");

  const passwordScore = (() => {
    let score = 0;
    if (password.length >= 6) score++;
    if (password.length >= 10) score++;
    if (/[A-Z]/.test(password) && /[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    return score;
  })();

  const completeSession = (userObj: StoredDemoAccount) => {
    try {
      window.localStorage.setItem(
        "bekas_user_session",
        JSON.stringify({
          ...userObj,
          identifier: `@${userObj.username}`,
          role: "user",
          remember: remainInSystem,
          signedInAt: new Date().toISOString(),
        })
      );
      window.sessionStorage.removeItem("bekas_post_login_intent");
    } catch {
      // ignore
    }
    setSignedInUser(userObj);
    setView("success");
  };

  const handlePrimarySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const cleanUser = sanitizeUsername(username.trim());
    if (cleanUser.length < 3) {
      setErrorMsg("Username minimal 3 karakter (huruf, angka, titik, atau _).");
      return;
    }

    if (authTab === "register") {
      if (password.length < 6) {
        setErrorMsg("Kata sandi minimal 6 karakter.");
        return;
      }
      if (fullName.trim().length < 2) {
        setErrorMsg("Isi nama lengkap terlebih dahulu.");
        return;
      }
      if (password !== confirmPassword) {
        setErrorMsg("Konfirmasi kata sandi tidak cocok.");
        return;
      }
    } else if (password.length < 3) {
      setErrorMsg("Masukkan kata sandi akun Anda.");
      return;
    }

    setIsSubmitting(true);
    try {
      const res =
        authTab === "register"
          ? await secondApi.register({
              username: cleanUser,
              full_name: fullName.trim(),
              password,
              city,
            })
          : await secondApi.login(cleanUser, password);

      const u = res.data.user || {};
      const account: StoredDemoAccount = {
        name: String(u.full_name || u.name || fullName.trim() || cleanUser),
        username: String(u.username || cleanUser),
        city: String(u.city || city || "Jakarta Selatan"),
        email: String(u.email || "") || undefined,
        phone: String(u.phone || "") || undefined,
        avatarUrl: String(u.avatar_url || "") || undefined,
      };
      clearUserAccountCache(true);
      completeSession(account);
      await hydrateAllFromBackend();
    } catch (err) {
      if (err instanceof SecondApiError) {
        setErrorMsg(err.message);
      } else {
        setErrorMsg(
          `Gagal terhubung ke server backend MySQL (${getApiOrigin()}). Pastikan backend sudah menyala.`
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleForgotSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanUser = sanitizeUsername(username.trim());
    if (cleanUser.length < 3) {
      setErrorMsg("Masukkan username terdaftar minimal 3 karakter.");
      return;
    }
    setUsername(cleanUser);
    setErrorMsg(null);
    setView("forgot_sent");
  };

  return (
    <main className="relative min-h-screen w-full bg-[#040508] text-white overflow-hidden flex flex-col justify-between">
      {/* Continuous 5-Column Architectural Shutter Transition */}
      <PageTransitionOverlay
        phase={shutterPhase}
        wordmark="SECOND®"
        onRevealDone={handleRevealDone}
      />

      {/* Editorial Obsidian Dot Grain + Architectural Line Grid */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 editorial-grain opacity-[0.45]"
      />
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 opacity-[0.16]"
        style={{
          backgroundImage:
            "linear-gradient(to right, rgba(255,255,255,0.06) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.06) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage:
            "radial-gradient(ellipse 78% 72% at 50% 48%, black 22%, transparent 92%)",
          WebkitMaskImage:
            "radial-gradient(ellipse 78% 72% at 50% 48%, black 22%, transparent 92%)",
        }}
      />

      {/* Reactive SECOND Ember-Vermilion + Warm Stone Atmospheric Glow */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-0 z-0 transition-opacity duration-700"
        style={{
          background: `radial-gradient(620px circle at ${mousePos.x}% ${mousePos.y}%, rgba(217, 67, 43, 0.14) 0%, rgba(255, 75, 47, 0.04) 42%, transparent 74%), radial-gradient(ellipse 52% 42% at 24% 55%, rgba(217, 67, 43, 0.1) 0%, transparent 70%), radial-gradient(ellipse 54% 38% at 78% 32%, rgba(230, 228, 226, 0.05) 0%, transparent 68%)`,
        }}
      />

      {/* Top Architectural Header Bar — Mirrors AdaptiveHeader */}
      <header
        className={`relative z-10 w-full max-w-[1240px] mx-auto px-5 sm:px-10 pt-6 flex items-center justify-between transition-all duration-700 ${
          entered ? "opacity-100 translate-y-0" : "opacity-0 -translate-y-3"
        }`}
      >
        <button
          type="button"
          onClick={() => navigateWithTransition("/")}
          className="inline-flex items-center gap-2.5 group text-white/95 hover:text-white transition-colors cursor-pointer"
        >
          <BrandLogo size={22} />
          <span className="font-display font-bold tracking-[-0.02em] text-[15px] sm:text-base">
            SECOND<sup className="text-[9px] ml-0.5 font-normal">®</sup>
          </span>
        </button>

        <div className="flex items-center gap-3 sm:gap-4">
          <span className="hidden sm:inline-flex items-center gap-2 font-mono text-[10px] tracking-[0.14em] uppercase text-white/45">
            <span className="w-1.5 h-1.5 rounded-full bg-[#ff4b2f] animate-pulse" />
            WIB → {jakartaTime}
          </span>
          <button
            type="button"
            onClick={() => navigateWithTransition("/")}
            className="inline-flex items-center gap-2 px-4 h-9 rounded-full border border-white/20 hover:border-white bg-white/[0.04] hover:bg-white/[0.1] font-mono text-[10px] tracking-[0.1em] uppercase text-white/85 transition-all cursor-pointer active:scale-95"
          >
            <ArrowLeft className="w-3 h-3" />
            <span>BERANDA</span>
          </button>
        </div>
      </header>

      {/* Main Split Editorial Stage */}
      <div className="relative z-10 flex-1 w-full max-w-[1160px] mx-auto px-5 sm:px-10 py-6 grid grid-cols-1 lg:grid-cols-[1.04fr_0.96fr] items-center gap-10 lg:gap-14">
        {/* LEFT COLUMN — Editorial Headline Reveal + 3D Orbiting Sculpture + Marquee */}
        <div
          className={`flex flex-col items-center lg:items-start justify-center transition-all duration-1000 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            entered
              ? "opacity-100 scale-100 translate-y-0"
              : "opacity-0 scale-95 translate-y-4"
          }`}
        >
          {/* Editorial Eyebrow + Masked Line-Up Reveal */}
          <div className="w-full max-w-[460px] text-center lg:text-left space-y-3 mb-2">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.04] border border-white/[0.08] font-mono text-[9.5px] tracking-[0.14em] uppercase text-white/65">
              <span className="w-1.5 h-1.5 rounded-full bg-[#d9432b] animate-pulse" />
              <span>EKOSISTEM C2C TERKURASI</span>
            </div>
            <div className="space-y-0.5">
              <div className="overflow-hidden">
                <h2 className="font-display text-[30px] sm:text-[38px] font-medium tracking-[-0.04em] leading-[1.06] text-white animate-[maskLineUp_0.75s_cubic-bezier(0.22,1,0.36,1)_both]">
                  Barang lama,
                </h2>
              </div>
              <div className="overflow-hidden">
                <p className="font-display text-[30px] sm:text-[38px] font-medium tracking-[-0.04em] leading-[1.06] text-white/45 animate-[maskLineUp_0.85s_cubic-bezier(0.22,1,0.36,1)_0.08s_both]">
                  cerita baru.
                </p>
              </div>
            </div>
          </div>

          {/* 3D Interactive Kinetic Triangle Sculpture */}
          <div className="w-full max-w-[420px] mx-auto lg:mx-0">
            <TriCylinderSculpture
              activeGlow={focusedField || isSubmitting || view === "success"}
            />
          </div>

          {/* Kinetic Endless Marquee Strip — Matches Landing Manifesto */}
          <div className="w-full max-w-[460px] border-y border-white/[0.08] py-2.5 overflow-hidden select-none">
            <div className="animate-marquee items-center gap-6 font-mono text-[10px] tracking-[0.16em] uppercase text-white/55">
              {[...TICKER_ITEMS, ...TICKER_ITEMS].map((label, idx) => (
                <span key={idx} className="inline-flex items-center gap-6 shrink-0">
                  <span className={idx % 2 === 1 ? "text-[#ff4b2f]/90" : ""}>
                    {label}
                  </span>
                  <span className="text-white/25">×</span>
                </span>
              ))}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN — Dashboard-Inspired Obsidian Glass Auth Card */}
        <div
          className={`w-full max-w-[432px] mx-auto transition-all duration-[850ms] delay-100 ease-[cubic-bezier(0.22,1,0.36,1)] ${
            entered
              ? "opacity-100 translate-y-0 blur-0"
              : "opacity-0 translate-y-6 blur-[4px]"
          }`}
        >
          <div className="relative rounded-3xl bg-[#111317]/92 backdrop-blur-2xl border border-white/[0.1] shadow-[0_32px_90px_rgba(0,0,0,0.75),0_0_60px_rgba(217,67,43,0.08)] p-6 sm:p-8 overflow-hidden">
            {/* Animated Top Ember Shimmer Sweep */}
            <div
              aria-hidden
              className="pointer-events-none absolute top-0 left-0 right-0 h-[1.5px] bg-white/[0.06] overflow-hidden"
            >
              <span
                className="block w-1/2 h-full bg-gradient-to-r from-transparent via-[#ff4b2f] to-transparent animate-[shimmerSweep_3.2s_infinite]"
              />
            </div>

            {/* Subtle Crosshair Corner Markers */}
            <span
              aria-hidden
              className="pointer-events-none absolute top-3.5 left-3.5 w-2.5 h-2.5 border-t border-l border-white/20"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute top-3.5 right-3.5 w-2.5 h-2.5 border-t border-r border-white/20"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-3.5 left-3.5 w-2.5 h-2.5 border-b border-l border-white/20"
            />
            <span
              aria-hidden
              className="pointer-events-none absolute bottom-3.5 right-3.5 w-2.5 h-2.5 border-b border-r border-white/20"
            />

            {/* Card Status Strip */}
            <div className="flex items-center justify-between pb-5 mb-6 border-b border-white/[0.08]">
              <span className="inline-flex items-center gap-2 font-mono text-[9.5px] tracking-[0.14em] uppercase text-[#ff6b52]">
                <span className="w-1.5 h-1.5 rounded-full bg-[#d9432b] animate-pulse" />
                PORTAL PENGGUNA
              </span>
              <span className="px-2.5 py-0.5 rounded-full border border-white/[0.1] bg-white/[0.04] font-mono text-[9px] tracking-[0.12em] uppercase text-white/55">
                C2C MARKETPLACE
              </span>
            </div>

            {view === "success" && signedInUser ? (
              /* Authenticated Success State */
              <div className="space-y-6 text-center animate-[viewEnter_0.42s_ease-out]">
                <div className="relative w-14 h-14 rounded-full bg-[#d9432b]/18 border border-[#ff4b2f]/45 text-[#ff6b52] flex items-center justify-center mx-auto shadow-[0_0_28px_rgba(217,67,43,0.3)]">
                  <CheckCircle2 className="w-7 h-7" />
                </div>

                <div>
                  <p className="font-mono text-[10px] tracking-[0.16em] uppercase text-emerald-400">
                    SESI AKTIF • TERHUBUNG
                  </p>
                  <h1 className="text-[28px] font-medium tracking-[-0.03em] text-white mt-2">
                    Halo, {signedInUser.name}
                  </h1>
                  <p className="mt-2 text-[13px] text-white/55 leading-relaxed">
                    Masuk sebagai{" "}
                    <span className="font-mono text-white/90">
                      @{signedInUser.username}
                    </span>{" "}
                    • {signedInUser.city}
                  </p>
                </div>

                <div className="rounded-2xl bg-[#090b0f] border border-white/[0.08] px-4 py-3 flex items-center justify-between text-[11.5px] text-white/65">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-[#ff4b2f]" />
                    {signedInUser.city}
                  </span>
                  <span className="font-mono text-[9.5px] tracking-[0.1em] uppercase text-emerald-400">
                    AKUN TERVERIFIKASI
                  </span>
                </div>

                <div className="space-y-2.5 pt-1">
                  {authReason === "sell" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/?sell=1")}
                        className="btn-sheen w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13.5px] font-medium shadow-[0_12px_30px_rgba(217,67,43,0.34)] transition-all duration-300 inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                      >
                        <span>Pasang Iklan Sekarang</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/dashboard")}
                        className="w-full h-10 rounded-full bg-white/[0.05] border border-white/[0.1] hover:border-white/30 text-white/85 hover:text-white text-[12.5px] transition-colors cursor-pointer"
                      >
                        Buka Dashboard
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/#katalog")}
                        className="w-full h-10 rounded-full bg-transparent border border-white/[0.08] hover:border-white/25 text-white/70 hover:text-white text-[12.5px] transition-colors cursor-pointer"
                      >
                        Jelajahi Katalog
                      </button>
                    </>
                  ) : authReason === "chat" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setDashboardTarget({ tab: "chat" });
                          navigateWithTransition("/dashboard");
                        }}
                        className="btn-sheen w-full h-11 rounded-full bg-[#00a884] hover:bg-[#029676] text-white text-[13.5px] font-medium shadow-[0_12px_30px_rgba(0,168,132,0.34)] transition-all duration-300 inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                      >
                        <span>Buka Riwayat Chat Sekarang</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/#katalog")}
                        className="w-full h-10 rounded-full bg-white/[0.05] border border-white/[0.1] hover:border-white/30 text-white/85 hover:text-white text-[12.5px] transition-colors cursor-pointer"
                      >
                        Jelajahi Katalog
                      </button>
                    </>
                  ) : authReason === "cart" ? (
                    <>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/?cart=1")}
                        className="btn-sheen w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13.5px] font-medium shadow-[0_12px_30px_rgba(217,67,43,0.34)] transition-all duration-300 inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                      >
                        <span>Buka Keranjang Sekarang</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/#katalog")}
                        className="w-full h-10 rounded-full bg-white/[0.05] border border-white/[0.1] hover:border-white/30 text-white/85 hover:text-white text-[12.5px] transition-colors cursor-pointer"
                      >
                        Lanjut Pilih Barang di Katalog
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/dashboard")}
                        className="w-full h-10 rounded-full bg-transparent border border-white/[0.08] hover:border-white/25 text-white/70 hover:text-white text-[12.5px] transition-colors cursor-pointer"
                      >
                        Buka Dashboard
                      </button>
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/dashboard")}
                        className="btn-sheen w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13.5px] font-medium shadow-[0_12px_30px_rgba(217,67,43,0.34)] transition-all duration-300 inline-flex items-center justify-center gap-2 cursor-pointer active:scale-[0.98]"
                      >
                        <span>Buka Dashboard</span>
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/#katalog")}
                        className="w-full h-10 rounded-full bg-white/[0.05] border border-white/[0.1] hover:border-white/30 text-white/85 hover:text-white text-[12.5px] transition-colors cursor-pointer"
                      >
                        Jelajahi Katalog
                      </button>
                      <button
                        type="button"
                        onClick={() => navigateWithTransition("/?sell=1")}
                        className="w-full h-10 rounded-full bg-transparent border border-white/[0.08] hover:border-white/25 text-white/70 hover:text-white text-[12.5px] transition-colors cursor-pointer"
                      >
                        Pasang Iklan Sekarang
                      </button>
                    </>
                  )}
                </div>
              </div>
            ) : view === "forgot" || view === "forgot_sent" ? (
              /* Inline Forgot Password */
              <div className="space-y-5 animate-[viewEnter_0.38s_ease-out]">
                <button
                  type="button"
                  onClick={() => {
                    setView("form");
                    setErrorMsg(null);
                  }}
                  className="inline-flex items-center gap-1.5 font-mono text-[10px] tracking-[0.1em] uppercase text-white/50 hover:text-[#ff6b52] transition-colors cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>Kembali ke Masuk</span>
                </button>

                {view === "forgot_sent" ? (
                  <div className="rounded-2xl bg-[#090b0f] border border-[#d9432b]/35 p-5 space-y-2.5">
                    <CheckCircle2 className="w-5 h-5 text-[#ff6b52]" />
                    <h2 className="text-[18px] font-medium text-white">
                      Permintaan tercatat
                    </h2>
                    <p className="text-[12.5px] text-white/60 leading-relaxed">
                      Tiket reset kata sandi untuk{" "}
                      <strong className="font-mono text-white/90">
                        @{username}
                      </strong>{" "}
                      telah diteruskan ke tim dukungan App Pengelola.
                    </p>
                  </div>
                ) : (
                  <form onSubmit={handleForgotSubmit} className="space-y-4">
                    <div>
                      <h1 className="text-[24px] font-medium tracking-[-0.03em] text-white">
                        Reset kata sandi
                      </h1>
                      <p className="mt-1.5 text-[12.5px] text-white/50">
                        Masukkan username akun yang ingin dipulihkan.
                      </p>
                    </div>

                    <div className="flex items-center rounded-2xl bg-[#090b0f] border border-white/[0.1] focus-within:border-[#ff4b2f]/70 focus-within:shadow-[0_0_0_3px_rgba(217,67,43,0.16)] overflow-hidden transition-all">
                      <span className="pl-3.5 pr-2.5 text-white/35">
                        <AtSign className="w-4 h-4" />
                      </span>
                      <input
                        type="text"
                        required
                        placeholder="Username"
                        value={username}
                        onFocus={() => setFocusedField(true)}
                        onBlur={() => setFocusedField(false)}
                        onChange={(e) =>
                          setUsername(sanitizeUsername(e.target.value))
                        }
                        className="flex-1 h-11 pr-4 bg-transparent text-[13.5px] text-white placeholder:text-white/35 focus:outline-none"
                      />
                    </div>

                    {errorMsg && (
                      <p className="text-[12px] text-[#ff6b52]">{errorMsg}</p>
                    )}

                    <button
                      type="submit"
                      className="btn-sheen w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13.5px] font-medium shadow-[0_12px_28px_rgba(217,67,43,0.3)] transition-all cursor-pointer"
                    >
                      Ajukan Reset Sandi
                    </button>
                  </form>
                )}
              </div>
            ) : (
              /* Main Login / Register View */
              <div className="space-y-5">
                {authReason && (
                  <div className="rounded-2xl border border-amber-400/25 bg-amber-500/[0.08] px-3.5 py-2.5 flex items-start gap-2.5 text-[12px] text-amber-100/90 leading-relaxed animate-[viewEnter_0.35s_ease-out]">
                    <Lock className="w-3.5 h-3.5 text-amber-300 shrink-0 mt-0.5" />
                    <span>
                      {authReason === "dashboard"
                        ? "Untuk membuka Dasbor, silakan "
                        : authReason === "chat"
                        ? "Untuk melihat riwayat chat & mengobrol, silakan "
                        : authReason === "cart"
                        ? "Untuk menambahkan barang & menggunakan Keranjang, silakan "
                        : "Untuk menjual barang & pasang iklan, silakan "}
                      <strong className="text-white font-medium">masuk</strong>{" "}
                      atau{" "}
                      <strong className="text-white font-medium">
                        daftar akun
                      </strong>{" "}
                      terlebih dahulu.
                    </span>
                  </div>
                )}

                {/* Dashboard Spring Pill Dock Switcher */}
                <div className="relative grid grid-cols-2 p-1 rounded-full bg-[#090b0f] border border-white/[0.09]">
                  <div
                    aria-hidden
                    className={`absolute top-1 bottom-1 w-[calc(50%-4px)] rounded-full bg-white shadow-[0_4px_16px_rgba(255,255,255,0.2)] transition-transform duration-400 ease-[cubic-bezier(0.34,1.35,0.64,1)] ${
                      authTab === "login"
                        ? "translate-x-0"
                        : "translate-x-[calc(100%+4px)]"
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab("login");
                      setErrorMsg(null);
                    }}
                    className={`relative z-10 py-2 rounded-full font-mono text-[10.5px] tracking-[0.1em] uppercase font-medium transition-colors cursor-pointer ${
                      authTab === "login" ? "text-[#111214]" : "text-white/50 hover:text-white/80"
                    }`}
                  >
                    MASUK
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setAuthTab("register");
                      setErrorMsg(null);
                    }}
                    className={`relative z-10 py-2 rounded-full font-mono text-[10.5px] tracking-[0.1em] uppercase font-medium transition-colors cursor-pointer ${
                      authTab === "register" ? "text-[#111214]" : "text-white/50 hover:text-white/80"
                    }`}
                  >
                    DAFTAR
                  </button>
                </div>

                {/* Editorial Header */}
                <div key={authTab} className="animate-[viewEnter_0.34s_ease-out]">
                  <h1 className="text-[28px] sm:text-[31px] font-medium tracking-[-0.035em] text-white leading-tight">
                    {authTab === "login"
                      ? "Masuk ke Second"
                      : "Buat akun baru"}
                  </h1>
                  <p className="mt-1.5 text-[12.5px] text-white/50 leading-relaxed">
                    {authTab === "login"
                      ? "Gunakan username & kata sandi akunmu untuk lanjut transaksi."
                      : "Daftar cepat tanpa email atau nomor HP — langsung siap jual & beli."}
                  </p>
                </div>

                <form onSubmit={handlePrimarySubmit} className="space-y-3">
                  {authTab === "register" && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 animate-[viewEnter_0.34s_ease-out]">
                      <input
                        type="text"
                        required
                        placeholder="Nama Lengkap"
                        value={fullName}
                        onFocus={() => setFocusedField(true)}
                        onBlur={() => setFocusedField(false)}
                        onChange={(e) => setFullName(e.target.value)}
                        className="w-full h-11 rounded-2xl bg-[#090b0f] border border-white/[0.1] px-3.5 text-[13.5px] text-white placeholder:text-white/35 focus:outline-none focus:border-[#ff4b2f]/70 focus:shadow-[0_0_0_3px_rgba(217,67,43,0.16)] transition-all"
                      />

                      <div className="relative">
                        <select
                          value={city}
                          onFocus={() => setFocusedField(true)}
                          onBlur={() => setFocusedField(false)}
                          onChange={(e) => setCity(e.target.value)}
                          aria-label="Kota Domisili"
                          style={{
                            appearance: "none",
                            WebkitAppearance: "none",
                            MozAppearance: "none",
                          }}
                          className="w-full h-11 appearance-none rounded-2xl bg-[#090b0f] border border-white/[0.1] pl-3.5 pr-9 py-0 leading-[42px] text-[13.5px] text-white/90 focus:outline-none focus:border-[#ff4b2f]/70 focus:shadow-[0_0_0_3px_rgba(217,67,43,0.16)] transition-all cursor-pointer"
                        >
                          <option className="bg-[#111317]">
                            Jakarta Selatan
                          </option>
                          <option className="bg-[#111317]">Jakarta Pusat</option>
                          <option className="bg-[#111317]">Bandung</option>
                          <option className="bg-[#111317]">Surabaya</option>
                          <option className="bg-[#111317]">Yogyakarta</option>
                          <option className="bg-[#111317]">Tangerang</option>
                          <option className="bg-[#111317]">Bekasi</option>
                        </select>
                        <ChevronDown className="w-3.5 h-3.5 text-white/40 pointer-events-none absolute right-3 top-1/2 -translate-y-1/2" />
                      </div>
                    </div>
                  )}

                  {/* Username Input */}
                  <div className="flex items-center rounded-2xl bg-[#090b0f] border border-white/[0.1] focus-within:border-[#ff4b2f]/70 focus-within:shadow-[0_0_0_3px_rgba(217,67,43,0.16)] overflow-hidden transition-all">
                    <span className="pl-3.5 pr-2.5 text-white/35">
                      <AtSign className="w-4 h-4" />
                    </span>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      placeholder="Username"
                      value={username}
                      onFocus={() => setFocusedField(true)}
                      onBlur={() => setFocusedField(false)}
                      onChange={(e) =>
                        setUsername(sanitizeUsername(e.target.value))
                      }
                      className="flex-1 h-11 pr-4 bg-transparent text-[13.5px] text-white placeholder:text-white/35 focus:outline-none"
                    />
                  </div>

                  {/* Password Input */}
                  <div className="relative flex items-center rounded-2xl bg-[#090b0f] border border-white/[0.1] focus-within:border-[#ff4b2f]/70 focus-within:shadow-[0_0_0_3px_rgba(217,67,43,0.16)] overflow-hidden transition-all">
                    <span className="pl-3.5 pr-2.5 text-white/35">
                      <Lock className="w-4 h-4" />
                    </span>
                    <input
                      type={showPassword ? "text" : "password"}
                      required
                      autoComplete={
                        authTab === "login"
                          ? "current-password"
                          : "new-password"
                      }
                      placeholder="Kata Sandi"
                      value={password}
                      onFocus={() => setFocusedField(true)}
                      onBlur={() => setFocusedField(false)}
                      onChange={(e) => setPassword(e.target.value)}
                      className="flex-1 h-11 pr-10 bg-transparent text-[13.5px] text-white placeholder:text-white/35 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={
                        showPassword ? "Sembunyikan sandi" : "Tampilkan sandi"
                      }
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-white/35 hover:text-white/85 p-1 transition-colors cursor-pointer"
                    >
                      {showPassword ? (
                        <EyeOff className="w-4 h-4" />
                      ) : (
                        <Eye className="w-4 h-4" />
                      )}
                    </button>
                  </div>

                  {authTab === "register" && (
                    <div className="space-y-3 animate-[viewEnter_0.34s_ease-out]">
                      {password.length > 0 && (
                        <div className="grid grid-cols-4 gap-1.5 px-1 pt-0.5">
                          {[1, 2, 3, 4].map((lvl) => (
                            <span
                              key={lvl}
                              className={`h-[2px] rounded-full transition-colors ${
                                passwordScore >= lvl
                                  ? passwordScore >= 3
                                    ? "bg-emerald-400"
                                    : "bg-[#f59e0b]"
                                  : "bg-white/10"
                              }`}
                            />
                          ))}
                        </div>
                      )}
                      <div className="flex items-center rounded-2xl bg-[#090b0f] border border-white/[0.1] focus-within:border-[#ff4b2f]/70 focus-within:shadow-[0_0_0_3px_rgba(217,67,43,0.16)] overflow-hidden transition-all">
                        <span className="pl-3.5 pr-2.5 text-white/35">
                          <Lock className="w-4 h-4" />
                        </span>
                        <input
                          type={showPassword ? "text" : "password"}
                          required
                          autoComplete="new-password"
                          placeholder="Konfirmasi Kata Sandi"
                          value={confirmPassword}
                          onFocus={() => setFocusedField(true)}
                          onBlur={() => setFocusedField(false)}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          className="flex-1 h-11 pr-4 bg-transparent text-[13.5px] text-white placeholder:text-white/35 focus:outline-none"
                        />
                      </div>
                    </div>
                  )}

                  {errorMsg && (
                    <p
                      role="alert"
                      className="text-[12px] text-[#ff6b52] pt-0.5 animate-[viewEnter_0.25s_ease-out]"
                    >
                      {errorMsg}
                    </p>
                  )}

                  {/* Signature Ember Pill Action CTA */}
                  <button
                    type="submit"
                    disabled={isSubmitting}
                    className="btn-sheen group mt-2 w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] active:scale-[0.98] disabled:opacity-60 text-white text-[13.5px] font-medium tracking-[0.01em] shadow-[0_12px_32px_rgba(217,67,43,0.34)] transition-all duration-300 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <span>
                      {isSubmitting
                        ? "Memproses..."
                        : authTab === "login"
                        ? "Masuk Sekarang"
                        : "Buat Akun User"}
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 transition-transform duration-300 group-hover:translate-x-0.5" />
                  </button>

                  {/* Bottom Switch & Recovery Row */}
                  <div className="pt-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5">
                      <button
                        type="button"
                        role="switch"
                        aria-checked={remainInSystem}
                        onClick={() => setRemainInSystem((v) => !v)}
                        className={`relative w-9 h-5 rounded-full transition-colors duration-300 cursor-pointer ${
                          remainInSystem
                            ? "bg-[#d9432b]"
                            : "bg-white/12 border border-white/15"
                        }`}
                      >
                        <span
                          className={`absolute top-0.5 left-0.5 w-4 h-4 rounded-full bg-white shadow transition-transform duration-300 ${
                            remainInSystem ? "translate-x-4" : "translate-x-0"
                          }`}
                        />
                      </button>
                      <button
                        type="button"
                        onClick={() => setRemainInSystem((v) => !v)}
                        className="text-[12px] text-white/55 hover:text-white/85 transition-colors cursor-pointer select-none"
                      >
                        Tetap masuk di sistem
                      </button>
                    </div>

                    {authTab === "login" && (
                      <button
                        type="button"
                        onClick={() => {
                          setView("forgot");
                          setErrorMsg(null);
                        }}
                        className="text-[11.5px] text-white/45 hover:text-[#ff6b52] transition-colors cursor-pointer"
                      >
                        Lupa sandi?
                      </button>
                    )}
                  </div>
                </form>
              </div>
            )}

            {/* Card Footer Strip */}
            <div className="mt-6 pt-4 border-t border-white/[0.08] flex items-center justify-between font-mono text-[9px] tracking-[0.12em] uppercase text-white/35">
              <span>SECOND® MARKETPLACE</span>
              <span>PEMBELI &amp; PENJUAL</span>
            </div>
          </div>
        </div>
      </div>

      {/* Bottom Status Footer */}
      <footer
        className={`relative z-10 w-full max-w-[1240px] mx-auto px-5 sm:px-10 pb-5 flex flex-wrap items-center justify-between gap-2 font-mono text-[9.5px] tracking-[0.12em] uppercase text-white/30 transition-opacity duration-700 delay-200 ${
          entered ? "opacity-100" : "opacity-0"
        }`}
      >
        <span>©SECOND® 2026 • PORTAL USER</span>
        <span>PEMBAYARAN TERCATAT • TERHUBUNG</span>
      </footer>
    </main>
  );
}
