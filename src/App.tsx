import React from "react";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { QueryClientProvider } from "@tanstack/react-query";
import { ConfigProvider } from "antd";
import viVN from "antd/es/locale/vi_VN";
import dayjs from "dayjs";
import "dayjs/locale/vi";
import AppLayout from "./components/Layout/AppLayout";
import Dashboard from "./pages/Dashboard";
import SimManagement from "./pages/SimManagement";
import ProductGroups from "./pages/ProductGroups";
import SimCodes from "./pages/SimCodes";
import AlertManagement from "./pages/AlertManagement";
import MasterSims from "./pages/MasterSims";
import UsageHistory from "./pages/UsageHistory";
import Login from "./pages/Login";
import SyncHistory from "./pages/SyncHistory";
import { useAuthStore } from "./store/useAuthStore";
import { queryClient } from "./queryClient";

dayjs.locale("vi");

/** Redirects unauthenticated users to /login */
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({
  children,
}) => {
  const token = useAuthStore((s) => s.token);
  if (!token) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider
        locale={viVN}
        theme={{
          token: {
            colorPrimary: "#1890ff",
            borderRadius: 8,
          },
        }}
      >
        <BrowserRouter>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route
              path="/*"
              element={
                <ProtectedRoute>
                  <AppLayout>
                    <Routes>
                      <Route path="/" element={<Dashboard />} />
                      <Route path="/sims" element={<SimManagement />} />
                      <Route path="/groups" element={<ProductGroups />} />
                      <Route path="/sim-codes" element={<SimCodes />} />
                      <Route path="/alerts" element={<AlertManagement />} />
                      <Route path="/master-sims" element={<MasterSims />} />
                      <Route path="/history" element={<UsageHistory />} />
                      <Route path="/sync-runs" element={<SyncHistory />} />
                      <Route path="*" element={<Navigate to="/" replace />} />
                    </Routes>
                  </AppLayout>
                </ProtectedRoute>
              }
            />
          </Routes>
        </BrowserRouter>
      </ConfigProvider>
    </QueryClientProvider>
  );
};

export default App;
