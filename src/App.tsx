import React from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { ViewModeProvider } from './contexts/ViewModeContext';
import LoginPage from './pages/LoginPage';
import SetupWizard from './pages/SetupWizard';
import Vehicles from './pages/Vehicles';
import VehicleDetail from './pages/VehicleDetail';
import Logs from './pages/Logs';
import Users from './pages/Users';
import Drivers from './pages/Drivers';
import Inventory from './pages/Inventory';
import ScrapLog from './pages/ScrapLog';
import TireHistory from './pages/TireHistory';
import Settings from './pages/Settings';
import UserLog from './pages/UserLog';
import Reports from './pages/Reports';
import Receiving from './pages/Receiving';
import AppLayout from './components/AppLayout';

function PrivateRoute({ children }: { children: React.ReactNode }) {
  const { user, loading, needsSetup } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (needsSetup) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;

  return <AppLayout>{children}</AppLayout>;
}

function AdminRoute({ children }: { children: React.ReactNode }) {
  const { user, profile, loading, needsSetup, isAdmin } = useAuth();

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-950 flex items-center justify-center">
        <div className="w-12 h-12 border-4 border-indigo-600/30 border-t-indigo-600 rounded-full animate-spin"></div>
      </div>
    );
  }

  if (needsSetup) return <Navigate to="/setup" replace />;
  if (!user) return <Navigate to="/login" replace />;
  if (!profile || !isAdmin) return <Navigate to="/" replace />;

  return <AppLayout>{children}</AppLayout>;
}

export default function App() {
  return (
    <Router>
      <ViewModeProvider>
        <AuthProvider>
          <Routes>
            <Route path="/setup" element={<SetupWizard />} />
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<PrivateRoute><Vehicles /></PrivateRoute>} />
            <Route path="/vehicle/:id" element={<PrivateRoute><VehicleDetail /></PrivateRoute>} />
            <Route path="/drivers" element={<PrivateRoute><Drivers /></PrivateRoute>} />
            <Route path="/logs" element={<PrivateRoute><Logs /></PrivateRoute>} />
            <Route path="/users" element={<AdminRoute><Users /></AdminRoute>} />
            <Route path="/settings" element={<PrivateRoute><Settings /></PrivateRoute>} />
            <Route path="/my-activity" element={<PrivateRoute><UserLog /></PrivateRoute>} />
            <Route path="/inventory" element={<PrivateRoute><Inventory /></PrivateRoute>} />
            <Route path="/receiving" element={<PrivateRoute><Receiving /></PrivateRoute>} />
            <Route path="/scrap" element={<PrivateRoute><ScrapLog /></PrivateRoute>} />
            <Route path="/reports" element={<PrivateRoute><Reports /></PrivateRoute>} />
            <Route path="/tire/:id" element={<PrivateRoute><TireHistory /></PrivateRoute>} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </AuthProvider>
      </ViewModeProvider>
    </Router>
  );
}
