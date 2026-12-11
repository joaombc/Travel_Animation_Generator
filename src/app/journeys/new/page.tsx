"use client";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { api } from "@/lib/api";
import { useData } from "@/store/data";

export default function NewJourney() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    api
      .createJourney({ title: "Untitled journey", year: new Date().getFullYear() })
      .then(({ journey }) => {
        useData.getState().upsert(journey);
        router.replace(`/journeys/${journey.id}`);
      })
      .catch((e) => setError(e.message));
  }, [router]);
  return (
    <div className="grid min-h-dvh place-items-center text-sm text-muted">
      {error ? <p className="text-red-300">{error}</p> : <span className="flex items-center gap-3"><span className="size-4 animate-spin rounded-full border-2 border-line border-t-brand" /> Creating your journey…</span>}
    </div>
  );
}
