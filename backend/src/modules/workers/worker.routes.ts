export const workerRoutes = {
  list: { method: "GET", path: "/api/workers" },
  audit: { method: "GET", path: "/api/workers/audit" },
  auditExport: { method: "POST", path: "/api/workers/audit/export" },
  create: { method: "POST", path: "/api/workers" },
  action: { method: "POST", path: "/api/workers/:id/action" },
} as const;
