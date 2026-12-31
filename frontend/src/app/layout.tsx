import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { GeistMono } from "geist/font/mono";
import { getBrandingConfig } from "@/config/branding";
import { ToastProvider } from "@/components/ui/Toast";
import { ThemeProvider } from "@/features/settings/ThemeProvider";
import { NavLayoutProvider } from "@/features/settings/NavLayoutProvider";
import { ServiceWorkerRegister } from "@/components/pwa/ServiceWorkerRegister";
import { PwaReadiness } from "@/components/pwa/PwaReadiness";
import { VercelObservability } from "@/components/analytics/VercelObservability";
import "./globals.css";

// Runs before hydration so a pinned light/dark choice applies on first
// paint instead of flashing the OS-preference theme for a frame.
const THEME_INIT_SCRIPT = `
try {
  var t = localStorage.getItem("stockpadi-theme");
  var isDark = t === "dark" || (t !== "light" && window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
  if (t === "light" || t === "dark") {
    document.documentElement.setAttribute("data-theme", t);
  } else {
    document.documentElement.removeAttribute("data-theme");
  }
  var color = isDark ? "#1c2022" : "#eff2f3";
  var chrome = document.createElement("meta");
  chrome.setAttribute("name", "theme-color");
  chrome.setAttribute("id", "app-theme-color");
  chrome.setAttribute("content", color);
  var existing = document.querySelector('meta[name="theme-color"]');
  if (existing) {
    existing.parentNode.insertBefore(chrome, existing);
  } else {
    document.head.appendChild(chrome);
  }
  var metas = document.querySelectorAll('meta[name="theme-color"]');
  for (var i = 0; i < metas.length; i++) {
    var media = metas[i].getAttribute("media") || "";
    if (t === "light" || t === "dark") {
      // Pinned choice wins over the device: every tag carries the same
      // token, so whichever one the browser selects paints the pinned
      // colour in the system chrome below the bottom nav.
      metas[i].setAttribute("content", color);
    } else if (media.indexOf("dark") !== -1) {
      metas[i].setAttribute("content", "#1c2022");
    } else if (media.indexOf("light") !== -1) {
      metas[i].setAttribute("content", "#eff2f3");
    } else {
      metas[i].setAttribute("content", color);
    }
  }
  if (t === "light" || t === "dark") {
    // A pinned choice sets color-scheme inline so the browser canvas matches
    // the app rather than the device. "system" is left to CSS, whose
    // prefers-color-scheme query keeps following the device.
    document.documentElement.style.colorScheme = isDark ? "dark" : "light";
  }
  var ns = localStorage.getItem("stockpadi-nav-side");
  document.documentElement.setAttribute("data-nav-side", ns === "end" ? "end" : "start");
} catch (e) {}
`;

const UUID_POLYFILL_SCRIPT = `
try {
  if (typeof window !== "undefined" && typeof window.crypto !== "undefined" && !window.crypto.randomUUID) {
    window.crypto.randomUUID = function() {
      if (typeof window.crypto.getRandomValues === "function") {
        var b = new Uint8Array(16);
        window.crypto.getRandomValues(b);
        b[6] = (b[6] & 0x0f) | 0x40;
        b[8] = (b[8] & 0x3f) | 0x80;
        var h = [];
        for (var i = 0; i < 16; i++) h.push((b[i] + 0x100).toString(16).slice(1));
        return h.slice(0,4).join("") + "-" + h.slice(4,6).join("") + "-" + h.slice(6,8).join("") + "-" + h.slice(8,10).join("") + "-" + h.slice(10,16).join("");
      }
      return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, function(c) {
        var r = (Math.random() * 16) | 0;
        var v = c === "x" ? r : (r & 0x3) | 0x8;
        return v.toString(16);
      });
    };
  }
} catch (e) {}
`;

const EARLY_THEME_STYLE = `
  html {
    background-color: #eff2f3;
    color: #14181a;
  }
  body {
    background-color: #ffffff;
    color: #14181a;
  }
  @media (prefers-color-scheme: dark) {
    html {
      background-color: #1c2022;
      color: #e7ebec;
    }
    body {
      background-color: #121516;
      color: #e7ebec;
    }
  }
  :root[data-theme="light"] {
    background-color: #eff2f3 !important;
    color: #14181a !important;
  }
  :root[data-theme="light"] body {
    background-color: #ffffff !important;
    color: #14181a !important;
  }
  :root[data-theme="dark"] {
    background-color: #1c2022 !important;
    color: #e7ebec !important;
  }
  :root[data-theme="dark"] body {
    background-color: #121516 !important;
    color: #e7ebec !important;
  }
`;

const googleSansFlex = localFont({
  src: "./fonts/google-sans-flex-latin.woff2",
  variable: "--font-google-sans-flex",
  display: "swap",
  adjustFontFallback: "Arial",
});

// GeistMono from 'geist/font/mono' is a pre-instantiated NextFontWithVariable —
// the font files are bundled locally in the package, so no network call is made
// at build time. This fixes the /_not-found CI build failure caused by the
// Google Fonts TCP connection being reset in the GitHub Actions runner.
const geistMono = GeistMono;

