import React, { useState, useRef, useEffect } from 'react';
import LegalPage, { LegalRoute } from './LegalPage';
import { supabase } from './supabaseClient';

type Screen = 'storefront' | 'catalog' | 'pricing' | 'luckydip' | 'about' | 'contact' | 'signin' | 'membership' | 'admin' | 'superadmin' | 'legal';
type UserRole = 'free' | 'vip' | 'expired';
type PriceFilter = string;
type SortOption = 'latest' | 'price-asc' | 'price-desc' | 'discount-desc';

interface Deal {
  id: number;
  sku: string;
  title: string;
  category: string;
  categoryId: string;
  brand: string;
  store: string;
  storeIcon: string;
  price: string;
  numeric_price: number;
  original: string;
  discount: string;
  icon: string;
  imageUrl?: string;
  image_path?: string;
  rating: number;
  description: string;
  merchantUrl: string;
  hide_for_free?: number | boolean;
  isVipLocked?: boolean;
}

export default function App() {
  const [currentScreen, setCurrentScreen] = useState<Screen>('storefront');
  const [userRole, setUserRole] = useState<UserRole>('free');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategoryFilter, setActiveCategoryFilter] = useState('all');
  const [activePriceFilter, setActivePriceFilter] = useState<PriceFilter>('all');
  const [activeSortOption, setActiveSortOption] = useState<SortOption>('latest');
  const [selectedProduct, setSelectedProduct] = useState<Deal | null>(null);
  const [purchasingPlan, setPurchasingPlan] = useState<{ id: string; name: string; price: string; numericPrice: number; duration: string; days: number; entries: number } | null>(null);
  const [pendingPlanAfterAuth, setPendingPlanAfterAuth] = useState<{ id: string; name: string; price: string; numericPrice: number; duration: string; days: number; entries: number } | null>(() => {
    try {
      const raw = sessionStorage.getItem('osg_pending_plan');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [custName, setCustName] = useState('');
  const [custEmail, setCustEmail] = useState('');
  const [custPhone, setCustPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'upi' | 'card' | 'netbanking'>('upi');
  const [upiId, setUpiId] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [paymentSuccess, setPaymentSuccess] = useState(false);
  const [isProcessingPayment, setIsProcessingPayment] = useState(false);
  const [paymentError, setPaymentError] = useState('');

  const DEFAULT_VIP_PLANS = [
    { id: 'one-month', name: '1 Month VIP', badge: 'Starter Plan', price: 99, duration: '30 Days', days: 30, entries: 1 },
    { id: 'three-month', name: '3 Months VIP', badge: 'Value Pass', price: 199, duration: '90 Days', days: 90, entries: 2 },
    { id: 'six-month', name: '6 Months VIP', badge: 'Best Seller', price: 299, duration: '6 Calendar Months', days: 180, entries: 3 },
    { id: 'annual', name: '1 Year VIP', badge: 'Maximum Value', price: 399, duration: '12 Calendar Months', days: 365, entries: 5 },
  ];
  const [vipPlans, setVipPlans] = useState(DEFAULT_VIP_PLANS);
  const [publicCoupons, setPublicCoupons] = useState<Array<{
    id: number;
    code: string;
    discount_type: 'percent' | 'flat';
    discount_value: number;
    applicable_plan: string;
    description?: string;
  }>>([]);
  const [couponInput, setCouponInput] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{
    code: string;
    discountAmount: number;
    finalAmount: number;
    originalAmount: number;
    discountType: string;
    discountValue: number;
  } | null>(null);
  const [couponStatusMsg, setCouponStatusMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isValidatingCoupon, setIsValidatingCoupon] = useState(false);
  const [preselectedCouponCode, setPreselectedCouponCode] = useState('');
  const [activeMembership, setActiveMembership] = useState<{
    membershipId: string;
    plan: string;
    planName?: string;
    amountPaid: number;
    activatedAt: string;
    expiresAt: string;
    paymentId: string;
    luckyDipEntries: number;
    status: 'active' | 'expired';
  } | null>(null);
  const [paymentHistory, setPaymentHistory] = useState<Array<{
    id: string;
    plan: string;
    amount: string;
    date: string;
    method: string;
    status: string;
  }>>([]);
  const [showVipPopup, setShowVipPopup] = useState(false);
  const [popupDismissed, setPopupDismissed] = useState(false);
  const [activePolicy, setActivePolicy] = useState<{ title: string; body: string } | null>(null);
  const [legalRoute, setLegalRoute] = useState<LegalRoute>('privacy-policy');


  const [authMode, setAuthMode] = useState<'login' | 'signup'>('login');
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authUsername, setAuthUsername] = useState('');
  const [authPhone, setAuthPhone] = useState('');
  const [authShowPassword, setAuthShowPassword] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [loggedInUser, setLoggedInUser] = useState<{ username: string; email: string; phone?: string; avatarUrl?: string } | null>(null);
  const [profileDropdownOpen, setProfileDropdownOpen] = useState(false);
  const [showEditDetailsModal, setShowEditDetailsModal] = useState(false);
  const [editUsername, setEditUsername] = useState('');
  const [editEmail, setEditEmail] = useState('');
  const [editPhone, setEditPhone] = useState('');

  // Sync Supabase Google OAuth session & auth state listener
  useEffect(() => {
    const syncGoogleUserToApp = (user: any, shouldRedirectToHome = false) => {
      if (!user) return;
      const email = user.email || '';
      const username =
        user.user_metadata?.full_name ||
        user.user_metadata?.name ||
        (email ? email.split('@')[0] : 'Google User');
      const phone = user.phone || user.user_metadata?.phone || '';
      const avatarUrl = user.user_metadata?.avatar_url || user.user_metadata?.picture || '';

      setLoggedInUser({ username, email, phone, avatarUrl });
      setGoogleLoading(false);

      if (email && !sessionStorage.getItem(`osg_google_synced_${email}`)) {
        sessionStorage.setItem(`osg_google_synced_${email}`, '1');
        fetch('/api/v1/users/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            username,
            email,
            phone,
            role: 'Registered Member',
            auth_provider: 'Google Login',
          }),
        }).catch(() => {});
      }

      if (shouldRedirectToHome) {
        setCurrentScreen(prev => (prev === 'signin' ? 'storefront' : prev));
        if (window.location.hash.includes('access_token') || window.location.search.includes('code=')) {
          window.history.replaceState({}, document.title, window.location.pathname);
        }
      }
    };

    // Surface OAuth redirect errors if any
    const params = new URLSearchParams(window.location.search);
    const oauthError = params.get('error_description') || params.get('error');
    if (oauthError) {
      alert(`Google Sign-In error: ${oauthError}`);
      window.history.replaceState({}, document.title, window.location.pathname);
    }

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (session?.user) {
        syncGoogleUserToApp(session.user, true);
      }
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((event, session) => {
      if (session?.user && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION' || event === 'TOKEN_REFRESHED' || event === 'USER_UPDATED')) {
        syncGoogleUserToApp(session.user, event === 'SIGNED_IN');
      } else if (event === 'SIGNED_OUT') {
        setLoggedInUser(null);
      }
    });

    return () => {
      authListener.subscription.unsubscribe();
    };
  }, []);

  // Keep user role synced with real backend membership:
  // Before/on fresh login -> 'free' (no demo unlock); returning VIP users -> load purchased plan
  useEffect(() => {
    if (!loggedInUser) {
      setUserRole('free');
      setActiveMembership(null);
      return;
    }
    const email = loggedInUser.email?.trim();
    if (!email) {
      setUserRole('free');
      return;
    }
    let cancelled = false;
    fetch(`/api/v1/vip/status?email=${encodeURIComponent(email)}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (cancelled || !data?.success) return;
        if (data.role === 'vip' && data.membership) {
          setUserRole('vip');
          setActiveMembership({
            membershipId: data.membership.membershipId,
            plan: data.membership.plan,
            planName: data.membership.planName,
            amountPaid: Number(data.membership.amountPaid || 0),
            activatedAt: data.membership.activatedAt || '',
            expiresAt: data.membership.expiresAt || '',
            paymentId: data.membership.membershipId,
            luckyDipEntries: Number(data.membership.luckyDipEntries || 1),
            status: 'active'
          });
        } else if (data.role === 'expired' && data.membership) {
          setUserRole('expired');
          setActiveMembership({
            membershipId: data.membership.membershipId,
            plan: data.membership.plan,
            planName: data.membership.planName,
            amountPaid: Number(data.membership.amountPaid || 0),
            activatedAt: data.membership.activatedAt || '',
            expiresAt: data.membership.expiresAt || '',
            paymentId: data.membership.membershipId,
            luckyDipEntries: Number(data.membership.luckyDipEntries || 0),
            status: 'expired'
          });
        } else {
          setUserRole('free');
          setActiveMembership(null);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loggedInUser?.email]);

  const handleGoogleSignIn = async () => {
    try {
      setGoogleLoading(true);
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin,
          queryParams: {
            access_type: 'offline',
            prompt: 'select_account',
          },
        },
      });
      if (error) {
        alert(`Google Sign-In failed: ${error.message}`);
        setGoogleLoading(false);
      }
    } catch (err: any) {
      alert(`Google Sign-In error: ${err?.message || 'Unable to connect to Google authentication.'}`);
      setGoogleLoading(false);
    }
  };

  const renderGoogleSignInSection = () => (
    <>
      <div className="relative flex py-2 items-center">
        <div className="flex-grow border-t border-slate-200"></div>
        <span className="flex-shrink mx-3 text-slate-400 text-xs">Or</span>
        <div className="flex-grow border-t border-slate-200"></div>
      </div>

      <button
        type="button"
        disabled={googleLoading}
        onClick={handleGoogleSignIn}
        className="w-full py-3 px-4 rounded-xl font-bold text-slate-700 bg-white hover:bg-slate-50 border border-slate-300 shadow-sm active:scale-[0.99] transition duration-150 text-sm flex items-center justify-center gap-2.5 disabled:opacity-60 disabled:cursor-not-allowed"
      >
        <svg className="w-5 h-5" viewBox="0 0 24 24">
          <path fill="#4285F4" d="M23.745 12.27c0-.79-.07-1.54-.19-2.27h-11.3v4.51h6.47c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.54-5.17 3.54-8.97z" />
          <path fill="#34A853" d="M12.255 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96h-3.98v3.14C3.515 21.3 7.565 24 12.255 24z" />
          <path fill="#FBBC05" d="M5.535 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62h-3.98a11.98 11.98 0 000 10.76l3.98-3.14z" />
          <path fill="#EA4335" d="M12.255 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C18.205 1.19 15.495 0 12.255 0 7.565 0 3.515 2.7 1.555 6.62l3.98 3.14c.95-2.85 3.6-4.96 6.72-4.96z" />
        </svg>
        <span>{googleLoading ? 'Connecting to Google...' : 'Sign in with Google'}</span>
      </button>
    </>
  );

  // Handle direct browser URL navigation and browser back/forward buttons
  useEffect(() => {
    const handleLocationChange = () => {
      const path = window.location.pathname.replace(/^\//, '');
      if (path === 'privacy-policy' || path === 'terms-and-conditions' || path === 'returns-and-refunds' || path === 'lucky-dip-rules' || path === 'affiliate-disclosure') {
        setLegalRoute(path as LegalRoute);
        setCurrentScreen('legal');
      } else if (path === 'catalog' || path === 'deals') {
        setCurrentScreen('catalog');
      } else if (path === 'about') {
        setCurrentScreen('about');
      } else if (path === 'luckydip') {
        setCurrentScreen('luckydip');
      } else if (path === 'contact') {
        setCurrentScreen('contact');
      } else if (path === 'pricing' || path === 'vip') {
        setCurrentScreen('pricing');
      }
    };

    handleLocationChange();
    window.addEventListener('popstate', handleLocationChange);
    return () => window.removeEventListener('popstate', handleLocationChange);
  }, []);

  const navigateToLegal = (route: LegalRoute) => {
    setLegalRoute(route);
    setCurrentScreen('legal');
    window.history.pushState(null, '', `/${route}`);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const navigateToScreen = (screen: Screen, urlPath?: string) => {
    setCurrentScreen(screen);
    if (urlPath) {
      window.history.pushState(null, '', urlPath);
    } else if (screen === 'storefront') {
      window.history.pushState(null, '', '/');
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  
  // Give Away State & 3-Monthly Submission Tracking
  const [luckyDipName, setLuckyDipName] = useState('');
  const [luckyDipEmail, setLuckyDipEmail] = useState('');
  const [luckyDipPhone, setLuckyDipPhone] = useState('');
  const [luckyDipCity, setLuckyDipCity] = useState('');
  const [selectedGiveawayProduct, setSelectedGiveawayProduct] = useState('iphone16');
  const [giveawayMonthEntriesCount, setGiveawayMonthEntriesCount] = useState(0);
  const [luckyDipSuccessModal, setLuckyDipSuccessModal] = useState<any | null>(null);

  // 3 Featured Monthly Giveaway Products (dynamically synced from SuperAdmin / API)
  const DEFAULT_GIVEAWAY_PRODUCTS = [
    {
      id: 'iphone16',
      title: 'Apple iPhone 16 Pro Max',
      specs: '256GB • Desert Titanium • Official Apple Warranty',
      value: '₹1,44,900',
      badge: 'GRAND PRIZE #1',
      icon: '📱',
      image: '/assets/hero/iphone16.png'
    },
    {
      id: 'ps5',
      title: 'Sony PlayStation 5 Console',
      specs: '1TB SSD • DualSense Wireless Controller • Horizon Bundle',
      value: '₹54,990',
      badge: 'GRAND PRIZE #2',
      icon: '🎮',
      image: '/assets/hero/ps5.png'
    },
    {
      id: 'dyson',
      title: 'Dyson Airwrap Multi-Styler Complete',
      specs: 'Copper/Nickel Edition • Special Storage Case',
      value: '₹49,900',
      badge: 'GRAND PRIZE #3',
      icon: '✨',
      image: '/assets/hero/dyson.png'
    }
  ];
  const [monthlyGiveawayProducts, setMonthlyGiveawayProducts] = useState(DEFAULT_GIVEAWAY_PRODUCTS);
  const [luckyDipEntries, setLuckyDipEntries] = useState<any[]>([]);

  useEffect(() => {
    const fetchGiveawayProducts = () => {
      fetch('/api/v1/giveaway-products')
        .then(res => res.json())
        .then(data => {
          if (data && data.success && Array.isArray(data.data) && data.data.length > 0) {
            setMonthlyGiveawayProducts(
              data.data.map((item: any, idx: number) => ({
                id: item.id || DEFAULT_GIVEAWAY_PRODUCTS[idx]?.id || `prize-${idx + 1}`,
                title: item.title || DEFAULT_GIVEAWAY_PRODUCTS[idx]?.title || 'Giveaway Prize',
                specs: item.specs || '',
                value: item.value || '₹0',
                badge: item.badge || `GRAND PRIZE #${idx + 1}`,
                icon: item.icon || DEFAULT_GIVEAWAY_PRODUCTS[idx]?.icon || '🎁',
                image: item.image || DEFAULT_GIVEAWAY_PRODUCTS[idx]?.image || '/assets/hero/iphone16.png'
              }))
            );
          }
        })
        .catch(() => {});
    };
    fetchGiveawayProducts();
    window.addEventListener('focus', fetchGiveawayProducts);
    return () => window.removeEventListener('focus', fetchGiveawayProducts);
  }, [currentScreen]);

  const featuredScrollRef = useRef<HTMLDivElement>(null);

  // Animated 3D Hero Product Showcase with Uploaded Images
  const heroProducts = [
    {
      id: 'iphone',
      prizeNumber: 'PRIZE 01 / 05',
      title: 'Apple iPhone 16 Pro',
      tagline: 'Grade 5 Titanium & A18 Pro Chip',
      badge: 'WEEKLY FLAGSHIP PRIZE',
      image: '/assets/hero/iphone16.png',
      accent: 'from-rose-500/30 via-red-900/40 to-amber-500/20',
      glow: 'rgba(229, 9, 20, 0.45)',
      specs: '256GB • Deep Garnet Titanium • 48MP Fusion'
    },
    {
      id: 'ps5',
      prizeNumber: 'PRIZE 02 / 05',
      title: 'Sony PlayStation 5 with DualSense',
      tagline: 'Ultra-High Speed SSD & Ray Tracing',
      badge: 'HOT GAMING PRIZE',
      image: '/assets/hero/ps5.png',
      accent: 'from-blue-600/30 via-indigo-900/40 to-cyan-500/20',
      glow: 'rgba(37, 99, 235, 0.45)',
      specs: '1TB SSD • Wireless Controller • 4K 120Hz'
    },
    {
      id: 'voucher',
      prizeNumber: 'PRIZE 03 / 05',
      title: 'Amazon ₹50,000 Gift Voucher',
      tagline: 'Spend on Any Tech & Electronics',
      badge: 'INSTANT SHOPPING REWARD',
      image: '/assets/hero/amazon_voucher.png',
      accent: 'from-amber-500/30 via-yellow-900/40 to-orange-500/20',
      glow: 'rgba(245, 158, 11, 0.45)',
      specs: 'Instant Digital Code • 1 Year Validity'
    },
    {
      id: 'dyson',
      prizeNumber: 'PRIZE 04 / 05',
      title: 'Dyson Airwrap Multi-Styler Complete',
      tagline: 'Coanda Air Styling with Zero Heat Damage',
      badge: 'PREMIUM LIFESTYLE TECH',
      image: '/assets/hero/dyson.png',
      accent: 'from-pink-500/30 via-rose-900/40 to-purple-500/20',
      glow: 'rgba(236, 72, 153, 0.45)',
      specs: 'Copper/Nickel Edition • 6 Re-engineered Barrels'
    },
    {
      id: 'mystery',
      prizeNumber: 'PRIZE 05 / 05',
      title: 'VIP Mystery Flagship Gift Box',
      tagline: 'Curated Premium Gadget Surprise Box',
      badge: 'MEMBERS SPECIAL BONUS',
      image: '/assets/hero/red-gift-box.png',
      accent: 'from-red-600/30 via-amber-700/40 to-yellow-500/20',
      glow: 'rgba(212, 175, 55, 0.5)',
      specs: 'Hand-Selected Luxury Tech • VIP Guaranteed Value'
    }
  ];

  const [heroIndex, setHeroIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);

  // Auto rotation every 2 seconds
  useEffect(() => {
    const interval = setInterval(() => {
      setHeroIndex(prev => (prev + 1) % heroProducts.length);
    }, 2000);
    return () => clearInterval(interval);
  }, [heroProducts.length]);

  const POLICIES_CONTENT = {
    privacy: {
      title: 'Privacy Policy (DPDP Act 2023 Compliant)',
      body: 'One Stop Gadgets is committed to protecting your personal data in accordance with the Digital Personal Data Protection Act 2023. We collect minimal personal identifiers strictly necessary for VIP subscription access, deal notifications, and provably fair lucky dip entry verification. We never sell, rent, or share personal contact data with third-party telemarketers. All stored tokens utilize 256-bit encryption.'
    },
    terms: {
      title: 'Terms & Conditions',
      body: 'Welcome to One Stop Gadgets. By accessing this platform and participating in our curated deals directory or provably fair giveaways, you agree to comply with our platform terms. Deal prices, cashback offers, and merchant allocations are managed in real-time and subject to partner merchant availability (Amazon India, Flipkart, etc.).'
    },
    returns: {
      title: 'Returns & Refunds Policy',
      body: 'VIP Memberships: We offer a 7-day satisfaction guarantee on 6-Month and Annual VIP Passes if no secret vouchers or gift entries have been redeemed.\n\nPhysical Products: Physical gadgets purchased via partner merchant affiliate links (Amazon, Flipkart) follow the respective merchants official return and replacement policies.'
    },
    provablyFair: {
      title: 'Provably Fair Draw Rules & Cryptographic Auditing',
      body: 'Our weekly tech giveaways operate on open cryptographic principles using SHA-256 hash generation. Prior to each round, a secure server seed hash is published. Winning ticket selection combines the client seed and block header timestamp, guaranteeing zero administrative manipulation.'
    },
    affiliate: {
      title: 'Affiliate & Merchant Disclosure',
      body: 'One Stop Gadgets is a participant in verified affiliate associate programs including the Amazon Services LLC Associates Program and Flipkart Affiliate Network. When you purchase deals through verified partner links on our website, we may earn an affiliate commission at no extra cost to you.'
    }
  };

  const showPolicyModal = (type: 'privacy' | 'terms' | 'returns' | 'provablyFair' | 'affiliate') => {
    setActivePolicy(POLICIES_CONTENT[type]);
  };

  // Automatic 5-second VIP Packages popup for non-VIP visitors (once per session)
  useEffect(() => {
    if (userRole === 'vip' || popupDismissed) return;
    const timer = setTimeout(() => {
      setShowVipPopup(true);
    }, 5000);
    return () => clearTimeout(timer);
  }, [userRole, popupDismissed]);

  // Allow closing popup via Escape key
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && showVipPopup) {
        setShowVipPopup(false);
        setPopupDismissed(true);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showVipPopup]);

  // Fetch live editable VIP plans & public coupons from SuperAdmin API
  useEffect(() => {
    const fetchPlansAndCoupons = () => {
      fetch('/api/v1/vip-plans')
        .then(res => res.json())
        .then(data => {
          if (data && data.success && Array.isArray(data.data) && data.data.length > 0) {
            setVipPlans(
              data.data.map((p: any) => ({
                id: p.id,
                name: p.name,
                badge: p.badge || 'VIP PASS',
                price: Number(p.price) || 99,
                duration: p.duration || `${p.days || 30} Days`,
                days: Number(p.days) || 30,
                entries: Number(p.entries) || 1
              }))
            );
          }
        })
        .catch(() => {});

      fetch('/api/v1/coupons?active=1')
        .then(res => res.json())
        .then(data => {
          if (data && data.success && Array.isArray(data.data)) {
            setPublicCoupons(data.data);
          }
        })
        .catch(() => {});
    };
    fetchPlansAndCoupons();
    window.addEventListener('focus', fetchPlansAndCoupons);
    return () => window.removeEventListener('focus', fetchPlansAndCoupons);
  }, [currentScreen]);

  const getPlan = (id: 'one-month' | 'three-month' | 'six-month' | 'annual') => {
    return vipPlans.find(p => p.id === id) || DEFAULT_VIP_PLANS.find(p => p.id === id)!;
  };

  const applyCouponCode = async (rawCode?: string, planIdOverride?: string) => {
    const targetPlanId = planIdOverride || purchasingPlan?.id;
    const code = (rawCode !== undefined ? rawCode : couponInput).trim().toUpperCase();
    if (!code || !targetPlanId) return;

    setCouponInput(code);
    setIsValidatingCoupon(true);
    setCouponStatusMsg(null);
    try {
      const res = await fetch('/api/v1/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code, planId: targetPlanId })
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setAppliedCoupon({
          code: data.code,
          discountAmount: Number(data.discountAmount),
          finalAmount: Number(data.finalAmount),
          originalAmount: Number(data.originalAmount),
          discountType: data.discountType,
          discountValue: Number(data.discountValue)
        });
        setCouponStatusMsg({ type: 'success', text: data.message || `Coupon ${data.code} applied!` });
      } else {
        setAppliedCoupon(null);
        setCouponStatusMsg({ type: 'error', text: data.message || 'Invalid coupon code.' });
      }
    } catch {
      setAppliedCoupon(null);
      setCouponStatusMsg({ type: 'error', text: 'Unable to validate coupon right now.' });
    } finally {
      setIsValidatingCoupon(false);
    }
  };

  const removeAppliedCoupon = () => {
    setAppliedCoupon(null);
    setCouponInput('');
    setCouponStatusMsg(null);
  };

  const openCheckoutForPlan = (
    plan: { id: string; name: string; price: string; numericPrice: number; duration: string; days: number; entries: number },
    userOverride?: { username: string; email: string; phone?: string; avatarUrl?: string } | null
  ) => {
    setPurchasingPlan(plan);
    setPaymentSuccess(false);
    setIsProcessingPayment(false);
    setPaymentError('');
    setAppliedCoupon(null);
    setCouponStatusMsg(null);
    setCouponInput(preselectedCouponCode || '');
    if (preselectedCouponCode) {
      applyCouponCode(preselectedCouponCode, plan.id);
    }
    const activeUser = userOverride ?? loggedInUser;
    if (activeUser) {
      if (!custName && activeUser.username) setCustName(activeUser.username);
      if (!custEmail && activeUser.email) setCustEmail(activeUser.email);
      if (!custPhone && activeUser.phone) setCustPhone(activeUser.phone);
    }
  };

  const handleOpenPayment = (planId: 'one-month' | 'three-month' | 'six-month' | 'annual' | string, planName: string, price: string, numericPrice: number, duration: string, days: number, entries: number) => {
    const selectedPlan = { id: planId, name: planName, price, numericPrice, duration, days, entries };
    if (!loggedInUser) {
      setPendingPlanAfterAuth(selectedPlan);
      try {
        sessionStorage.setItem('osg_pending_plan', JSON.stringify(selectedPlan));
      } catch {}
      setShowVipPopup(false);
      setPurchasingPlan(null);
      setAuthMode('login');
      setCurrentScreen('signin');
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    openCheckoutForPlan(selectedPlan);
  };

  // Automatically open pending VIP checkout right after user logs in, signs up, or completes Google OAuth
  useEffect(() => {
    if (!loggedInUser) return;
    let planToResume = pendingPlanAfterAuth;
    if (!planToResume) {
      try {
        const raw = sessionStorage.getItem('osg_pending_plan');
        if (raw) planToResume = JSON.parse(raw);
      } catch {}
    }
    if (planToResume) {
      try { sessionStorage.removeItem('osg_pending_plan'); } catch {}
      setPendingPlanAfterAuth(null);
      setCurrentScreen('storefront');
      openCheckoutForPlan(planToResume, loggedInUser);
    }
  }, [loggedInUser, pendingPlanAfterAuth]);

  const renderAvailableCouponsBanner = () => {
    if (publicCoupons.length === 0) return null;
    return (
      <div className="max-w-4xl mx-auto p-3.5 sm:p-4 rounded-2xl bg-gradient-to-r from-emerald-50 via-amber-50 to-rose-50 border border-amber-300/80 shadow-sm text-left">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900 uppercase tracking-wider">
            <span>🎟️</span>
            <span>Active VIP Discount Coupons (Click to Copy &amp; Auto-Apply at Checkout)</span>
          </div>
          {preselectedCouponCode && (
            <span className="text-[11px] font-bold text-emerald-700 bg-emerald-100 px-2.5 py-0.5 rounded-full">
              ✓ {preselectedCouponCode} selected!
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-2">
          {publicCoupons.map(c => {
            const discountText = c.discount_type === 'flat' ? `₹${c.discount_value} OFF` : `${c.discount_value}% OFF`;
            const isSelected = preselectedCouponCode === c.code;
            return (
              <button
                type="button"
                key={c.id}
                onClick={() => {
                  setPreselectedCouponCode(c.code);
                  setCouponInput(c.code);
                  if (navigator.clipboard) navigator.clipboard.writeText(c.code).catch(() => {});
                }}
                className={`px-3 py-1.5 rounded-xl border text-xs font-bold transition flex items-center gap-2 shadow-xs ${
                  isSelected
                    ? 'bg-emerald-600 text-white border-emerald-700'
                    : 'bg-white text-slate-900 border-amber-300 hover:border-[#E50914]'
                }`}
              >
                <span className="font-mono font-black tracking-wide">{c.code}</span>
                <span className={`px-1.5 py-0.5 rounded text-[10px] font-black ${isSelected ? 'bg-white/20 text-white' : 'bg-red-100 text-[#E50914]'}`}>
                  {discountText}
                </span>
                {c.applicable_plan && c.applicable_plan !== 'all' && (
                  <span className="text-[10px] opacity-75">({c.applicable_plan})</span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  const handleLuckyDipSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!luckyDipName.trim() || !luckyDipEmail.trim() || !luckyDipPhone.trim()) {
      alert('Please fill all required fields to enter the Give Away.');
      return;
    }

    // Check monthly submission limit (Strictly maximum 3 entries per month)
    if (giveawayMonthEntriesCount >= 3) {
      alert('Monthly Limit Reached: You have already submitted all 3 eligible Give Away entries for this month. New entries unlock next calendar month!');
      return;
    }

    // Free User check: show pricing popup
    if (userRole !== 'vip') {
      setShowVipPopup(true);
      return;
    }

    // VIP User: submit entry successfully
    const chosenProductObj = monthlyGiveawayProducts.find(p => p.id === selectedGiveawayProduct) || monthlyGiveawayProducts[0];
    const ticketNumber = 'OSG-GIVE-' + Math.floor(100000 + Math.random() * 900000);
    const hash = 'a' + Math.random().toString(16).substring(2, 8) + '...' + Math.random().toString(16).substring(2, 6);
    const newEntry = {
      ticketNumber,
      name: luckyDipName,
      email: luckyDipEmail,
      phone: luckyDipPhone.slice(0, 7) + ' •••••',
      city: luckyDipCity.trim() || 'India',
      plan: `${activeMembership ? activeMembership.plan : 'Active VIP Pass'} • For ${chosenProductObj.title}`,
      timestamp: 'Just Now',
      hash,
      isCurrentUser: true
    };

    // Send to backend API so it syncs with Hostinger MySQL & SuperAdmin dashboard
    fetch('/api/v1/giveaway/enter', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ticketNumber,
        name: luckyDipName,
        email: luckyDipEmail,
        phone: luckyDipPhone,
        city: luckyDipCity.trim() || 'India',
        selectedProduct: chosenProductObj.title,
        productId: selectedGiveawayProduct,
        attemptNumber: giveawayMonthEntriesCount + 1
      })
    }).catch(() => {});

    setLuckyDipEntries(prev => [newEntry, ...prev]);
    setGiveawayMonthEntriesCount(prev => prev + 1);
    setLuckyDipSuccessModal({
      ticketNumber,
      name: luckyDipName,
      email: luckyDipEmail,
      phone: luckyDipPhone,
      city: luckyDipCity || 'India',
      productName: chosenProductObj.title,
      entryIndex: giveawayMonthEntriesCount + 1,
      hash
    });

    // Reset inputs
    setLuckyDipName('');
    setLuckyDipEmail('');
    setLuckyDipPhone('');
    setLuckyDipCity('');
  };

  const loadRazorpaySdk = (): Promise<boolean> => {
    return new Promise((resolve) => {
      if (window.Razorpay) {
        resolve(true);
        return;
      }
      const script = document.createElement('script');
      script.src = 'https://checkout.razorpay.com/v1/checkout.js';
      script.async = true;
      script.onload = () => resolve(!!window.Razorpay);
      script.onerror = () => resolve(false);
      document.body.appendChild(script);
    });
  };

  const handleCompletePayment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!purchasingPlan) return;
    if (!custName.trim() || !custEmail.trim() || !custPhone.trim()) {
      setPaymentError('Please fill in your Full Name, Email Address, and Mobile Number.');
      return;
    }
    setIsProcessingPayment(true);
    setPaymentError('');

    try {
      const sdkLoaded = await loadRazorpaySdk();
      if (!sdkLoaded || !window.Razorpay) {
        setPaymentError('Unable to load Razorpay Checkout SDK. Please check your internet connection.');
        setIsProcessingPayment(false);
        return;
      }

      // 1. Create live Razorpay Order on Hostinger PHP server (with optional applied coupon)
      const activeCouponCode = appliedCoupon?.code || '';
      const orderRes = await fetch('/api/v1/vip/create-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          planId: purchasingPlan.id,
          couponCode: activeCouponCode,
          name: custName,
          email: custEmail,
          phone: custPhone
        })
      });
      const orderData = await orderRes.json();

      if (!orderRes.ok || !orderData.success || !orderData.orderId || !orderData.keyId) {
        setPaymentError(orderData.message || 'Could not initialize Razorpay order. Please try again.');
        setIsProcessingPayment(false);
        return;
      }

      const paidRupees = Number(orderData.finalAmount ?? Math.round((Number(orderData.amount) || purchasingPlan.numericPrice * 100) / 100));

      // 2. Open official Razorpay Checkout popup
      const rzp = new window.Razorpay({
        key: orderData.keyId,
        amount: orderData.amount,
        currency: orderData.currency || 'INR',
        name: 'One Stop Gadgets',
        description: activeCouponCode
          ? `${purchasingPlan.name} (${purchasingPlan.duration}) • Coupon: ${activeCouponCode}`
          : `${purchasingPlan.name} (${purchasingPlan.duration})`,
        image: '/logo.jpg',
        order_id: orderData.orderId,
        prefill: {
          name: custName,
          email: custEmail,
          contact: custPhone
        },
        notes: {
          planId: purchasingPlan.id,
          planName: purchasingPlan.name,
          couponCode: activeCouponCode
        },
        theme: {
          color: '#E50914'
        },
        modal: {
          ondismiss: () => {
            setIsProcessingPayment(false);
          }
        },
        handler: async (response: {
          razorpay_order_id: string;
          razorpay_payment_id: string;
          razorpay_signature: string;
        }) => {
          try {
            const verifyRes = await fetch('/api/v1/vip/verify-payment', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({
                razorpay_order_id: response.razorpay_order_id,
                razorpay_payment_id: response.razorpay_payment_id,
                razorpay_signature: response.razorpay_signature,
                planId: purchasingPlan.id,
                couponCode: activeCouponCode,
                name: custName,
                email: custEmail,
                phone: custPhone,
                paymentMethod: 'Razorpay Live'
              })
            });
            const verifyData = await verifyRes.json();

            if (!verifyRes.ok || !verifyData.success) {
              setPaymentError(verifyData.message || 'Payment verification failed. Contact support with your payment ID.');
              setIsProcessingPayment(false);
              return;
            }

            setIsProcessingPayment(false);
            setPaymentSuccess(true);
            setUserRole('vip');

            const now = new Date();
            const expiry = new Date(now.getTime() + purchasingPlan.days * 24 * 60 * 60 * 1000);
            const verifiedAmount = Number(verifyData.membership?.amountPaid ?? paidRupees);

            setActiveMembership({
              membershipId: verifyData.membership?.membershipId || 'VIP-' + Math.floor(100000 + Math.random() * 900000),
              plan: verifyData.membership?.plan || purchasingPlan.name,
              planName: verifyData.membership?.planName || purchasingPlan.name,
              amountPaid: verifiedAmount,
              activatedAt: now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
              expiresAt: expiry.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
              paymentId: response.razorpay_payment_id,
              luckyDipEntries: purchasingPlan.entries,
              status: 'active' as const
            });

            setPaymentHistory(prev => [
              {
                id: response.razorpay_payment_id,
                plan: verifyData.membership?.plan || purchasingPlan.name,
                amount: `₹${verifiedAmount}`,
                date: now.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
                method: 'Razorpay Live',
                status: 'Success (Verified)'
              },
              ...prev
            ]);
          } catch {
            setPaymentError('Network error while verifying payment. Please contact support.');
            setIsProcessingPayment(false);
          }
        }
      });

      rzp.on('payment.failed', (failResp: any) => {
        const desc = failResp?.error?.description || 'Payment failed or was declined.';
        setPaymentError(desc);
        setIsProcessingPayment(false);
      });

      rzp.open();
    } catch {
      setPaymentError('Unable to connect to payment server. Please try again.');
      setIsProcessingPayment(false);
    }
  };

  const scrollFeatured = (direction: 'left' | 'right') => {
    if (featuredScrollRef.current) {
      const containerWidth = featuredScrollRef.current.clientWidth || 380;
      const scrollAmount = window.innerWidth < 640 ? containerWidth + 12 : Math.min(containerWidth * 0.85, 760);
      featuredScrollRef.current.scrollBy({ left: direction === 'left' ? -scrollAmount : scrollAmount, behavior: 'smooth' });
    }
  };

  const DEFAULT_CATEGORIES = [
    { id: 'smartphones', name: 'Smartphones', icon: '📱' },
    { id: 'laptops', name: 'Laptops', icon: '💻' },
    { id: 'audio-wearables', name: 'Audio & Wearables', icon: '🎧' },
    { id: 'smartwatches', name: 'Smartwatches', icon: '⌚' },
    { id: 'gaming', name: 'Gaming', icon: '🎮' },
    { id: 'cameras', name: 'Cameras', icon: '📷' },
    { id: 'smart-home', name: 'Smart Home', icon: '🏠' },
    { id: 'accessories', name: 'Accessories', icon: '🔌' },
  ];

  const [categories, setCategories] = useState(DEFAULT_CATEGORIES);

  useEffect(() => {
    const fetchDynamicCategories = () => {
      fetch('/api/v1/categories')
        .then(res => res.json())
        .then(data => {
          if (data && data.success && Array.isArray(data.data) && data.data.length > 0) {
            const merged = [...DEFAULT_CATEGORIES];
            const existingIds = new Set(merged.map(c => c.id.toLowerCase()));
            const existingNames = new Set(merged.map(c => c.name.toLowerCase()));

            data.data.forEach((raw: any) => {
              const name = (raw.name || '').trim();
              if (!name) return;
              const slug = (raw.slug || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')).trim();
              const icon = raw.icon || '⚡';

              if (!existingIds.has(slug.toLowerCase()) && !existingNames.has(name.toLowerCase())) {
                merged.push({ id: slug, name, icon });
                existingIds.add(slug.toLowerCase());
                existingNames.add(name.toLowerCase());
              }
            });

            setCategories(merged);
          }
        })
        .catch(() => {});
    };
    fetchDynamicCategories();
    window.addEventListener('focus', fetchDynamicCategories);
    return () => window.removeEventListener('focus', fetchDynamicCategories);
  }, [currentScreen]);

  const DEFAULT_PRICE_TIERS = [
    { id: 1, tier_key: '99', label: 'Under ₹99', max_price: 99, is_more_than: 0 },
    { id: 2, tier_key: '199', label: 'Under ₹199', max_price: 199, is_more_than: 0 },
    { id: 3, tier_key: '299', label: 'Under ₹299', max_price: 299, is_more_than: 0 },
    { id: 4, tier_key: '399', label: 'Under ₹399', max_price: 399, is_more_than: 0 },
    { id: 5, tier_key: '499', label: 'Under ₹499', max_price: 499, is_more_than: 0 },
    { id: 6, tier_key: '599', label: 'Under ₹599', max_price: 599, is_more_than: 0 },
    { id: 7, tier_key: 'more_than', label: 'More than ₹599', max_price: 599, is_more_than: 1 },
  ];
  const [priceTiers, setPriceTiers] = useState(DEFAULT_PRICE_TIERS);

  useEffect(() => {
    const fetchPriceTiers = () => {
      fetch('/api/v1/price-tiers')
        .then(res => res.json())
        .then(data => {
          if (data && data.success && Array.isArray(data.data) && data.data.length > 0) {
            setPriceTiers(data.data);
          }
        })
        .catch(() => {});
    };
    fetchPriceTiers();
    window.addEventListener('focus', fetchPriceTiers);
    return () => window.removeEventListener('focus', fetchPriceTiers);
  }, [currentScreen]);

  // Empty initial catalog; fully populated in real-time from backend database API
  const masterDeals: Deal[] = [];


  const [catalogDeals, setCatalogDeals] = useState<Deal[]>([]);

  useEffect(() => {
    const fetchLiveCatalog = () => {
      const endpoint = userRole === 'vip' ? '/api/v1/products?vip=1' : '/api/v1/products';
      fetch(endpoint)
        .then(res => res.json())
        .then(data => {
          const list = Array.isArray(data) ? data : (data && Array.isArray(data.data) ? data.data : []);
          setCatalogDeals(list);
        })
        .catch(() => {});
    };
    fetchLiveCatalog();
    window.addEventListener('focus', fetchLiveCatalog);
    return () => window.removeEventListener('focus', fetchLiveCatalog);
  }, [userRole]);

  const allCombinedDeals = catalogDeals;

  const matchesPriceTier = (numericPrice: number, filterKey: string) => {
    if (!filterKey || filterKey === 'all') return true;
    const underTiers = priceTiers
      .filter(t => Number(t.is_more_than) !== 1)
      .sort((a, b) => Number(a.max_price) - Number(b.max_price));
    const moreTier = priceTiers.find(t => Number(t.is_more_than) === 1);
    const highestMax = underTiers.length > 0
      ? Number(underTiers[underTiers.length - 1].max_price)
      : Number(moreTier?.max_price || 599);

    if (filterKey === '1000plus' || filterKey === 'more_than_599' || (moreTier && filterKey === moreTier.tier_key)) {
      return numericPrice > highestMax;
    }

    const idx = underTiers.findIndex(t => t.tier_key === filterKey);
    if (idx === -1) return true;
    const prevMax = idx > 0 ? Number(underTiers[idx - 1].max_price) : 0;
    const maxVal = Number(underTiers[idx].max_price);
    return numericPrice > prevMax && numericPrice <= maxVal;
  };


  // Filtered and sorted deals for Deals page
  const filteredDeals = allCombinedDeals.filter(d => {
    const selectedCatObj = categories.find(
      c => c.id === activeCategoryFilter || c.name.toLowerCase() === activeCategoryFilter.toLowerCase()
    );
    // 1. Gadget category match (match either category name or slug)
    const matchesCat = activeCategoryFilter === 'all' ||
      d.categoryId === activeCategoryFilter ||
      (d.category || '').toLowerCase() === activeCategoryFilter.toLowerCase() ||
      (selectedCatObj
        ? d.categoryId === selectedCatObj.id ||
          (d.category || '').toLowerCase() === selectedCatObj.name.toLowerCase()
        : false);
    
    // 2. Search query match
    const matchesSearch = !searchQuery || d.title.toLowerCase().includes(searchQuery.toLowerCase()) || d.brand.toLowerCase().includes(searchQuery.toLowerCase());
    
    // 3. Price range filter (dynamically synced with SuperAdmin Price Categories)
    const matchesPrice = matchesPriceTier(Number(d.numeric_price || 0), activePriceFilter);

    return matchesCat && matchesSearch && matchesPrice;
  }).sort((a, b) => {
    if (activeSortOption === 'price-asc') {
      return a.numeric_price - b.numeric_price;
    }
    if (activeSortOption === 'price-desc') {
      return b.numeric_price - a.numeric_price;
    }
    if (activeSortOption === 'discount-desc') {
      const discA = parseInt(a.discount.replace(/[^0-9]/g, ''), 10) || 0;
      const discB = parseInt(b.discount.replace(/[^0-9]/g, ''), 10) || 0;
      return discB - discA;
    }
    // 'latest' default sort by ID descending
    return b.id - a.id;
  });

  // Expanded featured deals for the homepage horizontal carousel
  const homepageDeals = allCombinedDeals;


  // VIP Rule helper (respects SuperAdmin per-product hide_for_free setting; VIP subscribers see all deals)
  const isDealLocked = (deal: Deal) => {
    if (userRole === 'vip') return false;
    if (deal.hide_for_free !== undefined && deal.hide_for_free !== null) {
      return Number(deal.hide_for_free) === 1;
    }
    return Boolean(deal.isVipLocked) || Number(deal.numeric_price || 0) >= 50000;
  };

  // Header Role display label: before login -> "Free (< ₹50K)", after login -> "Free", after paid plan -> purchased plan name
  const headerRoleLabel = !loggedInUser
    ? 'Free (< ₹50K)'
    : userRole === 'vip'
      ? (activeMembership?.planName || activeMembership?.plan || 'VIP Pass')
      : userRole === 'expired'
        ? 'Expired'
        : 'Free';

  const headerRoleTextClass = userRole === 'vip'
    ? 'text-emerald-400'
    : userRole === 'expired'
      ? 'text-rose-400'
      : 'text-white';

  const [liveWinners, setLiveWinners] = useState<any[]>([]);

  useEffect(() => {
    const fetchWinners = () => {
      fetch('/api/v1/giveaway-winners')
        .then(res => res.json())
        .then(data => {
          if (data && data.success) {
            const apiWinners = (data.winners || []).map((w: any) => {
              const colors = ['#E68A00', '#DC2626', '#2563EB', '#059669', '#7C3AED', '#0284C7', '#D97706'];
              const color = colors[(w.name || '').charCodeAt(0) % colors.length];
              let dStr = 'November 2026';
              if (w.created_at) {
                try {
                  const dt = new Date(w.created_at.replace(' ', 'T'));
                  dStr = dt.toLocaleDateString('en-US', { month: 'short', year: 'numeric', day: 'numeric' });
                } catch(e) {}
              }
              return {
                id: w.id,
                initial: (w.name || 'W').charAt(0).toUpperCase(),
                name: w.name,
                city: w.city,
                prize: w.selectedProduct || w.productId || 'Grand Prize Winner',
                date: dStr,
                color: color,
                isLive: true,
                ticketNumber: w.ticketNumber
              };
            });
            setLiveWinners(apiWinners);

            if (data.entries && Array.isArray(data.entries) && data.entries.length > 0) {
              const formattedEntries = data.entries.map((e: any) => {
                let timeStr = 'Just now';
                if (e.created_at) {
                  try {
                    const d = new Date(e.created_at.replace(' ', 'T'));
                    timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ', ' + d.toLocaleDateString([], { month: 'short', day: 'numeric' });
                  } catch(err) {}
                }
                return {
                  ticketNumber: e.ticketNumber,
                  name: e.name,
                  city: e.city || 'India',
                  plan: 'VIP • ' + (e.selectedProduct || e.productId || 'Monthly Giveaway'),
                  timestamp: timeStr,
                  hash: '0x' + (Math.abs((e.ticketNumber || '').split('').reduce((a:number,b:string)=>{a=((a<<5)-a)+b.charCodeAt(0);return a&a},0))).toString(16).padEnd(16, '0').slice(0, 16) + '...',
                  isWinner: e.is_winner == 1,
                  isCurrentUser: false
                };
              });
              setLuckyDipEntries(formattedEntries);
            }
          }
        })
        .catch(() => {});
    };
    fetchWinners();
    window.addEventListener('focus', fetchWinners);
    return () => window.removeEventListener('focus', fetchWinners);
  }, []);

  // ONLY real winners decided by Super Admin are displayed
  const winners = liveWinners;

  return (
    <div className="min-h-screen bg-[#101428] text-white flex flex-col font-sans overflow-x-hidden">
      
      {/* ==================== AUTOMATIC 5-SECOND VIP PACKAGES POPUP ==================== */}
      {showVipPopup && userRole !== 'vip' && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setShowVipPopup(false);
              setPopupDismissed(true);
            }
          }}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 overflow-y-auto animate-fade-in"
        >
          <div className="bg-[#FAF7F2] text-slate-900 rounded-3xl p-4 sm:p-7 max-w-5xl w-full max-h-[92vh] overflow-y-auto shadow-2xl relative space-y-5 sm:space-y-6 border border-amber-300/60 my-auto">
            {/* Close Button */}
            <button
              onClick={() => {
                setShowVipPopup(false);
                setPopupDismissed(true);
              }}
              className="absolute top-4 right-4 w-9 h-9 rounded-full bg-slate-200 hover:bg-[#DC1F32] hover:text-white text-slate-700 font-bold flex items-center justify-center transition shadow-sm z-10"
              title="Close VIP popup"
            >
              ✕
            </button>

            {/* Popup Header */}
            <div className="text-center space-y-2 pr-6">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#DC1F32] to-[#D4AF37] text-white text-[10px] font-black uppercase tracking-wider shadow-sm">
                <span>👑</span> EXCLUSIVE VIP PACKAGES
              </span>
              <h2 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Unlock Better Deals. Discover Bigger Opportunities!
              </h2>
              <p className="text-xs sm:text-sm text-slate-600 max-w-xl mx-auto">
                Special limited-time access to secret voucher links, unblurred pricing over ₹50,000, and weekly Giveaway prize entries.
              </p>
            </div>

            {renderAvailableCouponsBanner()}

            {/* 4 VIP Packages Cards Grid in Popup */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-left items-stretch">
              {(() => {
                const p1 = getPlan('one-month');
                const p3 = getPlan('three-month');
                const p6 = getPlan('six-month');
                const p1y = getPlan('annual');
                return (
                  <>
                    {/* 1. One Month VIP */}
                    <div
                      style={{ background: 'linear-gradient(145deg, #400B19 0%, #7A0C1A 50%, #DC1F32 100%)' }}
                      className="rounded-2xl p-4 sm:p-5 border border-[#D4AF37]/40 shadow-lg text-white flex flex-col justify-between relative group hover:border-[#D4AF37] transition"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase text-[#D4AF37] bg-black/40 px-2 py-0.5 rounded border border-[#D4AF37]/30">{p1.badge}</span>
                          <span className="text-lg">⭐</span>
                        </div>
                        <div>
                          <h3 className="font-extrabold text-base text-white">{p1.name}</h3>
                          <div className="text-2xl font-black text-white mt-1">₹{p1.price} <span className="text-xs font-normal text-rose-200">/ mo</span></div>
                          <div className="text-[10px] text-amber-300 font-semibold">{p1.days} Days Membership</div>
                        </div>
                        <ul className="space-y-1.5 pt-2 border-t border-white/10 text-xs text-white/95">
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Access to premium gadget deals</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Exclusive VIP discounts</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Instant deal notifications</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> <strong>{p1.entries} Giveaway {p1.entries > 1 ? 'entries' : 'entry'}</strong> / draw</li>
                        </ul>
                      </div>
                      <button
                        onClick={() => {
                          setShowVipPopup(false);
                          setPopupDismissed(true);
                          handleOpenPayment(p1.id, p1.name, `₹${p1.price}`, p1.price, p1.duration, p1.days, p1.entries);
                        }}
                        className="mt-5 w-full py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow transition"
                      >
                        Get 1-Month Pass
                      </button>
                    </div>

                    {/* 2. 3 Months VIP */}
                    <div
                      style={{ background: 'linear-gradient(145deg, #450B18 0%, #850E1D 50%, #DC1F32 100%)' }}
                      className="rounded-2xl p-4 sm:p-5 border border-[#D4AF37]/50 shadow-lg text-white flex flex-col justify-between relative group hover:border-[#D4AF37] transition"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase text-[#D4AF37] bg-black/40 px-2 py-0.5 rounded border border-[#D4AF37]/30">{p3.badge}</span>
                          <span className="text-lg">🔥</span>
                        </div>
                        <div>
                          <h3 className="font-extrabold text-base text-white">{p3.name}</h3>
                          <div className="text-2xl font-black text-white mt-1">₹{p3.price} <span className="text-xs font-normal text-rose-200">/ 3 mo</span></div>
                          <div className="text-[10px] text-amber-300 font-semibold">{p3.days} Days • ~₹{Math.round(p3.price / 3)}/mo</div>
                        </div>
                        <ul className="space-y-1.5 pt-2 border-t border-white/10 text-xs text-white/95">
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Everything in 1 Month VIP</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> <strong>{p3.entries} Giveaway entries</strong> / draw</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Early access to flash drops</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Secret partner vouchers</li>
                        </ul>
                      </div>
                      <button
                        onClick={() => {
                          setShowVipPopup(false);
                          setPopupDismissed(true);
                          handleOpenPayment(p3.id, p3.name, `₹${p3.price}`, p3.price, p3.duration, p3.days, p3.entries);
                        }}
                        className="mt-5 w-full py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow transition"
                      >
                        Get 3-Month Pass
                      </button>
                    </div>

                    {/* 3. 6 Months VIP (MOST POPULAR) */}
                    <div
                      style={{ background: 'linear-gradient(145deg, #500917 0%, #9E1020 40%, #DC1F32 80%, #D4AF37 120%)' }}
                      className="rounded-2xl p-4 sm:p-5 border-2 border-[#D4AF37] shadow-[0_8px_30px_rgba(212,175,55,0.4)] text-white flex flex-col justify-between relative group transform lg:-translate-y-1.5"
                    >
                      <span className="absolute -top-3 left-1/2 -translate-x-1/2 bg-gradient-to-r from-[#D4AF37] via-amber-200 to-[#D4AF37] text-[#400B19] text-[9px] font-black px-3 py-0.5 rounded-full uppercase tracking-wider shadow whitespace-nowrap">
                        ★ MOST POPULAR • BEST SELLER ★
                      </span>
                      <div className="space-y-3 pt-1">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase text-[#400B19] bg-[#D4AF37] px-2 py-0.5 rounded">{p6.badge}</span>
                          <span className="text-lg">👑</span>
                        </div>
                        <div>
                          <h3 className="font-extrabold text-base text-white">{p6.name}</h3>
                          <div className="text-2xl font-black text-amber-200 mt-1">₹{p6.price} <span className="text-xs font-normal text-rose-200">/ 6 mo</span></div>
                          <div className="text-[10px] text-amber-300 font-semibold">{p6.days} Days • ~₹{Math.round(p6.price / 6)}/mo</div>
                        </div>
                        <ul className="space-y-1.5 pt-2 border-t border-white/15 text-xs text-white">
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Everything in 3 Months VIP</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> <strong>{p6.entries} Giveaway entries</strong> / draw</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Priority Telegram concierge</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Exclusive VIP vouchers &amp; alerts</li>
                        </ul>
                      </div>
                      <button
                        onClick={() => {
                          setShowVipPopup(false);
                          setPopupDismissed(true);
                          handleOpenPayment(p6.id, `${p6.name} (Best Seller)`, `₹${p6.price}`, p6.price, p6.duration, p6.days, p6.entries);
                        }}
                        className="mt-5 w-full py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] via-amber-300 to-[#D4AF37] text-[#350C12] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-lg transition"
                      >
                        Get 6-Month Pass
                      </button>
                    </div>

                    {/* 4. 1 Year VIP */}
                    <div
                      style={{ background: 'linear-gradient(145deg, #400B19 0%, #6B0E1B 45%, #DC1F32 85%, #8A6D1C 100%)' }}
                      className="rounded-2xl p-4 sm:p-5 border border-[#D4AF37]/50 shadow-lg text-white flex flex-col justify-between relative group hover:border-[#D4AF37] transition"
                    >
                      <div className="space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-[10px] font-black uppercase text-[#D4AF37] bg-black/40 px-2 py-0.5 rounded border border-[#D4AF37]/30">{p1y.badge}</span>
                          <span className="text-lg">💎</span>
                        </div>
                        <div>
                          <h3 className="font-extrabold text-base text-white">{p1y.name}</h3>
                          <div className="text-2xl font-black text-white mt-1">₹{p1y.price} <span className="text-xs font-normal text-rose-200">/ yr</span></div>
                          <div className="text-[10px] text-amber-300 font-semibold">{p1y.days} Days • ~₹{Math.round(p1y.price / 12)}/mo</div>
                        </div>
                        <ul className="space-y-1.5 pt-2 border-t border-white/10 text-xs text-white/95">
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Everything in 6 Months VIP</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> <strong>{p1y.entries} Giveaway entries</strong> / draw</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Dedicated WhatsApp concierge</li>
                          <li className="flex items-center gap-1.5"><span className="text-[#D4AF37] font-bold">✓</span> Priority customer support</li>
                        </ul>
                      </div>
                      <button
                        onClick={() => {
                          setShowVipPopup(false);
                          setPopupDismissed(true);
                          handleOpenPayment(p1y.id, `${p1y.name} (Maximum Value)`, `₹${p1y.price}`, p1y.price, p1y.duration, p1y.days, p1y.entries);
                        }}
                        className="mt-5 w-full py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow transition"
                      >
                        Get 1-Year Pass
                      </button>
                    </div>
                  </>
                );
              })()}
            </div>
          </div>
        </div>
      )}

      {/* ==================== POLICY & LEGAL MODAL ==================== */}
      {activePolicy && (
        <div
          onClick={(e) => {
            if (e.target === e.currentTarget) setActivePolicy(null);
          }}
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-fade-in"
        >
          <div className="bg-[#FAF8F5] border-2 border-[#1645C4] rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl text-slate-800 relative max-h-[85vh] overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h3 className="text-xl font-black text-[#1645C4] flex items-center gap-2">
                <span>📜</span> {activePolicy.title}
              </h3>
              <button
                onClick={() => setActivePolicy(null)}
                className="text-slate-400 hover:text-slate-700 text-2xl font-bold transition"
              >
                ✕
              </button>
            </div>
            <div className="text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line space-y-3 font-medium">
              {activePolicy.body}
            </div>
            <div className="pt-4 border-t border-slate-200 flex justify-end">
              <button
                onClick={() => setActivePolicy(null)}
                className="px-6 py-2.5 rounded-xl bg-[#1645C4] hover:bg-[#12389E] text-white font-black text-xs shadow-md transition"
              >
                Understood &amp; Close
              </button>
            </div>
          </div>
        </div>
      )}
      
      {/* Payment Method Modal: Registration Form -> Razorpay Payment Checkout -> Server Verification -> VIP Activated */}
      {purchasingPlan && (
        <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#FAF8F5] text-slate-900 rounded-3xl p-6 sm:p-8 max-w-lg w-full shadow-2xl relative space-y-5 border border-slate-200 max-h-[90vh] overflow-y-auto">
            {!paymentSuccess ? (
              <>
                <button
                  onClick={() => setPurchasingPlan(null)}
                  disabled={isProcessingPayment}
                  className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 text-xl font-bold"
                >
                  ✕
                </button>

                {(() => {
                  const remainingPayable = appliedCoupon ? appliedCoupon.finalAmount : purchasingPlan.numericPrice;
                  const eligibleCoupons = publicCoupons.filter(
                    c => c.applicable_plan === 'all' || c.applicable_plan === purchasingPlan.id
                  );
                  return (
                    <>
                      {/* Step Indicator */}
                      <div className="flex items-center justify-between pb-3 border-b border-slate-200">
                        <div className="flex items-center gap-2">
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${!isProcessingPayment ? 'bg-[#E50914] text-white' : 'bg-emerald-500 text-white'}`}>
                            {isProcessingPayment ? '✓' : '1'}
                          </span>
                          <span className={`text-xs font-black ${!isProcessingPayment ? 'text-slate-900' : 'text-slate-500'}`}>1. Details &amp; Coupon</span>
                        </div>
                        <div className="w-8 h-0.5 bg-slate-300"></div>
                        <div className="flex items-center gap-2">
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-black ${isProcessingPayment ? 'bg-[#E50914] text-white' : 'bg-slate-200 text-slate-600'}`}>
                            2
                          </span>
                          <span className={`text-xs font-black ${isProcessingPayment ? 'text-slate-900' : 'text-slate-400'}`}>2. Razorpay Checkout</span>
                        </div>
                      </div>

                      <div className="space-y-1">
                        <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-[#B51224] to-[#D4AF37] text-white text-[10px] font-black uppercase tracking-wider">
                          <span>👑</span> VIP Pass Activation Flow
                        </div>
                        <h3 className="text-xl font-black text-slate-900">
                          VIP Member Registration &amp; Checkout
                        </h3>
                        <p className="text-xs text-slate-500 font-medium">
                          Plan: <strong className="text-slate-800">{purchasingPlan.name}</strong> • Payable:{' '}
                          {appliedCoupon && (
                            <span className="line-through text-slate-400 mr-1 font-bold">{purchasingPlan.price}</span>
                          )}
                          <strong className="text-[#E50914] text-base">₹{remainingPayable}</strong> ({purchasingPlan.duration})
                        </p>
                      </div>

                      <form onSubmit={handleCompletePayment} className="space-y-4">
                        <div className="space-y-3 bg-white p-4 rounded-2xl border border-slate-200">
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">Full Name *</label>
                            <input
                              type="text"
                              required
                              value={custName}
                              onChange={(e) => setCustName(e.target.value)}
                              placeholder="Enter your full name"
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-[#E50914]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">Email Address *</label>
                            <input
                              type="email"
                              required
                              value={custEmail}
                              onChange={(e) => setCustEmail(e.target.value)}
                              placeholder="your.email@example.com"
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-[#E50914]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">Mobile Number (WhatsApp Enabled) *</label>
                            <input
                              type="tel"
                              required
                              value={custPhone}
                              onChange={(e) => setCustPhone(e.target.value)}
                              placeholder="+91 98765 43210"
                              className="w-full bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-[#E50914]"
                            />
                          </div>
                          <div>
                            <label className="block text-[11px] font-bold text-slate-700 mb-1">Selected VIP Plan (Auto-filled)</label>
                            <input
                              type="text"
                              readOnly
                              value={`${purchasingPlan.name} (${purchasingPlan.price} - ${purchasingPlan.duration})`}
                              className="w-full bg-slate-100 border border-slate-200 rounded-xl px-3.5 py-2.5 text-xs text-slate-700 font-bold cursor-not-allowed"
                            />
                          </div>
                        </div>

                        {/* Apply Coupon Box inside Registration Form */}
                        <div className="bg-white p-4 rounded-2xl border border-slate-200 space-y-2.5">
                          <label className="block text-[11px] font-black text-slate-700 uppercase tracking-wider">
                            🎟️ Apply Promo / Discount Coupon
                          </label>
                          <div className="flex gap-2">
                            <input
                              type="text"
                              value={couponInput}
                              onChange={(e) => setCouponInput(e.target.value.toUpperCase())}
                              disabled={!!appliedCoupon || isValidatingCoupon}
                              placeholder="Enter coupon code (e.g. OSG20)"
                              className="flex-1 bg-slate-50 border border-slate-300 rounded-xl px-3.5 py-2 text-xs font-mono font-bold uppercase text-slate-900 focus:outline-none focus:border-[#E50914] disabled:bg-emerald-50 disabled:text-emerald-800"
                            />
                            {appliedCoupon ? (
                              <button
                                type="button"
                                onClick={removeAppliedCoupon}
                                className="px-3.5 py-2 rounded-xl bg-red-100 hover:bg-red-200 text-red-700 font-black text-xs transition"
                              >
                                Remove
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={isValidatingCoupon || !couponInput.trim()}
                                onClick={() => applyCouponCode()}
                                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-[#E50914] text-white font-black text-xs transition disabled:opacity-50"
                              >
                                {isValidatingCoupon ? 'Checking...' : 'Apply'}
                              </button>
                            )}
                          </div>

                          {couponStatusMsg && (
                            <div className={`text-[11px] font-bold ${couponStatusMsg.type === 'success' ? 'text-emerald-600' : 'text-red-600'}`}>
                              {couponStatusMsg.type === 'success' ? '✓ ' : '✕ '}{couponStatusMsg.text}
                            </div>
                          )}

                          {eligibleCoupons.length > 0 && !appliedCoupon && (
                            <div className="pt-1 flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-bold text-slate-500">Available:</span>
                              {eligibleCoupons.map(c => (
                                <button
                                  type="button"
                                  key={c.id}
                                  onClick={() => applyCouponCode(c.code)}
                                  className="px-2 py-0.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-[10px] font-black text-slate-800 transition"
                                >
                                  {c.code} ({c.discount_type === 'flat' ? `₹${c.discount_value} OFF` : `${c.discount_value}% OFF`})
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="pt-2 border-t border-slate-100 space-y-1 text-xs">
                            <div className="flex justify-between">
                              <span className="text-slate-500">Plan Price ({purchasingPlan.name}):</span>
                              <span className={`font-bold ${appliedCoupon ? 'line-through text-slate-400' : 'text-slate-900'}`}>
                                ₹{purchasingPlan.numericPrice}
                              </span>
                            </div>
                            {appliedCoupon && (
                              <div className="flex justify-between text-emerald-600 font-bold">
                                <span>Coupon Discount ({appliedCoupon.code}):</span>
                                <span>- ₹{appliedCoupon.discountAmount}</span>
                              </div>
                            )}
                            <div className="pt-1 flex justify-between items-center">
                              <span className="text-slate-800 font-black">Remaining Payable Amount:</span>
                              <span className="text-base font-black text-[#E50914]">₹{remainingPayable}</span>
                            </div>
                          </div>
                        </div>

                        {paymentError && (
                          <div className="p-3 bg-red-50 rounded-xl border border-red-200 text-xs font-semibold text-red-700">
                            ⚠️ {paymentError}
                          </div>
                        )}

                        <div className="text-[10px] text-slate-500 text-center px-2">
                          By continuing, you agree to our{' '}
                          <button type="button" onClick={() => { setPurchasingPlan(null); navigateToLegal('terms-and-conditions'); }} className="text-[#1645C4] hover:underline font-bold">Terms &amp; Conditions</button>
                          ,{' '}
                          <button type="button" onClick={() => { setPurchasingPlan(null); navigateToLegal('privacy-policy'); }} className="text-[#1645C4] hover:underline font-bold">Privacy Policy</button>
                          {' '}and{' '}
                          <button type="button" onClick={() => { setPurchasingPlan(null); navigateToLegal('returns-and-refunds'); }} className="text-[#1645C4] hover:underline font-bold">Returns &amp; Refunds Policy</button>.
                        </div>

                        <button
                          type="submit"
                          disabled={isProcessingPayment}
                          className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#B51224] via-[#E50914] to-[#D4AF37] text-white font-black text-xs uppercase tracking-wider shadow-lg hover:brightness-110 active:scale-[0.98] transition flex items-center justify-center gap-2 disabled:opacity-75"
                        >
                          {isProcessingPayment ? (
                            <>
                              <span className="animate-spin inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full"></span>
                              <span>Launching Razorpay Checkout...</span>
                            </>
                          ) : (
                            <>
                              <span>Continue to Payment (₹{remainingPayable})</span>
                              <span>→</span>
                            </>
                          )}
                        </button>
                      </form>
                    </>
                  );
                })()
              }
            </>
            ) : (
              /* Payment Successful & VIP Activated Confirmation Screen */
              <div className="py-6 text-center space-y-4">
                <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 text-3xl flex items-center justify-center mx-auto shadow-md">
                  ✓
                </div>
                
                <div className="space-y-1">
                  <h3 className="text-2xl font-black text-slate-900">Payment Successful – VIP Activated!</h3>
                  <p className="text-xs text-slate-600 font-medium">
                    Order confirmed and verified on backend server.
                  </p>
                </div>

                {activeMembership && (
                  <div className="p-4 bg-white rounded-2xl border border-slate-200 text-left space-y-2 text-xs">
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Plan:</span>
                      <span className="font-black text-[#E50914]">{activeMembership.plan}</span>
                    </div>
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Payment ID:</span>
                      <span className="font-mono font-bold text-slate-800">{activeMembership.paymentId}</span>
                    </div>
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Activated Date:</span>
                      <span className="font-bold text-slate-800">{activeMembership.activatedAt}</span>
                    </div>
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Expiry Date:</span>
                      <span className="font-bold text-emerald-600">{activeMembership.expiresAt}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Lucky Dip Tickets Allocated:</span>
                      <span className="font-black text-amber-600">🎟️ {activeMembership.luckyDipEntries} entries / draw</span>
                    </div>
                  </div>
                )}

                <div className="p-3 bg-emerald-50 rounded-xl border border-emerald-200 text-[11px] text-emerald-800 font-bold">
                  👑 Navbar VIP Switcher has been updated to: Active VIP Pass. Premium deals are unlocked!
                </div>

                <div className="flex gap-2 pt-2">
                  <button
                    onClick={() => {
                      setPurchasingPlan(null);
                      setCurrentScreen('catalog');
                    }}
                    className="flex-1 py-3 rounded-xl bg-[#1645C4] hover:bg-[#12389E] text-white font-black text-xs uppercase"
                  >
                    Explore Unlocked Deals →
                  </button>
                  <button
                    onClick={() => {
                      setPurchasingPlan(null);
                      setCurrentScreen('membership');
                    }}
                    className="flex-1 py-3 rounded-xl bg-slate-900 hover:bg-black text-white font-black text-xs uppercase"
                  >
                    View VIP Dashboard
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Product Details Internal Modal (Search/Card click opens internal details, not external redirect) */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-3 sm:p-4">
          <div className="bg-[#FAF8F5] text-slate-900 rounded-3xl p-5 sm:p-8 max-w-lg w-full max-h-[92vh] overflow-y-auto shadow-2xl relative space-y-4">
            <button onClick={() => setSelectedProduct(null)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 text-xl font-bold">✕</button>
            <div className="w-24 h-24 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden mx-auto shadow-sm relative">
              {selectedProduct.imageUrl || selectedProduct.image_path ? (
                <img
                  src={selectedProduct.imageUrl || selectedProduct.image_path}
                  alt={selectedProduct.title}
                  className="w-full h-full object-cover"
                  onError={(e) => {
                    e.currentTarget.style.display = 'none';
                    if (e.currentTarget.parentElement) {
                      const span = document.createElement('span');
                      span.className = 'text-5xl';
                      span.innerText = selectedProduct.icon || '🎁';
                      e.currentTarget.parentElement.appendChild(span);
                    }
                  }}
                />
              ) : (
                <span className="text-5xl">{selectedProduct.icon}</span>
              )}
            </div>
            <div className="text-center space-y-1">
              <span className="text-[10px] font-black uppercase tracking-wider bg-red-100 text-[#E50914] px-2 py-0.5 rounded">{selectedProduct.category}</span>
              <h3 className="text-lg font-black text-slate-900">{selectedProduct.title}</h3>
              <p className="text-xs text-slate-500 font-medium">{selectedProduct.store}</p>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed text-center">{selectedProduct.description}</p>
            
            <div className="p-4 rounded-2xl bg-white border border-slate-200 flex items-center justify-between">
              <div>
                <div className="text-xs text-slate-400">Offer Price (Verified)</div>
                <div className="text-2xl font-black text-[#E50914]">
                  {isDealLocked(selectedProduct) ? (
                    <span className="inline-flex items-center gap-1.5 text-sm font-black px-2.5 py-1 rounded-lg bg-amber-100 text-amber-900">
                      🔒 Hidden for Free Users (VIP Only)
                    </span>
                  ) : (
                    selectedProduct.price
                  )}
                </div>
                {!isDealLocked(selectedProduct) && (
                  <div className="text-xs text-slate-400 line-through">{selectedProduct.original}</div>
                )}
              </div>
              <div className="text-right">
                <span className="text-xs font-black px-2 py-1 rounded bg-[#E50914] text-white">
                  {isDealLocked(selectedProduct) ? 'VIP PASS' : selectedProduct.discount}
                </span>
              </div>
            </div>

            {isDealLocked(selectedProduct) ? (
              <button
                onClick={() => {
                  setSelectedProduct(null);
                  handleOpenPayment('six-month', '6 Months Pass (Best Seller)', '₹299', 299, '6 Calendar Months', 180, 3);
                }}
                className="w-full py-3 rounded-xl bg-[#E50914] hover:bg-[#c51424] text-white font-black text-xs uppercase tracking-wider shadow-lg"
              >
                {userRole === 'expired' ? 'Renew VIP Pass to Unlock Deal & Price' : 'Take VIP Pass to Unlock Deal & Price'}
              </button>
            ) : (
              <a href={selectedProduct.merchantUrl} target="_blank" rel="noopener noreferrer" className="block text-center w-full py-3 rounded-xl bg-[#1645C4] hover:bg-[#12389E] text-white font-black text-xs uppercase tracking-wider shadow-lg">
                Proceed to Merchant Deal →
              </a>
            )}
          </div>
        </div>
      )}

      {/* Mobile Menu Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md xl:hidden flex justify-end">
          <div className="w-80 max-w-[85vw] h-full bg-gradient-to-b from-[#350C12] via-[#59121B] to-[#101428] p-6 flex flex-col justify-between overflow-y-auto">
            <div className="space-y-6">
              <div className="flex items-center justify-between pb-4 border-b border-white/15">
                <div className="text-base font-black">ONE STOP <span className="text-[#FF304D]">GADGETS</span></div>
                <button onClick={() => setMobileMenuOpen(false)} className="text-white text-xl font-bold">✕</button>
              </div>

              {/* Mobile Role Status */}
              <div className="space-y-1">
                <label className="text-[10px] text-amber-300 font-bold uppercase tracking-wider">Portal Role:</label>
                <div className={`w-full bg-black/50 border border-amber-400/40 rounded-xl px-3 py-2 text-xs font-bold ${headerRoleTextClass}`}>
                  {headerRoleLabel}
                </div>
              </div>

              {/* Mobile VIP Membership Portal Link */}
              <button
                onClick={() => { setCurrentScreen('membership'); setMobileMenuOpen(false); }}
                className="w-full text-left py-2 px-3 rounded-lg bg-amber-400/20 border border-amber-400/30 text-amber-300 font-bold text-xs flex items-center justify-between"
              >
                <span>👑 My VIP Membership Portal</span>
                <span>→</span>
              </button>

              {/* Mobile Search Input */}
              <div className="relative">
                <input
                  type="text"
                  placeholder="Search deals, brands..."
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    if (currentScreen !== 'catalog') setCurrentScreen('catalog');
                  }}
                  className="w-full bg-black/60 border border-white/20 rounded-xl py-2 pl-8 pr-3 text-xs text-white placeholder-slate-400 focus:outline-none focus:border-[#FF304D]"
                />
                <span className="absolute left-2.5 top-2.5 text-xs text-white/50">🔍</span>
              </div>

              <nav className="flex flex-col gap-2">
                <button onClick={() => { setCurrentScreen('storefront'); setMobileMenuOpen(false); }} className="text-left py-2 px-3 rounded-lg hover:bg-white/10 font-bold">🏠 Home</button>
                <button onClick={() => { setCurrentScreen('catalog'); setMobileMenuOpen(false); }} className="text-left py-2 px-3 rounded-lg hover:bg-white/10 font-bold">🔥 Deals Directory</button>
                <button onClick={() => { setCurrentScreen('about'); setMobileMenuOpen(false); }} className="text-left py-2 px-3 rounded-lg hover:bg-white/10 font-bold">ℹ️ About</button>
                <button onClick={() => { setCurrentScreen('luckydip'); setMobileMenuOpen(false); }} className="text-left py-2 px-3 rounded-lg bg-red-900/30 text-[#FF304D] font-bold">🎁 Give Away</button>
                <button onClick={() => { setCurrentScreen('contact'); setMobileMenuOpen(false); }} className="text-left py-2 px-3 rounded-lg hover:bg-white/10 font-bold">📞 Contact Us</button>
              </nav>
            </div>
            <button onClick={() => { setCurrentScreen('signin'); setMobileMenuOpen(false); }} className="w-full py-3 rounded-xl bg-[#D91E26] text-white font-bold text-xs shadow">
              Sign In
            </button>
          </div>
        </div>
      )}

      {/* Navigation Header (Clean, balanced layout with logo-only branding, spacing, compact role and search) */}
      <header style={{ background: 'linear-gradient(90deg, #350C12 0%, #59121B 50%, #350C12 100%)', minHeight: '74px' }} className="text-white sticky top-0 z-40 shadow-2xl border-b border-[#59121B]/60 flex items-center py-2">
        <div className="w-full max-w-[1680px] mx-auto px-3 sm:px-5 md:px-6 lg:px-8 flex items-center justify-between gap-3 md:gap-5">
          
          {/* 1. Brand Logo (Text removed as requested, with comfortable right spacing) */}
          <div 
            className="flex items-center cursor-pointer shrink-0 mr-2 sm:mr-4 lg:mr-6" 
            onClick={() => setCurrentScreen('storefront')} 
            title="One Stop Gadgets - Home"
          >
            <div className="relative w-12 h-12 sm:w-14 sm:h-14 lg:w-16 lg:h-16 shrink-0 rounded-full p-0.5 bg-gradient-to-tr from-cyan-500/40 via-amber-400/30 to-rose-500/40 flex items-center justify-center hover:scale-105 transition-transform shadow-lg">
              <img 
                src="/logo.jpg?v=2" 
                onError={(e) => { e.currentTarget.src = 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=120&auto=format&fit=crop&q=80'; }} 
                alt="One Stop Gadgets" 
                className="w-full h-full rounded-full object-cover shadow-md" 
              />
            </div>
          </div>

          {/* 2. Desktop Navigation Menu (With generous spacing next to logo) */}
          <nav className="hidden lg:flex items-center gap-1.5 xl:gap-3 shrink-0 font-sans">
            <button onClick={() => setCurrentScreen('storefront')} className={`px-4 sm:px-5 py-2 rounded-full font-bold text-xs sm:text-sm transition-all ${currentScreen === 'storefront' ? 'bg-[#D91E26] text-[#F5F5F7] shadow-md' : 'text-[#F5F5F7] hover:text-white hover:bg-white/10'}`}>
              Home
            </button>
            <button onClick={() => setCurrentScreen('catalog')} className={`px-3.5 sm:px-4 py-2 rounded-full font-bold text-xs sm:text-sm transition-all ${currentScreen === 'catalog' ? 'bg-[#D91E26] text-[#F5F5F7] shadow-md' : 'text-[#F5F5F7] hover:text-white hover:bg-white/10'}`}>
              Deals
            </button>
            <button onClick={() => setCurrentScreen('about')} className={`px-3.5 sm:px-4 py-2 rounded-full font-bold text-xs sm:text-sm transition-all ${currentScreen === 'about' ? 'bg-[#D91E26] text-[#F5F5F7] shadow-md' : 'text-[#F5F5F7] hover:text-white hover:bg-white/10'}`}>
              About
            </button>
            <button onClick={() => setCurrentScreen('luckydip')} className={`px-3.5 sm:px-4 py-2 rounded-full font-bold text-xs sm:text-sm transition-all flex items-center gap-1.5 ${currentScreen === 'luckydip' ? 'bg-[#D91E26] text-[#F5F5F7] shadow-md' : 'text-[#FF304D] hover:text-white hover:bg-white/10'}`}>
              <span>🎁</span>
              <span>Give Away</span>
            </button>
            <button onClick={() => setCurrentScreen('contact')} className={`px-3.5 sm:px-4 py-2 rounded-full font-bold text-xs sm:text-sm transition-all ${currentScreen === 'contact' ? 'bg-[#D91E26] text-[#F5F5F7] shadow-md' : 'text-[#F5F5F7] hover:text-white hover:bg-white/10'}`}>
              Contact Us
            </button>
          </nav>

          {/* 3. VIP Portal & User Role Pill */}
          <div className="hidden md:flex items-center gap-1.5 bg-black/40 border border-amber-400/30 px-2.5 lg:px-3 py-1 rounded-full shrink-0 text-[11px]">
            <button
              onClick={() => setCurrentScreen('membership')}
              className="text-amber-300 font-extrabold hover:underline flex items-center gap-1 text-[10px]"
              title="Open My VIP Membership Dashboard"
            >
              <span>👑 Portal</span>
            </button>
            <span className="text-white/25">|</span>
            <span className="text-[9px] text-amber-300/80 font-bold uppercase tracking-wider">Role:</span>
            <span className={`text-[11px] font-bold pr-0.5 ${headerRoleTextClass}`}>
              {headerRoleLabel}
            </span>
          </div>

          {/* 4. Search Bar, Sign In Button & Mobile Hamburger */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Tablet/Desktop Search Bar (Reduced size for optimal proportion) */}
            <div className="relative hidden md:block w-36 sm:w-44 lg:w-52 xl:w-60 h-[34px] sm:h-[36px]">
              <div className="relative h-full flex items-center">
                <div className="absolute inset-y-0 left-0 pl-2.5 flex items-center pointer-events-none text-white/70">
                  <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
                  </svg>
                </div>
                <input
                  type="text"
                  placeholder="FiboSearch: iPhone..."
                  value={searchQuery}
                  onChange={(e) => { setSearchQuery(e.target.value); if (currentScreen !== 'catalog') setCurrentScreen('catalog'); }}
                  className="w-full h-full bg-[#000000] border border-white/10 rounded-full pl-7 sm:pl-8 pr-12 text-[11px] text-white placeholder-slate-400 focus:outline-none focus:border-[#D91E26] transition shadow-inner font-sans"
                />
                <div className="absolute inset-y-0 right-0 pr-2 flex items-center">
                  <span className="text-[7.5px] bg-[#70152D] text-white px-1.5 py-0.5 rounded font-mono font-bold tracking-tight uppercase shadow-xs">FIBO</span>
                </div>
              </div>
            </div>

            {/* Mobile / Small Screen Quick Search Trigger */}
            <button
              onClick={() => {
                if (currentScreen !== 'catalog') setCurrentScreen('catalog');
                setMobileMenuOpen(true);
              }}
              className="md:hidden w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white text-xs"
              title="Search Deals"
              aria-label="Search"
            >
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"/>
              </svg>
            </button>

            {/* Sign In / User Profile Button with Dropdown */}
            {loggedInUser ? (
              <div className="relative">
                <button
                  type="button"
                  onClick={() => setProfileDropdownOpen(!profileDropdownOpen)}
                  className="h-[32px] sm:h-[36px] px-3 sm:px-4 rounded-full bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs shadow-md flex items-center gap-1.5 shrink-0 transition"
                  title="My Account"
                >
                  {loggedInUser.avatarUrl ? (
                    <img
                      src={loggedInUser.avatarUrl}
                      alt={loggedInUser.username}
                      className="w-5 h-5 rounded-full object-cover border border-white/40"
                    />
                  ) : (
                    <span className="w-5 h-5 rounded-full bg-white/20 flex items-center justify-center text-[10px]">👤</span>
                  )}
                  <span className="hidden sm:inline font-bold">{loggedInUser.username}</span>
                  <svg className={`w-3.5 h-3.5 transition-transform ${profileDropdownOpen ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M19 9l-7 7-7-7" />
                  </svg>
                </button>

                {/* Profile Dropdown Menu */}
                {profileDropdownOpen && (
                  <div className="absolute right-0 mt-2 w-56 bg-[#0d1527] border border-slate-700 rounded-2xl shadow-2xl py-2 z-50 animate-fade-in text-xs text-slate-200">
                    <div className="px-4 py-3 border-b border-slate-800">
                      <p className="text-white font-bold truncate">{loggedInUser.username}</p>
                      <p className="text-slate-400 text-[11px] truncate mt-0.5">{loggedInUser.email}</p>
                      {loggedInUser.phone && <p className="text-emerald-400 text-[10px] font-mono mt-0.5">{loggedInUser.phone}</p>}
                    </div>

                    <div className="py-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditUsername(loggedInUser.username);
                          setEditEmail(loggedInUser.email);
                          setEditPhone(loggedInUser.phone || '');
                          setShowEditDetailsModal(true);
                          setProfileDropdownOpen(false);
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-slate-800/80 flex items-center gap-2.5 text-slate-200 hover:text-white transition"
                      >
                        <span className="text-blue-400">✏️</span>
                        <span className="font-semibold">Edit Details</span>
                      </button>

                      <button
                        type="button"
                        onClick={async () => {
                          await supabase.auth.signOut().catch(() => {});
                          setLoggedInUser(null);
                          setProfileDropdownOpen(false);
                          alert('You have logged out successfully.');
                        }}
                        className="w-full text-left px-4 py-2.5 hover:bg-red-500/10 flex items-center gap-2.5 text-red-400 hover:text-red-300 transition"
                      >
                        <span>🚪</span>
                        <span className="font-semibold">Logout</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <button
                onClick={() => setCurrentScreen('signin')}
                className="h-[32px] sm:h-[36px] px-3 sm:px-4 rounded-full bg-[#D91E26] hover:bg-[#c51424] text-[#F5F5F7] font-bold text-xs shadow-md transition-all flex items-center gap-1.5 shrink-0"
                title="Sign In"
              >
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
                </svg>
                <span className="hidden sm:inline">Sign In</span>
              </button>
            )}

            {/* Mobile & Tablet Hamburger Button */}
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden w-8 h-8 sm:w-9 sm:h-9 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center shrink-0"
              aria-label="Open menu"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
          </div>

        </div>
      </header>

      {/* Promotional Announcement Bar */}
      <div style={{ background: 'linear-gradient(90deg, #D91E26 0%, #1954CF 50%, #D91E26 100%)', minHeight: '40px' }} className="w-full text-[#F5F5F7] text-xs sm:text-[13px] py-2 px-4 text-center font-bold tracking-wide flex flex-wrap items-center justify-center gap-2 shadow-inner">
        <span className="text-amber-300">⚡</span>
        <span><strong>EXCLUSIVE TECH DEALS:</strong> Up to 50% Off Top Brands • Amazon &amp; Flipkart Verified • Weekly VIP Lucky Dip</span>
        <button onClick={() => setCurrentScreen('catalog')} className="underline text-[#F5F5F7] hover:text-amber-300 ml-1 font-bold cursor-pointer transition">
          Explore Offers
        </button>
      </div>

      {/* MAIN VIEW CONTAINER */}
      <main className="flex-1 w-full p-0">
        
        {/* ==================== SCREEN 1: HOME (STOREFRONT) ==================== */}
        {currentScreen === 'storefront' && (
          <div className="w-full space-y-0">
            
            {/* HERO SECTION */}
            <section style={{ background: 'radial-gradient(circle at 75% 40%, rgba(229, 9, 20, 0.4) 0%, #400B19 50%, #101428 100%)' }} className="w-full py-9 sm:py-14 lg:py-16 px-4 sm:px-6 lg:px-8 relative overflow-hidden">
              <div className="max-w-[1680px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8 items-center">
                
                {/* Left Column */}
                <div className="lg:col-span-7 space-y-4 sm:space-y-5 text-center lg:text-left">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/20 backdrop-blur-md text-[11px] font-bold text-white tracking-wide uppercase">
                    <span>👑 ONE STOP GADGETS</span>
                  </div>
                  <h1 className="text-2xl sm:text-4xl lg:text-6xl font-black text-white leading-[1.12] tracking-tight">
                    Exclusive Tech Deals,<br />
                    VIP Access, Cashback &amp;<br />
                    Weekly <span className="text-[#E50914]">Lucky Dip Prizes</span>
                  </h1>
                  <p className="text-white/85 text-xs sm:text-sm md:text-base max-w-xl font-medium leading-relaxed mx-auto lg:mx-0">
                    Verified deals from top merchants, members-only VIP benefits, extra cashback, and a chance to win exciting gadgets every week.
                  </p>
                  <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center justify-center lg:justify-start gap-3 sm:gap-4 pt-2">
                    <button onClick={() => setCurrentScreen('pricing')} className="w-full sm:w-auto px-7 py-3.5 rounded-full bg-[#E50914] hover:bg-[#c51424] text-white font-black text-xs uppercase tracking-wider shadow-2xl transition hover:scale-105 flex items-center justify-center gap-2">
                      <span>👑</span> <span>Join VIP Now</span>
                    </button>
                    <button onClick={() => setCurrentScreen('luckydip')} className="w-full sm:w-auto px-7 py-3.5 rounded-full bg-white/10 hover:bg-white/20 backdrop-blur-md border border-white/30 text-white font-black text-xs uppercase tracking-wider transition hover:scale-105 flex items-center justify-center gap-2">
                      <span>🎁</span> <span>Try Give Away</span>
                    </button>
                  </div>
                </div>

                {/* Right Column: Clean Animated Hero Product Showcase (2-second rotation, pure floating images) */}
                <div className="lg:col-span-5 relative flex items-center justify-center min-h-[210px] sm:min-h-[300px] lg:min-h-[350px]">
                  <div className="relative w-full max-w-[340px] sm:max-w-[420px] h-[210px] sm:h-[300px] lg:h-[350px] flex items-center justify-center">
                    {heroProducts.map((prod, idx) => {
                      const isActive = idx === heroIndex;
                      return (
                        <div
                          key={prod.id}
                          className={`absolute inset-0 flex items-center justify-center transition-all duration-700 ease-out ${
                            isActive
                              ? 'opacity-100 scale-100 translate-y-0 z-20 drop-shadow-[0_20px_35px_rgba(0,0,0,0.7)]'
                              : 'opacity-0 scale-90 translate-y-6 pointer-events-none z-10'
                          }`}
                        >
                          <img
                            src={prod.image}
                            alt={prod.title}
                            className={`max-h-[195px] sm:max-h-[270px] lg:max-h-[320px] max-w-[90%] object-contain select-none transition-transform duration-700 ${
                              isActive ? 'animate-float-3d' : ''
                            }`}
                          />
                        </div>
                      );
                    })}
                  </div>
                </div>

              </div>
            </section>

            {/* FEATURED GADGET CATEGORIES */}
            <section style={{ background: 'linear-gradient(135deg, #1645C4 0%, #0D2B82 50%, #101428 100%)' }} className="w-full py-10 px-4 sm:px-6 lg:px-8 border-y border-[#1645C4]/30">
              <div className="max-w-[1680px] mx-auto space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-xl sm:text-2xl font-black text-white">Featured Gadget Categories</h2>
                  <button onClick={() => { setActiveCategoryFilter('all'); setCurrentScreen('catalog'); }} className="text-xs font-bold text-amber-300 hover:text-white transition">
                    View All in Directory →
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 xl:grid-cols-8 gap-3">
                  {categories.map(cat => (
                    <div
                      key={cat.id}
                      onClick={() => { setActiveCategoryFilter(cat.id); setCurrentScreen('catalog'); }}
                      className="bg-white/10 hover:bg-white/20 backdrop-blur-md rounded-2xl p-4 border border-white/15 text-center cursor-pointer transition hover:-translate-y-1"
                    >
                      <div className="text-3xl mb-2">{cat.icon}</div>
                      <div className="text-xs font-extrabold text-white truncate">{cat.name}</div>
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* TODAY'S FEATURED DEALS (Milky White #F5F6FA) */}
            <section style={{ background: '#F5F6FA' }} className="w-full py-10 sm:py-12 px-4 sm:px-6 lg:px-8 text-slate-900 border-b border-slate-200 relative">
              <div className="max-w-[1680px] mx-auto space-y-5 sm:space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-xl sm:text-3xl font-black text-slate-900">Today's Featured Deals</h2>
                    <p className="text-xs sm:text-sm text-slate-500 font-medium">Publicly available discounted links verified with partner merchants</p>
                  </div>
                  <div className="flex items-center justify-between sm:justify-end gap-3 w-full sm:w-auto">
                    {/* Left & Right Scroll Arrows */}
                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => scrollFeatured('left')}
                        aria-label="Scroll left"
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white border border-slate-300 text-slate-700 hover:text-white hover:bg-[#E50914] hover:border-[#E50914] shadow-sm flex items-center justify-center transition active:scale-95 text-lg font-black"
                      >
                        ‹
                      </button>
                      <button
                        onClick={() => scrollFeatured('right')}
                        aria-label="Scroll right"
                        className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-white border border-slate-300 text-slate-700 hover:text-white hover:bg-[#E50914] hover:border-[#E50914] shadow-sm flex items-center justify-center transition active:scale-95 text-lg font-black"
                      >
                        ›
                      </button>
                    </div>
                    <button onClick={() => setCurrentScreen('catalog')} className="text-xs sm:text-sm font-extrabold text-[#D91E26] hover:underline pl-2 whitespace-nowrap">
                      Browse All Deals →
                    </button>
                  </div>
                </div>

                {/* Responsive Snap Carousel (1 card mobile, 2 tablet, 3 desktop) */}
                <div
                  ref={featuredScrollRef}
                  className="flex gap-3 sm:gap-4 overflow-x-auto snap-x snap-mandatory pb-4 pt-1 scroll-smooth [&::-webkit-scrollbar]:hidden"
                  style={{ scrollbarWidth: 'none', msOverflowStyle: 'none' }}
                >
                  {homepageDeals.map(deal => {
                    const locked = isDealLocked(deal);
                    return (
                      <div
                        key={deal.id}
                        onClick={() => setSelectedProduct(deal)}
                        className="w-full sm:w-[calc((100%-1rem)/2)] lg:w-[calc((100%-2rem)/3)] shrink-0 snap-start bg-white rounded-2xl p-3.5 sm:p-5 border border-slate-200 hover:border-[#1645C4] shadow-sm hover:shadow-xl transition-all duration-300 flex items-center justify-between gap-3 sm:gap-4 cursor-pointer relative overflow-hidden group"
                      >
                        <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#F5F6FA] flex items-center justify-center shrink-0 border border-slate-100 relative overflow-hidden group-hover:scale-105 transition-transform">
                          {deal.imageUrl || deal.image_path ? (
                            <img
                              src={deal.imageUrl || deal.image_path}
                              alt={deal.title}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                if (e.currentTarget.parentElement) {
                                  const span = document.createElement('span');
                                  span.className = 'text-3xl sm:text-4xl';
                                  span.innerText = deal.icon || '🎁';
                                  e.currentTarget.parentElement.appendChild(span);
                                }
                              }}
                            />
                          ) : (
                            <span className="text-3xl sm:text-4xl">{deal.icon}</span>
                          )}
                          {locked && (
                            <div className="absolute inset-0 bg-black/65 backdrop-blur-[1px] rounded-xl flex items-center justify-center text-amber-300 text-xs font-black shadow-inner z-10">
                              🔒 VIP
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-red-100 text-[#E50914]">{deal.discount}</span>
                            <span className="text-[10px] font-medium text-slate-500 truncate max-w-[140px]">{deal.storeIcon} {deal.store}</span>
                          </div>
                          <h4 className="font-extrabold text-xs sm:text-sm text-slate-900 line-clamp-2 leading-snug group-hover:text-[#1645C4] transition-colors">{deal.title}</h4>
                          <div className="flex items-baseline gap-2">
                            {locked ? (
                              <span className="text-[11px] font-black px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                                🔒 Hidden Price (VIP Only)
                              </span>
                            ) : (
                              <>
                                <span className="text-sm sm:text-base font-black text-[#E50914]">{deal.price}</span>
                                <span className="text-[10px] sm:text-xs text-slate-400 line-through">{deal.original}</span>
                              </>
                            )}
                          </div>
                        </div>
                        <button className="w-8 h-8 rounded-full bg-red-50 text-[#E50914] group-hover:bg-[#E50914] group-hover:text-white flex items-center justify-center text-sm font-bold shrink-0 transition-colors shadow-sm">
                          →
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>
            </section>

            {/* REAL WINNERS SECTION */}
            <section style={{ background: 'radial-gradient(circle at 50% 30%, rgba(229, 9, 20, 0.25) 0%, #400B19 60%, #101428 100%)' }} className="w-full py-14 px-4 sm:px-6 lg:px-8 text-white text-center border-y border-[#400B19]">
              <div className="max-w-[1680px] mx-auto space-y-6">
                <div className="space-y-2">
                  <div className="text-amber-400 font-black text-xs uppercase tracking-wider">🏆 OFFICIAL WINNERS</div>
                  <h2 className="text-3xl sm:text-4xl font-black">{liveWinners.length > 0 ? `${liveWinners.length} verified winner${liveWinners.length > 1 ? 's' : ''}` : 'Official Give Away Winners'}</h2>
                  <p className="text-white/80 text-xs sm:text-sm">
                    {liveWinners.length > 0 ? (
                      <>
                        <span className="text-amber-300 font-bold">Latest Live Winner:</span> {liveWinners[0].name} ({liveWinners[0].city || 'India'}), {liveWinners[0].prize} — Ticket #{liveWinners[0].ticketNumber}.
                      </>
                    ) : (
                      'No contest winners declared yet. Super Admin can announce winners directly from the command center!'
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-4 overflow-x-auto snap-x snap-mandatory pb-4 justify-start lg:justify-center [&::-webkit-scrollbar]:hidden">
                  {winners.length > 0 ? (
                    winners.map((w, idx) => (
                      <div key={idx} className="shrink-0 w-[210px] sm:w-48 snap-center bg-[#350C12] rounded-3xl p-5 border border-amber-400 shadow-amber-500/20 ring-2 ring-amber-400/30 flex flex-col items-center text-center shadow-xl">
                        <div style={{ backgroundColor: w.color }} className="w-14 h-14 rounded-full text-white font-black text-xl flex items-center justify-center shadow-md mb-2">
                          {w.initial}
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-900 animate-pulse font-extrabold text-[9px] uppercase mb-1">
                          👑 OFFICIAL WINNER
                        </span>
                        <h4 className="text-white font-black text-sm">{w.name}</h4>
                        {w.city && <span className="text-[10px] text-slate-300">📍 {w.city}</span>}
                        <p className="text-amber-200 text-xs font-semibold mt-1 truncate w-full">{w.prize}</p>
                        <p className="text-white/40 text-[10px] mt-2">{w.date}</p>
                      </div>
                    ))
                  ) : (
                    <div className="py-8 text-center text-white/60 text-sm">
                      Winners will be showcased here once declared by the Super Admin.
                    </div>
                  )}
                </div>
                <button onClick={() => setCurrentScreen('luckydip')} className="text-xs font-bold text-amber-300 hover:underline">
                  SEE EVERY WINNER →
                </button>
              </div>
            </section>

            {/* VIP PRICING SECTION (Milky White #F5F6FA Section with Luxury Red + Gold VIP Cards) */}
            <section style={{ background: '#F5F6FA' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 text-slate-900 border-b border-slate-200">
              <div className="max-w-[1680px] mx-auto space-y-8 sm:space-y-10 text-center">
                <div className="space-y-3">
                  <span className="text-xs font-black uppercase tracking-wider bg-gradient-to-r from-[#B51224] to-[#D4AF37] text-white px-3.5 py-1 rounded-full shadow-sm">
                    ONE STOP VIP
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">Simple, Transparent VIP Pricing</h2>
                  <p className="text-sm text-slate-600 max-w-2xl mx-auto font-medium">
                    Unlock members-only secret voucher links, extra merchant cashback, and instant price alerts.
                  </p>
                </div>

                {renderAvailableCouponsBanner()}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-6 text-left items-stretch pt-4">
                  {(() => {
                    const p1 = getPlan('one-month');
                    const p3 = getPlan('three-month');
                    const p6 = getPlan('six-month');
                    const p1y = getPlan('annual');
                    return (
                      <>
                        {/* Card 1: 1 Month VIP */}
                        <div
                          style={{
                            background: 'linear-gradient(145deg, #400B19 0%, #7A0C1A 50%, #B51224 100%)',
                          }}
                          className="rounded-3xl p-6 lg:p-7 border border-[#D4AF37]/40 shadow-xl hover:shadow-2xl hover:border-[#D4AF37] transition-all duration-300 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-1"
                        >
                          <div className="absolute -top-12 -right-12 w-36 h-36 bg-[#D4AF37]/15 rounded-full blur-2xl pointer-events-none group-hover:bg-[#D4AF37]/25 transition-all"></div>
                          <div className="space-y-4 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37] bg-black/40 px-3 py-1 rounded-full border border-[#D4AF37]/30">
                                {p1.badge}
                              </span>
                              <span className="text-2xl">⭐</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-lg text-white">{p1.name}</h4>
                              <p className="text-xs text-rose-100/80 mt-1">Flexible month-to-month access</p>
                            </div>
                            <div className="pt-2 border-t border-white/10">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">₹{p1.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ month</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-semibold mt-1">{p1.days} days validity • Cancel anytime</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/10 text-xs text-white/95">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Full Deals Directory access</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span><strong>{p1.entries}x</strong> Weekly VIP Giveaway {p1.entries > 1 ? 'tickets' : 'ticket'}</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Instant Telegram deal drops</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p1.id, p1.name, `₹${p1.price}`, p1.price, p1.duration, p1.days, p1.entries)}
                            className="mt-6 w-full py-3 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-lg transition active:scale-[0.98] border border-amber-200"
                          >
                            Get VIP Pass (1 Month)
                          </button>
                        </div>

                        {/* Card 2: 3 Months VIP */}
                        <div
                          style={{
                            background: 'linear-gradient(145deg, #450B18 0%, #850E1D 50%, #B51224 100%)',
                          }}
                          className="rounded-3xl p-6 lg:p-7 border border-[#D4AF37]/50 shadow-xl hover:shadow-2xl hover:border-[#D4AF37] transition-all duration-300 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-1"
                        >
                          <div className="space-y-4 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37] bg-black/40 px-3 py-1 rounded-full border border-[#D4AF37]/30">
                                {p3.badge}
                              </span>
                              <span className="text-2xl">🔥</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-lg text-white">{p3.name}</h4>
                              <p className="text-xs text-rose-100/80 mt-1">{p3.days} days access (~₹{Math.round(p3.price / 3)}/mo)</p>
                            </div>
                            <div className="pt-2 border-t border-white/10">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">₹{p3.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ 3 mo</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-semibold mt-1">Save 33% vs monthly plan</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/10 text-xs text-white/95">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Everything in 1 Month plan</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span><strong>{p3.entries}x</strong> Weekly Giveaway entries</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Early access to flash sales</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p3.id, p3.name, `₹${p3.price}`, p3.price, p3.duration, p3.days, p3.entries)}
                            className="mt-6 w-full py-3 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-lg transition active:scale-[0.98] border border-amber-200"
                          >
                            Get VIP Pass (3 Months)
                          </button>
                        </div>

                        {/* Card 3: 6 Months VIP (MOST POPULAR) */}
                        <div
                          style={{
                            background: 'linear-gradient(145deg, #500917 0%, #9E1020 40%, #B51224 80%, #D4AF37 120%)',
                          }}
                          className="rounded-3xl p-6 lg:p-7 border-2 border-[#D4AF37] shadow-[0_10px_35px_rgba(212,175,55,0.4)] hover:shadow-[0_15px_45px_rgba(212,175,55,0.55)] transition-all duration-300 flex flex-col justify-between relative overflow-visible transform md:-translate-y-2 z-10 group"
                        >
                          <span className="absolute -top-3.5 left-1/2 transform -translate-x-1/2 bg-gradient-to-r from-[#D4AF37] via-amber-200 to-[#D4AF37] text-[#400B19] text-[10px] font-black px-4 py-1 rounded-full uppercase tracking-wider shadow-md border border-white/50 shrink-0 whitespace-nowrap">
                            ★ MOST POPULAR • BEST SELLER ★
                          </span>
                          <div className="absolute top-0 right-0 w-44 h-44 bg-[#D4AF37]/25 rounded-full blur-3xl pointer-events-none group-hover:bg-[#D4AF37]/35 transition-all"></div>
                          <div className="space-y-4 pt-2 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#400B19] bg-gradient-to-r from-[#D4AF37] to-[#F5DEB3] px-3 py-1 rounded-full font-bold shadow-sm">
                                {p6.badge}
                              </span>
                              <span className="text-2xl">👑</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-xl text-white flex items-center gap-1.5"><span>{p6.name}</span></h4>
                              <p className="text-xs text-rose-100/90 mt-1">{p6.days} days (~₹{Math.round(p6.price / 6)}/mo)</p>
                            </div>
                            <div className="pt-2 border-t border-white/15">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-amber-200 tracking-tight drop-shadow-sm">₹{p6.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ 6 mo</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-bold mt-1">Save 50% vs monthly plan</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/15 text-xs text-white">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span>Everything in 3 Months plan</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span><strong>{p6.entries}x Giveaway entries</strong> / draw</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span>VIP-only secret voucher links</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span>Priority Telegram concierge</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p6.id, `${p6.name} (Best Seller)`, `₹${p6.price}`, p6.price, p6.duration, p6.days, p6.entries)}
                            className="mt-6 w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-amber-300 to-[#D4AF37] text-[#350C12] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-[0_4px_20px_rgba(212,175,55,0.4)] transition active:scale-[0.98] border border-white"
                          >
                            Get VIP Pass (6-Month)
                          </button>
                        </div>

                        {/* Card 4: 1 Year VIP */}
                        <div
                          style={{
                            background: 'linear-gradient(145deg, #400B19 0%, #6B0E1B 45%, #B51224 85%, #8A6D1C 100%)',
                          }}
                          className="rounded-3xl p-6 lg:p-7 border border-[#D4AF37]/50 shadow-xl hover:shadow-2xl hover:border-[#D4AF37] transition-all duration-300 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-1"
                        >
                          <div className="absolute -top-12 -right-12 w-36 h-36 bg-[#D4AF37]/15 rounded-full blur-2xl pointer-events-none group-hover:bg-[#D4AF37]/25 transition-all"></div>
                          <div className="space-y-4 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37] bg-black/40 px-3 py-1 rounded-full border border-[#D4AF37]/30">
                                {p1y.badge}
                              </span>
                              <span className="text-2xl">💎</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-lg text-white">{p1y.name}</h4>
                              <p className="text-xs text-rose-100/80 mt-1">{p1y.days} days (~₹{Math.round(p1y.price / 12)}/mo • Save 67%)</p>
                            </div>
                            <div className="pt-2 border-t border-white/10">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">₹{p1y.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ year</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-semibold mt-1">Full {p1y.days} Days • Best Value</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/10 text-xs text-white/95">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Everything in 6 Months plan</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span><strong>{p1y.entries}x Giveaway entries</strong> / draw</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Dedicated WhatsApp concierge</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Price drop guarantee alerts</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p1y.id, `${p1y.name} (Max Value)`, `₹${p1y.price}`, p1y.price, p1y.duration, p1y.days, p1y.entries)}
                            className="mt-6 w-full py-3 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-lg transition active:scale-[0.98] border border-amber-200"
                          >
                            Get VIP Pass (1 Year)
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </section>

          </div>
        )}

        {/* ==================== SCREEN 2: DEDICATED DEALS DIRECTORY ==================== */}
        {currentScreen === 'catalog' && (
          <div className="w-full space-y-0">
            {/* Header Banner */}
            <div style={{ background: 'radial-gradient(circle at 75% 40%, rgba(229, 9, 20, 0.35) 0%, #400B19 50%, #101428 100%)' }} className="w-full py-10 px-4 sm:px-6 lg:px-8 border-b border-white/10">
              <div className="max-w-[1680px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center gap-3">
                    {/* Back to Home Button */}
                    <button
                      onClick={() => setCurrentScreen('storefront')}
                      className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 hover:bg-[#E50914] text-white text-xs font-bold transition-all duration-200 border border-white/20 hover:border-[#E50914] shadow-sm group"
                      title="Return to Home Page"
                    >
                      <span className="text-sm transform group-hover:-translate-x-0.5 transition-transform">←</span>
                      <span>Back to Home</span>
                    </button>
                    <div className="text-xs text-amber-300 font-bold uppercase tracking-wider">⚡ LIVE DIRECTORY</div>
                  </div>
                  <h1 className="text-3xl font-black text-white">All Tech Deals &amp; Directory</h1>
                  <p className="text-xs text-slate-300">Verified partner discounts from Amazon India, Flipkart, and Apple</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setCurrentScreen('storefront')}
                    className="hidden sm:inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white text-slate-900 hover:bg-[#E50914] hover:text-white text-xs font-black transition-all shadow-md"
                  >
                    <span>🏠 Home Page</span>
                  </button>
                  <span className="text-xs font-bold px-3 py-1.5 rounded-full bg-white/10 border border-white/20">
                    Showing: {filteredDeals.length} Deals
                  </span>
                </div>
              </div>
            </div>

            {/* Category & Price Dropdowns Bar (No scrolling, clean dropdown selectors with live item counts in brackets) */}
            <div className="w-full bg-[#101428] border-b border-white/10 px-4 sm:px-6 lg:px-8 py-4">
              <div className="max-w-[1680px] mx-auto flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
                
                {/* Left: Category & Price Dropdowns */}
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 sm:gap-4 flex-1">
                  
                  {/* Category Dropdown */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <label htmlFor="category-select" className="w-24 sm:w-auto text-xs font-black uppercase text-amber-300 tracking-wider flex items-center gap-1.5 shrink-0">
                      <span>🏷️</span>
                      <span>Category:</span>
                    </label>
                    <div className="relative flex-1 min-w-0 sm:w-72">
                      <select
                        id="category-select"
                        value={activeCategoryFilter}
                        onChange={(e) => setActiveCategoryFilter(e.target.value)}
                        className="w-full appearance-none px-4 py-2.5 pr-10 rounded-xl font-bold text-xs bg-[#070b13] text-white border border-slate-700 hover:border-red-500 focus:outline-none focus:border-red-500 transition shadow-inner cursor-pointer"
                      >
                        <option value="all">
                          All Categories ({allCombinedDeals.length})
                        </option>
                        {categories.map(cat => {
                          const count = allCombinedDeals.filter(d => 
                            d.categoryId === cat.id || d.category.toLowerCase() === cat.name.toLowerCase()
                          ).length;
                          return (
                            <option key={cat.id} value={cat.id}>
                              {cat.icon} {cat.name} ({count})
                            </option>
                          );
                        })}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-400">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>
                  </div>

                  {/* Price Filter Dropdown */}
                  <div className="flex items-center gap-2.5 min-w-0">
                    <label htmlFor="price-select" className="w-24 sm:w-auto text-xs font-black uppercase text-amber-300 tracking-wider flex items-center gap-1.5 shrink-0">
                      <span>💰</span>
                      <span>Price:</span>
                    </label>
                    <div className="relative flex-1 min-w-0 sm:w-60">
                      <select
                        id="price-select"
                        value={activePriceFilter}
                        onChange={(e) => setActivePriceFilter(e.target.value as PriceFilter)}
                        className="w-full appearance-none px-4 py-2.5 pr-10 rounded-xl font-bold text-xs bg-[#070b13] text-amber-400 border border-slate-700 hover:border-red-500 focus:outline-none focus:border-red-500 transition shadow-inner cursor-pointer"
                      >
                        <option value="all">
                          All Prices ({allCombinedDeals.length})
                        </option>
                        {priceTiers.map(tier => (
                          <option key={tier.tier_key} value={tier.tier_key}>
                            {tier.label} ({allCombinedDeals.filter(d => matchesPriceTier(Number(d.numeric_price || 0), tier.tier_key)).length})
                          </option>
                        ))}
                      </select>
                      <div className="pointer-events-none absolute inset-y-0 right-0 flex items-center px-3 text-slate-400">
                        <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M19 9l-7 7-7-7" />
                        </svg>
                      </div>
                    </div>
                  </div>

                </div>

                {/* Right: Sort By & Reset */}
                <div className="flex items-center justify-between md:justify-end gap-3 shrink-0 w-full md:w-auto">
                  <span className="text-xs font-bold text-slate-400">Sort By:</span>
                  <select
                    value={activeSortOption}
                    onChange={(e) => setActiveSortOption(e.target.value as SortOption)}
                    aria-label="Sort Deals"
                    className="bg-[#070b13] border border-slate-700 rounded-xl px-3 py-2 text-xs text-white font-bold focus:outline-none focus:border-[#E50914] cursor-pointer"
                  >
                    <option value="latest">Latest Deals</option>
                    <option value="price-asc">Price: Low to High</option>
                    <option value="price-desc">Price: High to Low</option>
                    <option value="discount-desc">Biggest Discount (%)</option>
                  </select>

                  {(activeCategoryFilter !== 'all' || activePriceFilter !== 'all' || searchQuery) && (
                    <button
                      onClick={() => { setActiveCategoryFilter('all'); setActivePriceFilter('all'); setSearchQuery(''); }}
                      className="px-3 py-2 rounded-xl bg-red-600/20 hover:bg-red-600 text-red-400 hover:text-white border border-red-500/30 text-xs font-bold transition flex items-center gap-1"
                    >
                      <span>✕</span>
                      <span>Clear</span>
                    </button>
                  )}
                </div>

              </div>

              {/* Visible Category Filter Pills (Previous & Newly Created Categories) */}
              <div className="max-w-[1680px] mx-auto pt-3.5 mt-3.5 border-t border-white/10 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveCategoryFilter('all')}
                  className={`px-3 py-1.5 rounded-full text-xs font-bold transition border ${
                    activeCategoryFilter === 'all'
                      ? 'bg-[#E50914] text-white border-[#E50914] shadow-md shadow-red-600/30'
                      : 'bg-[#070b13] text-slate-300 border-slate-700 hover:border-white/40 hover:text-white'
                  }`}
                >
                  All ({allCombinedDeals.length})
                </button>
                {categories.map(cat => {
                  const count = allCombinedDeals.filter(d =>
                    d.categoryId === cat.id || (d.category || '').toLowerCase() === cat.name.toLowerCase()
                  ).length;
                  const isActive = activeCategoryFilter === cat.id || activeCategoryFilter.toLowerCase() === cat.name.toLowerCase();
                  return (
                    <button
                      type="button"
                      key={cat.id}
                      onClick={() => setActiveCategoryFilter(cat.id)}
                      className={`px-3 py-1.5 rounded-full text-xs font-bold transition border flex items-center gap-1.5 ${
                        isActive
                          ? 'bg-[#E50914] text-white border-[#E50914] shadow-md shadow-red-600/30'
                          : 'bg-[#070b13] text-slate-300 border-slate-700 hover:border-white/40 hover:text-white'
                      }`}
                    >
                      <span>{cat.icon}</span>
                      <span>{cat.name}</span>
                      <span className="text-[10px] opacity-75">({count})</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Product Cards Grid on Milky White #F5F6FA */}
            <div style={{ background: '#F5F6FA' }} className="w-full py-10 px-4 sm:px-6 lg:px-8 text-slate-900 min-h-[500px]">
              <div className="max-w-[1680px] mx-auto">
                {filteredDeals.length === 0 ? (
                  <div className="text-center py-20 space-y-3">
                    <div className="text-5xl">🔍</div>
                    <h3 className="text-lg font-black text-slate-800">No matching deals found</h3>
                    <p className="text-xs text-slate-500">Try selecting a different category or clearing your search query.</p>
                    <button onClick={() => { setSearchQuery(''); setActiveCategoryFilter('all'); setActivePriceFilter('all'); setActiveSortOption('latest'); }} className="px-5 py-2 rounded-xl bg-[#1645C4] hover:bg-[#12389E] text-white font-bold text-xs transition shadow-md">
                      Reset All Filters &amp; Sorting
                    </button>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-4">
                    {filteredDeals.map(deal => {
                      const locked = isDealLocked(deal);
                      return (
                        <div
                          key={deal.id}
                          onClick={() => setSelectedProduct(deal)}
                          className="bg-white rounded-2xl p-4 border border-slate-200 hover:border-[#1645C4] shadow-sm hover:shadow-xl transition flex flex-col justify-between cursor-pointer relative overflow-hidden group"
                        >
                          <div className="space-y-3">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold text-slate-500">{deal.storeIcon} {deal.store}</span>
                              <span className="text-[10px] font-black px-2 py-0.5 rounded bg-red-100 text-[#E50914]">{deal.discount}</span>
                            </div>

                            <div className="w-full h-44 rounded-xl bg-white flex items-center justify-center relative overflow-hidden border border-slate-100 p-2 group-hover:scale-[1.02] transition-transform">
                              {deal.imageUrl || deal.image_path ? (
                                <img
                                  src={deal.imageUrl || deal.image_path}
                                  alt={deal.title}
                                  className="w-full h-full object-contain"
                                  onError={(e) => {
                                    e.currentTarget.style.display = 'none';
                                    if (e.currentTarget.parentElement) {
                                      const span = document.createElement('span');
                                      span.className = 'text-5xl';
                                      span.innerText = deal.icon || '🎁';
                                      e.currentTarget.parentElement.appendChild(span);
                                    }
                                  }}
                                />
                              ) : (
                                <span className="text-5xl">{deal.icon}</span>
                              )}
                              {locked && (
                                <div className="absolute inset-0 bg-black/65 backdrop-blur-xs rounded-xl flex flex-col items-center justify-center text-white p-2 text-center z-10">
                                  <span className="text-lg">🔒</span>
                                  <span className="text-[10px] font-black text-amber-300 uppercase">VIP Exclusive Deal</span>
                                </div>
                              )}
                            </div>

                            <div className="space-y-1">
                              <div className="text-[10px] font-extrabold uppercase text-[#1645C4]">{deal.category}</div>
                              <h4 className="font-extrabold text-xs text-slate-900 group-hover:text-[#1645C4] transition line-clamp-2">{deal.title}</h4>
                            </div>
                          </div>

                          <div className="pt-3 border-t border-slate-100 flex items-center justify-between mt-3">
                            <div>
                              {locked ? (
                                <div className="text-xs font-black px-2 py-1 rounded bg-amber-100 text-amber-900">
                                  🔒 Price Hidden
                                </div>
                              ) : (
                                <>
                                  <div className="text-base font-black text-[#E50914]">{deal.price}</div>
                                  <div className="text-[10px] text-slate-400 line-through">{deal.original}</div>
                                </>
                              )}
                            </div>
                            {locked ? (
                              <button
                                onClick={(e) => { e.stopPropagation(); setShowVipPopup(true); }}
                                className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-600 hover:to-amber-700 text-slate-950 font-black text-xs shadow transition flex items-center gap-1 active:scale-95"
                              >
                                <span>🔒 VIP Pass</span>
                              </button>
                            ) : (
                              <button
                                onClick={(e) => { e.stopPropagation(); setSelectedProduct(deal); }}
                                className="px-3.5 py-1.5 rounded-xl bg-[#1645C4] hover:bg-[#12389E] text-white font-bold text-xs shadow transition flex items-center gap-1"
                              >
                                <span>View Deal</span>
                                <span>→</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        )}

        {/* ==================== SCREEN 3: ABOUT US (STRONG BRAND STORY) ==================== */}
        {currentScreen === 'about' && (
          <div className="w-full space-y-0 text-slate-900">
            
            {/* 1. Hero Brand Story Section (Burgundy to Navy Gradient) */}
            <div style={{ background: 'radial-gradient(circle at 70% 30%, rgba(229, 9, 20, 0.4) 0%, #400B19 55%, #101428 100%)' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 text-white border-b border-white/10 relative overflow-hidden">
              <div className="max-w-[1680px] mx-auto relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-center">
                <div className="lg:col-span-7 space-y-6">
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/10 border border-white/20 text-xs font-bold text-amber-300">
                    <span>⚡</span>
                    <span>OUR BRAND STORY</span>
                  </div>
                  
                  <h1 className="text-3xl sm:text-5xl font-black text-white leading-tight tracking-tight">
                    ONE STOP GADGETS – <span className="text-[#FF304D]">Where Smart Shopping</span> Meets Exciting Opportunities.
                  </h1>

                  <div className="space-y-4 text-sm sm:text-base text-slate-200/90 leading-relaxed font-normal pt-2">
                    <p>
                      Technology is part of everyday life, but finding the right gadgets at the right prices shouldn't be difficult.
                    </p>
                    <p>
                      At <strong className="text-white">ONE STOP GADGETS</strong>, we believe everyone deserves access to exciting technology deals, smarter shopping opportunities, and rewarding experiences.
                    </p>
                    <p>
                      Our vision is to bring gadget discovery, exclusive discounts, VIP benefits, and Lucky Dip opportunities together on one convenient platform.
                    </p>
                    <p>
                      Whether you're searching for your next smartphone, upgrading your laptop, exploring affordable accessories, or discovering premium offers, ONE STOP GADGETS is designed to make your shopping journey simpler, smarter, and more exciting.
                    </p>
                    <div className="p-4 rounded-2xl bg-white/10 border-l-4 border-[#E50914] text-white font-bold text-base sm:text-lg">
                      "We're not just building a deals platform. We're building a community of smart shoppers."
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-4 pt-4">
                    <button
                      onClick={() => setCurrentScreen('catalog')}
                      className="px-6 py-3 rounded-full bg-[#E50914] hover:bg-[#C51424] text-white text-xs sm:text-sm font-black shadow-lg transition active:scale-95 flex items-center gap-2"
                    >
                      <span>Explore Curated Deals</span>
                      <span>→</span>
                    </button>
                    <button
                      onClick={() => setCurrentScreen('storefront')}
                      className="px-6 py-3 rounded-full bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-bold border border-white/20 transition"
                    >
                      Back to Home
                    </button>
                  </div>
                </div>

                {/* Right Side Fitted & Responsive Brand Emblem / Artwork */}
                <div className="lg:col-span-5 flex justify-center items-center">
                  <div className="relative group w-full max-w-[360px] sm:max-w-[420px] lg:max-w-full aspect-square flex items-center justify-center p-2 sm:p-4">
                    {/* Glowing background ambient effect */}
                    <div className="absolute inset-0 bg-gradient-to-tr from-[#00b4d8]/20 via-[#e50914]/20 to-[#f59e0b]/20 rounded-3xl blur-2xl group-hover:blur-3xl transition duration-500 opacity-80 pointer-events-none"></div>
                    <img
                      src="/brand-logo.png"
                      alt="One Stop Gadgets Official Emblem"
                      className="relative z-10 w-full h-auto max-h-[460px] object-contain rounded-2xl sm:rounded-3xl shadow-2xl border border-white/15 drop-shadow-[0_15px_30px_rgba(0,0,0,0.6)] transform transition-transform duration-300 hover:scale-[1.02]"
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* 2. Mission, Vision & Promise Section (Royal Blue Gradient #1645C4) */}
            <div style={{ background: 'linear-gradient(135deg, #1645C4 0%, #10349A 60%, #101428 100%)' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 text-white border-b border-white/10">
              <div className="max-w-[1680px] mx-auto space-y-8 sm:space-y-10">
                <div className="text-center space-y-2">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">OUR PILLARS</span>
                  <h2 className="text-3xl sm:text-4xl font-black">Mission, Vision &amp; Promise</h2>
                  <p className="text-xs sm:text-sm text-blue-100 max-w-xl mx-auto">The principles that guide our curation and shopping experience every day.</p>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {/* Mission */}
                  <div
                    style={{ transition: 'background-color 0.3s ease, border-color 0.3s ease, transform 0.3s ease' }}
                    className="bg-white/10 backdrop-blur-md rounded-3xl p-7 border border-white/20 hover:!bg-[#460d1b] hover:border-[#FF304D]/60 shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between cursor-pointer group"
                  >
                    <div className="space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                        🎯
                      </div>
                      <h3 className="text-xl font-black text-white">Our Mission</h3>
                      <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                        Make technology deals easier to discover, compare, and access with trusted merchant links and transparent price verification.
                      </p>
                    </div>
                  </div>

                  {/* Vision */}
                  <div
                    style={{ transition: 'background-color 0.3s ease, border-color 0.3s ease, transform 0.3s ease' }}
                    className="bg-white/10 backdrop-blur-md rounded-3xl p-7 border border-white/20 hover:!bg-[#460d1b] hover:border-[#FF304D]/60 shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between cursor-pointer group"
                  >
                    <div className="space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                        🔭
                      </div>
                      <h3 className="text-xl font-black text-white">Our Vision</h3>
                      <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                        Become a trusted destination for gadget discovery, premium offers, and rewarding shopping experiences across India.
                      </p>
                    </div>
                  </div>

                  {/* Promise */}
                  <div
                    style={{ transition: 'background-color 0.3s ease, border-color 0.3s ease, transform 0.3s ease' }}
                    className="bg-white/10 backdrop-blur-md rounded-3xl p-7 border border-white/20 hover:!bg-[#460d1b] hover:border-[#FF304D]/60 shadow-xl hover:-translate-y-1 transition-all duration-300 flex flex-col justify-between cursor-pointer group"
                  >
                    <div className="space-y-3">
                      <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                        🤝
                      </div>
                      <h3 className="text-xl font-black text-white">Our Promise</h3>
                      <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                        Transparency, convenience, and customer-focused service without hidden subscription surprises or misleading discounts.
                      </p>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* 3. Why We're Different (Milky White #F5F6FA with Feature Cards) */}
            <div style={{ background: '#F5F6FA' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200">
              <div className="max-w-[1680px] mx-auto space-y-10 sm:space-y-12">
                <div className="text-center space-y-3">
                  <span className="text-xs font-black uppercase tracking-wider bg-red-100 text-[#E50914] px-3 py-1 rounded-full">
                    PLATFORM ADVANTAGES
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">Why We're Different</h2>
                  <p className="text-xs sm:text-sm text-slate-600 max-w-2xl mx-auto font-medium">
                    Built from the ground up to solve gadget discovery, verified discount tracking, and exciting community rewards.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  
                  {/* Card 1 */}
                  <div className="bg-white rounded-3xl p-6 border border-slate-200 hover:border-[#E50914] shadow-sm hover:shadow-xl transition-all duration-300 space-y-3 group">
                    <div className="w-12 h-12 rounded-2xl bg-red-50 text-[#E50914] flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      🎁
                    </div>
                    <h4 className="text-base font-black text-slate-900">Free Gadget Deals For Everyone</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Publicly accessible discounted offers across smartphones, laptops, audio gear, and everyday accessories with no upfront fee required.
                    </p>
                  </div>

                  {/* Card 2 */}
                  <div className="bg-white rounded-3xl p-6 border border-slate-200 hover:border-[#1645C4] shadow-sm hover:shadow-xl transition-all duration-300 space-y-3 group">
                    <div className="w-12 h-12 rounded-2xl bg-blue-50 text-[#1645C4] flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      👑
                    </div>
                    <h4 className="text-base font-black text-slate-900">Exclusive VIP Premium Offers</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Unlocked access to high-value tech deals (≥ ₹50,000), secret merchant voucher drops, and early notifications on flash deals.
                    </p>
                  </div>

                  {/* Card 3 */}
                  <div className="bg-white rounded-3xl p-6 border border-slate-200 hover:border-[#E50914] shadow-sm hover:shadow-xl transition-all duration-300 space-y-3 group">
                    <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      ⚡
                    </div>
                    <h4 className="text-base font-black text-slate-900">Smart Category &amp; Price Filters</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Filter deals effortlessly by budget: Under ₹99, ₹100–₹499, ₹500–₹999, and ₹1,000+ with 4 real-time sorting modes.
                    </p>
                  </div>

                  {/* Card 4 */}
                  <div className="bg-white rounded-3xl p-6 border border-slate-200 hover:border-[#1645C4] shadow-sm hover:shadow-xl transition-all duration-300 space-y-3 group">
                    <div className="w-12 h-12 rounded-2xl bg-purple-50 text-purple-600 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      💳
                    </div>
                    <h4 className="text-base font-black text-slate-900">Flexible VIP Passes</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Transparent membership options with 1 Month (₹99), 3 Months (₹199), 6 Months (₹299), and 1 Year (₹399) passes payable via UPI, Debit, or Credit Card.
                    </p>
                  </div>

                  {/* Card 5 */}
                  <div className="bg-white rounded-3xl p-6 border border-slate-200 hover:border-[#E50914] shadow-sm hover:shadow-xl transition-all duration-300 space-y-3 group">
                    <div className="w-12 h-12 rounded-2xl bg-rose-50 text-[#E50914] flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      🏆
                    </div>
                    <h4 className="text-base font-black text-slate-900">Lucky Dip &amp; Prize Announcements</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Weekly flagship giveaways featuring genuine Apple iPhone 16 Pro Max draws with transparent winner showcases and certified fairness.
                    </p>
                  </div>

                  {/* Card 6 */}
                  <div className="bg-white rounded-3xl p-6 border border-slate-200 hover:border-[#1645C4] shadow-sm hover:shadow-xl transition-all duration-300 space-y-3 group">
                    <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      🛒
                    </div>
                    <h4 className="text-base font-black text-slate-900">Multi-Merchant Verified Access</h4>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      Direct, authenticated links to top e-commerce platforms like Amazon India and Flipkart with accurate prices and merchant disclosures.
                    </p>
                  </div>

                </div>

                {/* 4. Strong Call-to-Action Card */}
                <div className="p-8 sm:p-10 rounded-3xl bg-gradient-to-r from-[#400B19] via-[#B51224] to-[#1645C4] text-white text-center space-y-4 shadow-2xl">
                  <h3 className="text-2xl sm:text-3xl font-black">
                    Join ONE STOP GADGETS – Shop Smarter, Discover More!
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-200 max-w-xl mx-auto">
                    Start exploring verified discounts today or activate your VIP Pass to unlock exclusive high-ticket electronics deals and Lucky Dip tickets.
                  </p>
                  <div className="pt-2 flex flex-wrap justify-center gap-3">
                    <button
                      onClick={() => setCurrentScreen('catalog')}
                      className="px-6 py-3 rounded-full bg-white text-slate-900 hover:bg-slate-100 text-xs font-black shadow-lg transition active:scale-95"
                    >
                      Browse Tech Deals
                    </button>
                    <button
                      onClick={() => handleOpenPayment('six-month', '6 Months Pass (Best Seller)', '₹299', 299, '6 Calendar Months', 180, 3)}
                      className="px-6 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] hover:brightness-110 text-xs font-black shadow-lg transition active:scale-95 border border-amber-200"
                    >
                      Unlock VIP Pass Now
                    </button>
                  </div>
                </div>

              </div>
            </div>

          </div>
        )}

        {currentScreen === 'contact' && (
          <div className="w-full px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
            <div className="max-w-4xl mx-auto p-5 sm:p-8 bg-white/10 rounded-3xl border border-white/20 space-y-4 text-white">
              <h1 className="text-2xl font-black">Contact Us</h1>
              <input type="text" placeholder="Your Name" className="w-full bg-black/40 border border-white/20 p-3 rounded-xl text-xs sm:text-sm" />
              <input type="email" placeholder="Email Address" className="w-full bg-black/40 border border-white/20 p-3 rounded-xl text-xs sm:text-sm" />
              <textarea placeholder="Message" rows={4} className="w-full bg-black/40 border border-white/20 p-3 rounded-xl text-xs sm:text-sm"></textarea>
              <button className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#D91E26] text-white font-bold text-xs uppercase tracking-wider">Send Message</button>
            </div>
          </div>
        )}

        {/* ==================== SCREEN: GIVE AWAY (FORM + 3 MONTHLY PRODUCTS + WINNERS + SUBMITTED USERS) ==================== */}
        {currentScreen === 'luckydip' && (
          <div className="w-full space-y-0 text-slate-900">
            
            {/* 1. Header Banner & Form Submission Section (Burgundy/Navy Gradient) */}
            <div style={{ background: 'radial-gradient(circle at 75% 35%, rgba(229, 9, 20, 0.45) 0%, #400B19 55%, #101428 100%)' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 text-white border-b border-white/10 relative overflow-hidden">
              <div className="max-w-[1680px] mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 items-center relative z-10">
                
                {/* Left: Headline & Draw Information */}
                <div className="lg:col-span-7 space-y-5">
                  <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#DC1F32] to-[#D4AF37] text-white text-xs font-black uppercase tracking-wider shadow-md">
                    <span>🎁</span>
                    <span>MONTHLY 3-PRODUCT GIVE AWAY</span>
                  </div>

                  <h1 className="text-3xl sm:text-5xl font-black text-white leading-tight tracking-tight">
                    Exclusive Monthly Give Away – <span className="text-[#FF304D]">Win Top 3 Tech Gadgets!</span>
                  </h1>

                  <p className="text-sm sm:text-base text-slate-200/90 leading-relaxed font-normal">
                    Every month, users can enter to win one of our <strong>3 Featured Flagship Products</strong>. You can participate up to <strong>3 times per month</strong> with certified cryptographic <strong>SHA-256 Provably Fair</strong> random draws.
                  </p>

                  {/* 3 Monthly Giveaway Products Cards Showcase */}
                  <div className="space-y-2 pt-1">
                    <div className="text-xs font-black uppercase tracking-wider text-amber-300 flex items-center gap-1.5">
                      <span>✨</span> 3 Featured Products Available to Win This Month:
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      {monthlyGiveawayProducts.map((prod) => {
                        const isSelected = selectedGiveawayProduct === prod.id;
                        return (
                          <div
                            key={prod.id}
                            onClick={() => setSelectedGiveawayProduct(prod.id)}
                            className={`p-3.5 rounded-2xl cursor-pointer border transition-all text-left relative flex flex-col justify-between ${
                              isSelected
                                ? 'bg-white/20 border-amber-300 shadow-lg scale-[1.02]'
                                : 'bg-white/10 border-white/15 hover:bg-white/15'
                            }`}
                          >
                            <div>
                              <div className="flex items-center justify-between text-[10px] font-black uppercase mb-1.5">
                                <span className="text-amber-300">{prod.badge}</span>
                                <span>{prod.icon}</span>
                              </div>
                              {prod.image && (
                                <div className="w-full h-24 rounded-xl bg-white/95 p-1.5 mb-2 flex items-center justify-center overflow-hidden border border-white/20 shadow-inner">
                                  <img
                                    src={prod.image}
                                    alt={prod.title}
                                    onError={(e) => { e.currentTarget.style.display = 'none'; }}
                                    className="max-h-full max-w-full object-contain"
                                  />
                                </div>
                              )}
                              <h4 className="font-extrabold text-xs sm:text-sm text-white line-clamp-1">{prod.title}</h4>
                              <p className="text-[10px] text-slate-300 mt-0.5 line-clamp-2">{prod.specs}</p>
                            </div>
                            <div className="mt-2 pt-2 border-t border-white/10 flex items-center justify-between">
                              <span className="text-xs font-black text-amber-200">{prod.value}</span>
                              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${isSelected ? 'bg-amber-400 text-slate-900 font-black' : 'bg-white/10 text-white'}`}>
                                {isSelected ? 'Selected ✓' : 'Select'}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Monthly Limit Status Badge */}
                  <div className="p-3.5 rounded-2xl bg-white/10 border border-white/15 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      <span>Monthly Entry Quota: <strong>{giveawayMonthEntriesCount} of 3 Used</strong></span>
                    </div>
                    <div className="text-amber-300 font-bold">
                      {3 - giveawayMonthEntriesCount > 0 ? `${3 - giveawayMonthEntriesCount} Entries Remaining This Month` : 'Monthly Limit Reached'}
                    </div>
                  </div>

                  {userRole !== 'vip' && (
                    <div className="p-4 rounded-2xl bg-amber-400/15 border border-amber-400/30 text-xs text-amber-200 flex items-center justify-between gap-3">
                      <span>🔒 <strong>Note for Free Users:</strong> Submitting will prompt the VIP subscription pass selection to complete ticket activation.</span>
                      <button onClick={() => setShowVipPopup(true)} className="px-3 py-1.5 rounded-xl bg-amber-400 text-slate-900 font-black text-[11px] shrink-0">
                        View VIP Passes
                      </button>
                    </div>
                  )}
                </div>

                {/* Right: Give Away Ticket Submission Form (Max 3 Entries Per Month) */}
                <div className="lg:col-span-5 bg-[#FAF7F2] text-slate-900 rounded-3xl p-6 sm:p-8 shadow-2xl border-2 border-amber-300/60 relative">
                  <div className="space-y-1 mb-4">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-black uppercase text-[#E50914] bg-red-100 px-2 py-0.5 rounded">
                        GIVE AWAY TICKET ENTRY
                      </span>
                      <span className="text-[11px] font-bold text-slate-500">
                        Entry {Math.min(giveawayMonthEntriesCount + 1, 3)} of 3 / month
                      </span>
                    </div>
                    <h3 className="text-xl font-black text-slate-900">Enter Monthly Give Away</h3>
                    <p className="text-xs text-slate-500">
                      Select which of the 3 featured products you want to win and enter up to 3 times every month.
                    </p>
                  </div>

                  <form onSubmit={handleLuckyDipSubmit} className="space-y-3.5">
                    {/* Choose between the 3 monthly giveaway products */}
                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Choose Give Away Product (3 Choices) *</label>
                      <select
                        value={selectedGiveawayProduct}
                        onChange={(e) => setSelectedGiveawayProduct(e.target.value)}
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-bold focus:outline-none focus:border-[#E50914] shadow-xs"
                      >
                        {monthlyGiveawayProducts.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.icon} {p.title} ({p.value})
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Full Name *</label>
                      <input
                        type="text"
                        required
                        value={luckyDipName}
                        onChange={(e) => setLuckyDipName(e.target.value)}
                        placeholder="e.g. Rahul Sharma"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-[#E50914] shadow-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Email Address *</label>
                      <input
                        type="email"
                        required
                        value={luckyDipEmail}
                        onChange={(e) => setLuckyDipEmail(e.target.value)}
                        placeholder="rahul.sharma@example.com"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-[#E50914] shadow-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">Mobile Number (WhatsApp) *</label>
                      <input
                        type="tel"
                        required
                        value={luckyDipPhone}
                        onChange={(e) => setLuckyDipPhone(e.target.value)}
                        placeholder="+91 98765 43210"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-[#E50914] shadow-xs"
                      />
                    </div>

                    <div>
                      <label className="block text-[11px] font-bold text-slate-700 mb-1">City / State</label>
                      <input
                        type="text"
                        value={luckyDipCity}
                        onChange={(e) => setLuckyDipCity(e.target.value)}
                        placeholder="e.g. Mumbai, Maharashtra"
                        className="w-full bg-white border border-slate-300 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 font-semibold focus:outline-none focus:border-[#E50914] shadow-xs"
                      />
                    </div>

                    <div className="text-[10px] text-slate-500 text-center px-1">
                      Participation subject to{' '}
                      <button type="button" onClick={() => navigateToLegal('lucky-dip-rules')} className="text-[#1645C4] hover:underline font-bold">Provably Fair Draw Rules</button>
                      {' '}and{' '}
                      <button type="button" onClick={() => navigateToLegal('terms-and-conditions')} className="text-[#1645C4] hover:underline font-bold">Terms</button>.
                    </div>

                    <button
                      type="submit"
                      disabled={giveawayMonthEntriesCount >= 3}
                      className={`w-full mt-2 py-3.5 rounded-2xl text-white font-black text-xs uppercase tracking-wider shadow-lg flex items-center justify-center gap-2 transition ${
                        giveawayMonthEntriesCount >= 3
                          ? 'bg-slate-400 cursor-not-allowed opacity-70'
                          : 'bg-gradient-to-r from-[#DC1F32] via-[#E50914] to-[#D4AF37] hover:brightness-110 active:scale-[0.98]'
                      }`}
                    >
                      <span>{giveawayMonthEntriesCount >= 3 ? 'Monthly Limit Reached (3/3 Used)' : 'Submit Give Away Entry'}</span>
                      <span>🎟️</span>
                    </button>
                    
                    <p className="text-[10px] text-center text-slate-400">
                      Every user can submit up to <strong>3 times per month</strong>. Verified against active VIP status.
                    </p>
                  </form>
                </div>

              </div>
            </div>

            {/* 2. REAL WINNERS SECTION */}
            <section style={{ background: 'radial-gradient(circle at 50% 30%, rgba(229, 9, 20, 0.25) 0%, #400B19 60%, #101428 100%)' }} className="w-full py-16 px-4 sm:px-6 lg:px-8 text-white text-center border-b border-[#400B19]">
              <div className="max-w-[1680px] mx-auto space-y-6">
                <div className="space-y-2">
                  <div className="text-amber-400 font-black text-xs uppercase tracking-wider">🏆 OFFICIAL WINNERS</div>
                  <h2 className="text-3xl sm:text-4xl font-black">{liveWinners.length > 0 ? `${liveWinners.length} verified winner${liveWinners.length > 1 ? 's' : ''}` : 'Official Give Away Winners'}</h2>
                  <p className="text-white/80 text-xs sm:text-sm">
                    {liveWinners.length > 0 ? (
                      <>
                        <span className="text-amber-300 font-bold">Latest Live Winner:</span> {liveWinners[0].name} ({liveWinners[0].city || 'India'}), {liveWinners[0].prize} — Ticket #{liveWinners[0].ticketNumber}.
                      </>
                    ) : (
                      'No contest winners declared yet. Super Admin can announce winners directly from the command center!'
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-4 overflow-x-auto snap-x snap-mandatory pb-4 justify-start lg:justify-center custom-scroll [&::-webkit-scrollbar]:hidden">
                  {winners.length > 0 ? (
                    winners.map((w, idx) => (
                      <div key={idx} className="shrink-0 w-[210px] sm:w-48 snap-center bg-[#350C12] rounded-3xl p-5 border border-amber-400 shadow-amber-500/20 ring-2 ring-amber-400/30 flex flex-col items-center text-center shadow-xl hover:border-amber-400 transition">
                        <div style={{ backgroundColor: w.color }} className="w-14 h-14 rounded-full text-white font-black text-xl flex items-center justify-center shadow-md mb-2">
                          {w.initial}
                        </div>
                        <span className="px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-400 to-yellow-300 text-slate-900 animate-pulse font-extrabold text-[9px] uppercase mb-1">
                          👑 OFFICIAL WINNER
                        </span>
                        <h4 className="text-white font-black text-sm">{w.name}</h4>
                        {w.city && <span className="text-[10px] text-slate-300">📍 {w.city}</span>}
                        <p className="text-amber-200 text-xs font-semibold mt-1 truncate w-full">{w.prize}</p>
                        <p className="text-white/40 text-[10px] mt-2">{w.date}</p>
                      </div>
                    ))
                  ) : (
                    <div className="py-8 text-center text-white/60 text-sm">
                      Winners will be showcased here once declared by the Super Admin.
                    </div>
                  )}
                </div>

                <button onClick={() => setCurrentScreen('catalog')} className="text-xs font-bold text-amber-300 hover:underline">
                  SEE EVERY WINNER →
                </button>
              </div>
            </section>

            {/* 3. SUBMITTED USERS SECTION WITH HIGHLIGHTING (Milky White #FAF7F2) */}
            <section style={{ background: '#FAF7F2' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200">
              <div className="max-w-[1680px] mx-auto space-y-6">
                
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider bg-blue-100 text-[#1645C4] px-2.5 py-1 rounded">
                      PUBLIC DRAW LEDGER
                    </span>
                    <h3 className="text-2xl font-black text-slate-900 mt-1">Submitted Give Away Entries</h3>
                    <p className="text-xs text-slate-500">Live timestamped entries participating in this month's 3 featured Give Away draws.</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="px-3 py-1 rounded-full bg-emerald-100 text-emerald-700 text-xs font-bold">
                      🟢 Live Ledger Active
                    </span>
                  </div>
                </div>

                {/* Submitted Entries Table */}
                <div className="bg-white rounded-3xl border border-slate-200 shadow-md overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs text-slate-700">
                      <thead className="bg-slate-100/80 text-slate-900 font-black border-b border-slate-200">
                        <tr>
                          <th className="py-3.5 px-4">Ticket Number</th>
                          <th className="py-3.5 px-4">Participant Name</th>
                          <th className="py-3.5 px-4">City</th>
                          <th className="py-3.5 px-4">Plan &amp; Target Product</th>
                          <th className="py-3.5 px-4">Timestamp</th>
                          <th className="py-3.5 px-4">SHA-256 Hash</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {luckyDipEntries.map((entry, idx) => (
                          <tr
                            key={idx}
                            className={`transition-colors ${
                              entry.isWinner
                                ? 'bg-amber-100/90 border-l-4 border-amber-500 font-bold'
                                : entry.isCurrentUser
                                ? 'bg-blue-50/80 border-l-4 border-blue-500 font-bold'
                                : 'hover:bg-slate-50'
                            }`}
                          >
                            <td className="py-3 px-4 font-mono font-black text-slate-900 flex items-center gap-2">
                              <span>🎟️ {entry.ticketNumber}</span>
                              {entry.isWinner && (
                                <span className="bg-amber-400 text-slate-900 text-[9px] font-black px-2 py-0.5 rounded-full uppercase flex items-center gap-1 shadow-sm">
                                  👑 WINNER
                                </span>
                              )}
                              {entry.isCurrentUser && !entry.isWinner && (
                                <span className="bg-blue-500 text-white text-[9px] font-black px-2 py-0.5 rounded-full uppercase">
                                  Your Entry
                                </span>
                              )}
                            </td>
                            <td className="py-3 px-4 font-bold text-slate-900">
                              {entry.name}
                              {entry.isWinner && <span className="ml-1 text-xs text-amber-600 font-black">🎉</span>}
                            </td>
                            <td className="py-3 px-4 text-slate-500">{entry.city}</td>
                            <td className="py-3 px-4">
                              <span className={`px-2.5 py-0.5 rounded-full ${entry.isWinner ? 'bg-gradient-to-r from-amber-500 to-yellow-400 text-slate-900 font-black' : 'bg-gradient-to-r from-[#DC1F32] to-[#D4AF37] text-white font-bold'} text-[10px]`}>
                                {entry.isWinner ? '🏆 DRAW WINNER' : entry.plan}
                              </span>
                            </td>
                            <td className="py-3 px-4 text-slate-500">{entry.timestamp}</td>
                            <td className="py-3 px-4 font-mono text-[11px] text-slate-400">{entry.hash}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>
            </section>

            {/* Give Away Submission Success Modal */}
            {luckyDipSuccessModal && (
              <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
                <div className="bg-[#FAF7F2] text-slate-900 rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl relative space-y-4 border border-emerald-300">
                  <button onClick={() => setLuckyDipSuccessModal(null)} className="absolute top-4 right-4 text-slate-400 hover:text-slate-800 text-xl font-bold">✕</button>
                  <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 text-3xl flex items-center justify-center mx-auto shadow-md">
                    ✓
                  </div>
                  <div className="text-center space-y-1">
                    <span className="text-[10px] font-black uppercase text-emerald-700 bg-emerald-100 px-2 py-0.5 rounded">
                      SUBMISSION SUCCESSFUL
                    </span>
                    <h3 className="text-xl font-black text-slate-900">Your Give Away Ticket is Active!</h3>
                    <p className="text-xs text-slate-600">Your entry has been recorded and highlighted on the public draw ledger.</p>
                  </div>

                  <div className="p-4 bg-white rounded-2xl border border-slate-200 space-y-2 text-xs">
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Ticket Number:</span>
                      <span className="font-mono font-black text-[#E50914]">{luckyDipSuccessModal.ticketNumber}</span>
                    </div>
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Participant:</span>
                      <span className="font-bold text-slate-800">{luckyDipSuccessModal.name}</span>
                    </div>
                    {luckyDipSuccessModal.productName && (
                      <div className="flex justify-between pb-1 border-b border-slate-100">
                        <span className="text-slate-500">Give Away Prize:</span>
                        <span className="font-bold text-amber-700">{luckyDipSuccessModal.productName}</span>
                      </div>
                    )}
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Monthly Usage:</span>
                      <span className="font-bold text-slate-800">Entry {luckyDipSuccessModal.entryIndex || 1} of 3 this month</span>
                    </div>
                    <div className="flex justify-between pb-1 border-b border-slate-100">
                      <span className="text-slate-500">Draw Date:</span>
                      <span className="font-bold text-slate-800">Monthly Final Sunday, 8:00 PM IST</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Ledger Hash:</span>
                      <span className="font-mono text-slate-400">{luckyDipSuccessModal.hash}</span>
                    </div>
                  </div>

                  <button
                    onClick={() => setLuckyDipSuccessModal(null)}
                    className="w-full py-3 rounded-xl bg-gradient-to-r from-[#DC1F32] to-[#D4AF37] text-white font-black text-xs uppercase tracking-wider shadow-md hover:brightness-110 transition"
                  >
                    Close &amp; View Ledger
                  </button>
                </div>
              </div>
            )}

          </div>
        )}

        {/* ==================== SCREEN: VIP MEMBERSHIP & LUCKY DIP PACKAGES PAGE ==================== */}
        {currentScreen === 'pricing' && (
          <div className="w-full space-y-0 text-slate-900">
            
            {/* 1. About ONE STOP GADGETS Hero Section (Deep Red to Navy Radial Gradient) */}
            <div style={{ background: 'radial-gradient(circle at 75% 35%, rgba(220, 31, 50, 0.45) 0%, #400B19 55%, #101428 100%)' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-b border-white/10 text-white relative overflow-hidden">
              <div className="max-w-[1680px] mx-auto space-y-6 relative z-10">
                <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-gradient-to-r from-[#DC1F32] to-[#D4AF37] text-white text-xs font-black uppercase tracking-wider shadow-md">
                  <span>👑</span>
                  <span>VIP MEMBERSHIP &amp; PACKAGES</span>
                </div>

                <h1 className="text-3xl sm:text-5xl font-black text-white leading-tight tracking-tight max-w-4xl">
                  ONE STOP GADGETS – <span className="text-[#FF304D]">Unlock Better Deals.</span> Discover Bigger Opportunities!
                </h1>

                <p className="max-w-3xl text-sm sm:text-base text-slate-200/90 leading-relaxed font-normal pt-2">
                  Welcome to ONE STOP GADGETS, your destination for smarter gadget shopping, exclusive technology offers, and exciting Lucky Dip opportunities. Explore deals on smartphones, laptops, gaming consoles, smartwatches, and accessories. Upgrade to VIP membership to unlock premium deals, special discounts, exclusive offers, and eligible Lucky Dip participation.
                </p>

                <div className="flex flex-wrap items-center gap-4 pt-4">
                  <a
                    href="#vip-pricing-cards-section"
                    className="px-6 py-3 rounded-full bg-[#DC1F32] hover:bg-[#b01625] text-white text-xs sm:text-sm font-black shadow-lg transition active:scale-95 flex items-center gap-2"
                  >
                    <span>Explore VIP Packages</span>
                    <span>↓</span>
                  </a>
                  <a
                    href="#vip-benefits-section"
                    className="px-6 py-3 rounded-full bg-[#245DE8] hover:bg-[#1b48b8] text-white text-xs sm:text-sm font-bold shadow-md transition active:scale-95"
                  >
                    Discover VIP Benefits
                  </a>
                </div>
              </div>
            </div>

            {/* 2. Why Choose ONE STOP GADGETS VIP? (Royal Blue #245DE8 Gradient) */}
            <div id="vip-benefits-section" style={{ background: 'linear-gradient(135deg, #245DE8 0%, #153ea3 60%, #101428 100%)' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 text-white border-b border-white/10">
              <div className="max-w-[1680px] mx-auto space-y-8 sm:space-y-10">
                <div className="text-center space-y-3">
                  <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                    MEMBER PRIVILEGES
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-black">
                    More Than Just a Membership – Your Gateway to Exclusive Tech Deals!
                  </h2>
                  <p className="text-xs sm:text-sm text-blue-100 max-w-2xl mx-auto">
                    Enjoy verified high-ticket electronics discounts, partner coupon allocations, and automated entry into our weekly flagship giveaways.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
                  
                  {/* Card 1 */}
                  <div className="bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/20 hover:border-amber-300/60 shadow-xl transition-all duration-300 space-y-3 group hover:-translate-y-1">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      📱
                    </div>
                    <h3 className="text-lg font-black text-white">Premium Gadget Deals</h3>
                    <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                      Unlock exclusive offers on smartphones, laptops, gaming consoles, and premium electronics from certified retailers.
                    </p>
                  </div>

                  {/* Card 2 */}
                  <div className="bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/20 hover:border-amber-300/60 shadow-xl transition-all duration-300 space-y-3 group hover:-translate-y-1">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      🔓
                    </div>
                    <h3 className="text-lg font-black text-white">Exclusive VIP Pricing</h3>
                    <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                      Reveal special discounted prices and premium deals over ₹50,000 that remain blurred to free users.
                    </p>
                  </div>

                  {/* Card 3 */}
                  <div className="bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/20 hover:border-amber-300/60 shadow-xl transition-all duration-300 space-y-3 group hover:-translate-y-1">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      🎟️
                    </div>
                    <h3 className="text-lg font-black text-white">Lucky Dip Opportunities</h3>
                    <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                      Become eligible to enter exciting prize draws according to membership benefits and verified official rules.
                    </p>
                  </div>

                  {/* Card 4 */}
                  <div className="bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/20 hover:border-amber-300/60 shadow-xl transition-all duration-300 space-y-3 group hover:-translate-y-1">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      ⚡
                    </div>
                    <h3 className="text-lg font-black text-white">Early Deal Access</h3>
                    <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                      Explore selected special flash offers and limited inventory deals before general public availability.
                    </p>
                  </div>

                  {/* Card 5 */}
                  <div className="bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/20 hover:border-amber-300/60 shadow-xl transition-all duration-300 space-y-3 group hover:-translate-y-1">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      🏷️
                    </div>
                    <h3 className="text-lg font-black text-white">Special VIP Vouchers</h3>
                    <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                      Discover exclusive promotional partner vouchers and instant merchant coupon discount links.
                    </p>
                  </div>

                  {/* Card 6 */}
                  <div className="bg-white/10 backdrop-blur-md rounded-3xl p-6 border border-white/20 hover:border-amber-300/60 shadow-xl transition-all duration-300 space-y-3 group hover:-translate-y-1">
                    <div className="w-12 h-12 rounded-2xl bg-white/15 flex items-center justify-center text-2xl group-hover:scale-110 transition-transform">
                      🔔
                    </div>
                    <h3 className="text-lg font-black text-white">Priority Notifications</h3>
                    <p className="text-xs sm:text-sm text-blue-100/90 leading-relaxed">
                      Receive real-time instant updates about new offers, price drops, secret drops, and membership privileges.
                    </p>
                  </div>

                </div>
              </div>
            </div>

            {/* 3. VIP Packages Pricing Section on Milky White (#FAF7F2) with Red + Gold Cards */}
            <div id="vip-pricing-cards-section" style={{ background: '#FAF7F2' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 border-b border-slate-200">
              <div className="max-w-[1680px] mx-auto space-y-8 sm:space-y-10 text-center">
                <div className="space-y-3">
                  <span className="text-xs font-black uppercase tracking-wider bg-gradient-to-r from-[#DC1F32] to-[#D4AF37] text-white px-3.5 py-1 rounded-full shadow-sm">
                    TRANSPARENT PLANS
                  </span>
                  <h2 className="text-3xl sm:text-4xl font-black text-slate-900 tracking-tight">
                    Select Your VIP Membership Plan
                  </h2>
                  <p className="text-sm text-slate-600 max-w-2xl mx-auto font-medium">
                    Unlock secret merchant voucher links, extra cashback, and provably fair weekly prize entries.
                  </p>
                </div>

                {renderAvailableCouponsBanner()}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-6 text-left items-stretch pt-4">
                  {(() => {
                    const p1 = getPlan('one-month');
                    const p3 = getPlan('three-month');
                    const p6 = getPlan('six-month');
                    const p1y = getPlan('annual');
                    return (
                      <>
                        {/* Card 1: 1 Month VIP */}
                        <div
                          style={{ background: 'linear-gradient(145deg, #400B19 0%, #7A0C1A 50%, #DC1F32 100%)' }}
                          className="rounded-3xl p-6 lg:p-7 border border-[#D4AF37]/40 shadow-xl hover:shadow-2xl hover:border-[#D4AF37] transition-all duration-300 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-1 text-white"
                        >
                          <div className="space-y-4 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37] bg-black/40 px-3 py-1 rounded-full border border-[#D4AF37]/30">{p1.badge}</span>
                              <span className="text-2xl">⭐</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-lg text-white">{p1.name}</h4>
                              <p className="text-xs text-rose-100/80 mt-1">Flexible month-to-month access</p>
                            </div>
                            <div className="pt-2 border-t border-white/10">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">₹{p1.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ month</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-semibold mt-1">{p1.days} days validity • Cancel anytime</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/10 text-xs text-white/95">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Access to premium gadget deals</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Exclusive VIP discounts</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Instant deal notifications</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span><strong>{p1.entries} Giveaway {p1.entries > 1 ? 'entries' : 'entry'}</strong> per eligible weekly draw</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p1.id, p1.name, `₹${p1.price}`, p1.price, p1.duration, p1.days, p1.entries)}
                            className="mt-6 w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-lg transition active:scale-[0.98] border border-amber-200"
                          >
                            Get 1-Month Pass
                          </button>
                        </div>

                        {/* Card 2: 3 Months VIP */}
                        <div
                          style={{ background: 'linear-gradient(145deg, #450B18 0%, #850E1D 50%, #DC1F32 100%)' }}
                          className="rounded-3xl p-6 lg:p-7 border border-[#D4AF37]/50 shadow-xl hover:shadow-2xl hover:border-[#D4AF37] transition-all duration-300 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-1 text-white"
                        >
                          <div className="space-y-4 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37] bg-black/40 px-3 py-1 rounded-full border border-[#D4AF37]/30">{p3.badge}</span>
                              <span className="text-2xl">🔥</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-lg text-white">{p3.name}</h4>
                              <p className="text-xs text-rose-100/80 mt-1">Quarterly access (~₹{Math.round(p3.price / 3)}/mo)</p>
                            </div>
                            <div className="pt-2 border-t border-white/10">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">₹{p3.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ 3 mo</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-semibold mt-1">{p3.days} days validity • Save 33%</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/10 text-xs text-white/95">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Everything in 1 Month VIP</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span><strong>{p3.entries} Giveaway entries</strong> per eligible draw</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Early access to flash deals</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Exclusive partner discount coupons</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p3.id, p3.name, `₹${p3.price}`, p3.price, p3.duration, p3.days, p3.entries)}
                            className="mt-6 w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-lg transition active:scale-[0.98] border border-amber-200"
                          >
                            Get 3-Month Pass
                          </button>
                        </div>

                        {/* Card 3: 6 Months VIP (MOST POPULAR) */}
                        <div
                          style={{ background: 'linear-gradient(145deg, #500917 0%, #9E1020 40%, #DC1F32 80%, #D4AF37 120%)' }}
                          className="rounded-3xl p-6 lg:p-7 border-2 border-[#D4AF37] shadow-[0_10px_35px_rgba(212,175,55,0.4)] hover:shadow-[0_15px_45px_rgba(212,175,55,0.55)] transition-all duration-300 flex flex-col justify-between relative overflow-visible transform md:-translate-y-2 z-10 group text-white"
                        >
                          <span className="absolute -top-3.5 left-1/2 transform -translate-x-1/2 bg-gradient-to-r from-[#D4AF37] via-amber-200 to-[#D4AF37] text-[#400B19] text-[10px] font-black px-4 py-1 rounded-full uppercase tracking-wider shadow-md border border-white/50 shrink-0 whitespace-nowrap">
                            ★ MOST POPULAR • BEST SELLER ★
                          </span>
                          <div className="space-y-4 pt-2 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#400B19] bg-gradient-to-r from-[#D4AF37] to-[#F5DEB3] px-3 py-1 rounded-full font-bold shadow-sm">{p6.badge}</span>
                              <span className="text-2xl">👑</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-xl text-white">{p6.name}</h4>
                              <p className="text-xs text-rose-100/90 mt-1">{p6.days} days (~₹{Math.round(p6.price / 6)}/mo)</p>
                            </div>
                            <div className="pt-2 border-t border-white/15">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-amber-200 tracking-tight drop-shadow-sm">₹{p6.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ 6 mo</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-bold mt-1">6 calendar months • Save 50%</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/15 text-xs text-white">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span>Everything in 3 Months VIP</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span><strong>{p6.entries} Giveaway entries</strong> per eligible draw</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span>Early access to special offers</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37] text-[#400B19] flex items-center justify-center text-xs font-black shrink-0 shadow-sm">✓</span><span>Exclusive VIP vouchers &amp; alerts</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p6.id, `${p6.name} (Best Seller)`, `₹${p6.price}`, p6.price, p6.duration, p6.days, p6.entries)}
                            className="mt-6 w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-amber-300 to-[#D4AF37] text-[#350C12] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-[0_4px_20px_rgba(212,175,55,0.4)] transition active:scale-[0.98] border border-white"
                          >
                            Get 6-Month Pass
                          </button>
                        </div>

                        {/* Card 4: 1 Year VIP */}
                        <div
                          style={{ background: 'linear-gradient(145deg, #400B19 0%, #6B0E1B 45%, #DC1F32 85%, #8A6D1C 100%)' }}
                          className="rounded-3xl p-6 lg:p-7 border border-[#D4AF37]/50 shadow-xl hover:shadow-2xl hover:border-[#D4AF37] transition-all duration-300 flex flex-col justify-between relative overflow-hidden group hover:-translate-y-1 text-white"
                        >
                          <div className="space-y-4 relative z-10">
                            <div className="flex items-center justify-between">
                              <span className="text-[11px] font-black uppercase tracking-wider text-[#D4AF37] bg-black/40 px-3 py-1 rounded-full border border-[#D4AF37]/30">{p1y.badge}</span>
                              <span className="text-2xl">💎</span>
                            </div>
                            <div>
                              <h4 className="font-extrabold text-lg text-white">{p1y.name}</h4>
                              <p className="text-xs text-rose-100/80 mt-1">{p1y.days} days (~₹{Math.round(p1y.price / 12)}/mo • Save 67%)</p>
                            </div>
                            <div className="pt-2 border-t border-white/10">
                              <div className="flex items-baseline gap-1.5">
                                <span className="text-3xl lg:text-4xl font-black text-white tracking-tight">₹{p1y.price}</span>
                                <span className="text-xs font-semibold text-rose-200">/ year</span>
                              </div>
                              <p className="text-[11px] text-[#D4AF37] font-semibold mt-1">12 calendar months • Best Value</p>
                            </div>
                            <ul className="space-y-2.5 pt-3 border-t border-white/10 text-xs text-white/95">
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Everything in 6 Months VIP</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span><strong>{p1y.entries} Giveaway entries</strong> per eligible draw</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Dedicated WhatsApp concierge</span></li>
                              <li className="flex items-center gap-2"><span className="w-5 h-5 rounded-full bg-[#D4AF37]/25 text-[#D4AF37] flex items-center justify-center text-xs font-black shrink-0 border border-[#D4AF37]/50">✓</span><span>Priority customer support</span></li>
                            </ul>
                          </div>
                          <button
                            onClick={() => handleOpenPayment(p1y.id, `${p1y.name} (Maximum Value)`, `₹${p1y.price}`, p1y.price, p1y.duration, p1y.days, p1y.entries)}
                            className="mt-6 w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-[#400B19] font-black text-xs uppercase tracking-wider hover:brightness-110 shadow-lg transition active:scale-[0.98] border border-amber-200"
                          >
                            Get 1-Year Pass
                          </button>
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>
            </div>

            {/* 4. Lucky Dip Information Section (Burgundy/Navy Gradient) */}
            <div style={{ background: 'radial-gradient(circle at 50% 30%, rgba(220, 31, 50, 0.35) 0%, #400B19 60%, #101428 100%)' }} className="w-full py-12 sm:py-16 px-4 sm:px-6 lg:px-8 text-white text-center border-b border-white/10">
              <div className="max-w-[1680px] mx-auto space-y-6">
                <span className="text-xs font-black uppercase tracking-wider text-amber-300">
                  🎁 PROVABLY FAIR DRAWS
                </span>
                <h2 className="text-3xl sm:text-4xl font-black">
                  Your VIP Pass Could Open the Door to Your Next Big Surprise!
                </h2>
                <p className="text-xs sm:text-sm text-slate-200 max-w-2xl mx-auto leading-relaxed">
                  Eligible VIP members receive verified entries based on their active plan: 1 ticket for Monthly, 2 tickets for 6-Month, and 3 tickets for Annual plans. Draws are governed by transparent cryptographic SHA-256 seed rules and published winner leaderboards.
                </p>

                <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
                  <button
                    onClick={() => setCurrentScreen('luckydip')}
                    className="px-6 py-3 rounded-full bg-[#DC1F32] hover:bg-[#b01625] text-white text-xs font-black shadow-lg transition active:scale-95"
                  >
                    Explore Lucky Dip Prizes
                  </button>
                  <button
                    onClick={() => setCurrentScreen('luckydip')}
                    className="px-6 py-3 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-bold border border-white/20 transition"
                  >
                    View Upcoming Draw
                  </button>
                  <button
                    onClick={() => setCurrentScreen('about')}
                    className="px-6 py-3 rounded-full text-amber-300 hover:text-white text-xs font-bold underline transition"
                  >
                    How Lucky Dip Works →
                  </button>
                </div>

                <p className="text-[11px] text-white/50 max-w-xl mx-auto pt-2">
                  Disclaimer: Prizes are subject to draw configuration, eligibility requirements, and official terms. No purchase guarantees winning.
                </p>
              </div>
            </div>

          </div>
        )}

        {/* ==================== SCREEN: MY VIP MEMBERSHIP DASHBOARD ==================== */}
        {currentScreen === 'membership' && (
          <div className="w-full space-y-0 text-slate-900">
            {/* Header Banner */}
            <div style={{ background: 'radial-gradient(circle at 75% 40%, rgba(229, 9, 20, 0.4) 0%, #400B19 55%, #101428 100%)' }} className="w-full py-10 sm:py-12 px-4 sm:px-6 lg:px-8 border-b border-white/10 text-white">
              <div className="max-w-[1680px] mx-auto flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
                <div>
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-400/20 text-amber-300 text-xs font-bold uppercase tracking-wider mb-2">
                    <span>👑</span> VIP MEMBER PORTAL
                  </div>
                  <h1 className="text-3xl sm:text-4xl font-black">My VIP Membership</h1>
                  <p className="text-xs sm:text-sm text-slate-300 mt-1">Manage your active pass, Lucky Dip tickets, and payment history.</p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    onClick={() => setCurrentScreen('catalog')}
                    className="px-5 py-2.5 rounded-full bg-[#E50914] text-white text-xs font-bold hover:bg-[#C51424] shadow-md transition"
                  >
                    Browse Unlocked Deals →
                  </button>
                </div>
              </div>
            </div>

            {/* Main Dashboard Content on Milky White */}
            <div style={{ background: '#F5F6FA' }} className="w-full py-10 sm:py-12 px-4 sm:px-6 lg:px-8">
              <div className="max-w-[1680px] mx-auto space-y-6 sm:space-y-8">
                
                {/* Active Membership Overview Card */}
                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-md flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">👑</span>
                      <h3 className="text-xl font-black text-slate-900">
                        {activeMembership ? activeMembership.plan : (userRole === 'vip' ? 'Active VIP Pass (Verified)' : (userRole === 'expired' ? 'VIP Pass Expired' : 'Free User (No Active Pass)'))}
                      </h3>
                      <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase ${
                        userRole === 'vip' ? 'bg-emerald-100 text-emerald-700' : (userRole === 'expired' ? 'bg-rose-100 text-rose-700' : 'bg-slate-100 text-slate-600')
                      }`}>
                        {userRole === 'vip' ? 'Active Status' : (userRole === 'expired' ? 'Expired' : 'Inactive')}
                      </span>
                    </div>
                    <p className="text-xs text-slate-500">
                      {userRole === 'vip'
                        ? 'All premium electronics deals unlocked. Free access to weekly flagship draws.'
                        : 'Upgrade to an active VIP Pass to unlock deals over ₹50,000 and get Lucky Dip entries.'}
                    </p>
                  </div>

                  <div className="flex items-center gap-3 w-full md:w-auto">
                    {userRole === 'vip' ? (
                      <button
                        onClick={() => handleOpenPayment('annual', '1 Year Pass (Upgrade / Extend)', '₹399', 399, '12 Calendar Months', 365, 5)}
                        className="w-full md:w-auto px-6 py-3 rounded-2xl bg-[#1645C4] hover:bg-[#12389E] text-white text-xs font-black shadow-md transition"
                      >
                        Upgrade / Extend Pass
                      </button>
                    ) : (
                      <button
                        onClick={() => handleOpenPayment('six-month', '6 Months Pass (Best Seller)', '₹299', 299, '6 Calendar Months', 180, 3)}
                        className="w-full md:w-auto px-6 py-3 rounded-2xl bg-[#E50914] hover:bg-[#C51424] text-white text-xs font-black shadow-md transition"
                      >
                        {userRole === 'expired' ? 'Renew VIP Pass' : 'Get VIP Pass Now'}
                      </button>
                    )}
                  </div>
                </div>

                {/* Status Metric Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-1">
                    <div className="text-[11px] font-bold text-slate-400 uppercase">Payment Status</div>
                    <div className="text-lg font-black text-slate-900">
                      {userRole === 'vip' ? '✓ Paid & Captured' : (userRole === 'expired' ? 'Expired' : 'Unpaid')}
                    </div>
                    <div className="text-[10px] text-slate-500">Razorpay Verified Gateway</div>
                  </div>

                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-1">
                    <div className="text-[11px] font-bold text-slate-400 uppercase">Activation Date</div>
                    <div className="text-lg font-black text-slate-900">
                      {activeMembership ? activeMembership.activatedAt : 'Nov 24, 2026'}
                    </div>
                    <div className="text-[10px] text-slate-500">Instant Server Activation</div>
                  </div>

                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-1">
                    <div className="text-[11px] font-bold text-slate-400 uppercase">Expiry Date</div>
                    <div className="text-lg font-black text-emerald-600">
                      {activeMembership ? activeMembership.expiresAt : (userRole === 'vip' ? 'May 24, 2027' : 'N/A')}
                    </div>
                    <div className="text-[10px] text-slate-500">Auto Expiry Check Enabled</div>
                  </div>

                  <div className="bg-white rounded-2xl p-5 border border-slate-200 shadow-sm space-y-1">
                    <div className="text-[11px] font-bold text-slate-400 uppercase">Lucky Dip Tickets</div>
                    <div className="text-lg font-black text-amber-600">
                      {userRole === 'vip' ? `${activeMembership?.luckyDipEntries || 2} Entries / Draw` : '0 Entries'}
                    </div>
                    <div className="text-[10px] text-slate-500">Provably Fair SHA-256 Ledger</div>
                  </div>
                </div>

                {/* Payment History Table */}
                <div className="bg-white rounded-3xl p-6 sm:p-8 border border-slate-200 shadow-sm space-y-4">
                  <div className="flex items-center justify-between">
                    <div>
                      <h4 className="text-lg font-black text-slate-900">Payment &amp; Subscription History</h4>
                      <p className="text-xs text-slate-500">Complete record of verified transactions and orders.</p>
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[640px] text-left text-xs text-slate-700">
                      <thead className="bg-slate-50 text-slate-900 font-black border-y border-slate-200">
                        <tr>
                          <th className="py-3 px-4">Transaction ID</th>
                          <th className="py-3 px-4">VIP Plan</th>
                          <th className="py-3 px-4">Amount</th>
                          <th className="py-3 px-4">Date</th>
                          <th className="py-3 px-4">Method</th>
                          <th className="py-3 px-4">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-medium">
                        {paymentHistory.length > 0 ? (
                          paymentHistory.map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="py-3 px-4 font-mono font-bold text-slate-900">{item.id}</td>
                              <td className="py-3 px-4 font-bold">{item.plan}</td>
                              <td className="py-3 px-4 font-black text-[#E50914]">{item.amount}</td>
                              <td className="py-3 px-4 text-slate-500">{item.date}</td>
                              <td className="py-3 px-4">{item.method}</td>
                              <td className="py-3 px-4 font-bold text-emerald-600">{item.status}</td>
                            </tr>
                          ))
                        ) : (
                          <tr>
                            <td className="py-3 px-4 font-mono font-bold text-slate-900">pay_rzp_98412851</td>
                            <td className="py-3 px-4 font-bold">6-Month Pass</td>
                            <td className="py-3 px-4 font-black text-[#E50914]">₹1,199</td>
                            <td className="py-3 px-4 text-slate-500">Nov 24, 2026</td>
                            <td className="py-3 px-4">UPI (Razorpay Verified)</td>
                            <td className="py-3 px-4 font-bold text-emerald-600">Captured</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

              </div>
            </div>
          </div>
        )}

        {currentScreen === 'signin' && (
          <div className="w-full py-12 px-4 sm:px-6 flex items-center justify-center min-h-[75vh]">
            <div className="w-full max-w-md bg-white rounded-3xl shadow-2xl p-7 sm:p-9 text-slate-800 border border-slate-100 animate-fade-in relative overflow-hidden">
              {/* Back to Home close pill */}
              <button
                type="button"
                onClick={() => {
                  setPendingPlanAfterAuth(null);
                  try { sessionStorage.removeItem('osg_pending_plan'); } catch {}
                  setCurrentScreen('storefront');
                }}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-sm font-bold transition"
                title="Back to website"
              >
                ✕
              </button>

              {pendingPlanAfterAuth && (
                <div className="mb-4 p-3.5 rounded-2xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2.5 pr-8">
                  <span className="text-base leading-none mt-0.5">👑</span>
                  <div>
                    <div className="font-black text-slate-900">
                      Sign in or Create an Account to buy {pendingPlanAfterAuth.name} ({pendingPlanAfterAuth.price})
                    </div>
                    <div className="text-[11px] text-amber-800 mt-0.5 font-medium">
                      After signing in, you will go straight to the VIP registration &amp; coupon checkout form.
                    </div>
                  </div>
                </div>
              )}

              {authMode === 'login' ? (
                /* ================= LOGIN FORM ================= */
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!authEmail || !authPassword) {
                      alert('Please enter your Username / Email and Password.');
                      return;
                    }
                    const userObj = {
                      username: authEmail.split('@')[0],
                      email: authEmail
                    };
                    setLoggedInUser(userObj);
                    fetch('/api/v1/users/register', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({ ...userObj, role: 'Registered Member', auth_provider: 'Website Login' })
                    }).catch(() => {});
                    if (!pendingPlanAfterAuth) {
                      alert(`✓ Welcome back, ${authEmail.split('@')[0]}! Logged in successfully.`);
                    }
                    setCurrentScreen('storefront');
                  }}
                  className="space-y-5"
                >
                  <div className="text-center space-y-1 pt-1">
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Login</h2>
                    <p className="text-xl font-bold text-slate-800">Welcome back!</p>
                  </div>

                  <div className="space-y-3.5 pt-2">
                    {/* Username / Email */}
                    <div>
                      <input
                        type="text"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Enter Your Username / Email"
                        className="w-full px-4 py-3 rounded-xl border border-slate-300 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition shadow-sm"
                        required
                      />
                    </div>

                    {/* Password with Eye Toggle */}
                    <div className="relative">
                      <input
                        type={authShowPassword ? 'text' : 'password'}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Enter Your Password"
                        className="w-full px-4 py-3 pr-11 rounded-xl border border-slate-300 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition shadow-sm"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setAuthShowPassword(!authShowPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                      >
                        {authShowPassword ? (
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        ) : (
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                          </svg>
                        )}
                      </button>
                    </div>

                    {/* Forgot Password */}
                    <div className="text-center pt-0.5">
                      <button
                        type="button"
                        onClick={() => alert('Password reset instructions will be sent to your registered email.')}
                        className="text-xs font-semibold text-blue-600 hover:underline"
                      >
                        Forgot Password?
                      </button>
                    </div>

                    {/* Blue Login Button */}
                    <button
                      type="submit"
                      className="w-full py-3 px-4 rounded-xl font-bold text-white bg-[#1976D2] hover:bg-[#1565C0] shadow-md shadow-blue-500/25 active:scale-[0.99] transition duration-150 text-sm mt-1"
                    >
                      Login
                    </button>

                    {/* Toggle to Signup */}
                    <div className="text-center text-xs text-slate-600 pt-1">
                      Don't have an account?{' '}
                      <button
                        type="button"
                        onClick={() => setAuthMode('signup')}
                        className="text-blue-600 font-bold hover:underline"
                      >
                        Signup
                      </button>
                    </div>

                    {renderGoogleSignInSection()}
                  </div>
                </form>
              ) : (
                /* ================= SIGNUP FORM ================= */
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!authUsername || !authEmail || !authPassword) {
                      alert('Please fill in all required signup fields.');
                      return;
                    }
                    const userObj = { username: authUsername, email: authEmail, phone: authPhone };
                    setLoggedInUser(userObj);
                    // Sync to database
                    fetch('/api/v1/users/register', {
                      method: 'POST',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify(userObj)
                    }).catch(() => {});
                    if (!pendingPlanAfterAuth) {
                      alert(`🎉 Account created successfully! Welcome to One Stop Gadgets, ${authUsername}.`);
                    }
                    setCurrentScreen('storefront');
                  }}
                  className="space-y-5"
                >
                  <div className="text-center space-y-1 pt-1">
                    <h2 className="text-2xl font-black text-slate-900 tracking-tight">Signup</h2>
                  </div>

                  <div className="space-y-3.5 pt-2">
                    {/* Enter Your Username */}
                    <div>
                      <input
                        type="text"
                        value={authUsername}
                        onChange={(e) => setAuthUsername(e.target.value)}
                        placeholder="Enter Your Username"
                        className="w-full px-4 py-3 rounded-xl border border-slate-300 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition shadow-sm"
                        required
                      />
                    </div>

                    {/* Enter Your Email */}
                    <div>
                      <input
                        type="email"
                        value={authEmail}
                        onChange={(e) => setAuthEmail(e.target.value)}
                        placeholder="Enter Your Email"
                        className="w-full px-4 py-3 rounded-xl border border-slate-300 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition shadow-sm"
                        required
                      />
                    </div>

                    {/* Enter Your Phone Number */}
                    <div>
                      <input
                        type="tel"
                        value={authPhone}
                        onChange={(e) => setAuthPhone(e.target.value)}
                        placeholder="Enter Your Phone Number"
                        className="w-full px-4 py-3 rounded-xl border border-slate-300 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition shadow-sm"
                      />
                    </div>

                    {/* Enter Your Password with Eye Toggle */}
                    <div className="relative">
                      <input
                        type={authShowPassword ? 'text' : 'password'}
                        value={authPassword}
                        onChange={(e) => setAuthPassword(e.target.value)}
                        placeholder="Enter Your Password"
                        className="w-full px-4 py-3 pr-11 rounded-xl border border-slate-300 text-slate-900 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100 transition shadow-sm"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setAuthShowPassword(!authShowPassword)}
                        className="absolute inset-y-0 right-0 pr-3.5 flex items-center text-slate-400 hover:text-slate-600 focus:outline-none"
                      >
                        {authShowPassword ? (
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                          </svg>
                        ) : (
                          <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l18 18" />
                          </svg>
                        )}
                      </button>
                    </div>

                    {/* Blue Signup Button */}
                    <button
                      type="submit"
                      className="w-full py-3 px-4 rounded-xl font-bold text-white bg-[#1976D2] hover:bg-[#1565C0] shadow-md shadow-blue-500/25 active:scale-[0.99] transition duration-150 text-sm mt-1"
                    >
                      Signup
                    </button>

                    {/* Toggle to Login */}
                    <div className="text-center text-xs text-slate-600 pt-2">
                      Already have an account?{' '}
                      <button
                        type="button"
                        onClick={() => setAuthMode('login')}
                        className="text-blue-600 font-bold hover:underline"
                      >
                        Login
                      </button>
                    </div>

                    {renderGoogleSignInSection()}
                  </div>
                </form>
              )}
            </div>
          </div>
        )}

        {/* EDIT USER DETAILS MODAL */}
        {showEditDetailsModal && loggedInUser && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl relative space-y-5 border border-slate-200 animate-fade-in text-slate-900">
              <button
                type="button"
                onClick={() => setShowEditDetailsModal(false)}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-500 hover:text-slate-800 flex items-center justify-center text-sm font-bold transition"
              >
                ✕
              </button>

              <div className="text-center space-y-1">
                <div className="w-12 h-12 rounded-full bg-blue-50 text-blue-600 text-2xl flex items-center justify-center mx-auto shadow-sm">
                  ✏️
                </div>
                <h3 className="text-xl font-black text-slate-900">Edit Profile Details</h3>
                <p className="text-xs text-slate-500">Update your account username, email, or contact number.</p>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!editUsername.trim() || !editEmail.trim()) {
                    alert('Username and Email cannot be empty.');
                    return;
                  }
                  const updatedUser = {
                    username: editUsername.trim(),
                    email: editEmail.trim(),
                    phone: editPhone.trim()
                  };
                  setLoggedInUser(updatedUser);
                  fetch('/api/v1/users/register', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ ...updatedUser, auth_provider: 'Website Profile Update' })
                  }).catch(() => {});
                  setShowEditDetailsModal(false);
                  alert('✓ Profile details updated successfully!');
                }}
                className="space-y-4 pt-1"
              >
                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Username</label>
                  <input
                    type="text"
                    value={editUsername}
                    onChange={(e) => setEditUsername(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Email Address</label>
                  <input
                    type="email"
                    value={editEmail}
                    onChange={(e) => setEditEmail(e.target.value)}
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                    required
                  />
                </div>

                <div>
                  <label className="text-xs font-bold text-slate-700 block mb-1">Phone Number</label>
                  <input
                    type="tel"
                    value={editPhone}
                    onChange={(e) => setEditPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full px-4 py-2.5 rounded-xl border border-slate-300 text-slate-900 text-sm focus:outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-100"
                  />
                </div>

                <div className="flex items-center gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setShowEditDetailsModal(false)}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-100 transition"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="flex-1 py-2.5 px-4 rounded-xl bg-[#1976D2] hover:bg-[#1565C0] text-xs font-bold text-white shadow-md shadow-blue-500/25 transition"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {currentScreen === 'legal' && (
          <LegalPage
            route={legalRoute}
            onNavigate={(newRoute) => navigateToLegal(newRoute as LegalRoute)}
            onBackToHome={() => navigateToScreen('storefront', '/')}
            onOpenPricing={() => navigateToScreen('pricing', '/pricing')}
          />
        )}

      </main>

      {/* FOOTER */}
      <footer style={{ background: '#101428' }} className="w-full text-slate-300 text-xs border-t-2 border-[#1645C4] mt-auto relative overflow-hidden">
        {/* Decorative background ambient glow */}
        <div className="absolute -left-20 -top-20 w-80 h-80 rounded-full bg-[#1645C4]/20 blur-3xl pointer-events-none"></div>
        <div className="absolute -right-20 bottom-0 w-80 h-80 rounded-full bg-[#E50914]/15 blur-3xl pointer-events-none"></div>

        <div className="max-w-[1680px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-10 relative z-10">
          
          {/* Top 4 Columns Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-12 gap-8 lg:gap-10">
            
            {/* Column 1: Brand Info & Logo (4 Cols) */}
            <div className="lg:col-span-4 space-y-4">
              <div className="flex items-center gap-3.5 cursor-pointer" onClick={() => setCurrentScreen('storefront')}>
                <div className="relative w-14 h-14 rounded-full p-0.5 bg-gradient-to-tr from-cyan-500/40 to-rose-500/40 flex items-center justify-center">
                  <img src="/logo.jpg?v=2" onError={(e) => { e.currentTarget.src = 'https://images.unsplash.com/photo-1550745165-9bc0b252726f?w=120&auto=format&fit=crop&q=80'; }} alt="Logo" className="w-full h-full rounded-full object-cover shadow-md" />
                </div>
                <div className="flex flex-col justify-center">
                  <div className="text-xl font-black tracking-tight leading-none flex items-center gap-1 font-sans">
                    <span className="text-white">ONE STOP</span>
                    <span className="text-[#FF304D] font-extrabold">GADGETS</span>
                  </div>
                  <div className="text-[10px] font-bold text-white/70 tracking-widest uppercase mt-1">
                    TRADITION • VERIFIED • TRUST
                  </div>
                </div>
              </div>

              <p className="text-xs text-slate-400 leading-relaxed font-medium max-w-sm">
                Your trusted destination for curated tech deals, verified merchant discounts, VIP electronics perks, and provably fair weekly flagship giveaways across India.
              </p>

              {/* Social Icons */}
              <div className="flex items-center gap-3 pt-1">
                <a
                  href="https://www.instagram.com/gadgets.onestop99?avpt=MTg1MjBoazA4Zndocw=="
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="Instagram"
                  title="Follow us on Instagram"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-gradient-to-tr hover:from-[#F58529] hover:via-[#DD2A7B] hover:to-[#8134AF] text-white flex items-center justify-center transition shadow-md border border-white/10"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M7.75 2h8.5A5.75 5.75 0 0 1 22 7.75v8.5A5.75 5.75 0 0 1 16.25 22h-8.5A5.75 5.75 0 0 1 2 16.25v-8.5A5.75 5.75 0 0 1 7.75 2zm0 1.8A3.95 3.95 0 0 0 3.8 7.75v8.5a3.95 3.95 0 0 0 3.95 3.95h8.5a3.95 3.95 0 0 0 3.95-3.95v-8.5a3.95 3.95 0 0 0-3.95-3.95h-8.5zm9.65 1.55a1.15 1.15 0 1 1 0 2.3 1.15 1.15 0 0 1 0-2.3zM12 7a5 5 0 1 1 0 10 5 5 0 0 1 0-10zm0 1.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z" />
                  </svg>
                </a>
                <a
                  href="https://youtube.com/@onestopgadgets?si=NYGQ8Gws-MnESm-E"
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label="YouTube"
                  title="Subscribe on YouTube"
                  className="w-9 h-9 rounded-full bg-white/10 hover:bg-[#FF0000] text-white flex items-center justify-center transition shadow-md border border-white/10"
                >
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" />
                  </svg>
                </a>
              </div>
            </div>

            {/* Column 2: Quick Links (2.5 Cols) */}
            <div className="lg:col-span-2 space-y-3.5">
              <div>
                <h4 className="font-extrabold text-sm text-white tracking-wide">Quick Links</h4>
                <div className="w-8 h-0.5 bg-[#E50914] mt-1"></div>
              </div>
              <ul className="space-y-2 text-xs text-slate-300">
                <li><button onClick={() => { setCurrentScreen('storefront'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-[#E50914] flex items-center gap-1.5 transition"><span className="text-[#E50914] font-bold">›</span> Home</button></li>
                <li><button onClick={() => { setCurrentScreen('catalog'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-[#E50914] flex items-center gap-1.5 transition"><span className="text-[#E50914] font-bold">›</span> Deals</button></li>
                <li><button onClick={() => { setCurrentScreen('about'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-[#E50914] flex items-center gap-1.5 transition"><span className="text-[#E50914] font-bold">›</span> About Us</button></li>
                <li><button onClick={() => { setCurrentScreen('luckydip'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-[#E50914] flex items-center gap-1.5 transition"><span className="text-[#E50914] font-bold">›</span> Lucky Dip</button></li>
                <li><button onClick={() => { setCurrentScreen('contact'); window.scrollTo({ top: 0, behavior: 'smooth' }); }} className="hover:text-[#E50914] flex items-center gap-1.5 transition"><span className="text-[#E50914] font-bold">›</span> Contact Us</button></li>
              </ul>
            </div>

            {/* Column 3: Important Links (Dedicated Complete Legal Pages) */}
            <div className="lg:col-span-3 space-y-3.5">
              <div>
                <h4 className="font-extrabold text-sm text-white tracking-wide">Important Links</h4>
                <div className="w-10 h-0.5 bg-[#E50914] mt-1"></div>
              </div>
              <ul className="space-y-2 text-xs text-slate-300">
                <li><button onClick={() => navigateToLegal('privacy-policy')} className="hover:text-[#E50914] flex items-center gap-1.5 transition text-left cursor-pointer"><span className="text-[#E50914] font-bold">›</span> Privacy Policy</button></li>
                <li><button onClick={() => navigateToLegal('terms-and-conditions')} className="hover:text-[#E50914] flex items-center gap-1.5 transition text-left cursor-pointer"><span className="text-[#E50914] font-bold">›</span> Terms &amp; Conditions</button></li>
                <li><button onClick={() => navigateToLegal('returns-and-refunds')} className="hover:text-[#E50914] flex items-center gap-1.5 transition text-left cursor-pointer"><span className="text-[#E50914] font-bold">›</span> Returns &amp; Refunds</button></li>
                <li><button onClick={() => navigateToLegal('lucky-dip-rules')} className="hover:text-[#E50914] flex items-center gap-1.5 transition text-left cursor-pointer"><span className="text-[#E50914] font-bold">›</span> Provably Fair Draw Rules</button></li>
                <li><button onClick={() => navigateToLegal('affiliate-disclosure')} className="hover:text-[#E50914] flex items-center gap-1.5 transition text-left cursor-pointer"><span className="text-[#E50914] font-bold">›</span> Affiliate &amp; Merchant Disclosure</button></li>
              </ul>
            </div>

            {/* Column 4: Reach Us (3.5 Cols) */}
            <div className="lg:col-span-3 space-y-3.5">
              <div>
                <h4 className="font-extrabold text-sm text-white tracking-wide">Reach Us</h4>
                <div className="w-10 h-0.5 bg-[#E50914] mt-1"></div>
              </div>
              <ul className="space-y-3 text-xs text-slate-300">
                <li className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full border border-[#1645C4] bg-[#1645C4]/30 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    📍
                  </div>
                  <div>
                    <div className="font-bold text-white">India</div>
                    <div className="text-[10px] text-slate-400">Headquarters &amp; Operations</div>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full border border-[#1645C4] bg-[#1645C4]/30 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    📞
                  </div>
                  <div>
                    <a href="tel:+917989410963" className="font-bold text-white hover:text-[#E50914] transition">+91 7989410963</a>
                    <div className="text-[10px] text-slate-400">Mon - Sat: 9:00 AM - 8:00 PM IST</div>
                  </div>
                </li>
                <li className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full border border-[#1645C4] bg-[#1645C4]/30 text-white flex items-center justify-center shrink-0 mt-0.5 shadow-sm">
                    ✉️
                  </div>
                  <div>
                    <a href="mailto:onestopgadgets99@gmail.com" className="font-bold text-white hover:text-[#E50914] transition break-all">onestopgadgets99@gmail.com</a>
                    <div className="text-[10px] text-slate-400">Official Support &amp; Enquiries</div>
                  </div>
                </li>
              </ul>
            </div>

          </div>

          {/* Bottom Sub-Footer Bar */}
          <div className="border-t border-[#1645C4]/40 pt-6 flex flex-col sm:flex-row items-center justify-center gap-3 text-xs text-slate-300 text-center">
            <div>
              Copyright © 2026 <strong className="text-white font-semibold">One Stop Gadgets</strong> | Designed by <a href="https://sunwebsitesolutions.in/" target="_blank" rel="noopener noreferrer" className="text-[#E50914] hover:text-white font-bold hover:underline transition">Sun Web Solutions</a>
            </div>
          </div>

        </div>
      </footer>

    </div>
  );
}
