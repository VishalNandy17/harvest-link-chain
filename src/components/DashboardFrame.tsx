import { 
  Boxes, 
  CircleUserRound, 
  ExternalLink, 
  LayoutDashboard, 
  Leaf, 
  LogOut, 
  Tractor, 
  Truck, 
  Store, 
  UserCheck, 
  ShieldAlert,
  ArrowRightLeft,
  Navigation
} from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { UserRole } from "@/lib/types";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/use-toast";

const homeForRole = (role?: UserRole | null) => {
  if (role === UserRole.FARMER) return "/dashboards/farmer";
  if (role === UserRole.DISTRIBUTOR) return "/dashboards/distributor";
  if (role === UserRole.RETAILER) return "/dashboards/retailer";
  if (role === UserRole.CONSUMER) return "/dashboards/consumer";
  if (role === UserRole.ADMIN) return "/dashboards/admin";
  return "/pds";
};

export function DashboardFrame({ children }: { children: React.ReactNode }) {
  const { user, userRole, signOut, switchRole } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const home = homeForRole(userRole);

  const links = [
    { label: "Live Parcel & GPS Map", to: "/tracking", role: UserRole.DISTRIBUTOR, icon: Navigation },
    { label: "1. Farmer (Register Lot & QR)", to: "/dashboards/farmer", role: UserRole.FARMER, icon: Tractor },
    { label: "2. Distributor (Transit)", to: "/dashboards/distributor", role: UserRole.DISTRIBUTOR, icon: Truck },
    { label: "3. Retailer (FPS Store)", to: "/dashboards/retailer", role: UserRole.RETAILER, icon: Store },
    { label: "4. PDS Hub & GAT Review", to: "/pds", role: UserRole.WAREHOUSE, icon: Boxes },
    { label: "5. Consumer (QR Verify)", to: "/dashboards/consumer", role: UserRole.CONSUMER, icon: UserCheck },
    { label: "6. Admin Oversight", to: "/dashboards/admin", role: UserRole.ADMIN, icon: ShieldAlert },
  ];

  const workflowSteps = [
    { step: 1, title: "Farmer / Mandi", desc: "Register Lot & QR", to: "/dashboards/farmer", role: UserRole.FARMER },
    { step: 2, title: "Distributor", desc: "Dispatch & Transit", to: "/dashboards/distributor", role: UserRole.DISTRIBUTOR },
    { step: 3, title: "Retailer (FPS)", desc: "Receive & Distribute", to: "/dashboards/retailer", role: UserRole.RETAILER },
    { step: 4, title: "PDS & GAT Hub", desc: "Reconcile & Audit", to: "/pds", role: UserRole.WAREHOUSE },
    { step: 5, title: "Consumer", desc: "Public QR Verify", to: "/dashboards/consumer", role: UserRole.CONSUMER },
  ];

  const initials = user?.email?.slice(0, 1).toUpperCase() || "H";

  const handleRoleChange = async (newRole: string) => {
    try {
      const res = await switchRole(newRole as UserRole);
      if (res.error) {
        toast({
          title: "Role switch failed",
          description: res.error.message,
          variant: "destructive"
        });
      } else {
        toast({
          title: "Active Role Switched",
          description: `You are now operating as ${newRole.toUpperCase()}.`,
        });
        navigate(homeForRole(newRole as UserRole));
      }
    } catch (err: any) {
      console.error(err);
    }
  };

  return (
    <div className="hl-workspace">
      <aside className="hl-sidebar">
        <Link to="/" className="hl-brand">
          <span className="hl-brand-mark"><Leaf size={18} /></span>
          <span>harvest<span>link</span></span>
        </Link>

        {/* Role Switcher in Sidebar */}
        <div className="px-3 py-2 bg-slate-900/60 rounded-lg mx-2 my-2 border border-slate-700/60">
          <div className="flex items-center space-x-1.5 text-[11px] font-semibold text-slate-400 mb-1.5">
            <ArrowRightLeft size={12} className="text-green-400" />
            <span>SWITCH ACTIVE ROLE</span>
          </div>
          <Select value={userRole || UserRole.CONSUMER} onValueChange={handleRoleChange}>
            <SelectTrigger className="w-full h-8 text-xs bg-slate-800 border-slate-600 text-slate-200">
              <SelectValue placeholder="Select Role" />
            </SelectTrigger>
            <SelectContent className="bg-slate-800 border-slate-700 text-slate-100">
              <SelectItem value={UserRole.FARMER}>Farmer / Mandi</SelectItem>
              <SelectItem value={UserRole.DISTRIBUTOR}>Transporter / Depot</SelectItem>
              <SelectItem value={UserRole.RETAILER}>Retailer (Fair Price Shop)</SelectItem>
              <SelectItem value={UserRole.CONSUMER}>Beneficiary / Consumer</SelectItem>
              <SelectItem value={UserRole.PROCUREMENT}>Procurement Officer</SelectItem>
              <SelectItem value={UserRole.WAREHOUSE}>Warehouse Manager</SelectItem>
              <SelectItem value={UserRole.AUDITOR}>Vigilance Auditor</SelectItem>
              <SelectItem value={UserRole.ADMIN}>Platform Admin</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="hl-workspace-label">SUPPLY CHAIN WORKFLOW</div>
        <nav aria-label="Workspace navigation" className="hl-workspace-nav">
          {links.map(({ label, to, role, icon: Icon }) => (
            <Link 
              className={location.pathname === to ? "active" : ""} 
              key={label} 
              to={to}
              onClick={() => { if (userRole !== role) switchRole(role).catch(() => {}); }}
            >
              <Icon size={16} />
              <span>{label}</span>
              {location.pathname === to && <span className="hl-nav-pip" />}
            </Link>
          ))}
        </nav>

        <div className="hl-sidebar-grow" />
        <Link className="hl-sidebar-public" to="/">
          <ExternalLink size={15} /> Public site
        </Link>
        <button 
          className="hl-sidebar-signout" 
          onClick={async () => { await signOut(); navigate("/login", { replace: true }); }}
        >
          <LogOut size={15} /> Sign out
        </button>

        <div className="hl-sidebar-profile">
          <span>{initials}</span>
          <div>
            <strong>{user?.email?.split("@")[0] || "Your account"}</strong>
            <small>{String(userRole || "member").replace(/_/g, " ").toLowerCase()}</small>
          </div>
          <CircleUserRound size={17} />
        </div>
      </aside>

      <div className="hl-workspace-main">
        <header className="hl-workspace-top">
          <div>
            <span>HARVESTLINK</span>
            <b>/</b>
            <strong>{String(userRole || "workspace").replace(/_/g, " ").toLowerCase()}</strong>
          </div>
          <div className="hl-top-profile">
            <span className="hl-online-mark" />
            Live Role: <b className="ml-1 uppercase text-xs text-green-700">{userRole || "CONSUMER"}</b>
            <span className="hl-top-avatar ml-2">{initials}</span>
          </div>
        </header>

        <div className="hl-workspace-content">
          {/* Interactive 5-Step Workflow Stepper for Demo Clarity */}
          <div className="mb-5 rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 shadow-sm">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-emerald-900">
                HarvestLink End-to-End PDS Workflow
              </span>
              <span className="text-[11px] text-emerald-700 font-medium flex items-center gap-2">
                <span>Click any stage to switch role &amp; inspect that step</span>
                <Link
                  to="/tracking"
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-700 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-emerald-800 transition"
                >
                  <Navigation size={11} /> Live GPS &amp; Parcel Map
                </Link>
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              {workflowSteps.map((s) => {
                const isActive = location.pathname === s.to;
                return (
                  <button
                    key={s.step}
                    type="button"
                    onClick={() => handleRoleChange(s.role)}
                    className={`text-left rounded-lg px-3 py-2 border transition-all ${
                      isActive
                        ? "bg-emerald-700 text-white border-emerald-800 shadow-sm"
                        : "bg-white text-slate-700 border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50"
                    }`}
                  >
                    <div className="text-[11px] font-bold">
                      Step {s.step}: {s.title}
                    </div>
                    <div className={`text-[10px] ${isActive ? "text-emerald-100" : "text-slate-500"}`}>
                      {s.desc}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {children}
        </div>
      </div>
    </div>
  );
}