const branding = getBrandingConfig();

function safeOrigin(rawUrl: string | undefined): string | null {
  if (!rawUrl) return null;
  try {
    return new URL(rawUrl).origin;
  } catch {
    return null;
  }
}
const supabaseOrigin = safeOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL);

// Guard against an empty / malformed NEXT_PUBLIC_APP_URL during `next build`.
// new URL('') throws TypeError: Invalid URL which breaks /_not-found config
// collection. The localhost fallback mirrors what getAppUrl() already documents
// as its own build-time safety net.
function safeMetadataBase(url: string): URL {
  try {
    return new URL(url);
  } catch {
    return new URL("http://localhost:3000");
  }
}

export const metadata: Metadata = {
  metadataBase: safeMetadataBase(branding.appUrl),
  title: {
    default: `${branding.businessName} | Free Offline POS & Inventory App`,
    template: `%s | ${branding.businessName}`,
  },
  description:
    `${branding.businessName} is the free, offline-first point of sale and inventory management app for retail stores. Track sales, record customer debts, manage stock, and share WhatsApp receipts with zero internet required.`,
  keywords: [
    branding.businessName,
    "offline POS app",
    "inventory management",
    "point of sale software",
    "retail POS Nigeria",
    "customer credit book",
    "shop ledger",
    "free POS software",
    "store inventory tracker",
  ],
  authors: [{ name: branding.businessName }],
  applicationName: branding.businessName,
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [
      { url: branding.logoUrl ?? "/icon.svg", type: "image/svg+xml" },
      { url: branding.logoUrl ?? "/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: branding.logoUrl ?? "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: [{ url: branding.logoUrl ?? "/icon.svg" }],
    apple: [{ url: branding.logoUrl ?? "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: branding.businessName,
    startupImage: [
      {
        url: "/apple-splash-1170x2532.png",
        media: "(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/apple-splash-1290x2796.png",
        media: "(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/apple-splash-1179x2556.png",
        media: "(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3)",
      },
      {
        url: "/apple-splash-750x1334.png",
        media: "(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2)",
      },
      {
        url: "/apple-splash.png",
      },
    ],
  },
  openGraph: {
    title: `${branding.businessName} | Free Offline POS & Inventory App`,
    description:
      "Run your retail shop with zero internet. Fast sales, accurate stock tracking, customer debt ledger, and instant WhatsApp receipts.",
    siteName: branding.businessName,
    images: [{ url: branding.logoUrl ?? "/icon.svg", width: 512, height: 512, alt: branding.businessName }],
    type: "website",
  },
  twitter: {
    card: "summary",
    title: `${branding.businessName} | Free Offline POS & Inventory App`,
    description:
      "Run your retail shop with zero internet. Fast sales, accurate stock tracking, and instant WhatsApp receipts.",
    images: [branding.logoUrl ?? "/icon.svg"],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#eff2f3" },
    { media: "(prefers-color-scheme: dark)", color: "#1c2022" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
  // Virtual keyboard resizes content so form input fields and modals
  // remain cleanly within the field of view instead of being covered or obstructed.
  interactiveWidget: "resizes-content",
};

const JSON_LD_SCHEMA = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: branding.businessName,
  applicationCategory: "BusinessApplication",
  operatingSystem: "All",
  browserRequirements: "Requires JavaScript. Requires HTML5.",
  offers: {
    "@type": "Offer",
    price: "0",
    priceCurrency: "NGN",
  },
  description: "Offline-first point of sale and inventory management software for retail businesses.",
  featureList: [
    "Offline-first point of sale after setup",
    "Multi-Unit Stock & Inventory Tracking",
    "Customer Credit & Debt Book",
    "Daily Cash Drawer & Transfer Balancing",
    "1-Tap WhatsApp Receipts & Reminders",
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${googleSansFlex.variable} ${geistMono.variable} h-full antialiased bg-surface text-on-surface`}
      style={{
        "--color-brand-accent": branding.accentColor,
        "--brand-accent-configured": branding.accentColor,
      } as React.CSSProperties}
      suppressHydrationWarning
    >
      <head>
        {supabaseOrigin ? (
          <>
            <link rel="dns-prefetch" href={supabaseOrigin} />
            <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
          </>
        ) : null}
        <style dangerouslySetInnerHTML={{ __html: EARLY_THEME_STYLE }} />
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <script dangerouslySetInnerHTML={{ __html: UUID_POLYFILL_SCRIPT }} />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(JSON_LD_SCHEMA) }}
        />
      </head>
      <body className="min-h-full flex flex-col bg-surface text-on-surface">
        <ThemeProvider>
          <NavLayoutProvider>
            <ServiceWorkerRegister />
            <PwaReadiness />
            <ToastProvider>{children}</ToastProvider>
          </NavLayoutProvider>
        </ThemeProvider>
        {process.env.VERCEL === "1" ? <VercelObservability /> : null}
      </body>
    </html>
  );
}
