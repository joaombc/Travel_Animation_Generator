"use client";
import { useEffect, useState } from "react";
import { Loader2, LogOut, ShieldCheck, UserRound } from "lucide-react";
import { api } from "@/lib/api";
import { useData } from "@/store/data";

export default function SettingsPage() {
  const user = useData((s) => s.user);
  const [mode, setMode] = useState<"register" | "login">("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    void useData.getState().refreshUser();
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    try {
      if (mode === "register") await api.register(email, password, name || undefined);
      else await api.login(email, password);
      await useData.getState().refreshUser();
      await useData.getState().refresh();
      setPassword("");
      setMsg({ ok: true, text: mode === "register" ? "Account created. Your journeys now belong to it." : "Signed in." });
    } catch (err) {
      setMsg({ ok: false, text: err instanceof Error ? err.message : "Something went wrong" });
    } finally {
      setBusy(false);
    }
  };

  const logout = async () => {
    await api.logout();
    useData.setState({ user: null, journeys: [], loaded: false });
    await useData.getState().refresh();
  };

  return (
    <div className="mx-auto max-w-2xl px-5 py-8 md:px-10 md:py-12">
      <h1 className="font-display text-4xl">Settings</h1>

      <section className="mt-8 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-6">
        <div className="flex items-center gap-3">
          <span className="grid size-11 place-items-center rounded-full bg-white/10"><UserRound className="size-5" /></span>
          <div>
            <h2 className="font-medium">{user && !user.isGuest ? user.name || user.email : "Guest session"}</h2>
            <p className="text-sm text-white/50">
              {user && !user.isGuest ? user.email : "You’re using a guest account tied to this browser. Create an account to keep your journeys if you clear your browser data, and to open them on other devices."}
            </p>
          </div>
        </div>

        {user && !user.isGuest ? (
          <button className="btn-ghost mt-5" onClick={logout}><LogOut className="size-4" /> Sign out</button>
        ) : (
          <form onSubmit={submit} className="mt-6 space-y-3">
            <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1 text-sm">
              {(["register", "login"] as const).map((m) => (
                <button type="button" key={m} onClick={() => setMode(m)} className={`flex-1 rounded-lg py-1.5 ${mode === m ? "bg-white/10 text-white" : "text-white/50"}`}>
                  {m === "register" ? "Create account" : "Sign in"}
                </button>
              ))}
            </div>
            {mode === "register" && <input className="field" placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" />}
            <input className="field" type="email" required placeholder="Email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
            <input className="field" type="password" required minLength={8} placeholder="Password (8+ characters)" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "register" ? "new-password" : "current-password"} />
            <button className="btn-primary w-full" disabled={busy}>{busy && <Loader2 className="size-4 animate-spin" />}{mode === "register" ? "Create account" : "Sign in"}</button>
            {mode === "login" && <p className="text-xs text-white/45">When you sign in, Wayline moves the journeys you made as a guest in this browser into your account.</p>}
          </form>
        )}
        {msg && <p className={`mt-3 text-sm ${msg.ok ? "text-emerald-300" : "text-red-300"}`}>{msg.text}</p>}
      </section>

      <section className="mt-6 rounded-2xl border border-white/[0.07] bg-white/[0.025] p-6 text-sm text-white/60">
        <h2 className="mb-2 flex items-center gap-2 font-medium text-white"><ShieldCheck className="size-4 text-gold" /> Data & map sources</h2>
        <ul className="list-disc space-y-1.5 pl-5">
          <li>Place search queries OpenStreetMap data through Photon. This server sends the requests and caches the results, so your browser never holds an API key.</li>
          <li>OSRM calculates road, bike and walking routes from OpenStreetMap. No free service routes trains or ships worldwide, so the editor labels those lines “approx”.</li>
          <li>Flights follow great-circle paths, the shortest route over the Earth’s surface.</li>
          <li>Basemaps: NASA EOSDIS GIBS (Blue Marble, Black Marble) and Esri.</li>
          <li>Your browser renders the video. Wayline uploads nothing.</li>
        </ul>
      </section>
    </div>
  );
}
