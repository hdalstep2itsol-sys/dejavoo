import {
  ArrowRight, ChartNoAxesCombined, History, LayoutDashboard, LogOut,
  MapPin, Menu, PanelLeftClose, ReceiptText, RefreshCw, Route,
  ShieldCheck, Truck, Users, Warehouse, X, type LucideIcon, type LucideProps,
} from "lucide-react";

export type PhaseOneIconName =
  | "dashboard" | "locations" | "routes" | "warehouse" | "history"
  | "users" | "reports" | "transactions" | "menu" | "collapse"
  | "logout" | "arrow" | "refresh" | "truck" | "close"
  | "shield";

const icons: Record<PhaseOneIconName, LucideIcon> = {
  dashboard: LayoutDashboard,
  locations: MapPin,
  routes: Route,
  warehouse: Warehouse,
  history: History,
  users: Users,
  reports: ChartNoAxesCombined,
  transactions: ReceiptText,
  menu: Menu,
  collapse: PanelLeftClose,
  logout: LogOut,
  arrow: ArrowRight,
  refresh: RefreshCw,
  truck: Truck,
  close: X,
  shield: ShieldCheck,
};

export function PhaseOneIcon({ name, ...props }: LucideProps & { name: PhaseOneIconName }) {
  const Icon = icons[name];
  return <Icon aria-hidden="true" strokeWidth={1.8} {...props} />;
}
