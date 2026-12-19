import { Suspense, lazy } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AuthProvider } from "@/contexts/AuthContext";
import { PWAInstallPrompt } from "@/components/PWAInstallPrompt";
import { DashboardFrame } from "@/components/DashboardFrame";
import ProtectedRoute from "@/components/ProtectedRoute";
import { UserRole } from "@/lib/types";

// Pages
import Index from "./pages/Index";
import Login from "./pages/Login";
import SignUp from "./pages/SignUp";
import ForgotPassword from "./pages/ForgotPassword";
import ResetPassword from "./pages/ResetPassword";
import Dashboard from "./pages/Dashboard";
import NotFound from "./pages/NotFound";

const QRDetails = lazy(() => import("./pages/QRDetails"));
const PDSOperations = lazy(() => import("./pages/PDSOperations"));
const PDSLotDetails = lazy(() => import("./pages/PDSLotDetails"));
const LiveTracking = lazy(() => import("./pages/LiveTracking"));

// Role-specific dashboards (code-split)
const FarmerDashboard = lazy(() => import("@/pages/dashboards/FarmerDashboard"));
const DistributorDashboard = lazy(() => import("@/pages/dashboards/DistributorDashboard"));
const RetailerDashboard = lazy(() => import("@/pages/dashboards/RetailerDashboard"));
const ConsumerDashboard = lazy(() => import("@/pages/dashboards/ConsumerDashboard"));
const AdminDashboard = lazy(() => import("@/pages/dashboards/AdminDashboard"));

const queryClient = new QueryClient();

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <BrowserRouter>
        <AuthProvider>
          <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">Loading HarvestLink module…</div>}>
          <Routes>
            {/* Public routes */}
            <Route path="/" element={<Index />} />
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<SignUp />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/lot/:lotId" element={<PDSLotDetails />} />
            
            {/* Protected routes */}
            <Route path="/dashboard" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
            <Route path="/pds" element={
              <ProtectedRoute>
                <DashboardFrame><PDSOperations /></DashboardFrame>
              </ProtectedRoute>
            } />
            <Route path="/tracking" element={
              <ProtectedRoute>
                <DashboardFrame><LiveTracking /></DashboardFrame>
              </ProtectedRoute>
            } />
            
            {/* Role-specific dashboard routes */}
            <Route path="/dashboards/farmer" element={
              <ProtectedRoute>
                <DashboardFrame><FarmerDashboard /></DashboardFrame>
              </ProtectedRoute>
            } />
            
            <Route path="/dashboards/distributor" element={
              <ProtectedRoute>
                <DashboardFrame><DistributorDashboard /></DashboardFrame>
              </ProtectedRoute>
            } />
            
            <Route path="/dashboards/retailer" element={
              <ProtectedRoute>
                <DashboardFrame><RetailerDashboard /></DashboardFrame>
              </ProtectedRoute>
            } />
            
            <Route path="/dashboards/consumer" element={
              <ProtectedRoute>
                <DashboardFrame><ConsumerDashboard /></DashboardFrame>
              </ProtectedRoute>
            } />
            
            <Route path="/dashboards/admin" element={
              <ProtectedRoute>
                <DashboardFrame><AdminDashboard /></DashboardFrame>
              </ProtectedRoute>
            } />
            
            {/* Public QR details routes (external QR format) */}
            <Route path="/p/:id/:unique" element={<QRDetails />} />
            <Route path="/b/:id/:unique" element={<QRDetails />} />
            {/* Catch-all route */}
            <Route path="*" element={<NotFound />} />
          </Routes>
          </Suspense>
          <PWAInstallPrompt />
        </AuthProvider>
      </BrowserRouter>
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
