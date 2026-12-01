import React, { useEffect, useRef, useState } from "react";
import {
  Layout,
  Menu,
  Badge,
  Typography,
  Drawer,
  Button,
  Grid,
  Splitter,
  Space,
  Tooltip,
} from "antd";
import {
  DashboardOutlined,
  MobileOutlined,
  GroupOutlined,
  BellOutlined,
  CrownOutlined,
  HistoryOutlined,
  MenuOutlined,
  LogoutOutlined,
  TagOutlined,
  RobotOutlined,
  MinusOutlined,
  PlusOutlined,
  RightOutlined,
  HolderOutlined,
} from "@ant-design/icons";
import { Link, useNavigate, useLocation } from "react-router-dom";
import { useTriggeredAlerts } from "../../hooks/useAlerts";
import { SyncProvider } from "../../hooks/useSync";
import { SyncRunsProvider } from "../../hooks/useSyncRuns";
import { SyncControl } from "../Sync/SyncControl";
import { useAuthStore } from "../../store/useAuthStore";
import { SyncProgressDropdown } from "./SyncProgressDropdown";
import AiAssistantPanel from "../AI/AiAssistantPanel";

const { Header, Sider, Content } = Layout;
const { Title } = Typography;
const { useBreakpoint } = Grid;

interface Props {
  children: React.ReactNode;
}

