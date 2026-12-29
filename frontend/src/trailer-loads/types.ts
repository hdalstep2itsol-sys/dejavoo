export type TrailerLoadStatus =
  | "active"
  | "pending_warehouse_count"
  | "completed";

export interface TrailerLoad {
  id: number;
  location_id: number;
  status: TrailerLoadStatus;
  trailer_id: string | null;
  started_at: string;
  calculated_units: string;
  manual_adjustment_units: string;
  operational_units: string;
  operational_status: "active" | "ready";
  progress_percentage: string;
  location?: {
    id: number;
    name: string;
    route_type: "open" | "dedicated";
    haul_threshold: string;
  };
  created_by?: {
    id: number;
    name: string;
    email: string;
    is_active: boolean;
  };
  committed_driver: {
    id: number;
    name: string;
    email: string;
    is_active: boolean;
  } | null;
  commitment_source: "dedicated" | "open_claim" | null;
  committed_at: string | null;
  committed_by: {
    id: number;
    name: string;
    email: string;
    is_active: boolean;
  } | null;
  swapped_at: string | null;
  swapped_by: {
    id: number;
    name: string;
    email: string;
    is_active: boolean;
  } | null;
  warehouse_actual_count: number | null;
  warehouse_variance: string | null;
  warehouse_notes: string | null;
  warehouse_confirmed_at: string | null;
  warehouse_confirmed_by: {
    id: number;
    name: string;
    email: string;
    is_active: boolean;
  } | null;
  milestone_notifications?: {
    id: number;
    milestone: "early_warning" | "ready";
    status: "pending" | "sent" | "failed";
    units_at_trigger: string;
    milestone_threshold: string;
    recipient: { name: string; email: string; is_active: boolean } | null;
    sent_at: string | null;
  }[];
  created_at: string;
  updated_at: string;
}
