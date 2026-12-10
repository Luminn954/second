"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Lenis from "lenis";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import Preloader from "@/components/Preloader";
import PageTransitionOverlay, {
  ShutterPhase,
} from "@/components/PageTransitionOverlay";
import AdaptiveHeader from "@/components/AdaptiveHeader";
import HeroSection from "@/components/HeroSection";
import ManifestoMarquee from "@/components/ManifestoMarquee";
import KeyFactsSection from "@/components/KeyFactsSection";
import FeaturedShowcase from "@/components/FeaturedShowcase";
import EcosystemMonolith from "@/components/EcosystemMonolith";
import UserStoriesSection from "@/components/UserStoriesSection";
import CuratedMotionSection from "@/components/CuratedMotionSection";
import ScanlineFooter from "@/components/ScanlineFooter";
import CartDrawer from "@/components/CartDrawer";
import { NegoModal, SellModal } from "@/components/InteractiveModals";
import { FEATURED_LISTINGS, MarketplaceListing } from "@/data/marketplace";
import { INITIAL_SELLER_LISTINGS, SellerListingItem } from "@/data/dashboard";
import {
  CART_STORAGE_KEY,
  CartEntry,
  readStoredCart,
  toCartEntry,
  writeStoredCart,
} from "@/lib/cartStorage";
import {
  DEFAULT_SOLD_ENTRIES,
  EMPTY_SOLD_REGISTRY,
  SOLD_STORAGE_KEY,
  SoldRegistry,
  isItemSold,
  mergeSoldItems,
  readSoldRegistry,
} from "@/lib/soldStorage";
import {
  BALANCE_STORAGE_KEY,
  DashboardTarget,
  INITIAL_BALANCE,
  LISTINGS_STORAGE_KEY,
  REMOTE_CATALOG_KEY,
  SAVED_STORAGE_KEY,
  STORE_SYNC_EVENT,
  USER_SESSION_KEY,
  buildCombinedCatalog,
  readBalance,
  readListings,
  readSavedIds,
  readUserSession,
  setDashboardTarget,
  toggleSavedIdInStore,
} from "@/lib/appStore";
import {
  connectBackendRealtimeSync,
  hydrateAllFromBackend,
  syncAddToCartToBackend,
  syncRemoveCartToBackend,
} from "@/lib/backendSync";

gsap.registerPlugin(ScrollTrigger);