const AppLayoutContent: React.FC<Props> = ({ children }) => {
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantStarted, setAssistantStarted] = useState(false);
  const [assistantWidth, setAssistantWidth] = useState(420);
  const [workspaceWidth, setWorkspaceWidth] = useState(0);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const assistantEntryRef = useRef<React.ComponentRef<typeof Button>>(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { data: triggeredData } = useTriggeredAlerts();
  const logout = useAuthStore((s) => s.logout);
  const token = useAuthStore((s) => s.token);
  const username = useAuthStore((s) => s.username);
  const screens = useBreakpoint();
  const isMobile = !screens.md;
  const docked = !!screens.xl;
  const splitOpen = docked && assistantOpen;
  const maxAssistantWidth = Math.max(360, Math.min(640, workspaceWidth - 520));
  const panelWidth = Math.min(assistantWidth, maxAssistantWidth);

  useEffect(() => {
    const workspace = workspaceRef.current;
    if (!workspace) return;
    const observer = new ResizeObserver(([entry]) => {
      setWorkspaceWidth(entry.contentRect.width);
    });
    observer.observe(workspace);
    return () => observer.disconnect();
  }, []);

  const closeAssistant = () => {
    setAssistantOpen(false);
    assistantEntryRef.current?.focus();
  };

  const alertCount = triggeredData?.total ?? 0;

  const menuItems = [
    {
      key: "/",
      icon: <DashboardOutlined />,
      label: <Link to="/">Tổng quan</Link>,
    },
    {
      key: "/sims",
      icon: <MobileOutlined />,
      label: <Link to="/sims">Danh sách SIM M2M</Link>,
    },
    {
      key: "/sim-codes",
      icon: <TagOutlined />,
      label: <Link to="/sim-codes">Mã SIM</Link>,
    },
    {
      key: "/groups",
      icon: <GroupOutlined />,
      label: <Link to="/groups">Nhóm thiết bị</Link>,
    },
    {
      key: "/master-sims",
      icon: <CrownOutlined />,
      label: <Link to="/master-sims">SIM chủ (M2M)</Link>,
    },
    {
      key: "/alerts",
      icon: (
        <Badge count={alertCount} size="small" offset={[6, collapsed ? 10 : 0]}>
          <BellOutlined />
        </Badge>
      ),
      label: <Link to="/alerts">Cảnh báo dung lượng</Link>,
    },
    {
      key: "/history",
      icon: <HistoryOutlined />,
      label: <Link to="/history">Lịch sử sử dụng</Link>,
    },
    {
      key: "/sync-runs",
      icon: <HistoryOutlined />,
      label: <Link to="/sync-runs">Lịch sử đồng bộ</Link>,
    },
  ];

  const handleNavClick = () => {
    if (isMobile) setDrawerOpen(false);
  };

  const logo = (
    <div
      style={{
        height: 64,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        borderBottom: "1px solid rgba(255,255,255,0.1)",
        padding: "0 12px",
      }}
    >
      {!collapsed ? (
        <Title level={5} style={{ color: "#fff", margin: 0, fontSize: 14 }}>
          📡 Vinaphone M2M
        </Title>
      ) : (
        <span style={{ color: "#fff", fontSize: 20 }}>📡</span>
      )}
    </div>
  );

  const menu = (
    <Menu
      theme="dark"
      mode="inline"
      selectedKeys={[location.pathname]}
      items={menuItems}
      onClick={handleNavClick}
      style={{ marginTop: 8 }}
    />
  );

  return (
    <Layout style={{ height: "100dvh", overflow: "hidden" }}>
      {/* Desktop Sider */}
      {!isMobile && (
        <Sider
          collapsible
          collapsed={collapsed}
          onCollapse={setCollapsed}
          theme="dark"
          width={220}
          style={{
            background: "#001529",
            position: "fixed",
            height: "100vh",
            left: 0,
            top: 0,
            bottom: 0,
            zIndex: 100,
            overflow: "auto",
          }}
        >
          {logo}
          {menu}
        </Sider>
      )}

      {/* Mobile Drawer */}
      {isMobile && (
        <Drawer
          placement="left"
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          width={220}
          styles={{
            body: { padding: 0, background: "#001529" },
            header: {
              background: "#001529",
              borderBottom: "1px solid rgba(255,255,255,0.1)",
            },
          }}
          title={
            <span style={{ color: "#fff", fontSize: 14 }}>
              📡 Vinaphone M2M
            </span>
          }
          closable
        >
          {menu}
        </Drawer>
      )}

      <Layout
        style={{
          marginLeft: isMobile ? 0 : collapsed ? 80 : 220,
          transition: "margin-left 0.2s",
          minWidth: 0,
        }}
      >
        <Header
          style={{
            background: "#fff",
            padding: isMobile ? "0 8px" : "0 16px",
            display: "flex",
            alignItems: "center",
            boxShadow: "0 1px 4px rgba(0,0,0,0.1)",
            gap: isMobile ? 8 : 12,
            position: "sticky",
            top: 0,
            zIndex: 99,
            width: "100%",
            flexShrink: 0,
          }}
        >
          {isMobile && (
            <Button
              type="text"
              icon={<MenuOutlined />}
              onClick={() => setDrawerOpen(true)}
              aria-label="Mở menu điều hướng"
              style={{ fontSize: 18, minWidth: 44, height: 44 }}
            />
          )}
          <Title
            level={4}
            style={{
              margin: 0,
              color: "#1890ff",
              fontSize: isMobile ? 14 : 18,
              flex: 1,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            }}
          >
            {isMobile
              ? "Vinaphone M2M"
              : "Hệ thống quản lý SIM M2M – Vinaphone"}
          </Title>
          {!isMobile && alertCount > 0 && (
            <Badge
              count={isMobile ? alertCount : `${alertCount} cảnh báo`}
              title={`${alertCount} cảnh báo dung lượng`}
              style={{
                background: "#ff4d4f",
                cursor: "pointer",
                whiteSpace: "nowrap",
              }}
              onClick={() => navigate("/alerts")}
            />
          )}
          <Button
            ref={assistantEntryRef}
            className="ai-entry"
            type={assistantOpen ? "primary" : "default"}
            icon={<RobotOutlined aria-hidden />}
            aria-expanded={assistantOpen}
            aria-controls={
              docked && assistantStarted ? "ai-assistant-panel" : undefined
            }
            aria-haspopup={docked ? undefined : "dialog"}
            onClick={() => {
              setAssistantStarted(true);
              setAssistantOpen((value) => !value);
            }}
          >
            Trợ lý AI
          </Button>
          <SyncControl />
          <SyncProgressDropdown />
          <Button
            type="text"
            icon={<LogoutOutlined />}
            onClick={() => {
              logout();
              navigate("/login");
            }}
            title="Đăng xuất"
            aria-label="Đăng xuất"
            style={{ minWidth: 44, height: 44 }}
          />
        </Header>

        <div ref={workspaceRef} className="app-workspace">
          <Splitter
            className="app-workspace-splitter"
            draggerIcon={<HolderOutlined aria-hidden />}
            onResize={(sizes) => {
              if (splitOpen) setAssistantWidth(sizes[1]);
            }}
          >
            <Splitter.Panel min={splitOpen ? 520 : 0}>
              <Content
                className="app-dashboard-scroll"
                style={{ padding: isMobile ? "12px 8px" : "24px 16px" }}
              >
                <div style={{ padding: isMobile ? 12 : 24, minHeight: 360 }}>
                  {children}
                </div>
              </Content>
            </Splitter.Panel>
            <Splitter.Panel
              size={splitOpen ? panelWidth : 0}
              min={splitOpen ? 360 : 0}
              max={splitOpen ? maxAssistantWidth : 0}
              resizable={splitOpen}
            >
              {assistantStarted && token ? (
                <AiAssistantPanel
                  key={`${username}:${token}`}
                  open={assistantOpen}
                  docked={docked}
                  onClose={closeAssistant}
                  panelControls={
                    <Space size={0}>
                      <Tooltip title="Thu hẹp khung chat">
                        <Button
                          type="text"
                          icon={<MinusOutlined aria-hidden />}
                          aria-label="Thu hẹp khung chat"
                          disabled={panelWidth <= 360}
                          onClick={() =>
                            setAssistantWidth(Math.max(360, panelWidth - 40))
                          }
                        />
                      </Tooltip>
                      <Tooltip title="Mở rộng khung chat">
                        <Button
                          type="text"
                          icon={<PlusOutlined aria-hidden />}
                          aria-label="Mở rộng khung chat"
                          disabled={panelWidth >= maxAssistantWidth}
                          onClick={() =>
                            setAssistantWidth(
                              Math.min(maxAssistantWidth, panelWidth + 40),
                            )
                          }
                        />
                      </Tooltip>
                      <Tooltip title="Thu nhỏ trợ lý AI">
                        <Button
                          type="text"
                          icon={<RightOutlined aria-hidden />}
                          aria-label="Thu nhỏ trợ lý AI"
                          onClick={closeAssistant}
                        />
                      </Tooltip>
                    </Space>
                  }
                />
              ) : null}
            </Splitter.Panel>
          </Splitter>
        </div>
      </Layout>
    </Layout>
  );
};

const AppLayout: React.FC<Props> = ({ children }) => (
  <SyncProvider>
    <SyncRunsProvider>
      <AppLayoutContent>{children}</AppLayoutContent>
    </SyncRunsProvider>
  </SyncProvider>
);

export default AppLayout;
