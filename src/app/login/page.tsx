"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { APP_VERSION } from "@/lib/version";
import {
  GraduationCap,
  Lock,
  Mail,
  ArrowRight,
  Eye,
  EyeOff,
  AlertCircle,
  Sun,
  Moon,
  Loader2,
  ShieldCheck,
  Server,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  getSafeNextUrl,
  isNativeApp,
  notifyNativeLogout,
  notifyNativeTheme,
  openNativeCallSyncSetup,
  syncAuthToNative,
} from "@/lib/nativeBridge";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rememberMe, setRememberMe] = useState(true);
  const [isDark, setIsDark] = useState(true);
  const [wasDeactivated, setWasDeactivated] = useState(false);
  const [inNativeApp, setInNativeApp] = useState(false);
  const [geoLocation, setGeoLocation] = useState<{
    latitude?: number;
    longitude?: number;
    timezone: string;
  }>({
    timezone: "Asia/Kolkata",
  });

  useEffect(() => {
    let isDarkMode = document.documentElement.classList.contains("dark");
    try {
      const savedTheme = localStorage.getItem("dreamdesk_theme");
      if (savedTheme === "dark") {
        document.documentElement.classList.add("dark");
        isDarkMode = true;
      } else if (savedTheme === "light") {
        document.documentElement.classList.remove("dark");
        isDarkMode = false;
      }
    } catch {}
    setIsDark(isDarkMode);
    notifyNativeTheme(isDarkMode);
    setInNativeApp(isNativeApp());

    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("reason") === "deactivated") {
        setWasDeactivated(true);
        notifyNativeLogout();
      }

      try {
        const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata";
        setGeoLocation((prev) => ({ ...prev, timezone: tz }));
      } catch {}

      if ("geolocation" in navigator) {
        navigator.geolocation.getCurrentPosition(
          (pos) => {
            setGeoLocation({
              latitude: pos.coords.latitude,
              longitude: pos.coords.longitude,
              timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Kolkata",
            });
          },
          () => {},
          { timeout: 3500, maximumAge: 300000 }
        );
      }
    }
  }, []);

  const toggleTheme = () => {
    const nextDark = !isDark;
    setIsDark(nextDark);
    if (nextDark) {
      document.documentElement.classList.add("dark");
      localStorage.setItem("dreamdesk_theme", "dark");
    } else {
      document.documentElement.classList.remove("dark");
      localStorage.setItem("dreamdesk_theme", "light");
    }
    notifyNativeTheme(nextDark);
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError("Please provide your email address and password.");
      return;
    }

    setLoading(true);
    setError(null);
    setWasDeactivated(false);

    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          password,
          locationInfo: geoLocation,
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Authentication failed.");
      }

      if (data.sessionId && data.user) {
        syncAuthToNative(data.sessionId, data.user, "login");
      }

      const params = new URLSearchParams(window.location.search);
      const nextUrl = getSafeNextUrl(params.get("next"));
      window.location.replace(nextUrl || "/");
    } catch (err: any) {
      setError(err.message || "Invalid credentials. Please verify your details.");
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex flex-col justify-center items-center p-4 bg-background text-foreground relative selection:bg-primary/20 selection:text-primary">
      {/* Background Ambient Glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute -top-40 -left-40 w-96 h-96 bg-primary/10 rounded-full blur-3xl opacity-60 dark:opacity-40" />
        <div className="absolute -bottom-40 -right-40 w-96 h-96 bg-blue-500/10 rounded-full blur-3xl opacity-60 dark:opacity-40" />
      </div>

      {/* Floating Theme Toggle */}
      <div className="absolute top-5 right-5 z-20">
        <Button
          variant="outline"
          size="icon"
          onClick={toggleTheme}
          className="h-9 w-9 rounded-xl border border-border/70 bg-card/60 backdrop-blur-md hover:bg-card text-muted-foreground hover:text-foreground shadow-xs cursor-pointer"
          title={isDark ? "Switch to Light Mode" : "Switch to Dark Mode"}
         aria-label="Action">
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </Button>
      </div>

      {/* Main Login Card */}
      <div className="w-full max-w-[420px] z-10 animate-in fade-in zoom-in-95 duration-300">
        <div className="bg-card/90 backdrop-blur-xl border border-border/80 shadow-2xl rounded-3xl p-7 sm:p-9 space-y-6">
          {/* Header & Logo */}
          <div className="text-center space-y-2">
            <img
              src="/logo.png"
              alt="DreamDesk CRM"
              className="w-12 h-12 rounded-2xl object-contain mx-auto bg-card p-1 shadow-md mb-1 ring-1 ring-border/50"
            />
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              DreamDesk CRM
            </h1>
            <p className="text-xs text-muted-foreground">
              Admissions & Institutional Counseling Workspace
            </p>
          </div>

          {/* Deactivation Notice */}
          {wasDeactivated && (
            <div className="p-3.5 rounded-2xl bg-destructive/10 border border-destructive/30 text-destructive text-xs space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>Session Terminated</span>
              </div>
              <p className="text-[11px] text-destructive/80 leading-relaxed">
                Your account was deactivated by a system administrator.
              </p>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-3 rounded-xl bg-destructive/10 border border-destructive/30 text-destructive text-xs flex items-center gap-2 animate-in fade-in">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span className="font-medium">{error}</span>
            </div>
          )}

          {/* Login Form */}
          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/90">
                Email Address
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@dreamdesk.in"
                  className="pl-10 h-11 text-xs rounded-xl bg-background/80 border-border/80 focus-visible:ring-primary"
                  autoFocus
                  required
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-foreground/90">
                Password
              </label>
              <div className="relative">
                <Lock className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                <Input
                  type={showPassword ? "text" : "password"}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••••••"
                  className="pl-10 pr-10 h-11 text-xs rounded-xl bg-background/80 border-border/80 focus-visible:ring-primary"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground cursor-pointer"
                  tabIndex={-1}
                >
                  {showPassword ? (
                    <EyeOff className="w-4 h-4" />
                  ) : (
                    <Eye className="w-4 h-4" />
                  )}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between text-xs pt-1">
              <label className="flex items-center gap-2 cursor-pointer select-none text-muted-foreground hover:text-foreground">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded border-border text-primary focus:ring-primary w-3.5 h-3.5"
                />
                <span>Remember this device</span>
              </label>
            </div>

            <Button
              type="submit"
              disabled={loading}
              className="w-full h-11 rounded-xl text-xs font-bold gap-2 shadow-md shadow-primary/20 cursor-pointer mt-2"
            >
              {loading ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Verifying credentials...</span>
                </>
              ) : (
                <>
                  <span>Sign In</span>
                  <ArrowRight className="w-4 h-4" />
                </>
              )}
            </Button>

            {inNativeApp && (
              <button
                type="button"
                onClick={() => openNativeCallSyncSetup()}
                className="w-full h-9 rounded-xl border border-border/80 bg-muted/40 hover:bg-muted text-muted-foreground hover:text-foreground text-[11px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                <Server className="w-3.5 h-3.5" />
                <span>Change Server URL</span>
              </button>
            )}
          </form>

          {/* Footer Security Badge & Version */}
          <div className="pt-2 border-t border-border/60 flex flex-col items-center justify-center gap-1 text-[11px] text-muted-foreground/80">
            <div className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
              <span>Encrypted Session • Enterprise RBAC</span>
            </div>
            <div className="text-[10px] font-mono text-muted-foreground/60">
              DreamDesk CRM {APP_VERSION}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
