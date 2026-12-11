"use client";
import { useEffect } from "react";
import { create } from "zustand";
import type { Journey, UserInfo } from "@/lib/types";
import { api } from "@/lib/api";

interface DataState {
  journeys: Journey[];
  loaded: boolean;
  error?: string;
  user: UserInfo | null;
  refresh(): Promise<void>;
  refreshUser(): Promise<void>;
  upsert(j: Journey): void;
  remove(id: string): void;
}

export const useData = create<DataState>((set, get) => ({
  journeys: [],
  loaded: false,
  user: null,
  async refresh() {
    try {
      const { journeys } = await api.journeys();
      set({ journeys, loaded: true, error: undefined });
      if (!get().user) void get().refreshUser();
    } catch (e) {
      set({ loaded: true, error: e instanceof Error ? e.message : "Could not load journeys" });
    }
  },
  async refreshUser() {
    const { user } = await api.me().catch(() => ({ user: null }));
    set({ user });
  },
  upsert(j) {
    const list = get().journeys;
    const i = list.findIndex((x) => x.id === j.id);
    set({ journeys: i >= 0 ? list.map((x) => (x.id === j.id ? j : x)) : [j, ...list] });
  },
  remove(id) {
    set({ journeys: get().journeys.filter((j) => j.id !== id) });
  },
}));

/** Loads journeys once per session; components re-render when they change. */
export function useJourneys() {
  const s = useData();
  useEffect(() => {
    if (!useData.getState().loaded && !loading) {
      loading = true;
      void useData.getState().refresh().finally(() => (loading = false));
    }
  }, []);
  return s;
}
let loading = false;
