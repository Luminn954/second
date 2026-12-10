"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import gsap from "gsap";
import {
  ArrowDownLeft,
  ArrowLeft,
  ArrowUpRight,
  Camera,
  Check,
  CheckCircle2,
  Heart,
  LogOut,
  MapPin,
  MessageCircle,
  Plus,
  RotateCcw,
  Search,
  Send,
  Shield,
  ShoppingBag,
  Trash2,
  Truck,
  UserRound,
  X,
} from "lucide-react";
import BrandLogo from "@/components/BrandLogo";
import PageTransitionOverlay, {
  ShutterPhase,
} from "@/components/PageTransitionOverlay";
import RollingNumber from "@/components/RollingNumber";
import BurstCanvas, { BurstCanvasHandle } from "@/components/BurstCanvas";
import EditorialPhotoFrame from "@/components/EditorialPhotoFrame";
import MagneticButton from "@/components/MagneticButton";
import WhatsAppChatHub from "@/components/WhatsAppChatHub";
import UserProfileModal, { type EditableUserProfile } from "@/components/UserProfileModal";
import SearchSpotlight, {
  matchesTokens,
  parseSmartQuery,
} from "@/components/SearchSpotlight";
import {
  CURATED_MOTION_ITEMS,
  ConditionGrade,
  FEATURED_LISTINGS,
  MarketplaceListing,
  formatRupiah,
} from "@/data/marketplace";
import {
  CART_STORAGE_KEY,
  COURIER_FEES,
  CartCourier,
  CartEntry,
  CartPaymentMethod,
  DELIVERY_COURIERS,
  calculateFulfillmentTotals,
  getCourierAwbPrefix,
  getOrderJourneySteps,
  readStoredCart,
  resolveOrderPerspective,
  toCartEntry,
  writeStoredCart,
} from "@/lib/cartStorage";
import {
  BALANCE_STORAGE_KEY,
  INITIAL_BALANCE,
  LEDGER_STORAGE_KEY,
  LISTINGS_STORAGE_KEY,
  ORDERS_STORAGE_KEY,
  REMOTE_CATALOG_KEY,
  SAVED_STORAGE_KEY,
  STORE_SYNC_EVENT,
  THREADS_STORAGE_KEY,
  buildCombinedCatalog,
  clearUserAccountCache,
  consumeDashboardTarget,
  emitStoreSync,
  processAndCompressPhotoFile,
  publishListingToStore,
  readBalance,
  readLedger,
  readListings,
  readOrders,
  readPlatformMeta,
  readUserSession,
  readSavedIds,
  readThreads,
  PlatformMetaSnapshot,
  SellerPermissionSnapshot,
  resetDemoStore,
  writeBalance,
  writeLedger,
  writeListings,
  writeOrders,
  writeSavedIds,
  writeThreads,
} from "@/lib/appStore";
import { getApiOrigin, secondApi, writeApiTokens } from "@/lib/apiClient";
import {
  connectBackendRealtimeSync,
  hydrateAllFromBackend,
  syncActivateListingToBackend,
  syncAddToCartToBackend,
  syncChatMessageToBackend,
  syncCheckoutToBackend,
  syncMarkConversationReadToBackend,
  syncMarkListingSoldToBackend,
  syncNegoStartToBackend,
  syncOfferActionToBackend,
  syncOrderActionToBackend,
  syncPayoutToBackend,
  syncRemoveCartToBackend,
  requestSellerPermissionToBackend,
  syncToggleSavedToBackend,
  syncTopupToBackend,
} from "@/lib/backendSync";
import {
  DEFAULT_SOLD_ENTRIES,
  EMPTY_SOLD_REGISTRY,
  SOLD_STORAGE_KEY,
  SoldRegistry,
  isItemSold,
  mergeSoldItems,
  readSoldRegistry,
  writeSoldRegistry,
} from "@/lib/soldStorage";
import {
  CHART_SERIES,
  DELIVERY_TAX_FEE,
  DashboardOrder,
  FulfillmentMethod,
  INITIAL_LEDGER,
  INITIAL_NEGOTIATIONS,
  INITIAL_ORDERS,
  INITIAL_SELLER_LISTINGS,
  LedgerEntry,
  NegotiationThread,
  POSTING_FEE,
  SellerListingItem,
  TRANSACTION_FEE,
  getChatCounterparty,
} from "@/data/dashboard";

type NavTab = "beranda" | "favorit" | "chat" | "transaksi" | "toko" | "dompet";
type TransaksiSub = "pesanan" | "nego";

interface UserSession {
  name: string;
  username: string;
  city: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
  canSell?: boolean;
  sellerPermission?: SellerPermissionSnapshot | null;
}

function resolveAvatarUrl(value?: string): string {
  if (!value) return "";
  if (/^(https?:|blob:|data:)/i.test(value)) return value;
  return `${getApiOrigin()}${value.startsWith("/") ? "" : "/"}${value}`;
}

const TABS: { id: NavTab; label: string }[] = [
  { id: "beranda", label: "Beranda" },
  { id: "favorit", label: "Favorit" },
  { id: "transaksi", label: "Transaksi" },
  { id: "toko", label: "Toko" },
  { id: "dompet", label: "Dompet" },
];

const CATEGORIES = [
  "Semua",
  "Elektronik",
  "Fashion",
  "Furnitur",
  "Hobi",
  "Otomotif",
  "Olahraga",
  "Koleksi",
] as const;

