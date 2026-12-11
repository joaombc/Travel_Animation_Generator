import { Bike, Bus, Car, Footprints, Plane, Ship, Sparkles, TrainFront } from "lucide-react";
import type { TransportMode } from "@/lib/types";

export const MODE_ICON: Record<TransportMode, typeof Plane> = {
  plane: Plane, ship: Ship, car: Car, bus: Bus, train: TrainFront, bike: Bike, walk: Footprints, custom: Sparkles,
};