export default function HomePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [polarity, setPolarity] = useState<"dark" | "light">("dark");
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedListing, setSelectedListing] =
    useState<MarketplaceListing | null>(null);
  const [sellModalOpen, setSellModalOpen] = useState(false);
  const [cart, setCart] = useState<CartEntry[]>([]);
  const [sellerListings, setSellerListings] = useState<SellerListingItem[]>(INITIAL_SELLER_LISTINGS);
  const [savedIds, setSavedIds] = useState<string[]>(["lst-01", "lst-03"]);
  const [balance, setBalance] = useState<number>(INITIAL_BALANCE);
  const [sellerName, setSellerName] = useState<string>("Pelapak Second");
  const [soldRegistry, setSoldRegistry] = useState<SoldRegistry>(() =>
    mergeSoldItems(EMPTY_SOLD_REGISTRY, DEFAULT_SOLD_ENTRIES)
  );
  const [cartOpen, setCartOpen] = useState(false);
  const [cartToast, setCartToast] = useState<string | null>(null);
  const cartHydratedRef = useRef(false);
  const cartToastTimer = useRef<number | null>(null);
  const [shutterPhase, setShutterPhase] = useState<ShutterPhase>("idle");

  const showCartToast = useCallback((msg: string) => {
    setCartToast(msg);
    if (cartToastTimer.current) window.clearTimeout(cartToastTimer.current);
    cartToastTimer.current = window.setTimeout(() => setCartToast(null), 2600);
  }, []);

  const hasActiveAccount = useCallback(() => {
    if (typeof window === "undefined") return false;
    try {
      const raw = window.localStorage.getItem("bekas_user_session");
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      return Boolean(parsed && (parsed.username || parsed.name));
    } catch {
      return false;
    }
  }, []);

  const syncAllFromStore = useCallback(() => {
    const sold = readSoldRegistry();
    const sess = readUserSession();
    const active = Boolean(sess && (sess.username || sess.name));
    setSoldRegistry(sold);
    setSellerListings(readListings());
    setSavedIds(readSavedIds());
    setBalance(readBalance());
    setIsLoggedIn(active);
    if (!active) setCartOpen(false);
    if (sess?.name) setSellerName(sess.name);
    setCart(readStoredCart().filter((x) => !isItemSold(sold, x)));
  }, []);

  useEffect(() => {
    syncAllFromStore();
    cartHydratedRef.current = true;
    void hydrateAllFromBackend();
    const stopWs = connectBackendRealtimeSync();
    const watchedKeys = new Set([
      SOLD_STORAGE_KEY,
      CART_STORAGE_KEY,
      LISTINGS_STORAGE_KEY,
      REMOTE_CATALOG_KEY,
      SAVED_STORAGE_KEY,
      BALANCE_STORAGE_KEY,
      USER_SESSION_KEY,
    ]);
    const onStorageOrSync = (e: Event) => {
      if (e instanceof StorageEvent && e.key && !watchedKeys.has(e.key)) {
        return;
      }
      syncAllFromStore();
    };
    const onFocusSync = () => {
      syncAllFromStore();
      void hydrateAllFromBackend();
    };
    window.addEventListener("storage", onStorageOrSync);
    window.addEventListener(STORE_SYNC_EVENT, onStorageOrSync);
    window.addEventListener("focus", onFocusSync);
    return () => {
      stopWs();
      window.removeEventListener("storage", onStorageOrSync);
      window.removeEventListener(STORE_SYNC_EVENT, onStorageOrSync);
      window.removeEventListener("focus", onFocusSync);
    };
  }, [syncAllFromStore]);

  const showcaseItems = buildCombinedCatalog(
    sellerListings,
    FEATURED_LISTINGS,
    soldRegistry,
    sellerName
  );

  const handleToggleSave = useCallback(
    (id: string) => {
      const next = toggleSavedIdInStore(id);
      setSavedIds(next);
      showCartToast(
        next.includes(id)
          ? "Disimpan ke Favorit Dasbor"
          : "Dihapus dari Favorit"
      );
    },
    [showCartToast]
  );

  useEffect(() => {
    if (!cartHydratedRef.current) return;
    writeStoredCart(cart);
  }, [cart]);

  const handleAddToCart = useCallback(
    (item: MarketplaceListing) => {
      if (!hasActiveAccount()) {
        setSelectedListing(null);
        setShutterPhase("closing");
        lenisRef.current?.stop();
        try {
          window.sessionStorage.setItem("bekas_transition", "to-login");
          window.sessionStorage.setItem("bekas_post_login_intent", "cart");
        } catch {
          // ignore
        }
        setTimeout(() => {
          router.push("/login?next=cart");
        }, 680);
        return;
      }
      const exists = cart.some((x) => x.id === item.id);
      if (exists) {
        setCart((prev) =>
          prev.map((x) => (x.id === item.id ? { ...x, selected: true } : x))
        );
        setCartOpen(true);
        showCartToast("Sudah ada di keranjang — membuka keranjang");
        return;
      }
      setCart((prev) => [...prev, toCartEntry(item)]);
      void syncAddToCartToBackend(item.id);
      showCartToast(`"${item.title}" masuk keranjang`);
    },
    [cart, hasActiveAccount, router, showCartToast]
  );

  const lenisRef = useRef<Lenis | null>(null);

  // Pixel-accurate Adaptive Dark/Light Header Polarity (works cleanly with GSAP pin + Lenis)
  const updatePolarity = useCallback(() => {
    if (typeof document === "undefined") return;
    const probeX = Math.round(window.innerWidth * 0.5);
    const probeY = 36;
    const hitEls = document.elementsFromPoint(probeX, probeY);
    for (const el of hitEls) {
      if (el.closest("header")) continue;
      const section = el.closest<HTMLElement>("[data-polarity]");
      if (section) {
        const val = section.getAttribute("data-polarity");
        if (val === "light" || val === "dark") {
          setPolarity((prev) => (prev === val ? prev : val));
          return;
        }
      }
    }
  }, []);

  // Silky Lenis Smooth Scroll tightly synchronized with GSAP ScrollTrigger ticker
  useEffect(() => {
    const lenis = new Lenis({
      lerp: 0.085,
      smoothWheel: true,
      wheelMultiplier: 0.95,
      touchMultiplier: 1.5,
    });
    lenisRef.current = lenis;

    lenis.on("scroll", () => {
      ScrollTrigger.update();
      updatePolarity();
    });

    const tick = (time: number) => {
      lenis.raf(time * 1000);
    };
    gsap.ticker.add(tick);
    gsap.ticker.lagSmoothing(0);

    updatePolarity();
    window.addEventListener("scroll", updatePolarity, { passive: true });
    window.addEventListener("resize", updatePolarity);

    return () => {
      gsap.ticker.remove(tick);
      window.removeEventListener("scroll", updatePolarity);
      window.removeEventListener("resize", updatePolarity);
      lenis.destroy();
      lenisRef.current = null;
    };
  }, [updatePolarity]);

  // Lock smooth scroll while modal or cart drawer is open
  useEffect(() => {
    if (selectedListing || sellModalOpen || cartOpen) {
      lenisRef.current?.stop();
    } else {
      lenisRef.current?.start();
    }
  }, [selectedListing, sellModalOpen, cartOpen]);

  const handleOpenLogin = useCallback(
    (nextIntent?: "sell" | "dashboard" | "cart" | "chat") => {
      setShutterPhase("closing");
      lenisRef.current?.stop();
      try {
        window.sessionStorage.setItem("bekas_transition", "to-login");
        if (nextIntent) {
          window.sessionStorage.setItem("bekas_post_login_intent", nextIntent);
        } else {
          window.sessionStorage.removeItem("bekas_post_login_intent");
        }
      } catch {
        // ignore
      }
      const targetHref = nextIntent ? `/login?next=${nextIntent}` : "/login";
      setTimeout(() => {
        router.push(targetHref);
      }, 680);
    },
    [router]
  );

  // Sync guest / logged-in status on mount & storage changes
  useEffect(() => {
    const sync = () => setIsLoggedIn(hasActiveAccount());
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener("focus", sync);
    return () => {
      window.removeEventListener("storage", sync);
      window.removeEventListener("focus", sync);
    };
  }, [hasActiveAccount]);

  const handleCloseCart = useCallback(() => {
    setCartOpen(false);
  }, []);

  const handleOpenCart = useCallback(() => {
    if (!hasActiveAccount()) {
      handleOpenLogin("cart");
      return;
    }
    setCartOpen(true);
  }, [hasActiveAccount, handleOpenLogin]);

  const handleRequestSell = useCallback(() => {
    if (!hasActiveAccount()) {
      handleOpenLogin("sell");
      return;
    }
    setSellModalOpen(true);
  }, [hasActiveAccount, handleOpenLogin]);

  // Open Sell modal or Keranjang automatically when returning from /login with ?sell=1 or ?cart=1
  useEffect(() => {
    if (typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("sell") === "1") {
      window.history.replaceState({}, "", "/");
      if (hasActiveAccount()) {
        setSellModalOpen(true);
      } else {
        handleOpenLogin("sell");
      }
    } else if (params.get("cart") === "1") {
      window.history.replaceState({}, "", "/");
      if (hasActiveAccount()) {
        setCartOpen(true);
      } else {
        handleOpenLogin("cart");
      }
    }
  }, [hasActiveAccount, handleOpenLogin]);

  // Seamless shutter reveal when returning from /login -> /
  useEffect(() => {
    try {
      if (window.sessionStorage.getItem("bekas_home_reveal") === "1") {
        window.sessionStorage.removeItem("bekas_home_reveal");
        setShutterPhase("revealing");
      }
    } catch {
      // ignore
    }
  }, []);

  const handleOpenDashboard = useCallback(
    (target?: DashboardTarget) => {
      if (!hasActiveAccount()) {
        handleOpenLogin("dashboard");
        return;
      }
      if (target && (target.tab || target.txSub || target.threadId || target.focusId)) {
        setDashboardTarget({
          tab: target.tab,
          txSub: target.txSub,
          threadId: target.threadId,
          focusId: target.focusId,
        });
      }
      setShutterPhase("closing");
      lenisRef.current?.stop();
      try {
        window.sessionStorage.setItem("bekas_transition", "to-dashboard");
      } catch {
        // ignore
      }
      setTimeout(() => {
        router.push("/dashboard");
      }, 680);
    },
    [hasActiveAccount, handleOpenLogin, router]
  );

  const handleNavigate = useCallback((target: string) => {
    const el = document.querySelector(target);
    if (!el) return;
    if (lenisRef.current) {
      lenisRef.current.scrollTo(el as HTMLElement, {
        duration: 1.25,
        easing: (t) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      });
    } else {
      el.scrollIntoView({ behavior: "smooth" });
    }
  }, []);

  return (
    <main className="relative w-full min-h-screen bg-[#040508]">
      <Preloader onComplete={() => setReady(true)} />
      <PageTransitionOverlay
        phase={shutterPhase}
        wordmark="SECOND®"
        onRevealDone={() => setShutterPhase("idle")}
      />

      <AdaptiveHeader
        polarity={polarity}
        cartCount={isLoggedIn ? cart.length : 0}
        onOpenCart={handleOpenCart}
        onOpenSellModal={handleRequestSell}
        onOpenLogin={() => handleOpenLogin()}
        onOpenAccount={() => handleOpenDashboard()}
        onNavigate={handleNavigate}
      />

      <div
        className={
          shutterPhase === "closing"
            ? "transition-all duration-500 ease-[cubic-bezier(0.77,0,0.175,1)] scale-[0.975] opacity-60 origin-center"
            : ""
        }
      >

      <HeroSection
        ready={ready}
        searchQuery={searchQuery}
        onSearch={(query) => {
          setSearchQuery(query.trim());
          handleNavigate("#katalog");
        }}
        onExploreCatalog={() => handleNavigate("#katalog")}
        onOpenSellModal={handleRequestSell}
      />

      <ManifestoMarquee onNavigate={handleNavigate} />

      <KeyFactsSection />

      <FeaturedShowcase
        searchQuery={searchQuery}
        items={showcaseItems}
        cartIds={isLoggedIn ? cart.map((x) => x.id) : []}
        savedIds={savedIds}
        soldRegistry={soldRegistry}
        onAddToCart={handleAddToCart}
        onToggleSave={handleToggleSave}
        onClearSearch={() => setSearchQuery("")}
        onSelectListing={(item) => setSelectedListing(item)}
        onOpenSellModal={handleRequestSell}
      />

      <EcosystemMonolith onNavigate={handleNavigate} />

      <UserStoriesSection onOpenSellModal={handleRequestSell} />

      <CuratedMotionSection
        soldRegistry={soldRegistry}
        onSelectListing={(item) => setSelectedListing(item)}
        onExploreCatalog={() => handleNavigate("#katalog")}
      />

      <ScanlineFooter
        onOpenSellModal={handleRequestSell}
        onOpenLogin={() => handleOpenLogin()}
        onOpenDashboard={isLoggedIn ? () => handleOpenDashboard() : undefined}
        onExploreCatalog={() => handleNavigate("#katalog")}
      />
      </div>

      <NegoModal
        listing={selectedListing}
        inCart={
          isLoggedIn && selectedListing
            ? cart.some((x) => x.id === selectedListing.id)
            : false
        }
        saved={
          selectedListing ? savedIds.includes(selectedListing.id) : false
        }
        isLoggedIn={isLoggedIn}
        balance={balance}
        onAddToCart={handleAddToCart}
        onToggleSave={handleToggleSave}
        onOpenCart={handleOpenCart}
        onRequireLogin={(intent) => handleOpenLogin(intent || "dashboard")}
        onOpenDashboardTarget={(target) => handleOpenDashboard(target)}
        onDealComplete={(msg) => {
          syncAllFromStore();
          showCartToast(msg);
        }}
        onClose={() => setSelectedListing(null)}
      />

      <CartDrawer
        open={cartOpen && isLoggedIn}
        items={cart}
        isLoggedIn={isLoggedIn}
        balance={balance}
        onClose={handleCloseCart}
        onToggleItem={(id) =>
          setCart((prev) =>
            prev.map((x) => (x.id === id ? { ...x, selected: !x.selected } : x))
          )
        }
        onToggleAll={() => {
          const allSel = cart.length > 0 && cart.every((x) => x.selected);
          setCart((prev) => prev.map((x) => ({ ...x, selected: !allSel })));
        }}
        onUpdateNote={(id, note) =>
          setCart((prev) => prev.map((x) => (x.id === id ? { ...x, note } : x)))
        }
        onRemoveItem={(id) => {
          setCart((prev) => prev.filter((x) => x.id !== id));
          void syncRemoveCartToBackend(id);
          showCartToast("Barang dihapus dari keranjang");
        }}
        onClearAll={() => {
          cart.forEach((it) => void syncRemoveCartToBackend(it.id));
          setCart([]);
          showCartToast("Keranjang dikosongkan");
        }}
        onSelectForNego={(item) => setSelectedListing(item)}
        onExploreCatalog={() => handleNavigate("#katalog")}
        onRequireLogin={() => {
          setCartOpen(false);
          handleOpenLogin("dashboard");
        }}
        onOpenDashboard={() =>
          handleOpenDashboard({ tab: "transaksi", txSub: "pesanan" })
        }
        onCheckoutSelected={(_ids, summaryText) => {
          syncAllFromStore();
          showCartToast(
            summaryText || "Pembayaran berhasil • iklan barang terjual otomatis dihapus"
          );
        }}
      />

      <SellModal
        open={sellModalOpen}
        onPublished={(itemTitle) => {
          syncAllFromStore();
          showCartToast(`"${itemTitle}" tayang di Katalog & Toko Saya`);
        }}
        onViewInDashboard={() => handleOpenDashboard({ tab: "toko" })}
        onClose={() => setSellModalOpen(false)}
      />

      {cartToast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[95] px-4 py-2.5 rounded-full bg-[#111317] text-white border border-white/15 shadow-2xl text-[12.5px] font-medium flex items-center gap-2.5"
        >
          <span>{cartToast}</span>
          <button
            type="button"
            onClick={() => {
              setCartToast(null);
              handleOpenCart();
            }}
            className="text-[#ff6b52] hover:underline font-mono text-[10px] uppercase tracking-[0.08em] cursor-pointer"
          >
            Buka
          </button>
        </div>
      )}
    </main>
  );
}
