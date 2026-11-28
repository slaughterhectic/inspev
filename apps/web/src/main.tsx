import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider, Navigate } from "react-router-dom";
import "./index.css";
import "@/lib/i18n";
import { SessionProvider } from "@/lib/session";
import { ToastProvider } from "@/components/ui/toast";
import { RequireAuth, RoleAwareShell, HomeRoute } from "./App";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { LoginPage } from "./routes/LoginPage";
import { OrdensServicoListPage } from "./routes/OrdensServicoListPage";
import { SchedulePage } from "./routes/SchedulePage";
import { OrdemServicoEditorPage } from "./routes/OrdemServicoEditorPage";
import { ChecklistsListPage } from "./routes/ChecklistsListPage";
import { ChecklistEditorPage } from "./routes/ChecklistEditorPage";
import { InspectorsListPage } from "./routes/InspectorsListPage";
import { InspectorEditorPage } from "./routes/InspectorEditorPage";
import { AccessControlPage } from "./routes/AccessControlPage";
import { LaudoPage } from "./routes/LaudoPage";
import { CertificatesPage } from "./routes/CertificatesPage";
import { NonConformitiesPage } from "./routes/NonConformitiesPage";
import { InstrumentsPage } from "./routes/InstrumentsPage";
import { ResponseDetailPage } from "./routes/ResponseDetailPage";
import { SolicitacoesPage } from "./routes/SolicitacoesPage";
import { SolicitacaoDetailPage } from "./routes/SolicitacaoDetailPage";
import { InspectorQueuePage } from "./routes/inspector/InspectorQueuePage";
import { InspectorScanPage } from "./routes/inspector/InspectorScanPage";
import { InspectorFillPage } from "./routes/inspector/InspectorFillPage";

const router = createBrowserRouter([
  { path: "/login", element: <LoginPage />, errorElement: <RouteErrorBoundary /> },
  {
    element: <RequireAuth />,
    errorElement: <RouteErrorBoundary />,
    children: [
      {
        element: <RoleAwareShell />,
        errorElement: <RouteErrorBoundary />,
        children: [
          // Admin / back-office
          { path: "/", element: <HomeRoute /> },
          { path: "/ordens-servico", element: <OrdensServicoListPage /> },
          { path: "/agenda", element: <SchedulePage /> },
          { path: "/pedidos-site", element: <SolicitacoesPage /> },
          { path: "/pedidos-site/:id", element: <SolicitacaoDetailPage /> },
          { path: "/distribuicao", element: <Navigate to="/agenda?view=quadro" replace /> },
          { path: "/ordens-servico/nova", element: <OrdemServicoEditorPage mode="create" /> },
          { path: "/ordens-servico/:id", element: <OrdemServicoEditorPage mode="edit" /> },
          { path: "/ordens-servico/:id/laudo", element: <LaudoPage /> },
          { path: "/checklists", element: <ChecklistsListPage /> },
          { path: "/checklists/novo", element: <ChecklistEditorPage mode="create" /> },
          { path: "/checklists/:id", element: <ChecklistEditorPage mode="edit" /> },
          { path: "/inspetores", element: <InspectorsListPage /> },
          { path: "/inspetores/novo", element: <InspectorEditorPage mode="create" /> },
          { path: "/inspetores/:id", element: <InspectorEditorPage mode="edit" /> },
          { path: "/acessos", element: <AccessControlPage /> },
          { path: "/certificados", element: <CertificatesPage /> },
          { path: "/nao-conformidades", element: <NonConformitiesPage /> },
          { path: "/instrumentos", element: <InstrumentsPage /> },
          { path: "/responses/:id", element: <ResponseDetailPage /> },
          // Inspector mode (web) — same wizard UX as mobile
          { path: "/minhas-os", element: <InspectorQueuePage /> },
          { path: "/escanear", element: <InspectorScanPage /> },
          { path: "/inspecionar/:osId", element: <InspectorFillPage /> },
        ],
      },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SessionProvider>
      <ToastProvider>
        <RouterProvider router={router} />
      </ToastProvider>
    </SessionProvider>
  </StrictMode>,
);
