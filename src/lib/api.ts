"use client";
import type { Journey, Place, RouteGeometry, SavedPreset, UserInfo } from "./types.ts";

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

async function req<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json", ...init?.headers } : init?.headers,
    });
  } catch {
    throw new ApiError("You appear to be offline.", 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError((data as { error?: string }).error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

const body = (v: unknown) => JSON.stringify(v);

export const api = {
  me: () => req<{ user: UserInfo | null }>("/api/me"),
  register: (email: string, password: string, name?: string) =>
    req<{ user: UserInfo }>("/api/auth/register", { method: "POST", body: body({ email, password, name }) }),
  login: (email: string, password: string) => req<{ user: UserInfo }>("/api/auth/login", { method: "POST", body: body({ email, password }) }),
  logout: () => req<{ ok: true }>("/api/auth/logout", { method: "POST" }),

  journeys: () => req<{ journeys: Journey[] }>("/api/journeys"),
  journey: (id: string) => req<{ journey: Journey }>(`/api/journeys/${id}`),
  createJourney: (j: Partial<Journey>) => req<{ journey: Journey }>("/api/journeys", { method: "POST", body: body(j) }),
  createSamples: () => req<{ journeys: Journey[] }>("/api/journeys", { method: "POST", body: body({ samples: true }) }),
  saveJourney: (j: Journey) => req<{ journey: Journey }>(`/api/journeys/${j.id}`, { method: "PUT", body: body(j) }),
  deleteJourney: (id: string) => req<{ ok: true }>(`/api/journeys/${id}`, { method: "DELETE" }),
  duplicateJourney: (id: string) => req<{ journey: Journey }>(`/api/journeys/${id}/duplicate`, { method: "POST" }),
  shareJourney: (id: string, isPublic: boolean) =>
    req<{ journey: Journey }>(`/api/journeys/${id}/share`, { method: "POST", body: body({ public: isPublic }) }),
  shared: (shareId: string) => req<{ journey: Journey }>(`/api/share/${shareId}`),

  presets: () => req<{ presets: SavedPreset[] }>("/api/presets"),
  savePreset: (name: string, settings: unknown) => req<{ preset: SavedPreset }>("/api/presets", { method: "POST", body: body({ name, settings }) }),
  deletePreset: (id: string) => req<{ ok: true }>(`/api/presets/${id}`, { method: "DELETE" }),

  geocode: (q: string, signal?: AbortSignal) =>
    req<{ results: Place[]; source: "geocoder" | "offline"; error?: string }>(`/api/geocode?q=${encodeURIComponent(q)}`, { signal }),
  route: (profile: string, from: [number, number], to: [number, number]) =>
    req<{ route: RouteGeometry | null }>(`/api/route?profile=${profile}&from=${from.join(",")}&to=${to.join(",")}`),
  upload: (file: File) => {
    const fd = new FormData();
    fd.append("file", file);
    return req<{ url: string; name: string }>("/api/uploads", { method: "POST", body: fd });
  },
};
