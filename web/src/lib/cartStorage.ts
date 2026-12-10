import { MarketplaceListing } from "@/data/marketplace";
import {
  DELIVERY_TAX_FEE,
  DashboardOrder,
  FulfillmentMethod,
  TRANSACTION_FEE,
} from "@/data/dashboard";

export const CART_STORAGE_KEY = "second_cart_items";

export interface CartEntry extends MarketplaceListing {
  selected: boolean;
  note?: string;
}

export type CartCourier = "J&T" | "SiCepat" | "JNE" | "AnterAja";
export type CartPaymentMethod = "qris" | "va" | "saldo";

export const DELIVERY_COURIERS: readonly CartCourier[] = [
  "J&T",
  "SiCepat",
  "JNE",
  "AnterAja",
];

export const COURIER_FEES: Record<CartCourier, number> = {
  "J&T": 25000,
  SiCepat: 24000,
  JNE: 28000,
  AnterAja: 22000,
};

const COURIER_AWB_PREFIX: Record<CartCourier, string> = {
  "J&T": "JNT",
  SiCepat: "SCP",
  JNE: "JNE",
  AnterAja: "ANT",
};

/** Returns standard AWB tracking prefix for a selected courier. */
export function getCourierAwbPrefix(courier?: string): string {
  if (!courier) return "SCD";
  const found = DELIVERY_COURIERS.find((c) =>
    courier.toLowerCase().includes(c.toLowerCase())
  );
  return found ? COURIER_AWB_PREFIX[found] : "SCD";
}

function readLiveCartFees(): { transactionFee: number; deliveryTaxFee: number } {
  if (typeof window === "undefined") {
    return { transactionFee: TRANSACTION_FEE, deliveryTaxFee: DELIVERY_TAX_FEE };
  }
  try {
    const raw = window.localStorage.getItem("second_platform_meta");
    if (!raw) return { transactionFee: TRANSACTION_FEE, deliveryTaxFee: DELIVERY_TAX_FEE };
    const parsed = JSON.parse(raw) as {
      fees?: { transaction_fee?: number; delivery_tax_fee?: number };
    };
    return {
      transactionFee: Number(parsed?.fees?.transaction_fee ?? TRANSACTION_FEE),
      deliveryTaxFee: Number(parsed?.fees?.delivery_tax_fee ?? DELIVERY_TAX_FEE),
    };
  } catch {
    return { transactionFee: TRANSACTION_FEE, deliveryTaxFee: DELIVERY_TAX_FEE };
  }
}

/** Computes consistent shipping, live delivery tax, and live platform fee totals across checkout views. */
export function calculateFulfillmentTotals(
  fulfillment: FulfillmentMethod,
  courier: CartCourier,
  itemCount: number,
  subtotal: number
) {
  const count = Math.max(0, itemCount);
  const isMeetup = fulfillment === "meetup";
  const { transactionFee, deliveryTaxFee } = readLiveCartFees();
  const shippingEach = isMeetup ? 0 : COURIER_FEES[courier];
  const taxEach = isMeetup ? 0 : deliveryTaxFee;
  const platformEach = transactionFee;
  const shippingTotal = count * shippingEach;
  const taxTotal = count * taxEach;
  const feeTotal = count * platformEach;
  return {
    isMeetup,
    shippingEach,
    taxEach,
    platformEach,
    shippingTotal,
    taxTotal,
    feeTotal,
    grandTotal: subtotal + shippingTotal + taxTotal + feeTotal,
  };
}

export interface OrderJourneyStep {
  label: string;
  hint: string;
  status: "done" | "current" | "pending";
}

/** Resolves whether the current user views this order as buyer (read-only transit) or seller (can update delivery). */
export function resolveOrderPerspective(
  order: Pick<DashboardOrder, "role" | "buyerUsername" | "sellerUsername">,
  currentUsername?: string
): "buyer" | "seller" {
  const curr = currentUsername?.trim().toLowerCase();
  if (curr) {
    if (
      order.sellerUsername &&
      order.sellerUsername.trim().toLowerCase() === curr
    ) {
      return "seller";
    }
    if (
      order.buyerUsername &&
      order.buyerUsername.trim().toLowerCase() === curr
    ) {
      return "buyer";
    }
  }
  return order.role;
}

