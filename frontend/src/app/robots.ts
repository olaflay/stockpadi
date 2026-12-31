import type { MetadataRoute } from "next";
import { getAppUrl } from "@/config/branding";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getAppUrl();

  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/login", "/register", "/forgot-password", "/reset-password"],
        disallow: [
          "/admin/",
          "/auth/",
          "/work/",
          "/business/",
          "/dashboard",
          "/pos",
          "/sales",
          "/products",
          "/reports",
          "/customers",
          "/contacts",
          "/expenses",
          "/purchases",
          "/stock-count",
          "/close-day",
          "/alerts",
          "/more",
          "/staff",
          "/profile",
          "/settings",
          "/welcome",
          "/onboarding",
          "/verify-email",
          "/pending-approval",
          "/offline",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
