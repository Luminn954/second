import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  weight: ["300", "400", "500", "600", "700"],
  display: "swap",
});

const SITE_TITLE =
  "SECOND® — Jual Beli Barang Bekas Terkurasi dengan Chat & Nego";
const SITE_DESCRIPTION =
  "Platform jual beli barang bekas lintas kategori dengan kurasi petugas, pencarian cepat, chat nego langsung, pembayaran terhubung ke saldo penjual, serta pilihan pengiriman kurir atau ketemuan.";

export const metadata: Metadata = {
  title: SITE_TITLE,
  description: SITE_DESCRIPTION,
  openGraph: {
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "id_ID",
    siteName: "SECOND®",
    type: "website",
  },
  twitter: {
    card: "summary",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id" className={inter.variable}>
      <body className="font-sans antialiased selection:bg-[#d9432b] selection:text-white">
        {children}
      </body>
    </html>
  );
}