/** Builds the 4-step seller-to-buyer tracking steps for an order (Delivery or Ketemuan COD). */
export function getOrderJourneySteps(input: {
  stage: string;
  settlementMode?: "DIRECT" | "LEGACY_ESCROW";
  fulfillmentMethod?: FulfillmentMethod;
  courier?: string;
  awb?: string;
  meetupLocation?: string;
}): OrderJourneyStep[] {
  const isMeetup = input.fulfillmentMethod === "meetup";
  const stage = input.stage;
  const courierLabel = input.courier || "Kurir";
  const isLegacy = input.settlementMode === "LEGACY_ESCROW";

  if (!isLegacy) {
    if (isMeetup) {
      const doneAll = stage === "COMPLETED";
      return [
        {
          label: "Pembayaran",
          hint: stage === "WAITING_PAYMENT" ? "Menunggu pembayaran" : "Saldo penjual sudah bertambah",
          status: stage === "WAITING_PAYMENT" ? "current" : "done",
        },
        {
          label: "Penjual Siapkan",
          hint: stage === "WAITING_PAYMENT" ? "Menunggu pembayaran" : "Unit disiapkan",
          status: stage === "WAITING_PAYMENT" ? "pending" : "done",
        },
        { label: "Ketemuan COD", hint: input.meetupLocation || "Serah terima", status: doneAll ? "done" : "current" },
        { label: "Sampai Pembeli", hint: doneAll ? "Diterima" : "Konfirmasi selesai", status: doneAll ? "done" : "pending" },
      ];
    }
    return [
      {
        label: "Pembayaran",
        hint: stage === "WAITING_PAYMENT" ? "Menunggu pembayaran" : "Saldo penjual sudah bertambah",
        status: stage === "WAITING_PAYMENT" ? "current" : "done",
      },
      {
        label: "Penjual Kirim",
        hint: stage === "WAITING_PAYMENT" ? "Menunggu pembayaran" : stage === "PAID" ? `Serah ke ${courierLabel}` : `${courierLabel} menjemput`,
        status: stage === "WAITING_PAYMENT" ? "pending" : stage === "PAID" ? "current" : "done",
      },
      {
        label: "Kurir Antar",
        hint: stage === "WAITING_PAYMENT" || stage === "PAID" ? "Menunggu pengiriman" : stage === "SHIPPED" ? input.awb || "Sedang diantar" : input.awb || "Sampai kota tujuan",
        status: stage === "WAITING_PAYMENT" || stage === "PAID" ? "pending" : stage === "SHIPPED" ? "current" : "done",
      },
      {
        label: "Sampai Pembeli",
        hint: stage === "COMPLETED" ? "Diterima" : stage === "DELIVERED" ? "Klik Terima Barang" : "Menunggu tiba",
        status: stage === "COMPLETED" ? "done" : stage === "DELIVERED" ? "current" : "pending",
      },
    ];
  }

  if (isMeetup) {
    const doneAll = stage === "COMPLETED";
    return [
      { label: "Pembayaran order lama", hint: "Dana ditahan sesuai alur lama", status: "done" },
      { label: "Penjual Siapkan", hint: "Unit disiapkan", status: "done" },
      {
        label: "Ketemuan COD",
        hint: input.meetupLocation || "Serah terima",
        status: doneAll ? "done" : "current",
      },
      {
        label: "Sampai Pembeli",
        hint: doneAll ? "Diterima · Cair" : "Konfirmasi selesai",
        status: doneAll ? "done" : "pending",
      },
    ];
  }

  return [
    { label: "Pembayaran order lama", hint: "Dana ditahan sesuai alur lama", status: "done" },
    {
      label: "Penjual Kirim",
      hint:
        stage === "PAID_IN_ESCROW"
          ? `Serah ke ${courierLabel}`
          : `${courierLabel} menjemput`,
      status: stage === "PAID_IN_ESCROW" ? "current" : "done",
    },
    {
      label: "Kurir Antar",
      hint:
        stage === "PAID_IN_ESCROW"
          ? "Menunggu pengiriman"
          : stage === "SHIPPED"
          ? input.awb || "Sedang diantar"
          : input.awb || "Sampai kota tujuan",
      status:
        stage === "PAID_IN_ESCROW"
          ? "pending"
          : stage === "SHIPPED"
          ? "current"
          : "done",
    },
    {
      label: "Sampai Pembeli",
      hint:
        stage === "COMPLETED"
          ? "Diterima · Dana cair"
          : stage === "DELIVERED"
          ? "Klik Terima Barang"
          : "Menunggu tiba",
      status:
        stage === "COMPLETED"
          ? "done"
          : stage === "DELIVERED"
          ? "current"
          : "pending",
    },
  ];
}

export function toCartEntry(item: MarketplaceListing): CartEntry {
  return {
    ...item,
    selected: true,
    note: "",
  };
}

export function readStoredCart(): CartEntry[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x) => x && typeof x.id === "string" && typeof x.title === "string")
      .map((x) => ({
        ...x,
        selected: x.selected !== false,
        note: typeof x.note === "string" ? x.note : "",
      }));
  } catch {
    return [];
  }
}

export function writeStoredCart(items: CartEntry[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}
