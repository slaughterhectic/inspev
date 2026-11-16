import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter, RouterProvider } from "react-router-dom";
import "./index.css";
import { AppLayout } from "./App";
import { DashboardPage } from "./routes/DashboardPage";
import { ResponseDetailPage } from "./routes/ResponseDetailPage";
import { ChecklistsListPage } from "./routes/ChecklistsListPage";
import { ChecklistEditorPage } from "./routes/ChecklistEditorPage";
import { InspectorsListPage } from "./routes/InspectorsListPage";
import { InspectorEditorPage } from "./routes/InspectorEditorPage";
import { OrdensServicoListPage } from "./routes/OrdensServicoListPage";
import { OrdemServicoEditorPage } from "./routes/OrdemServicoEditorPage";

const router = createBrowserRouter([
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <DashboardPage /> },
      { path: "/responses/:id", element: <ResponseDetailPage /> },
      { path: "/checklists", element: <ChecklistsListPage /> },
      { path: "/checklists/new", element: <ChecklistEditorPage mode="create" /> },
      { path: "/checklists/:id", element: <ChecklistEditorPage mode="edit" /> },
      { path: "/inspetores", element: <InspectorsListPage /> },
      { path: "/inspetores/novo", element: <InspectorEditorPage mode="create" /> },
      { path: "/inspetores/:id", element: <InspectorEditorPage mode="edit" /> },
      { path: "/ordens-servico", element: <OrdensServicoListPage /> },
      { path: "/ordens-servico/nova", element: <OrdemServicoEditorPage mode="create" /> },
      { path: "/ordens-servico/:id", element: <OrdemServicoEditorPage mode="edit" /> },
    ],
  },
]);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