export default function DashboardPage() {
  const router = useRouter();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const burstRef = useRef<BurstCanvasHandle | null>(null);
  const cartBtnRef = useRef<HTMLButtonElement | null>(null);
  const navRef = useRef<HTMLDivElement | null>(null);
  const catNavRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Record<NavTab, HTMLButtonElement | null>>({
    beranda: null,
    favorit: null,
    chat: null,
    transaksi: null,
    toko: null,
    dompet: null,
  });
  const catRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  // Core UI State
  const theme: "dark" | "light" = "dark";
  const [activeTab, setActiveTab] = useState<NavTab>("beranda");
  const [transaksiSub, setTransaksiSub] = useState<TransaksiSub>("pesanan");
  const [orderRoleFilter, setOrderRoleFilter] = useState<"all" | "buyer" | "seller">("all");
  const [pillStyle, setPillStyle] = useState({ left: 4, width: 84, ready: false });
  const [catPillStyle, setCatPillStyle] = useState({ left: 4, width: 72, ready: false });
  const [navGlintX, setNavGlintX] = useState<number | null>(null);
  const [greeting, setGreeting] = useState("Halo");
  const [favPulseKey, setFavPulseKey] = useState(0);
  const [cartPulseKey, setCartPulseKey] = useState(0);
  const [balanceFlashKey, setBalanceFlashKey] = useState(0);
  const [popHeartId, setPopHeartId] = useState<string | null>(null);
  const [shutterPhase, setShutterPhase] = useState<ShutterPhase>("revealing");
  const [authChecked, setAuthChecked] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [profileModalOpen, setProfileModalOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  // User Session
  const [user, setUser] = useState<UserSession>({
    name: "Lutfi Sakhi",
    username: "lutfi.second",
    city: "Jakarta Selatan",
  });

  // Domain State (persisted & shared with Landing Page via appStore)
  const [balance, setBalance] = useState(INITIAL_BALANCE);
  const [listings, setListings] = useState<SellerListingItem[]>(INITIAL_SELLER_LISTINGS);
  const [threads, setThreads] = useState<NegotiationThread[]>(INITIAL_NEGOTIATIONS);
  const [orders, setOrders] = useState<DashboardOrder[]>(INITIAL_ORDERS);
  const [ledger, setLedger] = useState<LedgerEntry[]>(INITIAL_LEDGER);
  const [savedIds, setSavedIds] = useState<string[]>(["lst-01", "lst-03"]);
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [soldRegistry, setSoldRegistry] = useState<SoldRegistry>(() =>
    mergeSoldItems(EMPTY_SOLD_REGISTRY, DEFAULT_SOLD_ENTRIES)
  );
  const [catalogRev, setCatalogRev] = useState(0);
  const [platformMeta, setPlatformMeta] = useState<PlatformMetaSnapshot>(() =>
    readPlatformMeta()
  );
  const storeHydratedRef = useRef(false);

  const liveCategories = useMemo(() => {
    const names = platformMeta.categories.map((c) => c.name).filter(Boolean);
    return names.length > 0 ? ["Semua", ...names] : [...CATEGORIES];
  }, [platformMeta.categories]);

  const livePostingFee = platformMeta.fees.posting_fee;
  const liveTxFee = platformMeta.fees.transaction_fee;
  const liveDeliveryTaxFee = platformMeta.fees.delivery_tax_fee;
  const requirePreModeration = platformMeta.fees.require_pre_moderation;
  const selfSyncRef = useRef(false);
  const [cartPayment, setCartPayment] = useState<CartPaymentMethod>("qris");

  // Discovery Filters
  const [category, setCategory] = useState<string>("Semua");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [spotlightTargetId, setSpotlightTargetId] = useState<string | null>(null);
  const spotlightTimer = useRef<number | null>(null);

  const focusTarget = useCallback((id: string) => {
    setSpotlightTargetId(id);
    if (spotlightTimer.current) window.clearTimeout(spotlightTimer.current);
    window.setTimeout(() => {
      const el = document.querySelector<HTMLElement>(`[data-focus-id="${id}"]`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
    }, 90);
    spotlightTimer.current = window.setTimeout(() => {
      setSpotlightTargetId((curr) => (curr === id ? null : curr));
    }, 2400);
  }, []);

  // Active Slide-Over Sheets (1 clean drawer pattern instead of cluttered modals!)
  const [selectedItem, setSelectedItem] = useState<MarketplaceListing | null>(null);
  const [negoSlider, setNegoSlider] = useState<number>(0);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [waThreadId, setWaThreadId] = useState<string | null>(null);
  const [chatInput, setChatInput] = useState("");
  const [chatRole, setChatRole] = useState<"buyer" | "seller">("seller");
  const [chatPriceInput, setChatPriceInput] = useState("");
  const [dealMethod, setDealMethod] = useState<FulfillmentMethod>("delivery");
  const [dealCourier, setDealCourier] = useState<CartCourier>("J&T");
  const [dealMeetupPlace, setDealMeetupPlace] = useState("");
  const [sellOpen, setSellOpen] = useState(false);
  const [sellSubmitting, setSellSubmitting] = useState(false);
  const [cartOpen, setCartOpen] = useState(false);
  const [withdrawOpen, setWithdrawOpen] = useState(false);
  const [topupOpen, setTopupOpen] = useState(false);

  // Sell Form State
  const [sellTitle, setSellTitle] = useState("");
  const [sellCategory, setSellCategory] =
    useState<SellerListingItem["category"]>("Elektronik");
  const [sellCondition, setSellCondition] = useState<ConditionGrade>("Sangat Baik");
  const [sellPrice, setSellPrice] = useState("2850000");
  const [sellNetPrice, setSellNetPrice] = useState("2550000");
  const [sellFixedPrice, setSellFixedPrice] = useState(false);
  const [sellPhoto, setSellPhoto] = useState<string | null>(null);
  const [sellPhotoMeta, setSellPhotoMeta] = useState("");
  const [sellPhotoError, setSellPhotoError] = useState<string | null>(null);
  const [sellPhotoDragging, setSellPhotoDragging] = useState(false);
  const sellFileInputRef = useRef<HTMLInputElement | null>(null);
  const sellPhotoZoneRef = useRef<HTMLDivElement | null>(null);

  // Withdraw & Top Up Form State
  const [withdrawAmt, setWithdrawAmt] = useState("100000");
  const [withdrawBank, setWithdrawBank] = useState("BCA");
  const [withdrawAccNum, setWithdrawAccNum] = useState("8821049921");
  const [withdrawHolder, setWithdrawHolder] = useState("");
  const [withdrawSubmitting, setWithdrawSubmitting] = useState(false);
  const [topupAmt, setTopupAmt] = useState("500000");
  const [topupMethod, setTopupMethod] = useState("QRIS");
  const [topupSubmitting, setTopupSubmitting] = useState(false);

  // Sparkline & Analytics State
  const [chartRange, setChartRange] = useState<"7D" | "30D" | "90D">("7D");
  const [chartIdx, setChartIdx] = useState<number>(CHART_SERIES["7D"].length - 1);

  const isDark = theme === "dark";

  const notify = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimer.current) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  // Strict Auth Guard + load saved login session + soulful Jakarta WIB greeting
  useEffect(() => {
    const verifySession = () => {
      try {
        const raw = window.localStorage.getItem("bekas_user_session");
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (parsed && (parsed.username || parsed.name)) {
          return {
            name: parsed.name || parsed.username,
            username: parsed.username || "member.second",
            city: parsed.city || "Jakarta Selatan",
            email: parsed.email || undefined,
            phone: parsed.phone || undefined,
            avatarUrl: parsed.avatar_url || parsed.avatarUrl || undefined,
            canSell:
              typeof parsed.can_sell === "boolean"
                ? parsed.can_sell
                : typeof parsed.verified_kyc === "boolean"
                  ? parsed.verified_kyc
                  : true,
            sellerPermission: parsed.seller_permission || null,
          };
        }
        return null;
      } catch {
        return null;
      }
    };

    const kickToLogin = () => {
      setAuthChecked(false);
      try {
        window.sessionStorage.setItem("bekas_post_login_intent", "dashboard");
      } catch {
        // ignore
      }
      router.replace("/login?next=dashboard");
    };

    const sessionUser = verifySession();
    if (!sessionUser) {
      kickToLogin();
      return;
    }

    setUser(sessionUser);
    setAuthChecked(true);
    void hydrateAllFromBackend().then(() => {
      const refreshedUser = verifySession();
      if (refreshedUser) setUser(refreshedUser);
    });
    const stopWs = connectBackendRealtimeSync();

    try {
      const hourStr = new Intl.DateTimeFormat("id-ID", {
        timeZone: "Asia/Jakarta",
        hour: "2-digit",
        hour12: false,
      }).format(new Date());
      const h = Number(hourStr);
      if (h >= 4 && h < 11) setGreeting("Selamat pagi");
      else if (h >= 11 && h < 15) setGreeting("Selamat siang");
      else if (h >= 15 && h < 18) setGreeting("Selamat sore");
      else setGreeting("Selamat malam");
    } catch {
      setGreeting("Halo");
    }

    const onStorage = (e: StorageEvent) => {
      if (e.key === "bekas_user_session" && !verifySession()) {
        kickToLogin();
      }
    };
    const onRestricted = (e: Event) => {
      const detail = (e as CustomEvent<{ message?: string }>).detail;
      notify(detail?.message || "Akun Anda dibatasi oleh Pengelola SECOND.");
      window.setTimeout(kickToLogin, 1200);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener("second-account-restricted", onRestricted);
    return () => {
      stopWs();
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("second-account-restricted", onRestricted);
    };
  }, [router, notify]);

  // Shutter unveil on portal entry
  useEffect(() => {
    let fromPortal = false;
    try {
      fromPortal = window.sessionStorage.getItem("bekas_transition") === "to-dashboard";
      if (fromPortal) window.sessionStorage.removeItem("bekas_transition");
    } catch {
      // ignore
    }
    if (!fromPortal) setShutterPhase("idle");
  }, []);

  // Measure sliding indicator pill in floating top nav
  const updatePill = useCallback(() => {
    const btn = tabRefs.current[activeTab];
    const nav = navRef.current;
    if (!btn || !nav) {
      setPillStyle((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    setPillStyle({
      left: btn.offsetLeft,
      width: btn.offsetWidth,
      ready: true,
    });
  }, [activeTab]);

  // Measure sliding indicator pill in category bar
  const updateCatPill = useCallback(() => {
    const btn = catRefs.current[category];
    const bar = catNavRef.current;
    if (!btn || !bar) return;
    setCatPillStyle({
      left: btn.offsetLeft,
      width: btn.offsetWidth,
      ready: true,
    });
  }, [category]);

  useEffect(() => {
    if (!authChecked) return;
    updatePill();
    updateCatPill();
    const onResize = () => {
      updatePill();
      updateCatPill();
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [authChecked, updatePill, updateCatPill, savedIds.length, activeTab]);

  // GSAP subtle entrance reveal when switching top-level tabs
  useEffect(() => {
    if (!authChecked) return;
    const ctx = gsap.context(() => {
      gsap.from(".ed-reveal", {
        y: 16,
        opacity: 0,
        duration: 0.48,
        stagger: 0.045,
        ease: "power3.out",
        clearProps: "transform,opacity",
      });
    }, rootRef);
    return () => ctx.revert();
  }, [authChecked, activeTab]);

  // Escape closes any open sheet/menu + lock native scroll while sheet open
  const anySheet = Boolean(
    searchOpen || selectedItem || activeThreadId || sellOpen || cartOpen || withdrawOpen || topupOpen
  );

  useEffect(() => {
    document.body.style.overflow = anySheet ? "hidden" : "";

    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setSearchOpen(false);
        setSelectedItem(null);
        setActiveThreadId(null);
        setSellOpen(false);
        setCartOpen(false);
        setWithdrawOpen(false);
        setTopupOpen(false);
        setProfileMenuOpen(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setProfileMenuOpen(false);
        setSearchOpen((v) => !v);
      }
      if (
        e.key === "/" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !anySheet &&
        !(
          document.activeElement instanceof HTMLInputElement ||
          document.activeElement instanceof HTMLTextAreaElement ||
          document.activeElement instanceof HTMLSelectElement
        )
      ) {
        e.preventDefault();
        setProfileMenuOpen(false);
        setSearchOpen(true);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      window.removeEventListener("keydown", onKey);
    };
  }, [anySheet]);

  const navigateWithShutter = useCallback(
    (href: string, target: "home" | "login") => {
      setProfileMenuOpen(false);
      setShutterPhase("closing");
      try {
        if (target === "home") {
          window.sessionStorage.setItem("bekas_transition", "to-home");
          window.sessionStorage.setItem("bekas_home_reveal", "1");
        } else {
          window.sessionStorage.setItem("bekas_transition", "to-login");
        }
      } catch {
        // ignore
      }
      setTimeout(() => router.push(href), 660);
    },
    [router]
  );

  const handleLogout = () => {
    void secondApi.logout();
    writeApiTokens(null);
    clearUserAccountCache(false);
    try {
      window.localStorage.removeItem("bekas_user_session");
    } catch {
      // ignore
    }
    navigateWithShutter("/login", "login");
  };

  // Derived data (automatically merges active seller ads & hides any sold posting everywhere)
  const allCatalog = useMemo(() => {
    void catalogRev;
    return buildCombinedCatalog(
      listings,
      [...FEATURED_LISTINGS, ...CURATED_MOTION_ITEMS],
      soldRegistry,
      user.name
    );
  }, [listings, soldRegistry, user.name, catalogRev]);

  const activeListings = useMemo(
    () =>
      listings.filter(
        (it) => it.status !== "SOLD" && !isItemSold(soldRegistry, it)
      ),
    [listings, soldRegistry]
  );

  const catalog = useMemo(() => {
    const parsed = parseSmartQuery(searchQuery);
    return allCatalog.filter((it) => {
      const catOk = category === "Semua" || it.category === category;
      const hay = `${it.title} ${it.category} ${it.city} ${it.seller} ${it.condition} ${it.summary} ${it.tag}`;
      const textOk = matchesTokens(hay, parsed.textTokens);
      const minOk = parsed.minPrice === null || it.price >= parsed.minPrice;
      const maxOk = parsed.maxPrice === null || it.price <= parsed.maxPrice;
      return catOk && textOk && minOk && maxOk;
    });
  }, [allCatalog, category, searchQuery]);

  const savedItems = useMemo(
    () => allCatalog.filter((it) => savedIds.includes(it.id)),
    [allCatalog, savedIds]
  );

  const savedSummary = useMemo(() => {
    const totalPrice = savedItems.reduce((s, it) => s + it.price, 0);
    const totalMin = savedItems.reduce((s, it) => s + it.minOffer, 0);
    return { totalPrice, potentialSave: Math.max(0, totalPrice - totalMin) };
  }, [savedItems]);

  const legacyHeld = useMemo(
    () =>
      orders
        .filter((o) => o.settlementMode !== "DIRECT" && o.escrowStatus !== "RELEASED")
        .reduce((sum, o) => sum + o.amount, 0),
    [orders]
  );

  const pendingOffers = useMemo(
    () =>
      threads.filter(
        (t) =>
          t.offerState === "PENDING" &&
          !isItemSold(soldRegistry, { title: t.listingTitle })
      ),
    [threads, soldRegistry]
  );

  const actionableOrder = useMemo(
    () =>
      orders.find((o) => {
        const p = resolveOrderPerspective(o, user.username);
        return (
          (p === "buyer" && o.stage === "DELIVERED") ||
          (p === "seller" &&
            (o.stage === "PAID" || o.stage === "PAID_IN_ESCROW" || o.stage === "SHIPPED"))
        );
      }) ||
      orders.find((o) => {
        const p = resolveOrderPerspective(o, user.username);
        return (
          (p === "buyer" &&
            (o.stage === "PAID" || o.stage === "PAID_IN_ESCROW" || o.stage === "SHIPPED")) ||
          (p === "seller" && o.stage === "DELIVERED")
        );
      }) ||
      null,
    [orders, user.username]
  );

  const activeThread = useMemo(
    () => threads.find((t) => t.id === activeThreadId) || null,
    [threads, activeThreadId]
  );

  useEffect(() => {
    if (activeThread) {
      setChatPriceInput(String(activeThread.offerAmount));
    }
  }, [activeThread?.id]);

  // Actions
  const openProductSheet = (item: MarketplaceListing) => {
    setSelectedItem(item);
    setNegoSlider(Math.round((item.price + item.minOffer) / 2 / 50000) * 50000);
  };

  const toggleSave = (id: string, e?: React.MouseEvent) => {
    setSavedIds((prev) => {
      const exists = prev.includes(id);
      notify(exists ? "Dihapus dari Favorit" : "Disimpan ke Favorit");
      if (!exists) {
        setPopHeartId(id);
        setTimeout(() => setPopHeartId(null), 460);
        if (e) {
          burstRef.current?.burst(e.clientX, e.clientY, "heart", "♥ Favorit");
          const favBtn = tabRefs.current.favorit;
          if (favBtn) {
            const rect = favBtn.getBoundingClientRect();
            burstRef.current?.flyOrb(
              e.clientX,
              e.clientY,
              rect.left + rect.width * 0.5,
              rect.top + rect.height * 0.5,
              "#ff4b2f",
              () => setFavPulseKey((k) => k + 1)
            );
          } else {
            setFavPulseKey((k) => k + 1);
          }
        } else {
          setFavPulseKey((k) => k + 1);
        }
      }
      return exists ? prev.filter((x) => x !== id) : [...prev, id];
    });
    void syncToggleSavedToBackend(id);
  };

  const syncAllFromStore = useCallback(() => {
    const storedUser = readUserSession();
    if (storedUser) {
      setUser({
        name: storedUser.name,
        username: storedUser.username,
        city: storedUser.city,
        email: storedUser.email,
        phone: storedUser.phone,
        avatarUrl: storedUser.avatarUrl,
        canSell: storedUser.canSell,
        sellerPermission: storedUser.sellerPermission,
      });
    }
    const sold = readSoldRegistry();
    setSoldRegistry(sold);
    setCatalogRev((r) => r + 1);
    setListings(readListings().filter((x) => x.status !== "SOLD" && !isItemSold(sold, x)));
    setThreads(readThreads());
    setOrders(readOrders());
    setLedger(readLedger());
    setBalance(readBalance());
    setSavedIds(readSavedIds());
    setPlatformMeta(readPlatformMeta());
    setCart(readStoredCart().filter((x) => !isItemSold(sold, x)));
  }, []);

  // Hydrate unified localStorage store + apply deep-link target from Landing Page
  useEffect(() => {
    syncAllFromStore();
    storeHydratedRef.current = true;

    const target = consumeDashboardTarget();
    if (target) {
      if (target.tab) setActiveTab(target.tab);
      if (target.txSub) setTransaksiSub(target.txSub);
      if (target.threadId) {
        setActiveTab("chat");
        setWaThreadId(target.threadId);
      }
      if (target.focusId) {
        focusTarget(target.focusId);
      }
    }

    const watchedKeys = new Set([
      SOLD_STORAGE_KEY,
      CART_STORAGE_KEY,
      LISTINGS_STORAGE_KEY,
      REMOTE_CATALOG_KEY,
      THREADS_STORAGE_KEY,
      ORDERS_STORAGE_KEY,
      LEDGER_STORAGE_KEY,
      BALANCE_STORAGE_KEY,
      SAVED_STORAGE_KEY,
    ]);
    const onStorageOrSync = (e: Event) => {
      if (selfSyncRef.current) return;
      if (e instanceof StorageEvent && e.key && !watchedKeys.has(e.key)) return;
      syncAllFromStore();
    };
    window.addEventListener("storage", onStorageOrSync);
    window.addEventListener(STORE_SYNC_EVENT, onStorageOrSync);
    return () => {
      window.removeEventListener("storage", onStorageOrSync);
      window.removeEventListener(STORE_SYNC_EVENT, onStorageOrSync);
    };
  }, [syncAllFromStore, focusTarget]);

  const markItemsSoldAndPurge = useCallback(
    (entries: { id?: string; title?: string }[]) => {
      if (!entries.length) return;
      const nextSold = mergeSoldItems(readSoldRegistry(), entries);
      writeSoldRegistry(nextSold);
      setSoldRegistry(nextSold);
      setListings((curr) =>
        curr.filter((x) => x.status !== "SOLD" && !isItemSold(nextSold, x))
      );
      setCart((curr) => curr.filter((x) => !isItemSold(nextSold, x)));
      setSavedIds((curr) => {
        const soldIdSet = new Set(nextSold.ids);
        const catalogMatchIds = new Set(
          [...FEATURED_LISTINGS, ...CURATED_MOTION_ITEMS]
            .filter((it) => isItemSold(nextSold, it))
            .map((it) => it.id)
        );
        return curr.filter((id) => !soldIdSet.has(id) && !catalogMatchIds.has(id));
      });
      setThreads((curr) =>
        curr.filter(
          (t) =>
            t.offerState === "ACCEPTED" ||
            !isItemSold(nextSold, { title: t.listingTitle })
        )
      );
      setSelectedItem((curr) => (curr && isItemSold(nextSold, curr) ? null : curr));
      selfSyncRef.current = true;
      try {
        emitStoreSync();
      } finally {
        selfSyncRef.current = false;
      }
    },
    []
  );

  // Persist domain updates automatically (enabling seamless cross-tab & Landing <-> Dashboard sync)
  useEffect(() => {
    if (!storeHydratedRef.current) return;
    writeStoredCart(cart);
  }, [cart]);
  useEffect(() => {
    if (!storeHydratedRef.current) return;
    writeListings(listings);
  }, [listings]);
  useEffect(() => {
    if (!storeHydratedRef.current) return;
    writeThreads(threads);
  }, [threads]);
  useEffect(() => {
    if (!storeHydratedRef.current) return;
    writeOrders(orders);
  }, [orders]);
  useEffect(() => {
    if (!storeHydratedRef.current) return;
    writeLedger(ledger);
  }, [ledger]);
  useEffect(() => {
    if (!storeHydratedRef.current) return;
    writeBalance(balance);
  }, [balance]);
  useEffect(() => {
    if (!storeHydratedRef.current) return;
    writeSavedIds(savedIds);
  }, [savedIds]);

  const handleAddAllSavedToCart = () => {
    if (!savedItems.length) return;
    setCart((prev) => {
      const existing = new Set(prev.map((x) => x.id));
      const toAdd = savedItems.filter((x) => !existing.has(x.id)).map(toCartEntry);
      return [...prev, ...toAdd];
    });
    setCartOpen(true);
    notify(`${savedItems.length} item favorit masuk keranjang`);
  };

  const handleSendOffer = (item: MarketplaceListing, offer: number) => {
    if (item.sellerUsername && item.sellerUsername.toLowerCase() === user.username.toLowerCase()) {
      notify("Ini barang milik tokomu sendiri — tidak bisa menawar barang sendiri");
      return;
    }
    const cleanOffer = Math.max(0, Math.round(offer || 0));
    const nowTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const offerText = `Halo, boleh nego di ${formatRupiah(cleanOffer)}?`;
    const existing = threads.find(
      (t) => (t.listingId && t.listingId === item.id) || t.listingTitle === item.title
    );
    let tempId = existing?.id || `neg-tmp-${Date.now()}`;
    if (existing) {
      setThreads((prev) =>
        prev.map((t) =>
          t.id === existing.id
            ? {
                ...t,
                listingId: item.id,
                sellerName: item.seller || t.sellerName,
                sellerCity: item.city || t.sellerCity,
                myRole: "buyer",
                unread: false,
                unreadCount: 0,
                lastDateLabel: "Hari ini",
                netPrice: item.minOffer,
                offerAmount: cleanOffer,
                offerState: "PENDING",
                lastOfferByMe: true,
                messages: [
                  ...t.messages,
                  {
                    id: `m-${Date.now()}`,
                    sender: "buyer",
                    text: offerText,
                    time: nowTime,
                    offerAmount: cleanOffer,
                    offerState: "PENDING",
                  },
                ],
              }
            : t
        )
      );
      setWaThreadId(existing.id);
      setActiveTab("chat");
    } else {
      const nt: NegotiationThread = {
        id: tempId,
        listingId: item.id,
        buyerName: user.name,
        buyerCity: user.city,
        sellerName: item.seller,
        sellerCity: item.city,
        myRole: "buyer",
        listingTitle: item.title,
        listingPrice: item.price,
        netPrice: item.minOffer,
        listingImage: item.image,
        unread: false,
        unreadCount: 0,
        lastDateLabel: "Hari ini",
        offerAmount: cleanOffer,
        offerState: "PENDING",
        lastOfferByMe: true,
        messages: [
          {
            id: `m-${Date.now()}`,
            sender: "buyer",
            text: offerText,
            time: nowTime,
            offerAmount: cleanOffer,
            offerState: "PENDING",
          },
        ],
      };
      setThreads((prev) => [nt, ...prev]);
      setWaThreadId(nt.id);
      setActiveTab("chat");
    }
    void syncNegoStartToBackend({
      listingId: item.id,
      message: offerText,
      offerAmount: cleanOffer,
    }).then((realConv) => {
      if (realConv?.id) {
        setWaThreadId((curr) => (curr === tempId ? realConv.id : curr));
      }
    });
    setChatRole("buyer");
    setChatPriceInput(String(cleanOffer));
    setSelectedItem(null);
    notify(`Tawaran ${formatRupiah(cleanOffer)} terkirim ke ${item.seller}`);
  };

  const openThreadInWhatsApp = (threadId: string) => {
    setWaThreadId(threadId);
    setActiveThreadId(null);
    setActiveTab("chat");
    handleMarkThreadRead(threadId);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  const handleMarkThreadRead = (threadId: string) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId && (t.unread || (t.unreadCount || 0) > 0)
          ? { ...t, unread: false, unreadCount: 0 }
          : t
      )
    );
    void syncMarkConversationReadToBackend(threadId);
  };

  const handleSendWhatsAppMessage = (
    threadId: string,
    text: string,
    senderRole: "buyer" | "seller"
  ) => {
    const clean = text.trim();
    if (!clean) return;
    const nowTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    setThreads((prev) => {
      const target = prev.find((t) => t.id === threadId);
      if (!target) return prev;
      const updated: NegotiationThread = {
        ...target,
        unread: false,
        unreadCount: 0,
        lastDateLabel: "Hari ini",
        messages: [
          ...target.messages,
          { id: `m-${Date.now()}`, sender: senderRole, text: clean, time: nowTime },
        ],
      };
      return [updated, ...prev.filter((t) => t.id !== threadId)];
    });
    void syncChatMessageToBackend(threadId, clean);
  };

  const handleStartNewWhatsAppChat = (item: MarketplaceListing) => {
    if (item.sellerUsername && item.sellerUsername.toLowerCase() === user.username.toLowerCase()) {
      notify("Ini barang milik tokomu sendiri");
      return;
    }
    const existing = threads.find(
      (t) =>
        (t.listingId && t.listingId === item.id) ||
        t.listingTitle.toLowerCase() === item.title.toLowerCase()
    );
    if (existing) {
      openThreadInWhatsApp(existing.id);
      return;
    }
    const nowTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const greetingMsg = `Halo kak ${item.seller.split(" ")[0]}, barang "${item.title}" masih tersedia?`;
    const tempId = `neg-tmp-${Date.now()}`;
    const nt: NegotiationThread = {
      id: tempId,
      listingId: item.id,
      buyerName: user.name,
      buyerCity: user.city,
      sellerName: item.seller,
      sellerCity: item.city,
      myRole: "buyer",
      listingTitle: item.title,
      listingPrice: item.price,
      netPrice: item.minOffer,
      listingImage: item.image,
      unread: false,
      unreadCount: 0,
      lastDateLabel: "Hari ini",
      offerAmount: item.price,
      offerState: "PENDING",
      messages: [
        {
          id: `m-${Date.now()}`,
          sender: "buyer",
          text: greetingMsg,
          time: nowTime,
        },
      ],
    };
    setThreads((prev) => [nt, ...prev]);
    setWaThreadId(nt.id);
    setActiveTab("chat");
    void syncNegoStartToBackend({
      listingId: item.id,
      message: greetingMsg,
    }).then((realConv) => {
      if (realConv?.id) {
        setWaThreadId((curr) => (curr === tempId ? realConv.id : curr));
      }
    });
    notify(`Obrolan baru dimulai dengan ${item.seller}`);
  };

  const handleOpenOrderChat = (ord: DashboardOrder) => {
    const matched = threads.find(
      (t) =>
        (ord.listingId && t.listingId && t.listingId === ord.listingId) ||
        t.listingTitle.trim().toLowerCase() === ord.itemTitle.trim().toLowerCase()
    );
    if (matched) {
      openThreadInWhatsApp(matched.id);
      return;
    }
    setActiveTab("chat");
    notify(`Membuka ruang Chat untuk pesanan ${ord.code}`);
  };

  const handleAddToCart = (
    item: MarketplaceListing,
    e?: React.MouseEvent,
    options?: { openCart?: boolean; closeDetail?: boolean }
  ) => {
    const alreadyInCart = cart.some((x) => x.id === item.id);
    if (alreadyInCart) {
      setCart((prev) =>
        prev.map((x) => (x.id === item.id ? { ...x, selected: true } : x))
      );
      if (options?.closeDetail !== false) setSelectedItem(null);
      if (options?.openCart) {
        setCartOpen(true);
      } else {
        setCartOpen(true);
        notify("Sudah ada di keranjang — membuka keranjang");
      }
      return;
    }

    if (item.sellerUsername && item.sellerUsername.toLowerCase() === user.username.toLowerCase()) {
      notify("Tidak dapat memasukkan barang milik sendiri ke keranjang");
      return;
    }
    setCart((prev) => [...prev, toCartEntry(item)]);
    void syncAddToCartToBackend(item.id);
    if (options?.closeDetail !== false) setSelectedItem(null);
    if (e && cartBtnRef.current) {
      const r = cartBtnRef.current.getBoundingClientRect();
      burstRef.current?.flyOrb(
        e.clientX,
        e.clientY,
        r.left + r.width * 0.5,
        r.top + r.height * 0.5,
        "#fbbf24",
        () => setCartPulseKey((k) => k + 1)
      );
    } else {
      setCartPulseKey((k) => k + 1);
    }
    if (options?.openCart) {
      setCartOpen(true);
    }
    notify(`"${item.title}" masuk keranjang`);
  };

  const selectedCartItems = useMemo(
    () => cart.filter((item) => item.selected),
    [cart]
  );
  const allCartSelected = cart.length > 0 && selectedCartItems.length === cart.length;
  const cartSubtotal = useMemo(
    () => selectedCartItems.reduce((sum, x) => sum + x.price, 0),
    [selectedCartItems]
  );
  const {
    shippingTotal: cartShippingTotal,
    taxTotal: cartTaxTotal,
    feeTotal: cartFeeTotal,
    grandTotal: cartGrandTotal,
  } = useMemo(
    () =>
      calculateFulfillmentTotals(
        dealMethod,
        dealCourier,
        selectedCartItems.length,
        cartSubtotal
      ),
    [dealMethod, dealCourier, selectedCartItems.length, cartSubtotal]
  );

  const handleToggleCartItem = (id: string) => {
    setCart((prev) =>
      prev.map((x) => (x.id === id ? { ...x, selected: !x.selected } : x))
    );
  };

  const handleToggleAllCart = () => {
    const nextVal = !allCartSelected;
    setCart((prev) => prev.map((x) => ({ ...x, selected: nextVal })));
  };

  const handleUpdateCartNote = (id: string, note: string) => {
    setCart((prev) => prev.map((x) => (x.id === id ? { ...x, note } : x)));
  };

  const handleCheckout = (e?: React.MouseEvent) => {
    if (!selectedCartItems.length) {
      notify("Pilih minimal 1 barang di keranjang untuk checkout");
      return;
    }
    if (cartPayment === "saldo" && balance < cartGrandTotal) {
      notify(
        `Saldo dompet (${formatRupiah(balance)}) belum cukup — pilih QRIS atau Transfer VA`
      );
      return;
    }
    const isMeetup = dealMethod === "meetup";
    const place = dealMeetupPlace.trim() || `Area ${user.city} · Hari ini 19:00`;
    const payLabel =
      cartPayment === "saldo"
        ? "Saldo Dompet"
        : cartPayment === "va"
        ? "Transfer VA"
        : "QRIS";
    if (e) {
      burstRef.current?.burst(
        e.clientX,
        e.clientY,
        "celebrate",
        isMeetup ? "✓ Deal Ketemuan" : "✓ Pembayaran Berhasil"
      );
    }
    const nowTs = Date.now();
    const deliveryTaxEach = isMeetup ? 0 : liveDeliveryTaxFee;
    const newOrders: DashboardOrder[] = selectedCartItems.map((item, idx) => ({
      id: `ord-${nowTs}-${idx}`,
      code: `SCD-${Math.floor(8900 + Math.random() * 999)}`,
      role: "buyer",
      buyerUsername: user.username,
      buyerName: user.name,
      sellerUsername: item.sellerUsername,
      itemTitle: item.title,
      itemImage: item.image,
      counterparty: item.seller,
      city: item.city,
      amount: item.price,
      shippingFee: isMeetup ? 0 : COURIER_FEES[dealCourier],
      taxFee: deliveryTaxEach,
      platformFee: liveTxFee,
      fulfillmentMethod: dealMethod,
      meetupLocation: isMeetup ? place : undefined,
      courier: isMeetup ? "Ketemuan (COD)" : dealCourier,
      awb: isMeetup
        ? place
        : item.note?.trim()
        ? `Catatan: ${item.note.trim()}`
        : "Menunggu pickup",
      stage: isMeetup ? "DELIVERED" : "PAID",
      escrowStatus: "NOT_USED",
      settlementMode: "DIRECT",
      updatedAt: isMeetup
        ? `Jadwal ketemuan · ${place} (${payLabel})`
        : `Dibayar via ${payLabel} (${dealCourier})`,
      autoCompleteHint: isMeetup
        ? `Cek barang saat ketemuan • Pajak Rp 0 • Potongan ${formatRupiah(liveTxFee)}`
        : `Saldo penjual sudah bertambah • Pajak pengiriman ${formatRupiah(deliveryTaxEach)} + Potongan ${formatRupiah(liveTxFee)}`,
    }));

    const newLedgerEntries: LedgerEntry[] = newOrders.map((ord) => ({
      id: `lg-cart-${ord.id}`,
      date: "Hari ini",
      title: isMeetup
        ? `Pembayaran Keranjang (${payLabel} · Ketemuan) — ${ord.itemTitle}`
        : `Pembayaran Keranjang (${payLabel} · ${dealCourier} + Pajak ${formatRupiah(deliveryTaxEach)}) — ${ord.itemTitle}`,
      orderCode: ord.code,
      type: "ORDER_PAYMENT",
      amount: -(ord.amount + ord.shippingFee + (ord.taxFee ?? 0) + ord.platformFee),
      status: "SETTLED",
    }));

    const nextOrders = [...newOrders, ...orders];
    const nextLedger = [...newLedgerEntries, ...ledger];
    const nextBalance =
      cartPayment === "saldo" ? Math.max(0, balance - cartGrandTotal) : balance;

    writeOrders(nextOrders);
    writeLedger(nextLedger);
    if (cartPayment === "saldo") writeBalance(nextBalance);

    setOrders(nextOrders);
    setLedger(nextLedger);
    if (cartPayment === "saldo") {
      setBalance(nextBalance);
      setBalanceFlashKey((k) => k + 1);
    }

    const checkedOutEntries = selectedCartItems.map((x) => ({
      id: x.id,
      title: x.title,
    }));
    void syncCheckoutToBackend({
      listingIds: selectedCartItems.map((x) => x.id),
      fulfillment: dealMethod,
      courier: dealCourier,
      meetupPlace: isMeetup ? place : undefined,
      paymentMethod: cartPayment,
    });
    markItemsSoldAndPurge(checkedOutEntries);
    setCartOpen(false);
    setActiveTab("transaksi");
    setTransaksiSub("pesanan");
    notify(
      isMeetup
        ? `${newOrders.length} pesanan ketemuan (${payLabel}) • Postingan terjual otomatis dihapus`
        : `${newOrders.length} pesanan Delivery ${dealCourier} (${payLabel}) • Postingan terjual otomatis dihapus`
    );
  };

  const handleCheckoutDeal = (
    thread: NegotiationThread,
    e?: React.MouseEvent,
    override?: {
      method: FulfillmentMethod;
      courier: CartCourier;
      meetupPlace: string;
      paymentMethod?: CartPaymentMethod;
    }
  ) => {
    const chosenMethod = override?.method ?? dealMethod;
    const chosenCourier = override?.courier ?? dealCourier;
    const chosenPlace = override?.meetupPlace ?? dealMeetupPlace;
    const chosenPayment: CartPaymentMethod = override?.paymentMethod ?? "qris";
    const counterparty = getChatCounterparty(thread, user.name);
    const isMeetup = chosenMethod === "meetup";
    const place =
      chosenPlace.trim() || `Area ${counterparty.city || user.city} · Hari ini 19:00`;
    const dealTotals = calculateFulfillmentTotals(
      chosenMethod,
      chosenCourier,
      1,
      thread.offerAmount
    );
    if (chosenPayment === "saldo" && balance < dealTotals.grandTotal) {
      notify(
        `Saldo dompet (${formatRupiah(balance)}) kurang untuk total ${formatRupiah(dealTotals.grandTotal)} — silakan Top Up dulu atau pilih QRIS/VA`
      );
      setTopupOpen(true);
      return;
    }
    if (e) {
      burstRef.current?.burst(
        e.clientX,
        e.clientY,
        "celebrate",
        isMeetup ? "✓ Deal Ketemuan" : "✓ Deal Delivery"
      );
    }
    const code = `SCD-${Math.floor(8900 + Math.random() * 999)}`;
    const shipCost = dealTotals.shippingEach;
    const taxCost = dealTotals.taxEach;
    const newOrder: DashboardOrder = {
      id: `ord-deal-${Date.now()}`,
      code,
      role: "buyer",
      buyerUsername: user.username,
      buyerName: user.name,
      itemTitle: thread.listingTitle,
      itemImage: thread.listingImage,
      counterparty: counterparty.name,
      city: counterparty.city,
      amount: thread.offerAmount,
      shippingFee: shipCost,
      taxFee: taxCost,
      platformFee: liveTxFee,
      fulfillmentMethod: chosenMethod,
      meetupLocation: isMeetup ? place : undefined,
      courier: isMeetup ? "Ketemuan (COD)" : chosenCourier,
      awb: isMeetup ? place : "Menunggu pickup",
      stage: isMeetup ? "DELIVERED" : "PAID",
      escrowStatus: "NOT_USED",
      settlementMode: "DIRECT",
      updatedAt: isMeetup
        ? `Ketemuan COD · ${place}`
        : `Baru dibayar (${chosenCourier})`,
      autoCompleteHint: isMeetup
        ? `Konfirmasi saat ketemuan • Pajak Rp 0 • Potongan ${formatRupiah(liveTxFee)}`
        : `Harga deal ${formatRupiah(thread.offerAmount)} • Pajak pengiriman ${formatRupiah(taxCost)} + Potongan ${formatRupiah(liveTxFee)}`,
    };
    const dealLedger: LedgerEntry = {
      id: `lg-deal-${Date.now()}`,
      date: "Hari ini",
      title: isMeetup
        ? `Pembayaran Deal Nego (Ketemuan) — ${thread.listingTitle}`
        : `Pembayaran Deal Nego (${chosenCourier} · Pajak ${formatRupiah(taxCost)}) — ${thread.listingTitle}`,
      orderCode: code,
      type: "ORDER_PAYMENT",
      amount: -dealTotals.grandTotal,
      status: "SETTLED",
    };
    const nextThreads = threads.map((t) =>
      t.id === thread.id
        ? {
            ...t,
            offerState: "ACCEPTED" as const,
            messages: [
              ...t.messages,
              {
                id: `sys-method-${Date.now()}`,
                sender: "system" as const,
                text: isMeetup
                  ? `Metode deal: Ketemuan (COD) di ${place} • Ongkir Rp 0 • Pajak Rp 0 • Potongan ${formatRupiah(liveTxFee)}`
                  : `Metode deal: Delivery (${chosenCourier}) • Ongkir ${formatRupiah(shipCost)} + Pajak pengiriman ${formatRupiah(taxCost)} + Potongan ${formatRupiah(liveTxFee)}`,
                time: "Baru saja",
              },
            ],
          }
        : t
    );
    const nextOrders = [newOrder, ...orders];
    const nextLedger = [dealLedger, ...ledger];
    writeThreads(nextThreads);
    writeOrders(nextOrders);
    writeLedger(nextLedger);

    setThreads(nextThreads);
    setOrders(nextOrders);
    setLedger(nextLedger);
    const resolvedListingId =
      thread.listingId ||
      allCatalog.find(
        (x) => x.title.trim().toLowerCase() === thread.listingTitle.trim().toLowerCase()
      )?.id;
    if (chosenPayment === "saldo") {
      const nextBal = Math.max(0, balance - dealTotals.grandTotal);
      writeBalance(nextBal);
      setBalance(nextBal);
      setBalanceFlashKey((k) => k + 1);
    }
    if (resolvedListingId) {
      void syncCheckoutToBackend({
        listingIds: [resolvedListingId],
        offerIds:
          thread.id.startsWith("neg-") && !thread.id.startsWith("neg-tmp-")
            ? { [resolvedListingId]: thread.id }
            : undefined,
        fulfillment: chosenMethod,
        courier: chosenCourier,
        meetupPlace: isMeetup ? place : undefined,
        paymentMethod: chosenPayment,
      });
    }
    markItemsSoldAndPurge([{ id: resolvedListingId, title: thread.listingTitle }]);
    setActiveThreadId(null);
    setWaThreadId(null);
    setActiveTab("transaksi");
    setTransaksiSub("pesanan");
    notify(
      isMeetup
        ? `Deal Ketemuan ${formatRupiah(thread.offerAmount)} · Postingan terjual otomatis dihapus`
        : `Deal Delivery (${chosenCourier}) ${formatRupiah(thread.offerAmount)} • Postingan terjual otomatis dihapus`
    );
  };

  const handleConfirmOrder = (orderId: string, e?: React.MouseEvent) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;
    const perspective = resolveOrderPerspective(target, user.username);
    if (perspective !== "buyer" || target.stage !== "DELIVERED") return;
    const isLegacyOrder = target.settlementMode !== "DIRECT";
    const fee = target.platformFee || liveTxFee;
    const net = target.amount - fee;
    if (e) {
      burstRef.current?.burst(
        e.clientX,
        e.clientY,
        "celebrate",
        "✓ Barang Diterima"
      );
    }
    const ts = Date.now();
    const nextOrders = orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            stage: "COMPLETED" as const,
            escrowStatus: isLegacyOrder ? "RELEASED" as const : "NOT_USED" as const,
            updatedAt: "Barang diterima pembeli",
            autoCompleteHint: isLegacyOrder
              ? `Dana order lama ${formatRupiah(net)} diteruskan ke saldo penjual (${target.counterparty})`
              : `Saldo penjual sudah diterima saat pembayaran (${target.counterparty})`,
          }
        : o
    );
    const nextLedger: LedgerEntry[] = isLegacyOrder ? [
      {
        id: `lg-${ts}`,
        date: "Hari ini",
        title: `Penyelesaian Order Lama (${target.counterparty}) — ${target.itemTitle}`,
        orderCode: target.code,
        type: "ESCROW_RELEASE",
        amount: 0,
        status: "SETTLED",
      },
      ...ledger,
    ] : ledger;
    writeOrders(nextOrders);
    writeLedger(nextLedger);

    setOrders(nextOrders);
    setLedger(nextLedger);
    markItemsSoldAndPurge([{ title: target.itemTitle }]);
    void syncOrderActionToBackend(orderId, "confirm");
    notify(
      isLegacyOrder
        ? `Order lama selesai • Dana ${formatRupiah(net)} diteruskan ke penjual (${target.counterparty})`
        : `Pesanan selesai • saldo penjual sudah diterima sejak pembayaran`
    );
  };

  const handleShipOrder = (orderId: string) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;
    const perspective = resolveOrderPerspective(target, user.username);
    if (
      perspective !== "seller" ||
      !(target.stage === "PAID" || target.stage === "PAID_IN_ESCROW") ||
      target.fulfillmentMethod === "meetup"
    ) return;
    const awb = `${getCourierAwbPrefix(target.courier)}-${Math.floor(1000000 + Math.random() * 8999999)}`;
    const nextOrders = orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            stage: "SHIPPED" as const,
            awb,
            updatedAt: `Penjual mengirim via ${target.courier} • Resi ${awb}`,
            autoCompleteHint:
              "Kurir sedang mengantar barang dari penjual menuju alamat pembeli",
          }
        : o
    );
    writeOrders(nextOrders);
    setOrders(nextOrders);
    void syncOrderActionToBackend(orderId, "ship");
    notify(`Penjual serahkan ke ${target.courier} • Resi ${awb} dalam perjalanan ke pembeli`);
  };

  const handleDeliverOrder = (orderId: string) => {
    const target = orders.find((o) => o.id === orderId);
    if (!target) return;
    const perspective = resolveOrderPerspective(target, user.username);
    if (perspective !== "seller" || target.stage !== "SHIPPED") return;
    const nextOrders = orders.map((o) =>
      o.id === orderId
        ? {
            ...o,
            stage: "DELIVERED" as const,
            updatedAt: `Paket ${target.awb || target.code} tiba di alamat pembeli`,
            autoCompleteHint:
              "Barang sudah sampai di pembeli — klik Terima Barang untuk cairkan dana ke penjual",
          }
        : o
    );
    writeOrders(nextOrders);
    setOrders(nextOrders);
    void syncOrderActionToBackend(orderId, "deliver");
    notify(`"${target.itemTitle}" tiba di alamat pembeli • Siap konfirmasi Terima Barang`);
  };

  const handleSendNetPrice = (threadId: string, customNet?: number) => {
    const target = threads.find((t) => t.id === threadId);
    if (!target) return;
    const netAmt = Math.max(0, Math.round(customNet ?? target.offerAmount ?? 0));
    const nowTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const netText = `Gimana kalau kita sepakati di ${formatRupiah(netAmt)} kak? Bebas lanjut nego di chat ya.`;
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              unread: false,
              netPrice: netAmt,
              offerAmount: netAmt,
              offerState: "COUNTERED",
              lastOfferByMe: true,
              messages: [
                ...t.messages,
                {
                  id: `net-${Date.now()}`,
                  sender: "seller",
                  text: netText,
                  time: nowTime,
                  offerAmount: netAmt,
                  offerState: "COUNTERED",
                  isNetPrice: true,
                },
              ],
            }
          : t
      )
    );
    void syncChatMessageToBackend(threadId, netText, netAmt, true);
    setChatPriceInput(String(netAmt));
    notify(`Tawaran balik ${formatRupiah(netAmt)} dikirim ke chat`);
  };

  const handleProposeChatPrice = (threadId: string, proposed: number) => {
    const target = threads.find((t) => t.id === threadId);
    if (!target) return;
    const amt = Math.max(0, Math.round(proposed || 0));
    const nowTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    const senderRole = target.myRole || chatRole;
    const proposalText =
      senderRole === "buyer"
        ? `Boleh kita sepakati di ${formatRupiah(amt)} kak?`
        : `Gimana kalau kita deal di ${formatRupiah(amt)} kak?`;
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              unread: false,
              offerAmount: amt,
              offerState: senderRole === "seller" ? "COUNTERED" : "PENDING",
              lastOfferByMe: true,
              messages: [
                ...t.messages,
                {
                  id: `prop-${Date.now()}`,
                  sender: senderRole,
                  text: proposalText,
                  time: nowTime,
                  offerAmount: amt,
                  offerState: senderRole === "seller" ? "COUNTERED" : "PENDING",
                },
              ],
            }
          : t
      )
    );
    void syncChatMessageToBackend(threadId, proposalText, amt, false);
    notify(`Tawaran ${formatRupiah(amt)} dikirim ke chat`);
  };

  const handleAcceptOffer = (threadId: string, e?: React.MouseEvent, overrideAmount?: number) => {
    const target = threads.find((t) => t.id === threadId);
    if (!target) return;
    const dealPrice = Math.max(0, Math.round(overrideAmount ?? target.offerAmount ?? 0));
    if (e) {
      burstRef.current?.burst(
        e.clientX,
        e.clientY,
        "celebrate",
        `Deal ${formatRupiah(dealPrice)}`
      );
    }
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId
          ? {
              ...t,
              unread: false,
              offerAmount: dealPrice,
              offerState: "ACCEPTED",
              messages: [
                ...t.messages,
                {
                  id: `sys-${Date.now()}`,
                  sender: "system",
                  text: `Deal! Harga kesepakatan ${formatRupiah(dealPrice)} disetujui sesuai obrolan (bebas tanpa patokan harga).`,
                  time: "Baru saja",
                },
              ],
            }
          : t
      )
    );
    void syncOfferActionToBackend(threadId, "ACCEPT", undefined, undefined, dealPrice);
    notify(`Deal! Harga ${formatRupiah(dealPrice)} disepakati`);
  };

  const handleRejectOffer = (threadId: string) => {
    setThreads((prev) =>
      prev.map((t) =>
        t.id === threadId ? { ...t, unread: false, offerState: "REJECTED" } : t
      )
    );
    void syncOfferActionToBackend(threadId, "REJECT");
    notify("Tawaran ditolak");
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeThread) return;
    const text = chatInput.trim();
    const nowTime = new Date().toLocaleTimeString("id-ID", {
      hour: "2-digit",
      minute: "2-digit",
    });
    setThreads((prev) =>
      prev.map((t) =>
        t.id === activeThread.id
          ? {
              ...t,
              messages: [
                ...t.messages,
                { id: `m-${Date.now()}`, sender: chatRole, text, time: nowTime },
              ],
            }
          : t
      )
    );
    setChatInput("");
    void syncChatMessageToBackend(activeThread.id, text);
  };

  const resetSellForm = useCallback(() => {
    setSellTitle("");
    setSellCategory("Elektronik");
    setSellCondition("Sangat Baik");
    setSellPrice("2850000");
    setSellNetPrice("2550000");
    setSellFixedPrice(false);
    setSellPhoto(null);
    setSellPhotoMeta("");
    setSellPhotoError(null);
    setSellPhotoDragging(false);
    if (sellFileInputRef.current) sellFileInputRef.current.value = "";
  }, []);

  const openSellForm = useCallback(() => {
    resetSellForm();
    setSellOpen(true);
  }, [resetSellForm]);

  const handleSellPhotoFile = async (file: File | undefined | null) => {
    if (!file) return;
    try {
      const { dataUrl, meta } = await processAndCompressPhotoFile(file);
      setSellPhoto(dataUrl);
      setSellPhotoMeta(meta);
      setSellPhotoError(null);
    } catch (err) {
      setSellPhotoError(
        err instanceof Error ? err.message : "Gagal membaca file foto."
      );
    }
  };

  const handleSellerPermissionRequest = async () => {
    if (sellSubmitting) return;
    setSellSubmitting(true);
    try {
      const result = await requestSellerPermissionToBackend({
        store_name: user.name,
        reason: "Mengajukan izin untuk menjual barang preloved melalui SECOND.",
        city: user.city,
      });
      if (!result.ok) {
        notify(result.error || "Pengajuan izin berjualan belum berhasil dikirim.");
        return;
      }
      const storedUser = readUserSession();
      if (storedUser) {
        setUser({
          name: storedUser.name,
          username: storedUser.username,
          city: storedUser.city,
          email: storedUser.email,
          phone: storedUser.phone,
          avatarUrl: storedUser.avatarUrl,
          canSell: storedUser.canSell,
          sellerPermission: storedUser.sellerPermission,
        });
      }
      notify("Pengajuan izin berjualan masuk ke antrean Admin SECOND.");
    } catch {
      notify("Pengajuan belum terkirim. Periksa koneksi server lalu coba lagi.");
    } finally {
      setSellSubmitting(false);
    }
  };

  const handleCreateListing = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sellSubmitting) return;
    if (user.canSell === false) {
      notify("Ajukan izin berjualan terlebih dahulu. Iklan baru bisa dikirim setelah disetujui Admin.");
      return;
    }
    if (!sellPhoto) {
      setSellPhotoError("Foto barang wajib diunggah sebelum menayangkan iklan.");
      notify("Wajib sertakan foto barang yang mau dijual");
      sellPhotoZoneRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    setSellSubmitting(true);
    try {
      const res = await publishListingToStore({
        title: sellTitle.trim() || "Barang Preloved",
        category: sellCategory,
        condition: sellCondition,
        price: Number(sellPrice) || 2850000,
        netPrice: Number(sellNetPrice) || 2550000,
        negotiable: !sellFixedPrice,
        photo: sellPhoto,
        city: user.city,
      });
      if (!res.ok) {
        notify(res.error);
        return;
      }
      setListings(readListings());
      setBalance(res.balance);
      setBalanceFlashKey((k) => k + 1);
      setLedger(readLedger());
      resetSellForm();
      setSellOpen(false);
      setActiveTab("toko");
      notify(
        res.listing.status === "PENDING_REVIEW"
          ? `"${res.listing.title}" tersimpan dan menunggu moderasi Admin • Potongan ${formatRupiah(livePostingFee)}`
          : `"${res.listing.title}" tersimpan di Toko & Katalog • Potongan ${formatRupiah(livePostingFee)}`
      );
    } catch {
      notify("Iklan belum tersimpan ke database. Periksa koneksi server lalu coba lagi.");
    } finally {
      setSellSubmitting(false);
    }
  };

  const handleTopup = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(topupAmt) || 0);
    if (amt < 1000 || amt > 500_000_000) {
      notify("Nominal top up minimal Rp 1.000");
      return;
    }
    setTopupSubmitting(true);
    try {
      const res = await syncTopupToBackend({
        amount: amt,
        method: topupMethod,
      });
      if (res.ok) {
        if (!res.requiresAdminApproval && typeof res.balance === "number") {
          setBalance(res.balance);
          setBalanceFlashKey((k) => k + 1);
        }
        setTopupOpen(false);
        notify(
          res.requiresAdminApproval
            ? `Pengajuan top up ${formatRupiah(amt)} via ${topupMethod} menunggu izin Admin SECOND®. Saldo belum bertambah.`
            : `Top up ${formatRupiah(amt)} via ${topupMethod} berhasil masuk Dompet`
        );
      } else {
        notify(res.error || "Masuk akun & sambungkan ke server SECOND® untuk mengajukan top up ke Admin.");
      }
    } finally {
      setTopupSubmitting(false);
    }
  };

  const handleWithdraw = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = Math.round(Number(withdrawAmt) || 0);
    const cleanAcc = withdrawAccNum.trim();
    const cleanHolder = withdrawHolder.trim() || user.name;
    if (amt < 10000 || amt > balance) {
      notify("Nominal tarik minimal Rp 10.000 dan tidak melebihi saldo tersedia");
      return;
    }
    if (cleanAcc.length < 5) {
      notify("Isi nomor rekening / nomor e-wallet tujuan minimal 5 digit");
      return;
    }
    setWithdrawSubmitting(true);
    try {
      const res = await syncPayoutToBackend({
        amount: amt,
        bankName: withdrawBank,
        accountNumber: cleanAcc,
        accountHolderName: cleanHolder,
      });
      if (res.ok) {
        if (typeof res.balance === "number") setBalance(res.balance);
        else if (res.requiresAdminApproval) {
          setBalance((prev) => Math.max(0, prev - amt));
        }
        setBalanceFlashKey((k) => k + 1);
        setWithdrawOpen(false);
        notify(
          res.requiresAdminApproval
            ? `Pengajuan pencairan ${formatRupiah(amt)} menunggu izin Admin SECOND®. Saldo ditahan sementara; dana belum dikirim.`
            : `Pencairan ${formatRupiah(amt)} ke ${withdrawBank} (${cleanAcc.slice(-4)}) berhasil diproses.`
        );
      } else {
        notify(res.error || "Masuk akun & sambungkan ke server SECOND® untuk mengajukan pencairan ke Admin.");
      }
    } finally {
      setWithdrawSubmitting(false);
    }
  };

  // Interactive Area + Line Analytics for Dompet tab
  const sparkline = useMemo(() => {
    const data = CHART_SERIES[chartRange];
    const w = 560;
    const h = 132;
    const padX = 16;
    const padTop = 16;
    const padBottom = 18;
    const plotW = w - padX * 2;
    const plotH = h - padTop - padBottom;
    const maxV = Math.max(...data.map((d) => d.value), 1) * 1.12;
    const step = data.length > 1 ? plotW / (data.length - 1) : 0;
    const pts = data.map((d, i) => ({
      ...d,
      x: padX + i * step,
      y: padTop + (1 - d.value / maxV) * plotH,
    }));
    let line = `M ${pts[0].x} ${pts[0].y}`;
    for (let i = 0; i < pts.length - 1; i++) {
      const cx = (pts[i].x + pts[i + 1].x) * 0.5;
      line += ` C ${cx} ${pts[i].y}, ${cx} ${pts[i + 1].y}, ${pts[i + 1].x} ${pts[i + 1].y}`;
    }
    const baseY = padTop + plotH;
    const area = `${line} L ${pts[pts.length - 1].x} ${baseY} L ${pts[0].x} ${baseY} Z`;
    const total = data.reduce((s, d) => s + d.value, 0);
    const totalOrders = data.reduce((s, d) => s + d.orders, 0);
    const avg = Math.round(total / data.length);
    return { line, area, pts, baseY, w, h, total, totalOrders, avg };
  }, [chartRange]);

  const safeChartIdx = Math.min(chartIdx, sparkline.pts.length - 1);
  const activePoint = sparkline.pts[safeChartIdx];

  // Live order journey derived from real transactions
  const fundProcess = useMemo(() => {
    const sumBy = (stage: DashboardOrder["stage"]) => {
      const list = orders.filter((o) => o.stage === stage);
      return {
        count: list.length,
        amount: list.reduce((s, o) => s + o.amount, 0),
      };
    };
    const paid = {
      count: orders.filter((o) => o.stage === "PAID" || o.stage === "PAID_IN_ESCROW").length,
      amount: orders
        .filter((o) => o.stage === "PAID" || o.stage === "PAID_IN_ESCROW")
        .reduce((s, o) => s + o.amount, 0),
    };
    const shipped = sumBy("SHIPPED");
    const delivered = sumBy("DELIVERED");
    const completed = sumBy("COMPLETED");
    const totalAll = Math.max(
      1,
      paid.amount + shipped.amount + delivered.amount + completed.amount
    );
    const completedPct = Math.round((completed.amount / totalAll) * 100);
    const activeOrdersCount = paid.count + shipped.count + delivered.count;
    return {
      steps: [
        {
          step: "01",
          label: "Dibayar",
          hint: "Saldo penjual bertambah",
          ...paid,
          tone: "neutral" as const,
        },
        {
          step: "02",
          label: "Dikirim Kurir",
          hint: "Menuju pembeli",
          ...shipped,
          tone: "neutral" as const,
        },
        {
          step: "03",
          label: "Tiba di Pembeli",
          hint: "Konfirmasi terima",
          ...delivered,
          tone: "ember" as const,
        },
        {
          step: "04",
          label: "Pesanan Selesai",
          hint: "Pembeli mengonfirmasi penerimaan",
          ...completed,
          tone: "emerald" as const,
        },
      ],
      completedPct,
      activeOrdersCount,
    };
  }, [orders]);

  const orderProgressPercent = (stage: DashboardOrder["stage"]) => {
    if (stage === "WAITING_PAYMENT") return 8;
    if (stage === "PAID" || stage === "PAID_IN_ESCROW") return 25;
    if (stage === "SHIPPED") return 55;
    if (stage === "DELIVERED") return 82;
    return 100;
  };

  const stageLabel = (stage: DashboardOrder["stage"]) => {
    if (stage === "WAITING_PAYMENT") return "Menunggu pembayaran";
    if (stage === "PAID" || stage === "PAID_IN_ESCROW") return "Dibayar";
    if (stage === "SHIPPED") return "Dikirim";
    if (stage === "DELIVERED") return "Tiba";
    if (stage === "DISPUTED") return "Komplain";
    return "Selesai";
  };

  // Editorial Surface Tokens — velvety matte charcoal-obsidian (dark, not harsh jet-black)
  const pageBg = isDark
    ? "bg-[#111317] text-[#f3f4f6]"
    : "bg-[#eae8e4] text-[#111214]";
  const hairline = isDark ? "border-white/[0.1]" : "border-black/[0.1]";
  const subtleBg = isDark ? "bg-white/[0.04]" : "bg-black/[0.035]";
  const muted = isDark ? "text-white/50" : "text-[#111214]/50";
  const sheetBg = isDark
    ? "bg-[#171a20] text-white border-white/12"
    : "bg-[#f3f1ed] text-[#111214] border-black/10";

  if (!authChecked) {
    return (
      <div
        aria-busy="true"
        className="min-h-screen w-full bg-[#111317]"
      />
    );
  }

  return (
    <div
      ref={rootRef}
      className={`relative min-h-screen w-full transition-colors duration-300 ${pageBg}`}
    >
      {/* Micro-Celebration + Parabolic Fly-to-Navbar FX Canvas */}
      <BurstCanvas ref={burstRef} />

      {/* 5-Column Architectural Shutter Transition */}
      <PageTransitionOverlay
        phase={shutterPhase}
        wordmark="SECOND®"
        onRevealDone={() => setShutterPhase("idle")}
      />

      {/* ======================== DEAD-CENTERED 5-TAB FLOATING TOPBAR ======================== */}
      <header
        className={`sticky top-0 z-40 border-b backdrop-blur-xl transition-colors duration-300 ${hairline} ${
          isDark ? "bg-[#111317]/84" : "bg-[#eae8e4]/88"
        }`}
      >
        <div className="max-w-[1280px] mx-auto px-5 sm:px-8 h-[72px] flex items-center justify-between lg:grid lg:grid-cols-[1fr_auto_1fr] gap-4">
          {/* Left: Brand Monogram */}
          <div className="flex items-center justify-start">
            <button
              type="button"
              onClick={() => navigateWithShutter("/", "home")}
              className="inline-flex items-center gap-2.5 group cursor-pointer shrink-0"
            >
              <BrandLogo size={20} />
              <span className="font-display font-bold tracking-[-0.02em] text-[15px]">
                SECOND<sup className="text-[9px] ml-0.5 font-normal">®</sup>
              </span>
            </button>
          </div>

          {/* Center: Mathematically Centered 5-Tab Floating Pill Dock with Elastic Spring + Glint */}
          <nav
            ref={navRef}
            aria-label="Navigasi utama"
            onPointerMove={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setNavGlintX(Math.round(e.clientX - r.left));
            }}
            onPointerLeave={() => setNavGlintX(null)}
            className={`hidden md:flex justify-self-center relative items-center p-1 rounded-full border overflow-hidden ${hairline} ${subtleBg}`}
          >
            {/* Subtle cursor-tracking specular top rim */}
            <span
              aria-hidden
              className="pointer-events-none absolute top-0 h-[1px] w-24 -translate-x-1/2 bg-gradient-to-r from-transparent via-current to-transparent transition-opacity duration-300"
              style={{
                left: navGlintX ?? 0,
                opacity: navGlintX !== null ? 0.45 : 0,
              }}
            />
            <span
              aria-hidden
              className={`absolute top-1 bottom-1 rounded-full transition-all duration-400 ease-[cubic-bezier(0.34,1.35,0.64,1)] ${
                isDark ? "bg-white shadow-[0_4px_16px_rgba(255,255,255,0.18)]" : "bg-[#111214] shadow-[0_4px_14px_rgba(17,18,20,0.22)]"
              }`}
              style={{
                left: pillStyle.left,
                width: pillStyle.width,
                opacity: pillStyle.ready ? 1 : 0,
              }}
            />
            {TABS.map((t) => {
              const active = activeTab === t.id;
              const hasTxDot =
                t.id === "transaksi" && Boolean(actionableOrder);
              const favCount = t.id === "favorit" ? savedItems.length : 0;
              return (
                <button
                  key={t.id}
                  ref={(el) => {
                    tabRefs.current[t.id] = el;
                  }}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    window.scrollTo({ top: 0 });
                  }}
                  className={`relative z-10 px-3.5 lg:px-4 h-8 rounded-full text-[12.5px] font-medium inline-flex items-center gap-1.5 transition-colors duration-200 cursor-pointer whitespace-nowrap ${
                    active
                      ? isDark
                        ? "text-[#111214]"
                        : "text-white"
                      : `${muted} hover:text-current`
                  }`}
                >
                  <span>{t.label}</span>
                  {favCount > 0 && (
                    <span
                      key={`fav-${favPulseKey}`}
                      className={`font-mono text-[9.5px] leading-none px-1.5 py-0.5 rounded-full ${
                        favPulseKey > 0 ? "animate-[badgeBounce_0.42s_ease-out]" : ""
                      } ${
                        active
                          ? isDark
                            ? "bg-[#111214]/12 text-[#111214]"
                            : "bg-white/20 text-white"
                          : "bg-current/10"
                      }`}
                    >
                      {favCount}
                    </span>
                  )}
                  {hasTxDot && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[#d9432b] animate-pulse" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Right: Minimal Utility Actions */}
          <div className="flex items-center justify-end gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                setProfileMenuOpen(false);
                setSearchOpen(true);
              }}
              aria-label="Cari di seluruh dashboard (Ctrl+K)"
              className={`h-9 w-9 xl:w-auto xl:px-3.5 rounded-full border flex items-center justify-center xl:gap-2 transition-colors cursor-pointer ${hairline} ${subtleBg} hover:border-current/40`}
            >
              <Search className="w-3.5 h-3.5 shrink-0" />
              <span className={`hidden xl:inline text-[12px] ${muted}`}>Cari</span>
              <kbd className={`hidden xl:inline-flex items-center px-1.5 py-0.5 rounded-md border text-[9.5px] font-medium leading-none ${hairline} ${muted}`}>
                ⌘K
              </kbd>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveTab("chat");
                window.scrollTo({ top: 0 });
              }}
              title="Riwayat Chat"
              aria-label="Riwayat Chat"
              className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${
                activeTab === "chat"
                  ? "border-[#00a884] bg-[#00a884]/15 text-[#00a884]"
                  : `${hairline} hover:border-[#00a884] hover:text-[#00a884]`
              }`}
            >
              <MessageCircle className="w-3.5 h-3.5" />
              {threads.filter((t) => t.unread).length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-[#00a884] text-white font-mono text-[9px] font-semibold flex items-center justify-center">
                  {threads.filter((t) => t.unread).length}
                </span>
              )}
            </button>

            <button
              ref={cartBtnRef}
              key={`cartbtn-${cartPulseKey}`}
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label="Keranjang"
              className={`relative w-9 h-9 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${hairline} hover:border-current/40 ${
                cartPulseKey > 0 ? "animate-[badgeBounce_0.45s_ease-out]" : ""
              }`}
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              {cart.length > 0 && (
                <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#d9432b] text-white font-mono text-[9px] flex items-center justify-center">
                  {cart.length}
                </span>
              )}
            </button>

            <MagneticButton
              type="button"
              onClick={openSellForm}
              className={`px-4 h-9 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 active:scale-95 cursor-pointer ${
                isDark
                  ? "bg-white text-[#111214] hover:bg-[#e6e4e2]"
                  : "bg-[#111214] text-white hover:bg-[#272727]"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Jual</span>
            </MagneticButton>

            {/* Avatar Popover */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileMenuOpen((v) => !v)}
                aria-label="Menu profil"
                className={`relative w-9 h-9 rounded-full font-display font-semibold text-[13px] flex items-center justify-center border overflow-hidden transition-colors cursor-pointer ${hairline} ${subtleBg}`}
              >
                {user.avatarUrl ? (
                  <Image
                    src={resolveAvatarUrl(user.avatarUrl)}
                    alt=""
                    fill
                    sizes="36px"
                    unoptimized
                    className="object-cover"
                  />
                ) : (
                  user.name.slice(0, 1).toUpperCase()
                )}
              </button>
              {profileMenuOpen && (
                <div
                  className={`absolute right-0 mt-2 w-48 rounded-2xl border p-2 shadow-2xl animate-[viewEnter_0.2s_ease-out] ${sheetBg}`}
                >
                  <div className="px-3 py-2 border-b border-current/10">
                    <div className="text-[13px] font-medium truncate">{user.name}</div>
                    <div className={`font-mono text-[10px] truncate ${muted}`}>
                      @{user.username}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setProfileMenuOpen(false);
                      setProfileModalOpen(true);
                    }}
                    className="w-full px-3 py-2 rounded-xl text-[12.5px] flex items-center gap-2 hover:bg-current/5 transition-colors cursor-pointer mt-1"
                  >
                    {user.avatarUrl ? (
                      <span className="relative h-4 w-4 overflow-hidden rounded-full">
                        <Image
                          src={resolveAvatarUrl(user.avatarUrl)}
                          alt=""
                          fill
                          sizes="16px"
                          unoptimized
                          className="object-cover"
                        />
                      </span>
                    ) : (
                      <UserRound className="w-3.5 h-3.5 opacity-60" />
                    )}
                    <span>Atur Profil</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => navigateWithShutter("/", "home")}
                    className="w-full px-3 py-2 rounded-xl text-[12.5px] flex items-center gap-2 hover:bg-current/5 transition-colors cursor-pointer mt-1"
                  >
                    <ArrowLeft className="w-3.5 h-3.5 opacity-60" />
                    <span>Ke Landing Page</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      resetDemoStore();
                      syncAllFromStore();
                      setProfileMenuOpen(false);
                      notify("Data demo dikembalikan seperti semula");
                    }}
                    className="w-full px-3 py-2 rounded-xl text-[12.5px] flex items-center gap-2 hover:bg-current/5 transition-colors cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5 opacity-60" />
                    <span>Reset Data Demo</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="w-full px-3 py-2 rounded-xl text-[12.5px] text-[#d9432b] flex items-center gap-2 hover:bg-[#d9432b]/10 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Keluar</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Fixed Floating Bottom Pill Dock (5 Tabs) */}
      <nav
        aria-label="Navigasi mobile"
        className={`md:hidden fixed bottom-4 left-1/2 -translate-x-1/2 z-40 flex items-center gap-0.5 p-1 rounded-full border shadow-2xl backdrop-blur-xl max-w-[calc(100vw-24px)] ${hairline} ${
          isDark ? "bg-[#181b21]/94" : "bg-[#f3f1ed]/95"
        }`}
      >
        {TABS.map((t) => {
          const active = activeTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setActiveTab(t.id);
                window.scrollTo({ top: 0 });
              }}
              className={`px-3 h-8 rounded-full text-[11.5px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? isDark
                    ? "bg-white text-[#111214]"
                    : "bg-[#111214] text-white"
                  : muted
              }`}
            >
              {t.label}
            </button>
          );
        })}
      </nav>

      {/* ======================== MAIN EDITORIAL CONTAINER ======================== */}
      <main
        className={`relative z-10 max-w-[1280px] mx-auto px-5 sm:px-8 pt-10 pb-28 ${
          shutterPhase === "closing"
            ? "transition-all duration-500 scale-[0.98] opacity-50"
            : ""
        }`}
      >
        {/* ==================== VIEW 1: BERANDA (PHOTO-FIRST) ==================== */}
        {activeTab === "beranda" && (
          <div key="beranda" className="space-y-12">
            {/* Soulful Editorial Summary Strip with Masked Typography Reveal */}
            <section
              className={`ed-reveal pb-9 border-b ${hairline} flex flex-col lg:flex-row lg:items-end justify-between gap-8`}
            >
              <div>
                <p className={`font-mono text-[10px] tracking-[0.14em] uppercase ${muted}`}>
                  {user.city}
                  <span
                    className="ml-2 text-[#d9432b]"
                    title="Mode demo lokal; aksi di dashboard ini tidak menjalankan transaksi sungguhan."
                  >
                    • DEMO LOKAL
                  </span>
                </p>
                <div className="overflow-hidden mt-2">
                  <h1 className="font-display text-[36px] sm:text-[50px] font-medium tracking-[-0.045em] leading-[1.02] animate-[maskLineUp_0.75s_cubic-bezier(0.22,1,0.36,1)_both]">
                    {greeting}, {user.name.split(" ")[0]}.
                  </h1>
                </div>
                <p className={`mt-2 text-[13px] tracking-[-0.01em] ${muted}`}>
                  Barang lama menemukan cerita baru.
                </p>
              </div>

              {/* 3 Hairline Architectural Counters */}
              <div className={`grid grid-cols-3 gap-6 sm:gap-10 pt-2 lg:pt-0`}>
                <button
                  type="button"
                  onClick={() => setActiveTab("dompet")}
                  className="text-left group cursor-pointer"
                >
                  <span className={`font-mono text-[9.5px] tracking-[0.12em] uppercase block ${muted}`}>
                    Saldo
                  </span>
                  <span
                    key={`bal-${balanceFlashKey}`}
                    className={`block mt-1 ${
                      balanceFlashKey > 0 ? "animate-[balanceGlow_1.3s_ease-out]" : ""
                    }`}
                  >
                    <RollingNumber
                      value={balance}
                      format="currency"
                      className="font-display text-[20px] sm:text-[26px] font-medium tracking-[-0.03em] group-hover:text-[#d9432b] transition-colors"
                    />
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("transaksi");
                    setTransaksiSub("pesanan");
                  }}
                  className={`text-left group pl-6 sm:pl-10 border-l ${hairline} cursor-pointer`}
                >
                  <span className={`font-mono text-[9.5px] tracking-[0.12em] uppercase block ${muted}`}>
                    Order lama
                  </span>
                  <RollingNumber
                    value={legacyHeld}
                    format="currency"
                    className="font-display text-[20px] sm:text-[26px] font-medium tracking-[-0.03em] mt-1 block group-hover:text-[#d9432b] transition-colors"
                  />
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("chat");
                  }}
                  className={`text-left group pl-6 sm:pl-10 border-l ${hairline} cursor-pointer`}
                >
                  <span className={`font-mono text-[9.5px] tracking-[0.12em] uppercase block ${muted}`}>
                    Riwayat Chat
                  </span>
                  <div className="font-display text-[20px] sm:text-[26px] font-medium tracking-[-0.03em] mt-1 flex items-center gap-2 group-hover:text-[#00a884] transition-colors">
                    <RollingNumber value={threads.length} />
                    {threads.some((t) => t.unread) && (
                      <span className="w-2 h-2 rounded-full bg-[#00a884]" />
                    )}
                  </div>
                </button>
              </div>
            </section>

            {/* Concise Action Strip — Only surfaces what actually needs your tap */}
            {(actionableOrder || pendingOffers[0]) && (
              <section className="ed-reveal grid grid-cols-1 md:grid-cols-2 gap-4">
                {actionableOrder && (
                  <div
                    onClick={() => {
                      setActiveTab("transaksi");
                      setTransaksiSub("pesanan");
                      focusTarget(`order-${actionableOrder.id}`);
                    }}
                    className={`rounded-2xl border p-4 flex items-center gap-4 transition-colors cursor-pointer hover:border-current/25 ${hairline} ${subtleBg}`}
                  >
                    <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0">
                      <Image
                        src={actionableOrder.itemImage}
                        alt={actionableOrder.itemTitle}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span className={`font-mono text-[9.5px] uppercase tracking-[0.1em] ${muted}`}>
                          {stageLabel(actionableOrder.stage)} · {actionableOrder.code}
                        </span>
                      </div>
                      <div className="text-[14px] font-medium truncate mt-0.5">
                        {actionableOrder.itemTitle}
                      </div>
                      <div className="mt-2 h-[2px] w-full rounded-full bg-current/10 overflow-hidden">
                        <div
                          className="relative h-full bg-current transition-all duration-700 overflow-hidden"
                          style={{
                            width: `${orderProgressPercent(actionableOrder.stage)}%`,
                          }}
                        >
                          <span
                            aria-hidden
                            className="absolute inset-0 w-1/2 bg-gradient-to-r from-transparent via-[#ff4b2f] to-transparent animate-[shimmerSweep_2.2s_infinite]"
                          />
                        </div>
                      </div>
                    </div>
                    {(() => {
                      const actPerspective = resolveOrderPerspective(actionableOrder, user.username);
                      if (actPerspective === "buyer" && actionableOrder.stage === "DELIVERED") {
                        return (
                          <MagneticButton
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleConfirmOrder(actionableOrder.id, e);
                            }}
                            className={`px-4 h-9 rounded-full text-[11.5px] font-medium shrink-0 active:scale-95 cursor-pointer ${
                              isDark
                                ? "bg-white text-[#111214] hover:bg-[#e6e4e2]"
                                : "bg-[#111214] text-white"
                            }`}
                          >
                            Terima
                          </MagneticButton>
                        );
                      }
                      if (actPerspective === "buyer") {
                        return (
                          <span className={`max-w-[145px] text-right text-[10.5px] leading-snug ${muted}`}>
                            Pembeli melihat progres
                          </span>
                        );
                      }
                      if (actionableOrder.stage === "SHIPPED") {
                        return (
                          <MagneticButton
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleDeliverOrder(actionableOrder.id);
                            }}
                            className={`px-4 h-9 rounded-full text-[11.5px] font-medium shrink-0 active:scale-95 cursor-pointer ${
                              isDark
                                ? "bg-white text-[#111214] hover:bg-[#e6e4e2]"
                                : "bg-[#111214] text-white"
                            }`}
                          >
                            Sampai Pembeli
                          </MagneticButton>
                        );
                      }
                      if (actionableOrder.stage === "PAID" || actionableOrder.stage === "PAID_IN_ESCROW") {
                        return (
                          <MagneticButton
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleShipOrder(actionableOrder.id);
                            }}
                            className={`px-4 h-9 rounded-full text-[11.5px] font-medium shrink-0 active:scale-95 cursor-pointer ${
                              isDark
                                ? "bg-white text-[#111214]"
                                : "bg-[#111214] text-white"
                            }`}
                          >
                            Penjual Kirim
                          </MagneticButton>
                        );
                      }
                      return (
                        <span className={`max-w-[145px] text-right text-[10.5px] leading-snug ${muted}`}>
                          Menunggu konfirmasi pembeli
                        </span>
                      );
                    })()}
                  </div>
                )}

                {pendingOffers[0] && (
                  <div
                    className={`rounded-2xl border p-4 flex items-center gap-4 transition-colors ${hairline} ${subtleBg}`}
                  >
                    <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0">
                      <Image
                        src={pendingOffers[0].listingImage}
                        alt={pendingOffers[0].listingTitle}
                        fill
                        sizes="56px"
                        className="object-cover"
                      />
                    </div>
                    <div className="min-w-0 flex-1">
                      <span className={`font-mono text-[9.5px] uppercase tracking-[0.1em] text-[#d9432b]`}>
                        Tawaran • {pendingOffers[0].buyerName}
                      </span>
                      <div className="text-[14px] font-medium truncate mt-0.5">
                        {formatRupiah(pendingOffers[0].offerAmount)}
                      </div>
                      <div className={`text-[12px] truncate ${muted}`}>
                        {pendingOffers[0].listingTitle}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => openThreadInWhatsApp(pendingOffers[0].id)}
                        className="px-4 h-9 rounded-full bg-[#00a884] hover:bg-[#029676] text-white text-[11.5px] font-medium transition-colors cursor-pointer"
                      >
                        Buka Chat
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}

            {/* Editorial Discovery Gallery — THE HERO */}
            <section className="space-y-6">
              {/* Sliding Category Pill Bar + Inline Search */}
              <div className="ed-reveal flex flex-wrap items-center justify-between gap-4">
                <div
                  ref={catNavRef}
                  className={`relative inline-flex flex-nowrap overflow-x-auto max-w-full items-center p-1 rounded-full border ${hairline} ${subtleBg}`}
                >
                  <span
                    aria-hidden
                    className={`hidden sm:block absolute top-1 bottom-1 rounded-full transition-all duration-350 ease-[cubic-bezier(0.34,1.35,0.64,1)] ${
                      isDark ? "bg-white" : "bg-[#111214]"
                    }`}
                    style={{
                      left: catPillStyle.left,
                      width: catPillStyle.width,
                      opacity: catPillStyle.ready ? 1 : 0,
                    }}
                  />
                  {liveCategories.map((cat) => {
                    const active = category === cat;
                    return (
                      <button
                        key={cat}
                        ref={(el) => {
                          catRefs.current[cat] = el;
                        }}
                        type="button"
                        onClick={() => setCategory(cat)}
                        className={`relative z-10 px-3.5 sm:px-4 h-8 rounded-full text-[12.5px] whitespace-nowrap shrink-0 transition-colors duration-200 cursor-pointer ${
                          active
                            ? isDark
                              ? "text-[#111214] font-medium bg-white sm:bg-transparent"
                              : "text-white font-medium bg-[#111214] sm:bg-transparent"
                            : `${muted} hover:text-current`
                        }`}
                      >
                        {cat}
                      </button>
                    );
                  })}
                </div>

                {searchQuery.trim() ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSearchOpen(true)}
                      className={`inline-flex items-center gap-2 px-3.5 h-8 rounded-full border text-[12px] transition-colors cursor-pointer ${hairline} ${subtleBg} hover:border-current/35`}
                    >
                      <Search className="w-3 h-3 text-[#d9432b]" />
                      <span>
                        &ldquo;{searchQuery.trim()}&rdquo; · {catalog.length} hasil
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setSearchQuery("")}
                      aria-label="Hapus filter pencarian"
                      className={`w-8 h-8 rounded-full border flex items-center justify-center transition-colors cursor-pointer ${hairline} hover:border-[#d9432b] hover:text-[#d9432b]`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <span className={`font-mono text-[10px] tracking-[0.12em] uppercase ${muted}`}>
                    {catalog.length} KURASI
                  </span>
                )}
              </div>

              {/* Clean Full-Bleed Photo Gallery Grid with 3D Art-Print Tilt */}
              {catalog.length === 0 ? (
                <div className={`ed-reveal py-16 px-6 rounded-3xl border text-center space-y-3 ${hairline} ${subtleBg}`}>
                  <p className="text-[15px] font-medium">
                    Tidak ada barang yang cocok dengan filter ini.
                  </p>
                  <p className={`text-[12.5px] ${muted}`}>
                    Coba hapus filter atau cari di seluruh tab lewat Pencarian Cepat.
                  </p>
                  <div className="flex items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCategory("Semua");
                        setSearchQuery("");
                      }}
                      className={`px-4 h-9 rounded-full border text-[12px] font-medium cursor-pointer ${hairline}`}
                    >
                      Reset Filter
                    </button>
                    <button
                      type="button"
                      onClick={() => setSearchOpen(true)}
                      className="px-4 h-9 rounded-full bg-[#d9432b] text-white text-[12px] font-medium cursor-pointer"
                    >
                      Buka Pencarian
                    </button>
                  </div>
                </div>
              ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
                {catalog.map((item) => {
                  const saved = savedIds.includes(item.id);
                  const inCart = cart.some((x) => x.id === item.id);
                  return (
                    <article
                      key={item.id}
                      className="ed-reveal group cursor-pointer"
                      onClick={() => openProductSheet(item)}
                    >
                      <EditorialPhotoFrame className="aspect-[4/3] w-full rounded-2xl bg-black/20">
                        <Image
                          src={item.image}
                          alt={item.title}
                          fill
                          sizes="(max-width: 640px) 100vw, (max-width: 1024px) 50vw, 33vw"
                          className="object-cover transition-transform duration-700 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.055]"
                        />
                        {/* Minimal floating heart with burst + elastic pop */}
                        <button
                          type="button"
                          aria-label="Simpan"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSave(item.id, e);
                          }}
                          className={`absolute z-10 top-3.5 right-3.5 w-9 h-9 rounded-full backdrop-blur-md flex items-center justify-center transition-all duration-300 cursor-pointer ${
                            popHeartId === item.id ? "animate-[heartPop_0.44s_ease-out]" : ""
                          } ${
                            saved
                              ? "bg-[#d9432b] text-white shadow-[0_8px_20px_rgba(217,67,43,0.45)]"
                              : "bg-black/35 text-white/85 opacity-0 group-hover:opacity-100 hover:bg-black/60 hover:scale-105"
                          }`}
                        >
                          <Heart
                            className="w-4 h-4"
                            fill={saved ? "currentColor" : "none"}
                          />
                        </button>

                        {/* Quick Add to Cart pill — always legible */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleAddToCart(item, e, { closeDetail: false });
                          }}
                          className={`absolute z-10 bottom-3 right-3 h-8 px-3 rounded-full backdrop-blur-md text-[11px] font-medium inline-flex items-center gap-1.5 transition-all duration-300 cursor-pointer active:scale-95 ${
                            inCart
                              ? "bg-emerald-500 text-white shadow-[0_8px_20px_rgba(16,185,129,0.4)]"
                              : "bg-black/72 text-white border border-white/15 hover:bg-[#d9432b] hover:border-[#d9432b]"
                          }`}
                        >
                          {inCart ? (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>Di Keranjang</span>
                            </>
                          ) : (
                            <>
                              <ShoppingBag className="w-3.5 h-3.5" />
                              <span>+ Keranjang</span>
                            </>
                          )}
                        </button>
                      </EditorialPhotoFrame>

                      {/* Pure 2-line Editorial Caption underneath */}
                      <div className="mt-3.5 flex items-baseline justify-between gap-4">
                        <h3 className="text-[15px] font-medium tracking-[-0.015em] truncate group-hover:text-[#d9432b] transition-colors">
                          {item.title}
                        </h3>
                        <span className="font-display text-[15px] font-medium shrink-0 tabular-nums">
                          {formatRupiah(item.price)}
                        </span>
                      </div>
                      <div className={`mt-1 flex items-center gap-2 text-[12px] ${muted}`}>
                        <span>{item.condition}</span>
                        <span>·</span>
                        <span>{item.city}</span>
                      </div>
                    </article>
                  );
                })}
              </div>
              )}
            </section>
          </div>
        )}

        {/* ==================== VIEW 2: FAVORIT (INCARAN & BANDING HARGA) ==================== */}
        {activeTab === "favorit" && (
          <div key="favorit" className="space-y-10">
            <section
              className={`ed-reveal pb-8 border-b ${hairline} flex flex-col sm:flex-row sm:items-end justify-between gap-6`}
            >
              <div>
                <p className={`font-mono text-[10px] tracking-[0.14em] uppercase ${muted}`}>
                  {savedItems.length} BARANG INCARAN
                </p>
                <h1 className="font-display text-[36px] sm:text-[46px] font-medium tracking-[-0.04em] leading-none mt-2">
                  Favorit
                </h1>
              </div>

              {savedItems.length > 0 && (
                <div className="flex flex-wrap items-end gap-8">
                  <div>
                    <span className={`font-mono text-[9.5px] uppercase tracking-[0.12em] block ${muted}`}>
                      Total Incaran
                    </span>
                    <span className="font-display text-[22px] font-medium tabular-nums">
                      {formatRupiah(savedSummary.totalPrice)}
                    </span>
                  </div>
                  <div className={`pl-8 border-l ${hairline}`}>
                    <span className={`font-mono text-[9.5px] uppercase tracking-[0.12em] block text-[#d9432b]`}>
                      Potensi Hemat Nego
                    </span>
                    <span className="font-display text-[22px] font-medium tabular-nums">
                      Hingga {formatRupiah(savedSummary.potentialSave)}
                    </span>
                  </div>
                  <MagneticButton
                    type="button"
                    onClick={handleAddAllSavedToCart}
                    className={`px-5 h-10 rounded-full text-[12px] font-medium active:scale-95 cursor-pointer ${
                      isDark ? "bg-white text-[#111214]" : "bg-[#111214] text-white"
                    }`}
                  >
                    Checkout Semua
                  </MagneticButton>
                </div>
              )}
            </section>

            {savedItems.length === 0 ? (
              <div className="ed-reveal py-20 text-center space-y-4">
                <Heart className="w-8 h-8 mx-auto opacity-30" />
                <p className={`text-[14.5px] ${muted}`}>
                  Belum ada barang incaran. Ketuk ikon hati pada foto untuk menyimpannya di sini.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab("beranda")}
                  className={`px-5 h-10 rounded-full text-[12.5px] font-medium cursor-pointer ${
                    isDark ? "bg-white text-[#111214]" : "bg-[#111214] text-white"
                  }`}
                >
                  Jelajahi Beranda
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
                {savedItems.map((item) => (
                  <article key={item.id} className="ed-reveal group">
                    <EditorialPhotoFrame
                      onClick={() => openProductSheet(item)}
                      className="aspect-[4/3] w-full rounded-2xl bg-black/20 cursor-pointer"
                    >
                      <Image
                        src={item.image}
                        alt={item.title}
                        fill
                        sizes="(max-width: 640px) 100vw, 33vw"
                        className="object-cover transition-transform duration-700 group-hover:scale-[1.055]"
                      />
                      <button
                        type="button"
                        aria-label="Hapus dari favorit"
                        onClick={(e) => {
                          e.stopPropagation();
                          toggleSave(item.id, e);
                        }}
                        className="absolute z-10 top-3.5 right-3.5 w-9 h-9 rounded-full bg-[#d9432b] text-white flex items-center justify-center transition-transform hover:scale-105 cursor-pointer"
                      >
                        <Heart className="w-4 h-4" fill="currentColor" />
                      </button>
                    </EditorialPhotoFrame>

                    <div className="mt-3.5 flex items-baseline justify-between gap-4">
                      <h3
                        onClick={() => openProductSheet(item)}
                        className="text-[15px] font-medium truncate cursor-pointer hover:text-[#d9432b] transition-colors"
                      >
                        {item.title}
                      </h3>
                      <span className="font-display text-[15px] font-medium shrink-0 tabular-nums">
                        {formatRupiah(item.price)}
                      </span>
                    </div>

                    <div className={`mt-1 flex items-center justify-between text-[12px] ${muted}`}>
                      <span>
                        {item.condition} · {item.city}
                      </span>
                      <span className="font-mono text-[10px]">
                        Nego ~{formatRupiah(item.minOffer)}
                      </span>
                    </div>

                    <div className="mt-3.5 grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => openProductSheet(item)}
                        className={`h-9 rounded-full border text-[12px] font-medium cursor-pointer transition-colors ${hairline} hover:border-current`}
                      >
                        Tawar
                      </button>
                      <MagneticButton
                        type="button"
                        onClick={(e) => handleAddToCart(item, e)}
                        className={`h-9 rounded-full text-white text-[12px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          cart.some((x) => x.id === item.id)
                            ? "bg-emerald-600 hover:bg-emerald-500"
                            : "bg-[#d9432b] hover:bg-[#ff4b2f]"
                        }`}
                      >
                        {cart.some((x) => x.id === item.id) ? (
                          <>
                            <Check className="w-3.5 h-3.5" />
                            <span>Di Keranjang</span>
                          </>
                        ) : (
                          <>
                            <ShoppingBag className="w-3.5 h-3.5" />
                            <span>+ Keranjang</span>
                          </>
                        )}
                      </MagneticButton>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}

        {/* ==================== VIEW 2.5: RIWAYAT CHAT ALA WHATSAPP ==================== */}
        {activeTab === "chat" && (
          <div key="chat" className="space-y-5">
            <div className={`ed-reveal pb-4 border-b ${hairline} flex flex-wrap items-end justify-between gap-4`}>
              <div>
                <p className={`font-mono text-[10px] tracking-[0.14em] uppercase ${muted}`}>
                  RIWAYAT OBROLAN &amp; KONTAK
                </p>
                <h1 className="font-display text-[32px] sm:text-[42px] font-medium tracking-[-0.04em] leading-none mt-1.5 flex items-center gap-3">
                  <span className="w-9 h-9 rounded-full bg-[#00a884]/15 text-[#00a884] inline-flex items-center justify-center">
                    <MessageCircle className="w-5 h-5" />
                  </span>
                  <span>Chat &amp; Riwayat Kontak</span>
                </h1>
              </div>
              <p className={`text-[12.5px] max-w-md ${muted}`}>
                Lihat semua orang yang pernah kamu ajak mengobrol, cari isi chat
                lama, atau lanjutkan tawar-menawar langsung seperti di WhatsApp.
              </p>
            </div>

            <WhatsAppChatHub
              threads={threads}
              orders={orders}
              catalogItems={allCatalog.filter(
                (it) =>
                  !it.sellerUsername ||
                  it.sellerUsername.toLowerCase() !== user.username.toLowerCase()
              )}
              currentUserName={user.name}
              currentUserCity={user.city}
              balance={balance}
              isDark={isDark}
              selectedThreadId={waThreadId}
              onSelectThread={(id) => setWaThreadId(id)}
              onMarkThreadRead={handleMarkThreadRead}
              onSendMessage={handleSendWhatsAppMessage}
              onProposePrice={handleProposeChatPrice}
              onSendNetPrice={handleSendNetPrice}
              onAcceptOffer={handleAcceptOffer}
              onRejectOffer={handleRejectOffer}
              onCheckoutDeal={(thread, method, courier, meetupPlace, paymentMethod, e) =>
                handleCheckoutDeal(thread, e, { method, courier, meetupPlace, paymentMethod })
              }
              onStartNewChat={handleStartNewWhatsAppChat}
              onOpenOrder={(orderId) => {
                setActiveTab("transaksi");
                setTransaksiSub("pesanan");
                focusTarget(`order-${orderId}`);
              }}
              onOpenTopup={() => setTopupOpen(true)}
            />
          </div>
        )}

        {/* ==================== VIEW 3: TRANSAKSI (PESANAN & NEGO) ==================== */}
        {activeTab === "transaksi" && (
          <div key="transaksi" className="space-y-8 max-w-4xl">
            <div className={`ed-reveal pb-6 border-b ${hairline} flex items-end justify-between gap-4`}>
              <h1 className="font-display text-[36px] sm:text-[46px] font-medium tracking-[-0.04em] leading-none">
                Transaksi
              </h1>
              <div className={`inline-flex p-1 rounded-full border ${hairline} ${subtleBg}`}>
                {(
                  [
                    { id: "pesanan", label: "Pesanan" },
                    { id: "nego", label: `Nego (${threads.length})` },
                  ] as const
                ).map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() => setTransaksiSub(sub.id)}
                    className={`px-4 h-8 rounded-full text-[12px] font-medium transition-all cursor-pointer ${
                      transaksiSub === sub.id
                        ? isDark
                          ? "bg-white text-[#111214]"
                          : "bg-[#111214] text-white"
                        : muted
                    }`}
                  >
                    {sub.label}
                  </button>
                ))}
              </div>
            </div>

            {transaksiSub === "pesanan" ? (
              <div className="space-y-4">
                <div className={`ed-reveal rounded-2xl border p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-[12px] ${hairline} ${subtleBg}`}>
                  {[
                    { step: "01", label: "Penjual Siapkan & Kirim", count: orders.filter((o) => o.stage === "PAID" || o.stage === "PAID_IN_ESCROW").length },
                    { step: "02", label: "Kurir Menuju Pembeli", count: orders.filter((o) => o.stage === "SHIPPED").length },
                    { step: "03", label: "Tiba di Pembeli", count: orders.filter((o) => o.stage === "DELIVERED").length },
                    { step: "04", label: "Diterima · Dana Cair", count: orders.filter((o) => o.stage === "COMPLETED").length },
                  ].map((s) => (
                    <div key={s.step} className="space-y-0.5">
                      <span className={`font-mono text-[9.5px] uppercase tracking-[0.1em] ${muted}`}>
                        TAHAP {s.step} · {s.count}
                      </span>
                      <div className="font-medium leading-snug">{s.label}</div>
                    </div>
                  ))}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="inline-flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: "all", label: `Semua (${orders.length})` },
                        {
                          id: "buyer",
                          label: `Sebagai Pembeli (${orders.filter((o) => resolveOrderPerspective(o, user.username) === "buyer").length})`,
                        },
                        {
                          id: "seller",
                          label: `Sebagai Penjual (${orders.filter((o) => resolveOrderPerspective(o, user.username) === "seller").length})`,
                        },
                      ] as const
                    ).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setOrderRoleFilter(f.id)}
                        className={`px-3.5 h-8 rounded-full text-[11.5px] font-medium border transition-colors cursor-pointer ${
                          orderRoleFilter === f.id
                            ? isDark
                              ? "bg-white text-[#111214] border-white"
                              : "bg-[#111214] text-white border-[#111214]"
                            : `${hairline} ${muted} hover:text-current`
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <span className={`text-[11px] ${muted}`}>
                    Pembeli memantau perjalanan · Penjual memperbarui status kirim
                  </span>
                </div>
                <div className="divide-y divide-current/10">
                  {orders
                    .filter((ord) =>
                      orderRoleFilter === "all"
                        ? true
                        : resolveOrderPerspective(ord, user.username) === orderRoleFilter
                    )
                    .map((ord) => {
                    const perspective = resolveOrderPerspective(ord, user.username);
                    const journeySteps = getOrderJourneySteps({
                      stage: ord.stage,
                      settlementMode: ord.settlementMode || (ord.escrowStatus === "HELD" || ord.escrowStatus === "FROZEN" ? "LEGACY_ESCROW" : "DIRECT"),
                      fulfillmentMethod: ord.fulfillmentMethod,
                      courier: ord.courier,
                      awb: ord.awb,
                      meetupLocation: ord.meetupLocation,
                    });
                    return (
                  <div
                    key={ord.id}
                    data-focus-id={`order-${ord.id}`}
                    className={`ed-reveal py-6 space-y-4 transition-all duration-500 rounded-2xl ${
                      spotlightTargetId === `order-${ord.id}`
                        ? "px-4 -mx-4 ring-1 ring-[#d9432b]/70 bg-[#d9432b]/[0.07]"
                        : ""
                    }`}
                  >
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-5">
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="relative w-16 h-16 rounded-2xl overflow-hidden shrink-0">
                          <Image
                            src={ord.itemImage}
                            alt={ord.itemTitle}
                            fill
                            sizes="64px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono uppercase">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9.5px] border ${
                                perspective === "seller"
                                  ? "border-[#d9432b]/40 bg-[#d9432b]/12 text-[#ff7b66]"
                                  : "border-sky-400/35 bg-sky-400/10 text-sky-300"
                              }`}
                            >
                              {perspective === "seller" ? "PENJUAL" : "PEMBELI"}
                            </span>
                            <span className={ord.stage === "COMPLETED" ? "text-emerald-400" : ord.fulfillmentMethod === "meetup" ? "text-[#2dd4bf]" : "text-[#d9432b]"}>
                              {ord.fulfillmentMethod === "meetup" && ord.stage !== "COMPLETED"
                                ? "Ketemuan"
                                : stageLabel(ord.stage)}
                            </span>
                            <span className={muted}>·</span>
                            <span className={muted}>{ord.code}</span>
                            <span className={muted}>·</span>
                            <span className={muted}>{ord.courier}</span>
                          </div>
                          <h3 className="text-[16px] font-medium truncate mt-0.5">
                            {ord.itemTitle}
                          </h3>
                          <div className={`text-[12.5px] mt-0.5 ${muted}`}>
                            {ord.counterparty} · {formatRupiah(ord.amount)}
                            {ord.fulfillmentMethod === "meetup" && (ord.meetupLocation || ord.awb) ? (
                              <span className="inline-flex items-center gap-1 ml-2 text-[#2dd4bf]">
                                <MapPin className="w-3 h-3" />
                                {ord.meetupLocation || ord.awb} · Pajak Rp 0
                              </span>
                            ) : ord.fulfillmentMethod !== "meetup" ? (
                              <span className="ml-2 text-amber-300/90">
                                · Ongkir {formatRupiah(ord.shippingFee)} · Pajak{" "}
                                {formatRupiah(ord.taxFee ?? liveDeliveryTaxFee)}
                              </span>
                            ) : null}
                          </div>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleOpenOrderChat(ord)}
                          className="px-3.5 h-9 rounded-full border border-[#00a884]/40 bg-[#00a884]/10 hover:bg-[#00a884] text-[#00a884] hover:text-white text-[12px] font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          <span>
                            Chat {perspective === "seller" ? "Pembeli" : "Penjual"}
                          </span>
                        </button>
                        {(ord.stage === "PAID" || ord.stage === "PAID_IN_ESCROW") && perspective === "seller" && ord.fulfillmentMethod !== "meetup" && (
                          <button
                            type="button"
                            onClick={() => handleShipOrder(ord.id)}
                            className={`px-5 h-9 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                              isDark ? "bg-white text-[#111214]" : "bg-[#111214] text-white"
                            }`}
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Penjual Kirim Paket</span>
                          </button>
                        )}
                        {(ord.stage === "PAID" || ord.stage === "PAID_IN_ESCROW") && perspective === "buyer" && ord.fulfillmentMethod !== "meetup" && (
                          <span className={`font-mono text-[10.5px] px-3 py-1.5 rounded-full border ${hairline} ${muted}`}>
                            Menunggu Penjual Kirim
                          </span>
                        )}
                        {ord.stage === "SHIPPED" && (
                          <>
                            <span className={`font-mono text-[10.5px] px-2.5 py-1 rounded-full border ${hairline} ${muted}`}>
                              {ord.awb}
                            </span>
                            {perspective === "seller" ? (
                              <button
                                type="button"
                                onClick={() => handleDeliverOrder(ord.id)}
                                className={`px-4 h-9 rounded-full text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer ${
                                  isDark ? "bg-white text-[#111214]" : "bg-[#111214] text-white"
                                }`}
                              >
                                <MapPin className="w-3.5 h-3.5" />
                                <span>Sampai di Pembeli</span>
                              </button>
                            ) : null}
                          </>
                        )}
                        {ord.stage === "DELIVERED" && perspective === "buyer" && (
                          <button
                            type="button"
                            onClick={(e) => handleConfirmOrder(ord.id, e)}
                            className="btn-sheen px-5 h-9 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[12px] font-medium inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {ord.fulfillmentMethod === "meetup"
                                ? "Selesai Ketemuan"
                                : "Terima Barang"}
                            </span>
                          </button>
                        )}
                        {ord.stage === "DELIVERED" && perspective === "seller" && (
                          <span className="text-[12px] text-amber-300/90">
                            Menunggu konfirmasi pembeli
                          </span>
                        )}
                        {ord.stage === "COMPLETED" && (
                          <span className="text-[12px] text-emerald-400 inline-flex items-center gap-1 font-medium">
                            <CheckCircle2 className="w-4 h-4" />
                            Diterima Pembeli · Cair
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Visual 4-Step Seller -> Buyer Tracking Bar */}
                    <div className={`rounded-xl border p-3.5 space-y-2.5 ${hairline} ${subtleBg}`}>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <span className={muted}>
                          Proses Penjual → Pembeli:{" "}
                          <strong className="font-medium text-current">{ord.updatedAt}</strong>
                        </span>
                        <span className={`font-mono text-[10px] ${muted}`}>
                          {ord.autoCompleteHint}
                        </span>
                      </div>
                      {perspective === "buyer" &&
                        (ord.stage === "PAID" || ord.stage === "PAID_IN_ESCROW" || ord.stage === "SHIPPED") && (
                          <p className={`text-[10.5px] ${muted}`}>
                            Status perjalanan diperbarui penjual; resi dan progres bisa kamu pantau di sini.
                          </p>
                        )}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {journeySteps.map((step, idx) => (
                          <div key={step.label} className="space-y-1.5">
                            <div
                              className={`h-1 w-full rounded-full ${
                                step.status === "done"
                                  ? "bg-emerald-400"
                                  : step.status === "current"
                                  ? "bg-[#d9432b]"
                                  : "bg-current/15"
                              }`}
                            />
                            <div className="flex items-center gap-1.5 text-[11.5px] font-medium">
                              <span
                                className={
                                  step.status === "done"
                                    ? "text-emerald-400"
                                    : step.status === "current"
                                    ? "text-[#d9432b]"
                                    : muted
                                }
                              >
                                {step.status === "done" ? "✓" : `${idx + 1}.`}
                              </span>
                              <span
                                className={
                                  step.status === "pending" ? muted : ""
                                }
                              >
                                {step.label}
                              </span>
                            </div>
                            <div className={`text-[10.5px] truncate ${muted}`}>
                              {step.hint}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="divide-y divide-current/10">
                {threads.map((t) => {
                  const cp = getChatCounterparty(t, user.name);
                  const lastMsg = t.messages[t.messages.length - 1];
                  return (
                    <div
                      key={t.id}
                      onClick={() => openThreadInWhatsApp(t.id)}
                      className="ed-reveal py-5 flex items-center justify-between gap-4 cursor-pointer group"
                    >
                      <div className="flex items-center gap-4 min-w-0">
                        <div className="relative w-14 h-14 rounded-2xl overflow-hidden shrink-0">
                          <Image
                            src={t.listingImage}
                            alt={t.listingTitle}
                            fill
                            sizes="56px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="text-[15px] font-medium group-hover:text-[#00a884] transition-colors">
                              {cp.name}
                            </span>
                            <span className={`text-[10.5px] px-2 py-0.5 rounded-full border ${hairline} ${muted}`}>
                              {cp.roleLabel}
                            </span>
                            {t.unread && (
                              <span className="w-2 h-2 rounded-full bg-[#00a884]" />
                            )}
                          </div>
                          <div className={`text-[12.5px] truncate ${muted}`}>
                            {t.listingTitle}
                          </div>
                          {lastMsg && (
                            <div className={`text-[11.5px] truncate mt-0.5 opacity-75 ${muted}`}>
                              “{lastMsg.text}” · {lastMsg.time}
                            </div>
                          )}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="font-display text-[16px] font-medium">
                          {formatRupiah(t.offerAmount)}
                        </div>
                        <div
                          className={`font-mono text-[9.5px] uppercase mt-0.5 ${
                            t.offerState === "ACCEPTED"
                              ? "text-[#00a884]"
                              : t.offerState === "PENDING" || t.offerState === "COUNTERED"
                              ? "text-[#d9432b]"
                              : muted
                          }`}
                        >
                          {t.offerState === "ACCEPTED"
                            ? "Sepakat"
                            : t.offerState === "COUNTERED"
                            ? "Tawar Balik"
                            : t.offerState === "PENDING"
                            ? "Menunggu"
                            : "Ditolak"}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ==================== VIEW 3: TOKO (MY LISTINGS GALLERY) ==================== */}
        {activeTab === "toko" && (
          <div key="toko" className="space-y-8">
            <div className={`ed-reveal pb-6 border-b ${hairline} flex items-end justify-between gap-4`}>
              <div>
                <h1 className="font-display text-[36px] sm:text-[46px] font-medium tracking-[-0.04em] leading-none">
                  Toko Saya
                </h1>
              </div>
              <button
                type="button"
                onClick={openSellForm}
                className={`px-5 h-10 rounded-full text-[12.5px] font-medium inline-flex items-center gap-2 transition-transform active:scale-95 cursor-pointer ${
                  isDark ? "bg-white text-[#111214]" : "bg-[#111214] text-white"
                }`}
              >
                <Plus className="w-4 h-4" />
                <span>Pasang Iklan</span>
              </button>
            </div>

            {activeListings.length === 0 ? (
              <div className={`ed-reveal py-16 px-6 rounded-3xl border text-center space-y-3 ${hairline} ${subtleBg}`}>
                <p className="text-[15px] font-medium">Belum ada postingan aktif di tokomu.</p>
                <p className={`text-[12.5px] ${muted}`}>
                  Semua barang yang sudah terjual otomatis dihapus dari daftar postingan.
                </p>
                <button
                  type="button"
                  onClick={openSellForm}
                  className="px-5 h-10 rounded-full bg-[#d9432b] text-white text-[12.5px] font-medium cursor-pointer"
                >
                  Pasang Iklan Baru
                </button>
              </div>
            ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-6 gap-y-10">
              {activeListings.map((item) => (
                <article
                  key={item.id}
                  data-focus-id={`listing-${item.id}`}
                  className={`ed-reveal group rounded-2xl transition-all duration-500 ${
                    spotlightTargetId === `listing-${item.id}`
                      ? "p-2.5 -m-2.5 ring-1 ring-[#d9432b]/75 bg-[#d9432b]/[0.07]"
                      : ""
                  }`}
                >
                  <EditorialPhotoFrame className="aspect-[4/3] w-full rounded-2xl bg-black/20">
                    <Image
                      src={item.image}
                      alt={item.title}
                      fill
                      sizes="(max-width: 640px) 100vw, 33vw"
                      className="object-cover transition-transform duration-700 group-hover:scale-[1.05]"
                    />
                    <span className="absolute z-10 top-3.5 left-3.5 px-3 py-1 rounded-full bg-black/65 backdrop-blur-md text-white font-mono text-[9.5px] uppercase tracking-[0.08em]">
                      {item.status === "ACTIVE"
                        ? "Aktif"
                        : item.status === "PENDING_REVIEW"
                        ? "Menunggu Review"
                        : item.status === "NEEDS_REVISION"
                        ? "Perlu Revisi"
                        : item.status === "REJECTED"
                        ? "Ditolak"
                        : item.status === "TAKEDOWN"
                        ? "Diturunkan"
                        : "Dipesan"}
                    </span>
                  </EditorialPhotoFrame>
                  <div className="mt-3.5 flex items-baseline justify-between gap-4">
                    <h3 className="text-[15px] font-medium truncate">{item.title}</h3>
                    <span className="font-display text-[15px] font-medium shrink-0">
                      {formatRupiah(item.price)}
                    </span>
                  </div>
                  {item.moderationReason &&
                    (item.status === "NEEDS_REVISION" ||
                      item.status === "REJECTED" ||
                      item.status === "TAKEDOWN") && (
                      <p className="mt-1.5 rounded-lg bg-[#d9432b]/12 border border-[#d9432b]/25 px-2.5 py-1.5 text-[11px] text-[#ff8672]">
                        Catatan Pengelola: {item.moderationReason}
                      </p>
                    )}
                  <div className={`mt-1 flex items-center justify-between gap-2 text-[12px] ${muted}`}>
                    <span className="truncate">
                      Net {formatRupiah(item.netPrice)} · {item.views} dilihat
                    </span>
                    <div className="flex items-center gap-2.5 shrink-0">
                      {item.status === "PENDING_REVIEW" && !requirePreModeration && (
                        <button
                          type="button"
                          onClick={() => {
                            setListings((prev) =>
                              prev.map((x) =>
                                x.id === item.id ? { ...x, status: "ACTIVE" } : x
                              )
                            );
                            void syncActivateListingToBackend(item.id);
                            notify("Iklan sekarang aktif di Katalog untuk semua pengguna");
                          }}
                          className="text-[#d9432b] hover:underline cursor-pointer"
                        >
                          Aktifkan
                        </button>
                      )}
                      {item.status === "PENDING_REVIEW" && requirePreModeration && (
                        <span className="text-[11px] text-amber-400">
                          Di antrean Pengelola
                        </span>
                      )}
                      {item.status !== "RESERVED" && (
                        <button
                          type="button"
                          onClick={() => {
                            markItemsSoldAndPurge([{ id: item.id, title: item.title }]);
                            void syncMarkListingSoldToBackend(item.id).then((synced) => {
                              notify(
                                synced === true
                                  ? `"${item.title}" terjual • postingan dihapus dari katalog`
                                  : synced === null
                                  ? `"${item.title}" ditandai terjual di perangkat ini`
                                  : `"${item.title}" disembunyikan di perangkat ini, tetapi status server gagal diperbarui`
                              );
                            });
                          }}
                          className="text-emerald-400 hover:underline cursor-pointer"
                        >
                          Tandai Terjual
                        </button>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
            )}
          </div>
        )}

        {/* ==================== VIEW 4: DOMPET (APPLE CARD / WISE CLEAN) ==================== */}
        {activeTab === "dompet" && (
          <div key="dompet" className="space-y-10 max-w-4xl">
            <section
              className={`ed-reveal pb-9 border-b ${hairline} flex flex-col sm:flex-row sm:items-end justify-between gap-6`}
            >
              <div>
                <span className={`font-mono text-[10px] tracking-[0.14em] uppercase ${muted}`}>
                  Saldo Tersedia
                </span>
                <div className="mt-2">
                  <RollingNumber
                    value={balance}
                    format="currency"
                    className="font-display text-[42px] sm:text-[56px] font-medium tracking-[-0.045em] leading-none"
                  />
                </div>
                <div className={`mt-3 text-[13px] ${muted}`}>
                  {legacyHeld > 0
                    ? `Dana tertahan dari order lama ${formatRupiah(legacyHeld)} · Saldo penjualan baru langsung tersedia`
                    : "Saldo penjualan langsung tersedia setelah pembayaran dikonfirmasi"}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 self-start sm:self-end">
                <button
                  type="button"
                  onClick={() => setTopupOpen(true)}
                  className="px-6 h-11 rounded-full bg-[#00a884] hover:bg-[#029676] text-white text-[13px] font-medium inline-flex items-center gap-2 transition-transform active:scale-95 cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>Top Up Saldo</span>
                </button>
                <button
                  type="button"
                  onClick={() => setWithdrawOpen(true)}
                  className={`px-6 h-11 rounded-full text-[13px] font-medium inline-flex items-center gap-2 transition-transform active:scale-95 cursor-pointer ${
                    isDark ? "bg-white text-[#111214]" : "bg-[#111214] text-white"
                  }`}
                >
                  <span>Tarik Saldo</span>
                  <ArrowUpRight className="w-4 h-4" />
                </button>
              </div>
            </section>

            {/* Interactive Activity Analytics (Zero Flicker) */}
            <section className={`ed-reveal rounded-3xl border p-6 space-y-5 ${hairline} ${subtleBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className={`font-mono text-[10px] uppercase tracking-[0.12em] block ${muted}`}>
                    Analisis Transaksi
                  </span>
                  <div className="mt-1 flex items-baseline gap-3">
                    <span className="font-display text-[22px] font-medium tracking-[-0.02em] tabular-nums">
                      {formatRupiah(sparkline.total)}
                    </span>
                    <span className={`text-[12px] ${muted}`}>
                      {sparkline.totalOrders} transaksi
                    </span>
                  </div>
                </div>

                <div className={`inline-flex p-1 rounded-full border ${hairline}`}>
                  {(
                    [
                      { id: "7D", label: "7 Hari" },
                      { id: "30D", label: "30 Hari" },
                      { id: "90D", label: "90 Hari" },
                    ] as const
                  ).map((rng) => (
                    <button
                      key={rng.id}
                      type="button"
                      onClick={() => {
                        setChartRange(rng.id);
                        setChartIdx(CHART_SERIES[rng.id].length - 1);
                      }}
                      className={`px-3 h-7 rounded-full text-[11.5px] font-medium transition-colors cursor-pointer ${
                        chartRange === rng.id
                          ? isDark
                            ? "bg-white text-[#111214]"
                            : "bg-[#111214] text-white"
                          : `${muted} hover:text-current`
                      }`}
                    >
                      {rng.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Clean Area + Line Curve */}
              <div className="pt-1">
                <svg
                  viewBox={`0 0 ${sparkline.w} ${sparkline.h}`}
                  className="w-full h-[140px] overflow-visible select-none"
                >
                  <defs>
                    <linearGradient id="dompetAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop
                        offset="0%"
                        stopColor={isDark ? "#ffffff" : "#111214"}
                        stopOpacity={isDark ? "0.14" : "0.1"}
                      />
                      <stop
                        offset="100%"
                        stopColor={isDark ? "#ffffff" : "#111214"}
                        stopOpacity="0"
                      />
                    </linearGradient>
                  </defs>

                  {/* Subtle horizontal reference guides */}
                  {[0.25, 0.62, 1].map((ratio, idx) => {
                    const gy = 16 + ratio * (sparkline.baseY - 16);
                    return (
                      <line
                        key={idx}
                        x1="16"
                        y1={gy}
                        x2={sparkline.w - 16}
                        y2={gy}
                        stroke={isDark ? "rgba(255,255,255,0.06)" : "rgba(17,18,20,0.07)"}
                        strokeWidth="1"
                      />
                    );
                  })}

                  {/* Smooth gliding vertical cursor hairline */}
                  <line
                    x1={activePoint.x}
                    y1="10"
                    x2={activePoint.x}
                    y2={sparkline.baseY}
                    stroke="#d9432b"
                    strokeOpacity="0.45"
                    strokeDasharray="3 3"
                    className="transition-all duration-200"
                  />

                  <path d={sparkline.area} fill="url(#dompetAreaGrad)" />
                  <path
                    key={chartRange}
                    d={sparkline.line}
                    fill="none"
                    stroke={isDark ? "#ffffff" : "#111214"}
                    strokeWidth="2"
                    strokeLinecap="round"
                  />

                  {sparkline.pts.map((pt, i) => {
                    const active = safeChartIdx === i;
                    return (
                      <g
                        key={pt.label}
                        onMouseEnter={() => setChartIdx(i)}
                        onClick={() => setChartIdx(i)}
                        className="cursor-pointer"
                      >
                        <rect
                          x={pt.x - 32}
                          y="0"
                          width="64"
                          height={sparkline.h}
                          fill="transparent"
                        />
                        {active && (
                          <circle
                            cx={pt.x}
                            cy={pt.y}
                            r="11"
                            fill="rgba(217,67,43,0.22)"
                          />
                        )}
                        <circle
                          cx={pt.x}
                          cy={pt.y}
                          r={active ? 4.8 : 2.6}
                          fill={active ? "#d9432b" : isDark ? "#ffffff" : "#111214"}
                          className="transition-all duration-150"
                        />
                      </g>
                    );
                  })}
                </svg>

                {/* Interactive X-Axis Day Pills */}
                <div
                  className="mt-2 grid gap-1"
                  style={{
                    gridTemplateColumns: `repeat(${sparkline.pts.length}, minmax(0, 1fr))`,
                  }}
                >
                  {sparkline.pts.map((pt, i) => {
                    const active = safeChartIdx === i;
                    return (
                      <button
                        key={pt.label}
                        type="button"
                        onMouseEnter={() => setChartIdx(i)}
                        onClick={() => setChartIdx(i)}
                        className={`py-1 rounded-full text-[11px] text-center transition-colors cursor-pointer ${
                          active
                            ? "text-[#d9432b] font-semibold bg-[#d9432b]/10"
                            : `${muted} hover:text-current`
                        }`}
                      >
                        {pt.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Active Point Readout Strip */}
              <div className={`pt-4 border-t flex flex-wrap items-center justify-between gap-3 ${hairline}`}>
                <div className="flex items-center gap-2.5 text-[13px]">
                  <span className="w-2 h-2 rounded-full bg-[#d9432b]" />
                  <span className="font-medium">{activePoint.label}</span>
                  <span className={muted}>·</span>
                  <span className="font-semibold tabular-nums">
                    {formatRupiah(activePoint.value)}
                  </span>
                  <span className={muted}>·</span>
                  <span className={muted}>{activePoint.orders} transaksi</span>
                </div>
                <span
                  className={`text-[12px] font-medium tabular-nums ${
                    activePoint.value >= sparkline.avg
                      ? "text-emerald-400"
                      : muted
                  }`}
                >
                  {activePoint.value >= sparkline.avg ? "+" : ""}
                  {Math.round(
                    ((activePoint.value - sparkline.avg) / Math.max(1, sparkline.avg)) *
                      100
                  )}
                  % dari rata-rata ({formatRupiah(sparkline.avg)})
                </span>
              </div>
            </section>

            {/* Live order journey tracker */}
            <section className="ed-reveal space-y-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div>
                  <span className={`font-mono text-[10px] uppercase tracking-[0.12em] block ${muted}`}>
                    Perjalanan Pesanan
                  </span>
                  <p className={`text-[12.5px] mt-1 ${muted}`}>
                    {fundProcess.completedPct}% pesanan selesai · {fundProcess.activeOrdersCount} pesanan masih berjalan
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab("transaksi");
                    setTransaksiSub("pesanan");
                  }}
                  className="text-[12px] text-[#d9432b] hover:underline cursor-pointer"
                >
                  Lihat detail pesanan →
                </button>
              </div>

              {/* Overall Settlement Progress Bar */}
              <div className={`h-1.5 w-full rounded-full overflow-hidden ${subtleBg}`}>
                <div
                  className="h-full rounded-full bg-gradient-to-r from-[#d9432b] to-emerald-400 transition-all duration-500"
                  style={{ width: `${Math.max(8, fundProcess.completedPct)}%` }}
                />
              </div>

              {/* 4 Process Stages */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                {fundProcess.steps.map((st) => {
                  const hasItems = st.count > 0;
                  return (
                    <button
                      key={st.step}
                      type="button"
                      onClick={() => {
                        setActiveTab("transaksi");
                        setTransaksiSub("pesanan");
                      }}
                      className={`text-left rounded-2xl border p-4 transition-colors cursor-pointer ${hairline} ${
                        hasItems ? subtleBg : "opacity-60"
                      } hover:border-current/30`}
                    >
                      <div className="flex items-center justify-between text-[10.5px]">
                        <span className={`font-medium ${muted}`}>{st.step}</span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-medium tabular-nums ${
                            st.tone === "emerald" && hasItems
                              ? "bg-emerald-500/15 text-emerald-400"
                              : st.tone === "ember" && hasItems
                              ? "bg-[#d9432b]/15 text-[#d9432b]"
                              : `${subtleBg} ${muted}`
                          }`}
                        >
                          {st.count} pesanan
                        </span>
                      </div>
                      <div className="mt-3 text-[13.5px] font-medium">
                        {st.label}
                      </div>
                      <div className="mt-1 font-display text-[17px] font-medium tabular-nums">
                        {formatRupiah(st.amount)}
                      </div>
                      <div className={`mt-1 text-[11.5px] ${muted}`}>
                        {st.hint}
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>

            {/* Clean Minimal Ledger List */}
            <section className="ed-reveal">
              <div className={`font-mono text-[10px] uppercase tracking-[0.12em] mb-3 ${muted}`}>
                Mutasi
              </div>
              <div className="divide-y divide-current/10">
                {ledger.map((row) => {
                  const pendingApproval =
                    row.status === "PENDING" ||
                    row.status === "PENDING_SECOND_APPROVAL";
                  const credited = row.amount > 0 && row.status === "SETTLED";
                  const statusLabel =
                    row.status === "PENDING"
                      ? "Menunggu izin Admin"
                      : row.status === "PENDING_SECOND_APPROVAL"
                      ? "Menunggu Admin kedua"
                      : row.status === "REJECTED"
                      ? "Ditolak"
                      : row.status === "PROCESSING"
                      ? "Diproses"
                      : row.status === "HELD"
                      ? "Dana ditahan"
                      : "Selesai";
                  const statusTone =
                    row.status === "REJECTED"
                      ? "text-rose-400"
                      : pendingApproval
                      ? "text-amber-400"
                      : row.status === "HELD" || row.status === "PROCESSING"
                      ? "text-sky-400"
                      : "text-emerald-400";
                  return (
                    <div
                      key={row.id}
                      data-focus-id={`ledger-${row.id}`}
                      className={`py-4 flex items-center justify-between gap-4 transition-all duration-500 rounded-2xl ${
                        spotlightTargetId === `ledger-${row.id}`
                          ? "px-3.5 -mx-3.5 ring-1 ring-[#d9432b]/70 bg-[#d9432b]/[0.07]"
                          : ""
                      }`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <span
                          className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 ${subtleBg}`}
                        >
                          {row.amount > 0 ? (
                            <ArrowDownLeft
                              className={`w-3.5 h-3.5 ${
                                credited
                                  ? "text-emerald-400"
                                  : row.status === "REJECTED"
                                  ? "text-rose-400"
                                  : "text-amber-400"
                              }`}
                            />
                          ) : (
                            <ArrowUpRight className="w-3.5 h-3.5 opacity-60" />
                          )}
                        </span>
                        <div className="min-w-0">
                          <div className="text-[14px] font-medium truncate">
                            {row.title}
                          </div>
                          <div className={`text-[11.5px] ${muted}`}>
                            {row.date}
                            <span className={`ml-2 font-medium ${statusTone}`}>
                              {statusLabel}
                            </span>
                          </div>
                        </div>
                      </div>
                      <span
                        className={`font-display text-[15px] font-medium tabular-nums shrink-0 ${
                          credited ? "text-emerald-400" : ""
                        }`}
                      >
                        {credited ? "+" : ""}
                        {formatRupiah(row.amount)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        )}
      </main>

      {/* ======================== GLOBAL SEARCH SPOTLIGHT (MULTI-SCOPE) ======================== */}
      <SearchSpotlight
        open={searchOpen}
        onClose={() => setSearchOpen(false)}
        isDark={isDark}
        allCatalog={allCatalog}
        savedIds={savedIds}
        orders={orders}
        threads={threads}
        listings={activeListings}
        ledger={ledger}
        cartCount={cart.length}
        balance={balance}
        initialQuery={searchQuery}
        onOpenProduct={(item) => openProductSheet(item)}
        onToggleSave={(id, e) => toggleSave(id, e)}
        onAddToCart={(item, e) => handleAddToCart(item, e)}
        onOpenThread={(threadId) => openThreadInWhatsApp(threadId)}
        onJumpOrder={(orderId) => {
          setActiveTab("transaksi");
          setTransaksiSub("pesanan");
          focusTarget(`order-${orderId}`);
        }}
        onJumpListing={(listingId) => {
          setActiveTab("toko");
          focusTarget(`listing-${listingId}`);
        }}
        onJumpLedger={(ledgerId) => {
          setActiveTab("dompet");
          focusTarget(`ledger-${ledgerId}`);
        }}
        onApplyToBeranda={(q) => {
          setSearchQuery(q);
          setCategory("Semua");
          setActiveTab("beranda");
          window.scrollTo({ top: 0, behavior: "smooth" });
        }}
        onQuickSell={openSellForm}
        onQuickCart={() => setCartOpen(true)}
        onQuickWithdraw={() => setWithdrawOpen(true)}
        onQuickFavorit={() => {
          setActiveTab("favorit");
          window.scrollTo({ top: 0 });
        }}
      />

      {/* ======================== RIGHT SLIDE-OVER: DETAIL & NEGO ======================== */}
      {selectedItem && (
        <div
          onClick={() => setSelectedItem(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end animate-[backdropFade_0.22s_ease-out]"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-[440px] h-full border-l overflow-y-auto p-6 flex flex-col justify-between shadow-2xl animate-[sheetSlideIn_0.34s_cubic-bezier(0.22,1,0.36,1)] ${sheetBg}`}
          >
            <div className="space-y-6">
              <div className="flex items-center justify-between">
                <span className={`font-mono text-[10px] uppercase tracking-[0.12em] ${muted}`}>
                  {selectedItem.category}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedItem(null)}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${hairline}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden">
                <Image
                  src={selectedItem.image}
                  alt={selectedItem.title}
                  fill
                  sizes="400px"
                  className="object-cover"
                />
              </div>

              <div>
                <h2 className="font-display text-[26px] font-medium tracking-[-0.03em] leading-tight">
                  {selectedItem.title}
                </h2>
                <div className="mt-2 font-display text-[22px] font-semibold">
                  {formatRupiah(selectedItem.price)}
                </div>
                <div className={`mt-2 flex items-center gap-2 text-[12.5px] ${muted}`}>
                  <span>{selectedItem.condition}</span>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <MapPin className="w-3 h-3" /> {selectedItem.city}
                  </span>
                  <span>·</span>
                  <span>{selectedItem.seller}</span>
                </div>
                <p className={`mt-4 text-[13.5px] leading-relaxed ${muted}`}>
                  {selectedItem.summary}
                </p>
              </div>

              {/* Free-Price Negotiation Input (No Floor/Ceiling Cap) */}
              <div className={`rounded-2xl border p-4 space-y-3 ${hairline} ${subtleBg}`}>
                <div className="flex items-center justify-between gap-2">
                  <span className={`font-mono text-[10px] uppercase tracking-[0.1em] ${muted}`}>
                    Tawar Harga Bebas
                  </span>
                  <span className="font-display text-[19px] font-semibold tabular-nums">
                    {formatRupiah(negoSlider)}
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className={`text-[12px] shrink-0 ${muted}`}>Rp</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={negoSlider}
                    onChange={(e) => setNegoSlider(Math.max(0, Math.round(Number(e.target.value) || 0)))}
                    placeholder="Tulis nominal bebas..."
                    className={`flex-1 h-10 rounded-xl border px-3 text-[14px] font-medium tabular-nums focus:outline-none ${hairline} bg-transparent`}
                  />
                </div>

                <div className="text-[11.5px] leading-relaxed rounded-xl px-3 py-2 bg-[#00a884]/10 text-[#00a884]">
                  Harga nego dan kesepakatan 100% bebas sesuai obrolan kamu &amp; penjual di ruang Chat — tidak dipatok batas minimal atau maksimal.
                </div>
              </div>
            </div>

            <div className="pt-6 mt-6 border-t border-current/10 space-y-2.5">
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => handleSendOffer(selectedItem, negoSlider)}
                  className={`h-11 rounded-full border text-[13px] font-medium cursor-pointer transition-all active:scale-95 ${hairline} hover:border-current`}
                >
                  Nego &amp; Chat
                </button>
                <button
                  type="button"
                  onClick={(e) => handleAddToCart(selectedItem, e)}
                  className={`h-11 rounded-full border text-[13px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-all active:scale-95 ${
                    cart.some((x) => x.id === selectedItem.id)
                      ? "border-emerald-500/40 bg-emerald-500/15 text-emerald-400"
                      : `${hairline} hover:border-current`
                  }`}
                >
                  {cart.some((x) => x.id === selectedItem.id) ? (
                    <>
                      <Check className="w-4 h-4" />
                      <span>Lihat Keranjang</span>
                    </>
                  ) : (
                    <>
                      <ShoppingBag className="w-4 h-4" />
                      <span>+ Keranjang</span>
                    </>
                  )}
                </button>
              </div>
              <MagneticButton
                type="button"
                onClick={(e) =>
                  handleAddToCart(selectedItem, e, { openCart: true })
                }
                className="w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13px] font-medium cursor-pointer transition-all active:scale-95"
              >
                Beli Langsung via Keranjang
              </MagneticButton>
              <div className={`flex items-center justify-center gap-1.5 text-[11px] pt-1 ${muted}`}>
                <Shield className="w-3 h-3" />
                <span>Potongan flat {formatRupiah(liveTxFee)} per transaksi · Pembayaran langsung ke saldo penjual</span>
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ======================== RIGHT SLIDE-OVER: CHAT & NEGO ======================== */}
      {activeThread && (
        <div
          onClick={() => setActiveThreadId(null)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-[440px] h-full border-l flex flex-col shadow-2xl animate-[viewEnter_0.28s_ease-out] ${sheetBg}`}
          >
            <div className={`p-5 border-b space-y-3 ${hairline}`}>
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="text-[15px] font-medium truncate">
                    {activeThread.buyerName}
                  </div>
                  <div className={`text-[12px] truncate ${muted}`}>
                    {activeThread.listingTitle}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveThreadId(null)}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${hairline}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Compact Net Price & Active Offer Reference Strip */}
              <div className={`rounded-xl border px-3.5 py-2 flex items-center justify-between gap-2 text-[11.5px] ${hairline} ${subtleBg}`}>
                <div>
                  <span className={`block text-[10px] ${muted}`}>Harga Net Penjual</span>
                  <strong className="font-semibold tabular-nums">
                    {formatRupiah(activeThread.netPrice)}
                  </strong>
                </div>
                <div className="text-right">
                  <span className={`block text-[10px] ${muted}`}>Harga Aktif di Chat</span>
                  <strong className="font-semibold tabular-nums text-[#d9432b]">
                    {formatRupiah(activeThread.offerAmount)}
                  </strong>
                </div>
              </div>
            </div>

            <div className="flex-1 p-5 space-y-3 overflow-y-auto">
              {activeThread.messages.map((m) =>
                m.sender === "system" ? (
                  <div
                    key={m.id}
                    className={`text-center font-mono text-[10px] py-2 ${muted}`}
                  >
                    {m.text}
                  </div>
                ) : (
                  <div
                    key={m.id}
                    className={`flex flex-col ${
                      m.sender === "seller" ? "items-end" : "items-start"
                    }`}
                  >
                    <span className={`text-[10px] mb-1 px-1 ${muted}`}>
                      {m.sender === "seller" ? "Penjual" : "Pembeli"} · {m.time}
                    </span>
                    <div
                      className={`max-w-[84%] rounded-2xl px-4 py-2.5 text-[13px] leading-relaxed ${
                        m.sender === "seller"
                          ? isDark
                            ? "bg-white text-[#111214]"
                            : "bg-[#111214] text-white"
                          : subtleBg
                      }`}
                    >
                      {m.text}
                      {m.offerAmount && (
                        <div className="mt-2 pt-2 border-t border-current/15 flex items-baseline justify-between gap-3">
                          <span className="text-[10px] uppercase tracking-[0.06em] opacity-65">
                            {m.isNetPrice ? "Harga Net / Pas" : "Usulan Harga"}
                          </span>
                          <span className="font-display text-[16px] font-semibold tabular-nums">
                            {formatRupiah(m.offerAmount)}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                )
              )}
            </div>

            {/* 2-Way Negotiation & Net Price Action Bar */}
              <div className={`px-5 py-3 border-t space-y-2.5 ${hairline} ${subtleBg}`}>
                {/* Role Switcher */}
                <div className="flex items-center justify-between gap-2 text-[11px]">
                  <span className={muted}>Diskusi tentukan harga:</span>
                  <div className={`inline-flex p-0.5 rounded-full border ${hairline}`}>
                    {(["buyer", "seller"] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        onClick={() => {
                          setChatRole(r);
                          if (!chatPriceInput) {
                            setChatPriceInput(
                              String(r === "seller" ? activeThread.netPrice : activeThread.offerAmount)
                            );
                          }
                        }}
                        className={`px-2.5 h-6 rounded-full text-[10.5px] font-medium cursor-pointer transition-colors ${
                          chatRole === r
                            ? isDark
                              ? "bg-white text-[#111214]"
                              : "bg-[#111214] text-white"
                            : muted
                        }`}
                      >
                        {r === "buyer" ? "Pembeli" : "Penjual"}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Custom Net / Chat Price Proposal Row */}
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={0}
                    step={1}
                    value={chatPriceInput || String(activeThread.offerAmount)}
                    onChange={(e) => setChatPriceInput(e.target.value)}
                    placeholder="Nominal (Rp)"
                    className={`w-36 h-8 rounded-full border px-3 text-[12px] tabular-nums focus:outline-none ${hairline} bg-transparent`}
                  />
                  {chatRole === "seller" ? (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          handleSendNetPrice(
                            activeThread.id,
                            Number(chatPriceInput) || activeThread.netPrice
                          )
                        }
                        className={`flex-1 h-8 rounded-full border text-[11px] font-medium cursor-pointer hover:border-current ${hairline}`}
                      >
                        Kirim Tawar Balik
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRejectOffer(activeThread.id)}
                        className={`px-3 h-8 rounded-full border text-[11px] cursor-pointer ${hairline} ${muted}`}
                      >
                        Tolak
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        handleProposeChatPrice(
                          activeThread.id,
                          Number(chatPriceInput) || activeThread.offerAmount
                        )
                      }
                      className={`flex-1 h-8 rounded-full border text-[11px] font-medium cursor-pointer hover:border-current ${hairline}`}
                    >
                      Usul Harga di Chat
                    </button>
                  )}
                </div>
              </div>

            <form
              onSubmit={handleSendMessage}
              className={`p-4 border-t flex items-center gap-2 ${hairline}`}
            >
              <input
                type="text"
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder={
                  chatRole === "buyer"
                    ? "Chat penjual untuk tentukan harga..."
                    : "Balas pembeli atau beri info barang..."
                }
                className={`flex-1 h-10 rounded-full border px-4 text-[13px] focus:outline-none ${hairline} ${subtleBg}`}
              />
              <button
                type="submit"
                aria-label="Kirim"
                className="w-10 h-10 rounded-full bg-[#d9432b] text-white flex items-center justify-center shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </aside>
        </div>
      )}

      {/* ======================== RIGHT SLIDE-OVER: PASANG IKLAN ======================== */}
      {sellOpen && (
        <div
          onClick={() => setSellOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-[440px] h-full border-l p-6 flex flex-col justify-between shadow-2xl animate-[viewEnter_0.28s_ease-out] ${sheetBg}`}
          >
            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              <div className="flex items-center justify-between pb-5 border-b border-current/10">
                <h2 className="font-display text-[24px] font-medium">Jual Barang</h2>
                <button
                  type="button"
                  onClick={() => setSellOpen(false)}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${hairline}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {user.canSell === false ? (
                <div className="mt-5 space-y-4 pb-4">
                  <div className={`rounded-2xl border p-4 ${hairline} ${subtleBg}`}>
                    <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-[#d9432b]">
                      {user.sellerPermission?.status === "PENDING"
                        ? "IZIN BERJUALAN MENUNGGU ADMIN"
                        : "PERLU IZIN SEBELUM MEMASANG IKLAN"}
                    </p>
                    <p className={`mt-2 text-[13px] leading-relaxed ${muted}`}>
                      {user.sellerPermission?.status === "PENDING"
                        ? "Pengajuanmu sudah terkirim. Admin perlu menyetujuinya sebelum foto dan iklan barang dikirim untuk moderasi."
                        : "Akunmu belum mendapat izin berjualan. Ajukan izin dulu; setelah disetujui, kamu bisa memasang iklan untuk direview Admin."}
                    </p>
                    {user.sellerPermission?.rejection_reason && (
                      <p className="mt-2 text-[12px] text-[#d9432b]">
                        Catatan Admin: {user.sellerPermission.rejection_reason}
                      </p>
                    )}
                  </div>
                  {user.sellerPermission?.status === "PENDING" ? (
                    <button
                      type="button"
                      disabled={sellSubmitting}
                      onClick={() => void hydrateAllFromBackend().then(() => syncAllFromStore())}
                      className={`w-full h-11 rounded-full border text-[13px] font-medium cursor-pointer disabled:opacity-60 ${hairline}`}
                    >
                      {sellSubmitting ? "Memuat status..." : "Periksa Status Izin"}
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={sellSubmitting}
                      onClick={() => void handleSellerPermissionRequest()}
                      className="w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13px] font-medium cursor-pointer disabled:opacity-60"
                    >
                      {sellSubmitting ? "Mengirim pengajuan..." : "Ajukan Izin Berjualan"}
                    </button>
                  )}
                </div>
              ) : (
              <form id="sell-sheet-form" onSubmit={handleCreateListing} className="mt-5 space-y-4 pb-4">
                {/* Mandatory Photo Upload */}
                <div ref={sellPhotoZoneRef}>
                  <div className="flex items-center justify-between mb-1.5">
                    <label
                      htmlFor="dash-sell-photo"
                      className={`block text-[12px] ${muted}`}
                    >
                      Foto barang yang dijual
                    </label>
                    <span className="px-2 py-0.5 rounded-full bg-[#d9432b]/15 text-[#ff6b52] font-mono text-[9.5px] font-medium uppercase tracking-[0.08em]">
                      Wajib
                    </span>
                  </div>
                  <input
                    ref={sellFileInputRef}
                    id="dash-sell-photo"
                    type="file"
                    accept="image/*"
                    onChange={(e) => handleSellPhotoFile(e.target.files?.[0])}
                    className="sr-only"
                  />
                  {sellPhoto ? (
                    <div className={`rounded-2xl border overflow-hidden ${hairline} ${subtleBg}`}>
                      <img
                        src={sellPhoto}
                        alt="Preview foto barang"
                        className="w-full h-40 object-cover"
                      />
                      <div className={`px-3 py-2 border-t flex items-center justify-between gap-2 ${hairline}`}>
                        <span className={`text-[11.5px] truncate ${muted}`}>
                          {sellPhotoMeta}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => sellFileInputRef.current?.click()}
                            className={`px-2.5 py-1 rounded-full border text-[11px] font-medium cursor-pointer ${hairline} hover:border-current/40`}
                          >
                            Ganti
                          </button>
                          <button
                            type="button"
                            aria-label="Hapus foto barang"
                            onClick={() => {
                              setSellPhoto(null);
                              setSellPhotoMeta("");
                              if (sellFileInputRef.current) sellFileInputRef.current.value = "";
                            }}
                            className={`w-7 h-7 rounded-full border flex items-center justify-center hover:bg-[#d9432b] hover:border-[#d9432b] hover:text-white transition-colors cursor-pointer ${hairline}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      role="button"
                      tabIndex={0}
                      onClick={() => sellFileInputRef.current?.click()}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          sellFileInputRef.current?.click();
                        }
                      }}
                      onDragOver={(e) => {
                        e.preventDefault();
                        setSellPhotoDragging(true);
                      }}
                      onDragLeave={() => setSellPhotoDragging(false)}
                      onDrop={(e) => {
                        e.preventDefault();
                        setSellPhotoDragging(false);
                        handleSellPhotoFile(e.dataTransfer.files?.[0]);
                      }}
                      className={`rounded-2xl border-2 border-dashed p-5 text-center transition-colors cursor-pointer ${
                        sellPhotoError
                          ? "border-[#d9432b] bg-[#d9432b]/10"
                          : sellPhotoDragging
                          ? "border-current/60 bg-current/[0.06]"
                          : `${hairline} ${subtleBg} hover:border-current/35`
                      }`}
                    >
                      <div className={`w-10 h-10 rounded-full border flex items-center justify-center mx-auto mb-2 ${hairline}`}>
                        <Camera className="w-4 h-4" />
                      </div>
                      <p className="text-[13px] font-medium">
                        Unggah foto barang yang mau dijual
                      </p>
                      <p className={`text-[11.5px] mt-0.5 ${muted}`}>
                        Klik atau seret foto ke sini · Foto besar otomatis dikompres (maks. 20 MB)
                      </p>
                    </div>
                  )}
                  {sellPhotoError && (
                    <p role="alert" className="mt-1.5 text-[12px] font-medium text-[#ff6b52]">
                      {sellPhotoError}
                    </p>
                  )}
                </div>

                <div>
                  <label className={`block text-[12px] mb-1.5 ${muted}`}>Nama barang</label>
                  <input
                    required
                    value={sellTitle}
                    onChange={(e) => setSellTitle(e.target.value)}
                    placeholder="Contoh: Sony A7C + Lensa 35mm"
                    className={`w-full h-11 rounded-xl border px-3.5 text-[13.5px] focus:outline-none ${hairline} ${subtleBg}`}
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-[12px] mb-1.5 ${muted}`}>Kategori</label>
                    <select
                      value={sellCategory}
                      onChange={(e) =>
                        setSellCategory(e.target.value as SellerListingItem["category"])
                      }
                      className={`w-full h-11 rounded-xl border px-3 text-[13px] ${hairline} ${subtleBg}`}
                    >
                      {platformMeta.categories.map((cat) => (
                        <option key={cat.id} value={cat.name} className="text-black">
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className={`block text-[12px] mb-1.5 ${muted}`}>Kondisi</label>
                    <select
                      value={sellCondition}
                      onChange={(e) =>
                        setSellCondition(e.target.value as ConditionGrade)
                      }
                      className={`w-full h-11 rounded-xl border px-3 text-[13px] ${hairline} ${subtleBg}`}
                    >
                      <option className="text-black">Seperti Baru</option>
                      <option className="text-black">Sangat Baik</option>
                      <option className="text-black">Baik</option>
                      <option className="text-black">Layak Pakai</option>
                    </select>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className={`block text-[12px] mb-1.5 ${muted}`}>Harga Jual (Rp)</label>
                    <input
                      required
                      type="number"
                      min="10000"
                      step="1000"
                      value={sellPrice}
                      onChange={(e) => {
                        setSellPrice(e.target.value);
                        const v = Number(e.target.value) || 0;
                        if (v > 0) setSellNetPrice(String(Math.round(v * 0.9)));
                      }}
                      className={`w-full h-11 rounded-xl border px-3.5 text-[14px] tabular-nums ${hairline} ${subtleBg}`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[12px] mb-1.5 ${muted}`}>Harga Net / Pas (Rp)</label>
                    <input
                      required={!sellFixedPrice}
                      disabled={sellFixedPrice}
                      type="number"
                      min="10000"
                      step="1000"
                      value={sellFixedPrice ? sellPrice : sellNetPrice}
                      onChange={(e) => setSellNetPrice(e.target.value)}
                      className={`w-full h-11 rounded-xl border px-3.5 text-[14px] tabular-nums disabled:opacity-50 ${hairline} ${subtleBg}`}
                    />
                  </div>
                </div>

                <label className={`flex items-center gap-2.5 text-[12.5px] cursor-pointer select-none ${muted}`}>
                  <input
                    type="checkbox"
                    checked={sellFixedPrice}
                    onChange={(e) => setSellFixedPrice(e.target.checked)}
                    className="accent-[#d9432b] w-4 h-4"
                  />
                  <span>Harga pas (tanpa nego otomatis, tetap bisa chat)</span>
                </label>

                <div className={`rounded-2xl border p-3.5 space-y-1.5 text-[12px] ${hairline} ${subtleBg}`}>
                  <div className="flex items-center justify-between">
                    <span className={muted}>Potongan posting jualan</span>
                    <strong className="font-semibold text-[#d9432b] tabular-nums">
                      -{formatRupiah(livePostingFee)}
                    </strong>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={muted}>Potongan saat terjual</span>
                    <span className="tabular-nums">{formatRupiah(liveTxFee)} / transaksi</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className={muted}>Pajak pengiriman (Kurir)</span>
                    <span className="tabular-nums">{formatRupiah(liveDeliveryTaxFee)} / transaksi</span>
                  </div>
                  <div className={`pt-1.5 border-t flex items-center justify-between ${hairline}`}>
                    <span className={muted}>Sisa saldo setelah posting</span>
                    <span className="font-medium tabular-nums">
                      {formatRupiah(Math.max(0, balance - livePostingFee))}
                    </span>
                  </div>
                </div>
              </form>
              )}
            </div>
            {user.canSell !== false && (
              <button
                type="submit"
                form="sell-sheet-form"
                disabled={sellSubmitting}
                className="mt-4 shrink-0 w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[13px] font-medium cursor-pointer disabled:cursor-wait disabled:opacity-60"
              >
                {sellSubmitting ? "Menyimpan ke server..." : `Tayangkan Iklan (-${formatRupiah(livePostingFee)})`}
              </button>
            )}
          </aside>
        </div>
      )}

      {/* ======================== RIGHT SLIDE-OVER: KERANJANG ======================== */}
      {cartOpen && (
        <div
          onClick={() => setCartOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-[440px] h-full border-l p-6 flex flex-col justify-between shadow-2xl animate-[viewEnter_0.28s_ease-out] ${sheetBg}`}
          >
            {/* Top Header + Select-All Toolbar */}
            <div className="shrink-0">
              <div className="flex items-center justify-between pb-4 border-b border-current/10">
                <div>
                  <h2 className="font-display text-[24px] font-medium leading-none">
                    Keranjang ({cart.length})
                  </h2>
                  {cart.length > 0 && (
                    <p className={`text-[11.5px] mt-1 ${muted}`}>
                      {selectedCartItems.length} dari {cart.length} barang dipilih untuk checkout
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setCartOpen(false)}
                  aria-label="Tutup keranjang"
                  className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${hairline}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {cart.length > 0 && (
                <div className={`py-2.5 border-b flex items-center justify-between text-[12px] ${hairline}`}>
                  <label className="inline-flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={allCartSelected}
                      onChange={handleToggleAllCart}
                      className="accent-[#d9432b] w-4 h-4 cursor-pointer"
                    />
                    <span className="font-medium">Pilih Semua</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => {
                      setCart([]);
                      notify("Keranjang dikosongkan");
                    }}
                    className={`text-[11.5px] hover:text-[#ff6b52] transition-colors cursor-pointer ${muted}`}
                  >
                    Kosongkan
                  </button>
                </div>
              )}
            </div>

            {/* Scrollable Cart Body (Items + Delivery/Payment Options) */}
            <div className="flex-1 min-h-0 overflow-y-auto pr-1">
              {cart.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-4">
                  <div className={`w-14 h-14 rounded-full border flex items-center justify-center mx-auto ${hairline} ${subtleBg}`}>
                    <ShoppingBag className="w-6 h-6 opacity-60" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-[15px] font-medium">Keranjang masih kosong</p>
                    <p className={`text-[12.5px] leading-relaxed ${muted}`}>
                      Tambahkan barang second incaranmu dari Katalog atau Favorit sebelum checkout.
                    </p>
                  </div>
                  <div className="flex flex-col gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => {
                        setCartOpen(false);
                        setActiveTab("beranda");
                      }}
                      className="w-full h-10 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] text-white text-[12.5px] font-medium cursor-pointer"
                    >
                      Jelajahi Katalog
                    </button>
                    {savedItems.length > 0 && (
                      <button
                        type="button"
                        onClick={handleAddAllSavedToCart}
                        className={`w-full h-10 rounded-full border text-[12.5px] font-medium cursor-pointer ${hairline} hover:border-current/40`}
                      >
                        Masukkan dari Favorit ({savedItems.length})
                      </button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="space-y-4 pb-3">
                  <div className="divide-y divide-current/10">
                    {cart.map((item) => (
                      <div
                        key={item.id}
                        className={`py-3.5 space-y-2.5 transition-opacity ${
                          item.selected ? "opacity-100" : "opacity-55"
                        }`}
                      >
                        <div className="flex items-start gap-3">
                          <input
                            type="checkbox"
                            aria-label={`Pilih ${item.title}`}
                            checked={item.selected}
                            onChange={() => handleToggleCartItem(item.id)}
                            className="accent-[#d9432b] w-4 h-4 mt-1 shrink-0 cursor-pointer"
                          />
                          <div className="relative w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-black/20">
                            <Image
                              src={item.image}
                              alt={item.title}
                              fill
                              sizes="56px"
                              className="object-cover"
                            />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-[13.5px] font-medium leading-snug line-clamp-1">
                              {item.title}
                            </div>
                            <div className={`text-[11px] mt-0.5 truncate ${muted}`}>
                              {item.seller} · {item.city} · {item.condition}
                            </div>
                            <div className="mt-1 flex items-center justify-between gap-2">
                              <span className="font-display text-[14.5px] font-semibold tabular-nums">
                                {formatRupiah(item.price)}
                              </span>
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setCartOpen(false);
                                    openProductSheet(item);
                                  }}
                                  className={`px-2.5 h-6 rounded-full border text-[10.5px] cursor-pointer ${hairline} hover:border-current/40`}
                                >
                                  Nego
                                </button>
                                <button
                                  type="button"
                                  aria-label={`Hapus ${item.title}`}
                                  onClick={() => {
                                    setCart((p) => p.filter((x) => x.id !== item.id));
                                    void syncRemoveCartToBackend(item.id);
                                    notify("Barang dihapus dari keranjang");
                                  }}
                                  className={`w-6 h-6 rounded-full border flex items-center justify-center hover:bg-[#d9432b] hover:border-[#d9432b] hover:text-white transition-colors cursor-pointer ${hairline}`}
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          </div>
                        </div>
                        <input
                          type="text"
                          value={item.note || ""}
                          onChange={(e) => handleUpdateCartNote(item.id, e.target.value)}
                          placeholder="Catatan untuk penjual (opsional, mis. bubble wrap tebal)..."
                          className={`w-full h-8 rounded-lg border px-2.5 text-[11.5px] focus:outline-none ${hairline} ${subtleBg}`}
                        />
                      </div>
                    ))}
                  </div>

                  {/* Delivery / Ketemuan & Payment Options inside scroll container so items never collapse */}
                  <div className={`pt-4 border-t space-y-3 ${hairline}`}>
                    <div className={`grid grid-cols-2 gap-1 p-1 rounded-full border ${hairline} ${subtleBg}`}>
                      <button
                        type="button"
                        onClick={() => setDealMethod("delivery")}
                        className={`h-8 rounded-full text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          dealMethod === "delivery"
                            ? isDark
                              ? "bg-white text-[#111214]"
                              : "bg-[#111214] text-white"
                            : muted
                        }`}
                      >
                        <Truck className="w-3.5 h-3.5" />
                        <span>Delivery</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setDealMethod("meetup")}
                        className={`h-8 rounded-full text-[11.5px] font-medium inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          dealMethod === "meetup"
                            ? isDark
                              ? "bg-white text-[#111214]"
                              : "bg-[#111214] text-white"
                            : muted
                        }`}
                      >
                        <MapPin className="w-3.5 h-3.5" />
                        <span>Ketemuan</span>
                      </button>
                    </div>

                    {dealMethod === "meetup" ? (
                      <input
                        type="text"
                        value={dealMeetupPlace}
                        onChange={(e) => setDealMeetupPlace(e.target.value)}
                        placeholder={`Titik ketemuan (mis. ${user.city} · 19:00)`}
                        className={`w-full h-9 rounded-xl border px-3 text-[12px] focus:outline-none ${hairline} ${subtleBg}`}
                      />
                    ) : (
                      <div className="flex items-center justify-between gap-2 text-[11.5px]">
                        <span className={muted}>Kurir</span>
                        <div className="flex flex-wrap justify-end gap-1">
                          {DELIVERY_COURIERS.map((c) => (
                            <button
                              key={c}
                              type="button"
                              onClick={() => setDealCourier(c)}
                              className={`px-2.5 h-6 rounded-full border text-[10.5px] cursor-pointer ${
                                dealCourier === c
                                  ? "border-[#d9432b] bg-[#d9432b]/15 text-[#ff6b52] font-medium"
                                  : `${hairline} ${muted}`
                              }`}
                            >
                              {c} · {COURIER_FEES[c] / 1000}rb
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between gap-2 text-[11.5px]">
                      <span className={muted}>Bayar via</span>
                      <div className="flex flex-wrap justify-end gap-1">
                        {(
                          [
                            { id: "qris", label: "QRIS" },
                            { id: "va", label: "Transfer VA" },
                            { id: "saldo", label: "Saldo Dompet" },
                          ] as const
                        ).map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => setCartPayment(m.id)}
                            className={`px-2.5 h-6 rounded-full border text-[10.5px] cursor-pointer ${
                              cartPayment === m.id
                                ? "border-[#d9432b] bg-[#d9432b]/15 text-[#ff6b52] font-medium"
                                : `${hairline} ${muted}`
                            }`}
                          >
                            {m.label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {cartPayment === "saldo" && (
                      <div className={`text-[11px] flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg border ${hairline} ${subtleBg}`}>
                        <span className={muted}>Saldo tersedia</span>
                        <div className="flex items-center gap-2">
                          <span
                            className={`font-medium tabular-nums ${
                              balance < cartGrandTotal ? "text-[#ff6b52]" : "text-emerald-400"
                            }`}
                          >
                            {formatRupiah(balance)}
                          </span>
                          {balance < cartGrandTotal && (
                            <button
                              type="button"
                              onClick={() => {
                                setCartOpen(false);
                                setTopupOpen(true);
                              }}
                              className="px-2 py-0.5 rounded-full bg-[#00a884] text-white text-[10px] font-semibold cursor-pointer"
                            >
                              + Top Up
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    <div className={`rounded-xl border p-3 space-y-1 text-[12px] ${hairline} ${subtleBg}`}>
                      <div className="flex items-center justify-between">
                        <span className={muted}>
                          Subtotal ({selectedCartItems.length} barang)
                        </span>
                        <span className="tabular-nums">{formatRupiah(cartSubtotal)}</span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={muted}>
                          {dealMethod === "meetup"
                            ? "Ongkir (Ketemuan COD)"
                            : `Ongkir (${dealCourier} × ${selectedCartItems.length})`}
                        </span>
                        <span className="tabular-nums">
                          {cartShippingTotal === 0 ? "Rp 0" : formatRupiah(cartShippingTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={muted}>
                          {dealMethod === "meetup"
                            ? "Pajak pengiriman (Ketemuan COD)"
                            : `Pajak pengiriman (${formatRupiah(liveDeliveryTaxFee)} × ${selectedCartItems.length})`}
                        </span>
                        <span className={`tabular-nums ${cartTaxTotal > 0 ? "text-amber-300" : ""}`}>
                          {cartTaxTotal === 0 ? "Rp 0" : formatRupiah(cartTaxTotal)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className={muted}>
                          Potongan transaksi ({formatRupiah(liveTxFee)} ×{" "}
                          {selectedCartItems.length})
                        </span>
                        <span className="tabular-nums text-[#d9432b]">
                          {formatRupiah(cartFeeTotal)}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Compact Always-Visible Sticky Checkout Bar */}
            {cart.length > 0 && (
              <div className="shrink-0 pt-3 mt-2 border-t border-current/10 space-y-2.5">
                <div className="flex items-baseline justify-between">
                  <span className={`text-[12.5px] ${muted}`}>Total Pembayaran</span>
                  <strong className="font-display text-[20px] tabular-nums">
                    {formatRupiah(cartGrandTotal)}
                  </strong>
                </div>

                <button
                  type="button"
                  disabled={selectedCartItems.length === 0}
                  onClick={(e) => handleCheckout(e)}
                  className="btn-sheen w-full h-11 rounded-full bg-[#d9432b] hover:bg-[#ff4b2f] disabled:opacity-45 disabled:cursor-not-allowed text-white text-[13px] font-medium cursor-pointer transition-transform active:scale-95"
                >
                  {selectedCartItems.length === 0
                    ? "Pilih minimal 1 barang"
                    : dealMethod === "meetup"
                    ? `Konfirmasi Ketemuan (${selectedCartItems.length})`
                    : `Bayar (${selectedCartItems.length} barang)`}
                </button>
              </div>
            )}
          </aside>
        </div>
      )}

      {/* ======================== RIGHT SLIDE-OVER: TOP UP SALDO ======================== */}
      {topupOpen && (
        <div
          onClick={() => setTopupOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-[420px] h-full border-l p-6 flex flex-col justify-between overflow-y-auto shadow-2xl animate-[viewEnter_0.28s_ease-out] ${sheetBg}`}
          >
            <div>
              <div className="flex items-center justify-between pb-5 border-b border-current/10">
                <h2 className="font-display text-[24px] font-medium">Top Up Saldo</h2>
                <button
                  type="button"
                  onClick={() => setTopupOpen(false)}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${hairline}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form id="topup-form" onSubmit={handleTopup} className="mt-6 space-y-5">
                <div>
                  <span className={`text-[12px] ${muted}`}>Saldo Saat Ini</span>
                  <div className="font-display text-[28px] font-medium mt-0.5 tabular-nums">
                    {formatRupiah(balance)}
                  </div>
                  <p className={`mt-1.5 text-[11.5px] ${muted}`}>
                    Saldo baru bertambah setelah pengajuan disetujui Admin SECOND®.
                  </p>
                </div>
                <div>
                  <label className={`block text-[12px] mb-2 ${muted}`}>
                    Metode Pengisian
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    {["QRIS", "VA BCA", "VA Mandiri", "VA BRI", "GoPay", "DANA"].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTopupMethod(m)}
                        className={`h-9 rounded-xl border text-[12px] font-medium cursor-pointer transition-colors ${
                          topupMethod === m
                            ? "border-[#00a884] bg-[#00a884]/15 text-[#00a884]"
                            : `${hairline} ${muted} hover:text-current`
                        }`}
                      >
                        {m}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className={`block text-[12px] mb-1.5 ${muted}`}>
                    Nominal Top Up (Rp)
                  </label>
                  <input
                    required
                    type="number"
                    min="1000"
                    max="500000000"
                    step="1"
                    value={topupAmt}
                    onChange={(e) => setTopupAmt(e.target.value)}
                    className={`w-full h-12 rounded-xl border px-4 text-[16px] font-medium tabular-nums ${hairline} ${subtleBg}`}
                  />
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {[50000, 100000, 250000, 500000, 1000000].map((v) => (
                      <button
                        key={v}
                        type="button"
                        onClick={() => setTopupAmt(String(v))}
                        className={`px-3 h-7 rounded-full border text-[11px] cursor-pointer ${hairline} hover:border-[#00a884]`}
                      >
                        +{formatRupiah(v)}
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            </div>
            <button
              type="submit"
              form="topup-form"
              disabled={topupSubmitting}
              className="mt-6 w-full h-11 rounded-full bg-[#00a884] hover:bg-[#029676] disabled:opacity-50 text-white text-[13px] font-semibold cursor-pointer"
            >
              {topupSubmitting ? "Mengirim pengajuan..." : `Ajukan Top Up ${formatRupiah(Number(topupAmt) || 0)} via ${topupMethod}`}
            </button>
          </aside>
        </div>
      )}

      {/* ======================== RIGHT SLIDE-OVER: TARIK SALDO ======================== */}
      {withdrawOpen && (
        <div
          onClick={() => setWithdrawOpen(false)}
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
        >
          <aside
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-[420px] h-full border-l p-6 flex flex-col justify-between overflow-y-auto shadow-2xl animate-[viewEnter_0.28s_ease-out] ${sheetBg}`}
          >
            <div>
              <div className="flex items-center justify-between pb-5 border-b border-current/10">
                <h2 className="font-display text-[24px] font-medium">Tarik Saldo</h2>
                <button
                  type="button"
                  onClick={() => setWithdrawOpen(false)}
                  className={`w-8 h-8 rounded-full border flex items-center justify-center cursor-pointer ${hairline}`}
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <form id="wd-form" onSubmit={handleWithdraw} className="mt-6 space-y-4">
                <div>
                  <span className={`text-[12px] ${muted}`}>Saldo Tersedia</span>
                  <div className="font-display text-[28px] font-medium mt-0.5 tabular-nums">
                    {formatRupiah(balance)}
                  </div>
                  <p className={`mt-1.5 text-[11.5px] ${muted}`}>
                    Dana ditahan sementara setelah pengajuan dan baru dikirim setelah disetujui Admin SECOND®.
                  </p>
                </div>
                <div>
                  <label className={`block text-[12px] mb-1.5 ${muted}`}>
                    Bank / E-Wallet Tujuan
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    {["BCA", "BRI", "BNI", "Mandiri", "GoPay", "OVO", "DANA"].map((bk) => (
                      <button
                        key={bk}
                        type="button"
                        onClick={() => setWithdrawBank(bk)}
                        className={`px-3 h-7 rounded-full border text-[11.5px] font-medium cursor-pointer transition-colors ${
                          withdrawBank === bk
                            ? isDark
                              ? "bg-white text-[#111214] border-white"
                              : "bg-[#111214] text-white border-[#111214]"
                            : `${hairline} ${muted} hover:text-current`
                        }`}
                      >
                        {bk}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-3">
                  <div>
                    <label className={`block text-[12px] mb-1 ${muted}`}>
                      Nomor Rekening / No. HP E-Wallet
                    </label>
                    <input
                      required
                      type="text"
                      value={withdrawAccNum}
                      onChange={(e) => setWithdrawAccNum(e.target.value)}
                      placeholder="Contoh: 8821049921 atau 0812..."
                      className={`w-full h-10 rounded-xl border px-3.5 text-[13.5px] tabular-nums ${hairline} ${subtleBg}`}
                    />
                  </div>
                  <div>
                    <label className={`block text-[12px] mb-1 ${muted}`}>
                      Nama Pemilik Rekening
                    </label>
                    <input
                      type="text"
                      value={withdrawHolder}
                      onChange={(e) => setWithdrawHolder(e.target.value)}
                      placeholder={user.name}
                      className={`w-full h-10 rounded-xl border px-3.5 text-[13.5px] ${hairline} ${subtleBg}`}
                    />
                  </div>
                </div>
                <div>
                  <label className={`block text-[12px] mb-1.5 ${muted}`}>
                    Nominal Tarik (Min. Rp 10.000)
                  </label>
                  <input
                    required
                    type="number"
                    min="10000"
                    max={balance}
                    step="1"
                    value={withdrawAmt}
                    onChange={(e) => setWithdrawAmt(e.target.value)}
                    className={`w-full h-12 rounded-xl border px-4 text-[16px] font-medium tabular-nums ${hairline} ${subtleBg}`}
                  />
                  <div className="mt-2.5 flex flex-wrap gap-2">
                    {[50000, 250000, 500000, balance].map((v, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setWithdrawAmt(String(Math.min(v, balance)))}
                        className={`px-3 h-7 rounded-full border text-[11px] cursor-pointer ${hairline}`}
                      >
                        {i === 3 ? "Semua" : formatRupiah(v)}
                      </button>
                    ))}
                  </div>
                </div>
              </form>
            </div>
            <button
              type="submit"
              form="wd-form"
              disabled={withdrawSubmitting || balance < 10000}
              className={`mt-6 w-full h-11 rounded-full text-[13px] font-medium disabled:opacity-50 cursor-pointer ${
                isDark ? "bg-white text-[#111214]" : "bg-[#111214] text-white"
              }`}
            >
              {withdrawSubmitting ? "Mengirim pengajuan..." : `Ajukan pencairan ke ${withdrawBank}`}
            </button>
          </aside>
        </div>
      )}

      <UserProfileModal
        open={profileModalOpen}
        profile={user}
        onClose={() => setProfileModalOpen(false)}
        onSaved={(savedProfile: EditableUserProfile) => {
          setUser(savedProfile);
          try {
            const raw = window.localStorage.getItem("bekas_user_session");
            const existing = raw ? JSON.parse(raw) : {};
            window.localStorage.setItem(
              "bekas_user_session",
              JSON.stringify({
                ...existing,
                name: savedProfile.name,
                city: savedProfile.city,
                email: savedProfile.email ?? null,
                phone: savedProfile.phone ?? null,
                avatar_url: savedProfile.avatarUrl ?? "",
              })
            );
          } catch {
            // Keep the dashboard session alive if local storage is unavailable.
          }
          emitStoreSync();
          notify("Profil berhasil diperbarui");
        }}
      />

      {/* Minimal Floating Pill Toast */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-[110] px-5 py-2.5 rounded-full text-[12.5px] font-medium shadow-2xl animate-[toastIn_0.25s_ease-out] ${
            isDark
              ? "bg-white text-[#111214]"
              : "bg-[#111214] text-white"
          }`}
        >
          {toast}
        </div>
      )}
    </div>
  );
}
