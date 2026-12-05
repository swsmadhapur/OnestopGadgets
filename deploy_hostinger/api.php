<?php
/**
 * One Stop Gadgets - Unified Hostinger API Router & Database Auto-Installer
 * Automatically connects to MySQL, creates required tables, seeds deals/plans/roles,
 * and handles all endpoints for Customer Website, Admin, and SuperAdmin.
 */

declare(strict_types=1);

// Prevent PHP error leakage to client
error_reporting(E_ALL);
ini_set('display_errors', '0');

// Load .env from Hostinger server directory (never tracked by git)
function loadServerEnv(): array {
    static $loaded = null;
    if ($loaded !== null) {
        return $loaded;
    }
    $loaded = [];
    $candidates = [
        __DIR__ . '/.env',
        dirname(__DIR__) . '/.env',
    ];
    foreach ($candidates as $envPath) {
        if (is_file($envPath) && is_readable($envPath)) {
            $lines = file($envPath, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES);
            if ($lines !== false) {
                foreach ($lines as $line) {
                    $trimmed = trim($line);
                    if ($trimmed === '' || strpos($trimmed, '#') === 0) continue;
                    $eqPos = strpos($trimmed, '=');
                    if ($eqPos === false) continue;
                    $key = trim(substr($trimmed, 0, $eqPos));
                    $val = trim(substr($trimmed, $eqPos + 1));
                    $val = trim($val, "\"'");
                    if ($key !== '' && !isset($loaded[$key])) {
                        $loaded[$key] = $val;
                        $_ENV[$key] = $val;
                        @putenv("$key=$val");
                    }
                }
            }
        }
    }
    return $loaded;
}

function getEnvConfig(string $key, string $default = ''): string {
    $envMap = loadServerEnv();
    if (isset($envMap[$key]) && $envMap[$key] !== '') {
        return $envMap[$key];
    }
    $val = getenv($key);
    return ($val !== false && $val !== '') ? (string)$val : $default;
}

function getVipPlanMap(?PDO $pdo = null): array {
    $defaults = [
        'one-month' => ['id' => 'one-month', 'name' => '1 Month VIP', 'badge' => 'Starter Plan', 'price' => 99, 'duration' => '30 Days', 'days' => 30, 'entries' => 1],
        'three-month' => ['id' => 'three-month', 'name' => '3 Months VIP', 'badge' => 'Value Pass', 'price' => 199, 'duration' => '90 Days', 'days' => 90, 'entries' => 2],
        'six-month' => ['id' => 'six-month', 'name' => '6 Months VIP', 'badge' => 'Best Seller', 'price' => 299, 'duration' => '6 Calendar Months', 'days' => 180, 'entries' => 3],
        'annual' => ['id' => 'annual', 'name' => '1 Year VIP', 'badge' => 'Maximum Value', 'price' => 399, 'duration' => '12 Calendar Months', 'days' => 365, 'entries' => 5],
    ];

    if ($pdo) {
        try {
            $rows = $pdo->query("SELECT * FROM `vip_plans` ORDER BY FIELD(`id`, 'one-month', 'three-month', 'six-month', 'annual'), `id` ASC")->fetchAll(PDO::FETCH_ASSOC);
            if ($rows && count($rows) > 0) {
                $map = [];
                foreach ($rows as $r) {
                    $map[$r['id']] = [
                        'id' => $r['id'],
                        'name' => $r['name'],
                        'badge' => $r['badge'] ?? 'VIP PASS',
                        'price' => (int)$r['price'],
                        'duration' => $r['duration'],
                        'days' => (int)$r['days'],
                        'entries' => (int)$r['entries'],
                    ];
                }
                return $map;
            }
        } catch (\Throwable $e) {}
    }

    return $defaults;
}

function calculateCouponDiscount(?PDO $pdo, string $couponCode, string $planId, int $originalPrice): array {
    $code = strtoupper(trim($couponCode));
    if ($code === '') {
        return [
            'valid' => false,
            'message' => 'Please enter a coupon code.',
            'coupon' => null,
            'originalAmount' => $originalPrice,
            'discountAmount' => 0,
            'finalAmount' => $originalPrice,
        ];
    }

    if (!$pdo) {
        return [
            'valid' => false,
            'message' => 'Database unavailable for coupon validation.',
            'coupon' => null,
            'originalAmount' => $originalPrice,
            'discountAmount' => 0,
            'finalAmount' => $originalPrice,
        ];
    }

    $stmt = $pdo->prepare("SELECT * FROM `coupons` WHERE UPPER(`code`) = ? LIMIT 1");
    $stmt->execute([$code]);
    $coupon = $stmt->fetch(PDO::FETCH_ASSOC);

    if (!$coupon) {
        return [
            'valid' => false,
            'message' => "Coupon '{$code}' does not exist.",
            'coupon' => null,
            'originalAmount' => $originalPrice,
            'discountAmount' => 0,
            'finalAmount' => $originalPrice,
        ];
    }

    if ((int)($coupon['is_active'] ?? 0) !== 1) {
        return [
            'valid' => false,
            'message' => "Coupon '{$code}' is currently paused or inactive.",
            'coupon' => null,
            'originalAmount' => $originalPrice,
            'discountAmount' => 0,
            'finalAmount' => $originalPrice,
        ];
    }

    $appPlan = trim($coupon['applicable_plan'] ?? 'all');
    if ($appPlan !== '' && $appPlan !== 'all' && $appPlan !== $planId) {
        return [
            'valid' => false,
            'message' => "Coupon '{$code}' is only valid for the {$appPlan} plan.",
            'coupon' => null,
            'originalAmount' => $originalPrice,
            'discountAmount' => 0,
            'finalAmount' => $originalPrice,
        ];
    }

    $discountType = $coupon['discount_type'] ?? 'percent';
    $discountValue = (int)($coupon['discount_value'] ?? 0);
    $rawDiscount = ($discountType === 'flat')
        ? $discountValue
        : (int)round(($originalPrice * $discountValue) / 100);

    // Razorpay requires minimum ₹1 (100 paise)
    $finalAmount = max(1, $originalPrice - max(0, $rawDiscount));
    $appliedDiscount = max(0, $originalPrice - $finalAmount);

    return [
        'valid' => true,
        'message' => "Coupon {$code} applied! You saved ₹{$appliedDiscount}.",
        'coupon' => $coupon,
        'originalAmount' => $originalPrice,
        'discountAmount' => $appliedDiscount,
        'finalAmount' => $finalAmount,
    ];
}

// CORS headers
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS");
header("Access-Control-Allow-Headers: Content-Type, Authorization, X-Requested-With, X-CSRF-Token");

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// Database Credentials provided by user
$dbConfig = [
    'host' => '127.0.0.1',
    'port' => 3306,
    'dbname' => 'u410667769_onestop',
    'user' => 'u410667769_onestop',
    'pass' => 'Adr@123@'
];

/**
 * Get or initialize PDO connection with Auto-Migration & Seeding
 */
function getDbConnection(): ?PDO {
    static $pdo = null;
    global $dbConfig;

    if ($pdo !== null) {
        return $pdo;
    }

    try {
        $dsn = "mysql:host={$dbConfig['host']};port={$dbConfig['port']};dbname={$dbConfig['dbname']};charset=utf8mb4";
        $pdo = new PDO($dsn, $dbConfig['user'], $dbConfig['pass'], [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::MYSQL_ATTR_INIT_COMMAND => "SET NAMES utf8mb4 COLLATE utf8mb4_unicode_ci"
        ]);

        // Auto Create Tables if not exist
        initializeDatabase($pdo);
        return $pdo;
    } catch (\Throwable $e) {
        error_log("DB Connection failed: " . $e->getMessage());
        return null;
    }
}

/**
 * Ensure all necessary tables exist in Hostinger MySQL
 */
function initializeDatabase(PDO $pdo): void {
    // 1. Deals table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `deals` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `sku` VARCHAR(100) NULL,
            `title` VARCHAR(255) NOT NULL,
            `category` VARCHAR(100) NOT NULL,
            `categoryId` VARCHAR(100) NOT NULL,
            `brand` VARCHAR(100) NULL,
            `store` VARCHAR(100) NULL,
            `price` VARCHAR(50) NOT NULL,
            `numeric_price` DECIMAL(10,2) NOT NULL,
            `original` VARCHAR(50) NULL,
            `discount` VARCHAR(50) NULL,
            `dealType` VARCHAR(50) DEFAULT 'product',
            `icon` VARCHAR(50) DEFAULT '📱',
            `rating` DECIMAL(3,1) DEFAULT 4.8,
            `reviews` INT DEFAULT 100,
            `merchantUrl` TEXT NULL,
            `imageUrl` TEXT NULL,
            `description` TEXT NULL,
            `is_active` TINYINT(1) DEFAULT 1,
            `hide_for_free` TINYINT(1) NULL DEFAULT NULL,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // Ensure `hide_for_free` column exists on pre-existing `deals` tables
    try {
        $colCheck = $pdo->query("SHOW COLUMNS FROM `deals` LIKE 'hide_for_free'")->fetch();
        if (!$colCheck) {
            $pdo->exec("ALTER TABLE `deals` ADD COLUMN `hide_for_free` TINYINT(1) NULL DEFAULT NULL AFTER `is_active`");
        }
    } catch (\Throwable $e) {}

    // 2. Admin Submissions table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `submissions` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `title` VARCHAR(255) NOT NULL,
            `category` VARCHAR(100) NOT NULL,
            `categoryId` VARCHAR(100) NOT NULL,
            `price` VARCHAR(50) NOT NULL,
            `numeric_price` DECIMAL(10,2) NOT NULL,
            `image_path` TEXT NOT NULL,
            `affiliate_url` TEXT NOT NULL,
            `status` ENUM('pending', 'approved', 'rejected', 'removed') DEFAULT 'pending',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            `reviewed_at` TIMESTAMP NULL
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // 3. VIP Memberships table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `memberships` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `membershipId` VARCHAR(50) NOT NULL UNIQUE,
            `name` VARCHAR(150) NOT NULL,
            `email` VARCHAR(150) NOT NULL,
            `phone` VARCHAR(50) NOT NULL,
            `plan` VARCHAR(100) NOT NULL,
            `planId` VARCHAR(50) NOT NULL,
            `amountPaid` DECIMAL(10,2) NOT NULL,
            `paymentMethod` VARCHAR(100) DEFAULT 'UPI / Card',
            `status` VARCHAR(50) DEFAULT 'active',
            `activatedAt` TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            `expiresAt` TIMESTAMP NULL,
            `luckyDipTicketsAllocated` INT DEFAULT 1
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // 4. Giveaway / Lucky Dip Entries table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `giveaway_entries` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `ticketNumber` VARCHAR(50) NOT NULL UNIQUE,
            `name` VARCHAR(150) NOT NULL,
            `email` VARCHAR(150) NOT NULL,
            `phone` VARCHAR(50) NOT NULL,
            `city` VARCHAR(100) DEFAULT 'India',
            `selectedProduct` VARCHAR(150) DEFAULT 'iPhone 16 Pro Max',
            `productId` VARCHAR(50) DEFAULT 'p1',
            `attemptNumber` INT DEFAULT 1,
            `is_winner` TINYINT(1) DEFAULT 0,
            `status` VARCHAR(50) DEFAULT 'Verified VIP',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // Ensure is_winner column exists if table was created previously without it
    try {
        $pdo->exec("ALTER TABLE `giveaway_entries` ADD COLUMN `is_winner` TINYINT(1) DEFAULT 0 AFTER `attemptNumber`");
    } catch (\Throwable $e) {}

    // 4.B Giveaway Products table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `giveaway_products` (
            `id` VARCHAR(50) PRIMARY KEY,
            `title` VARCHAR(150) NOT NULL,
            `specs` TEXT,
            `value` VARCHAR(50) NOT NULL,
            `badge` VARCHAR(50) DEFAULT 'GRAND PRIZE',
            `icon` VARCHAR(20) DEFAULT '🎁',
            `image` TEXT,
            `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // 4.C Orders / Transactions Table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `orders` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `orderId` VARCHAR(50) NOT NULL UNIQUE,
            `customerName` VARCHAR(150) NOT NULL,
            `customerEmail` VARCHAR(150) NOT NULL,
            `customerPhone` VARCHAR(50) NOT NULL,
            `customerCity` VARCHAR(100) DEFAULT 'India',
            `planOrItem` VARCHAR(150) NOT NULL,
            `totalAmount` DECIMAL(10,2) NOT NULL,
            `amountReceived` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
            `pendingAmount` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
            `paymentStatus` ENUM('Completed', 'Pending', 'Failed') DEFAULT 'Completed',
            `paymentMethod` VARCHAR(100) DEFAULT 'UPI / Card',
            `orderDate` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // 4.D Registered Website Users Table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `users` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `username` VARCHAR(100) NOT NULL,
            `email` VARCHAR(150) NOT NULL UNIQUE,
            `phone` VARCHAR(50) DEFAULT NULL,
            `role` VARCHAR(50) DEFAULT 'Member',
            `status` VARCHAR(50) DEFAULT 'Active',
            `auth_provider` VARCHAR(50) DEFAULT 'Website Registration',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // Seed initial users if empty
    $checkUsers = $pdo->query("SELECT COUNT(*) as cnt FROM `users`")->fetch();
    if ((int)($checkUsers['cnt'] ?? 0) === 0) {
        $pdo->exec("
            INSERT INTO `users` (`username`, `email`, `phone`, `role`, `status`, `auth_provider`, `created_at`)
            VALUES
            ('VenkataJagadeesh', 'jagadeesh@onestopgadgets.com', '+91 98765 43210', 'VIP Member', 'Active', 'Website Registration', NOW()),
            ('RahulSharma', 'rahul.sharma@example.com', '+91 98451 23456', 'VIP Member', 'Active', 'Website Registration', DATE_SUB(NOW(), INTERVAL 2 DAY)),
            ('PoojaReddy', 'pooja.reddy@example.com', '+91 99887 76655', 'VIP Member', 'Active', 'Website Registration', DATE_SUB(NOW(), INTERVAL 5 DAY)),
            ('SureshKumar', 'suresh.k@example.com', '+91 91234 56789', 'Registered User', 'Active', 'Website Registration', DATE_SUB(NOW(), INTERVAL 6 DAY)),
            ('AnanyaVerma', 'ananya.v@example.com', '+91 97654 32109', 'VIP Member', 'Active', 'Facebook Login', DATE_SUB(NOW(), INTERVAL 8 DAY)),
            ('Vinnu', 'vinnu45@gmail.com', '8897563456', 'Giveaway Participant', 'Active', 'Website Registration', DATE_SUB(NOW(), INTERVAL 1 DAY));
        ");
    }

    // Seed default orders if table is empty
    $checkOrders = $pdo->query("SELECT COUNT(*) as cnt FROM `orders`")->fetch();
    if ((int)($checkOrders['cnt'] ?? 0) === 0) {
        $pdo->exec("
            INSERT INTO `orders` 
            (`orderId`, `customerName`, `customerEmail`, `customerPhone`, `customerCity`, `planOrItem`, `totalAmount`, `amountReceived`, `pendingAmount`, `paymentStatus`, `paymentMethod`, `orderDate`)
            VALUES
            ('ORD-89412', 'Venkata Jagadeesh', 'jagadeesh@onestopgadgets.com', '+91 98765 43210', 'Hyderabad', 'VIP 6-Month Pass (₹299)', 299.00, 299.00, 0.00, 'Completed', 'UPI / PhonePe', NOW()),
            ('ORD-89413', 'Rahul Sharma', 'rahul.sharma@example.com', '+91 98451 23456', 'Bangalore', 'VIP 1-Year Pass (₹399)', 399.00, 399.00, 0.00, 'Completed', 'Credit Card', DATE_SUB(NOW(), INTERVAL 2 DAY)),
            ('ORD-89414', 'Pooja Reddy', 'pooja.reddy@example.com', '+91 99887 76655', 'Chennai', 'VIP 3-Month Pass (₹199)', 199.00, 199.00, 0.00, 'Completed', 'Google Pay', DATE_SUB(NOW(), INTERVAL 5 DAY)),
            ('ORD-89415', 'Suresh Kumar', 'suresh.k@example.com', '+91 91234 56789', 'Mumbai', 'VIP 1-Month Pass (₹99)', 99.00, 0.00, 99.00, 'Pending', 'NetBanking', DATE_SUB(NOW(), INTERVAL 1 DAY)),
            ('ORD-89416', 'Ananya Verma', 'ananya.v@example.com', '+91 97654 32109', 'Delhi', 'VIP 6-Month Pass (₹299)', 299.00, 299.00, 0.00, 'Completed', 'UPI / Paytm', DATE_SUB(NOW(), INTERVAL 8 DAY));
        ");
    }

    // Seed default 3 giveaway products if empty
    $checkGw = $pdo->query("SELECT COUNT(*) as cnt FROM `giveaway_products`")->fetch();
    if ((int)($checkGw['cnt'] ?? 0) === 0) {
        $pdo->exec("
            INSERT INTO `giveaway_products` (`id`, `title`, `specs`, `value`, `badge`, `icon`, `image`) VALUES
            ('iphone16', 'Apple iPhone 16 Pro Max', '256GB • Desert Titanium • Official Apple Warranty', '₹1,44,900', 'GRAND PRIZE #1', '📱', '/assets/hero/iphone16.png'),
            ('ps5', 'Sony PlayStation 5 Console', '1TB SSD • DualSense Wireless Controller • Horizon Bundle', '₹54,990', 'GRAND PRIZE #2', '🎮', '/assets/hero/ps5.png'),
            ('dyson', 'Dyson Airwrap Multi-Styler', 'Copper/Nickel Edition • Special Storage Case', '₹49,900', 'GRAND PRIZE #3', '✨', '/assets/hero/dyson.png');
        ");
    }

    // 5. Categories table
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `custom_categories` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `name` VARCHAR(100) NOT NULL UNIQUE,
            `slug` VARCHAR(100) NOT NULL UNIQUE,
            `icon` VARCHAR(50) DEFAULT '🔌',
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // 6. VIP Plans table (editable from SuperAdmin)
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `vip_plans` (
            `id` VARCHAR(50) PRIMARY KEY,
            `name` VARCHAR(100) NOT NULL,
            `badge` VARCHAR(50) DEFAULT 'VIP PASS',
            `price` INT NOT NULL,
            `duration` VARCHAR(50) NOT NULL,
            `days` INT NOT NULL,
            `entries` INT NOT NULL DEFAULT 1,
            `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    $checkPlans = $pdo->query("SELECT COUNT(*) as cnt FROM `vip_plans`")->fetch();
    if ((int)($checkPlans['cnt'] ?? 0) === 0) {
        $pdo->exec("
            INSERT INTO `vip_plans` (`id`, `name`, `badge`, `price`, `duration`, `days`, `entries`) VALUES
            ('one-month', '1 Month VIP', 'Starter Plan', 99, '30 Days', 30, 1),
            ('three-month', '3 Months VIP', 'Value Pass', 199, '90 Days', 90, 2),
            ('six-month', '6 Months VIP', 'Best Seller', 299, '6 Calendar Months', 180, 3),
            ('annual', '1 Year VIP', 'Maximum Value', 399, '12 Calendar Months', 365, 5);
        ");
    }

    // 7. Coupons table (generated in SuperAdmin, visible & redeemable by users)
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `coupons` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `code` VARCHAR(50) NOT NULL UNIQUE,
            `discount_type` ENUM('percent', 'flat') NOT NULL DEFAULT 'percent',
            `discount_value` INT NOT NULL,
            `applicable_plan` VARCHAR(50) DEFAULT 'all',
            `description` VARCHAR(200) DEFAULT NULL,
            `is_active` TINYINT(1) DEFAULT 1,
            `show_on_website` TINYINT(1) DEFAULT 1,
            `usage_count` INT DEFAULT 0,
            `created_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    // 7.B Price Categories / Tiers table (editable & creatable in SuperAdmin, synced across Admin & Website)
    $pdo->exec("
        CREATE TABLE IF NOT EXISTS `price_tiers` (
            `id` INT AUTO_INCREMENT PRIMARY KEY,
            `tier_key` VARCHAR(64) NOT NULL UNIQUE,
            `label` VARCHAR(100) NOT NULL,
            `max_price` INT NOT NULL,
            `is_more_than` TINYINT(1) DEFAULT 0,
            `sort_order` INT DEFAULT 0,
            `updated_at` TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
    ");

    $checkTiers = $pdo->query("SELECT COUNT(*) as cnt FROM `price_tiers`")->fetch();
    if ((int)($checkTiers['cnt'] ?? 0) === 0) {
        $pdo->exec("
            INSERT INTO `price_tiers` (`tier_key`, `label`, `max_price`, `is_more_than`, `sort_order`) VALUES
            ('99', 'Under ₹99', 99, 0, 99),
            ('199', 'Under ₹199', 199, 0, 199),
            ('299', 'Under ₹299', 299, 0, 299),
            ('399', 'Under ₹399', 399, 0, 399),
            ('499', 'Under ₹499', 499, 0, 499),
            ('599', 'Under ₹599', 599, 0, 599),
            ('more_than', 'More than ₹599', 599, 1, 999999);
        ");
    }

    // Seed default categories if empty
    $checkCat = $pdo->query("SELECT COUNT(*) as cnt FROM `custom_categories`")->fetch();
    if ((int)($checkCat['cnt'] ?? 0) === 0) {
        $defaultCats = [
            ['Smartphones', 'smartphones', '📱'],
            ['Laptops & Computers', 'laptops-computers', '💻'],
            ['Smartwatches', 'smartwatches', '⌚'],
            ['Headphones & Earbuds', 'headphones-earbuds', '🎧'],
            ['Gaming & Consoles', 'gaming-consoles', '🎮'],
            ['Tablets', 'tablets', '📱'],
            ['Cameras & Accessories', 'cameras-accessories', '📷'],
            ['Smart TVs', 'smart-tvs', '📺'],
            ['Home Appliances', 'home-appliances', '🏠'],
            ['Gadget Accessories', 'gadget-accessories', '🔌']
        ];
        $catStmt = $pdo->prepare("INSERT IGNORE INTO `custom_categories` (`name`, `slug`, `icon`) VALUES (?, ?, ?)");
        foreach ($defaultCats as $dc) {
            $catStmt->execute($dc);
        }
    }

    $check = $pdo->query("SELECT COUNT(*) as cnt FROM `deals`")->fetch();
    if ((int)($check['cnt'] ?? 0) === 0) {
        seedInitialDeals($pdo);
    }

    // Check if memberships table is seeded; if not, seed from memberships.json
    $checkMem = $pdo->query("SELECT COUNT(*) as cnt FROM `memberships`")->fetch();
    if ((int)($checkMem['cnt'] ?? 0) === 0) {
        seedInitialMemberships($pdo);
    }

    // Check if clean parameter is requested to clear dummy data once
    if (isset($_GET['clean_dummy_data']) && $_GET['clean_dummy_data'] === 'true') {
        $pdo->exec("TRUNCATE TABLE `deals`");
        $pdo->exec("TRUNCATE TABLE `submissions`");
        $pdo->exec("TRUNCATE TABLE `memberships`");
        $pdo->exec("TRUNCATE TABLE `giveaway_entries`");
    }
}


function seedInitialDeals(PDO $pdo): void {
    // Left empty so catalog contains only real products added via Admin and approved by SuperAdmin
}

function seedInitialMemberships(PDO $pdo): void {
    // Left empty so VIP subscriptions contain only real customer checkouts
}

function seedInitialGiveaway(PDO $pdo): void {
    // Left empty so giveaway table contains only real contest participants
}


function isDealHiddenForFree(array $deal): bool {
    if (array_key_exists('hide_for_free', $deal) && $deal['hide_for_free'] !== null && $deal['hide_for_free'] !== '') {
        return (int)$deal['hide_for_free'] === 1;
    }
    return (float)($deal['numeric_price'] ?? 0) >= 50000;
}

// ================= ROUTER DISPATCHER =================
$requestUri = parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH);
$method = $_SERVER['REQUEST_METHOD'];
$pdo = getDbConnection();

// Clean URL: /api/v1/...
if (strpos($requestUri, '/api/v1/') === false && strpos($requestUri, 'api.php') !== false) {
    // If called directly via /api.php/v1/...
    $requestUri = preg_replace('#^/api\.php#', '/api', $requestUri);
}

// 1. HEALTH CHECK: /api/v1/health
if ($requestUri === '/api/v1/health') {
    header('Content-Type: application/json');
    echo json_encode([
        'status' => 'healthy',
        'database' => $pdo ? 'connected (MySQL Hostinger)' : 'fallback (file storage)',
        'timestamp' => date('c')
    ]);
    exit;
}

// 2. PRODUCT CATALOG: /api/v1/products
if (strpos($requestUri, '/api/v1/products') === 0 || $requestUri === '/api/v1/super-admin/products') {
    header('Content-Type: application/json');

    // 2.0 DIRECT PRODUCT CREATION (Direct to website without approval): POST /api/v1/super-admin/products
    if ($method === 'POST' && ($requestUri === '/api/v1/super-admin/products' || (isset($_POST['direct_publish']) && $_POST['direct_publish'] === '1'))) {
        $title = trim($_POST['title'] ?? 'Direct Product Deal');
        $category = trim($_POST['category'] ?? 'Gadget Accessories');
        $categoryId = strtolower(preg_replace('/[^a-z0-9]/i', '-', $category));
        $priceNum = (float)($_POST['price'] ?? 99);
        $price = '₹' . number_format($priceNum, 0, '.', ',');
        $affiliateUrl = trim($_POST['affiliate_url'] ?? '');
        $hideForFree = isset($_POST['hide_for_free'])
            ? ((int)$_POST['hide_for_free'] === 1 ? 1 : 0)
            : ($priceNum >= 50000 ? 1 : 0);
        $imagePath = '';

        // Handle Image Upload
        if (isset($_FILES['image']) && $_FILES['image']['error'] === UPLOAD_ERR_OK) {
            $uploadDir = __DIR__ . '/uploads/products/';
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }
            $ext = pathinfo($_FILES['image']['name'], PATHINFO_EXTENSION) ?: 'jpg';
            $filename = 'asset_' . time() . '_' . substr(md5(uniqid()), 0, 6) . '.' . $ext;
            $dest = $uploadDir . $filename;
            if (move_uploaded_file($_FILES['image']['tmp_name'], $dest)) {
                $imagePath = '/uploads/products/' . $filename;
            }
        }

        if (empty($affiliateUrl) || empty($imagePath)) {
            echo json_encode(['success' => false, 'message' => 'Please provide both an image and an affiliate URL.']);
            exit;
        }

        if ($pdo) {
            $sku = 'OSG-DIR-' . rand(1000, 9999);
            $icon = ($category === 'Smartphones') ? '📱' : (($category === 'Laptops & Computers') ? '💻' : '⚡');
            $stmt = $pdo->prepare("
                INSERT INTO `deals` 
                (`sku`, `title`, `category`, `categoryId`, `brand`, `store`, `price`, `numeric_price`, `original`, `discount`, `dealType`, `icon`, `rating`, `reviews`, `merchantUrl`, `imageUrl`, `description`, `is_active`, `hide_for_free`)
                VALUES (?, ?, ?, ?, 'Verified Partner', 'Affiliate Partner', ?, ?, '₹499', '80% OFF', 'product', ?, 5.0, 1, ?, ?, 'Published directly by SuperAdmin', 1, ?)
            ");
            $stmt->execute([$sku, $title, $category, $categoryId, $price, $priceNum, $icon, $affiliateUrl, $imagePath, $hideForFree]);
            $newId = (int)$pdo->lastInsertId();

            // Also mirror in submissions table with status 'approved' so it displays in all listings
            $stmtSub = $pdo->prepare("
                INSERT INTO `submissions` (`title`, `category`, `categoryId`, `price`, `numeric_price`, `image_path`, `affiliate_url`, `status`, `reviewed_at`)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'approved', NOW())
            ");
            $stmtSub->execute([$title, $category, $categoryId, $price, $priceNum, $imagePath, $affiliateUrl]);

            echo json_encode([
                'success' => true,
                'message' => 'Product directly published to website catalog! No approval needed.',
                'dealId' => $newId,
                'sku' => $sku
            ]);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Database connection unavailable.']);
        exit;
    }

    // 2.A EDIT PRODUCT OR TOGGLE FREE-USER VISIBILITY: POST or PUT /api/v1/products/{id}
    if (($method === 'POST' || $method === 'PUT') && preg_match('#^/api/v1/products/(\d+)$#', $requestUri, $matches)) {
        $id = (int)$matches[1];
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        
        $title = trim($body['title'] ?? '');
        $category = trim($body['category'] ?? '');
        $priceNum = isset($body['price']) ? (float)$body['price'] : null;
        $affiliateUrl = trim($body['affiliate_url'] ?? $body['merchantUrl'] ?? '');
        $hasHideFlag = array_key_exists('hide_for_free', $body);
        $hideForFreeVal = $hasHideFlag ? ((int)$body['hide_for_free'] === 1 ? 1 : 0) : null;

        if ($pdo && $hasHideFlag && $title === '') {
            $stmt = $pdo->prepare("UPDATE `deals` SET `hide_for_free` = ? WHERE `id` = ?");
            $stmt->execute([$hideForFreeVal, $id]);
            echo json_encode([
                'success' => true,
                'hide_for_free' => $hideForFreeVal,
                'message' => $hideForFreeVal === 1
                    ? 'Product price & deal hidden from Free users (VIP only).'
                    : 'Product price & deal is now visible to Free users.'
            ]);
            exit;
        }

        if ($pdo && $title) {
            $categoryId = strtolower(preg_replace('/[^a-z0-9]/i', '-', $category));
            $priceStr = '₹' . number_format($priceNum ?: 99, 0, '.', ',');
            if ($hasHideFlag) {
                $stmt = $pdo->prepare("
                    UPDATE `deals` SET `title` = ?, `category` = ?, `categoryId` = ?, `price` = ?, `numeric_price` = ?, `merchantUrl` = ?, `hide_for_free` = ?
                    WHERE `id` = ?
                ");
                $stmt->execute([$title, $category, $categoryId, $priceStr, $priceNum, $affiliateUrl, $hideForFreeVal, $id]);
            } else {
                $stmt = $pdo->prepare("
                    UPDATE `deals` SET `title` = ?, `category` = ?, `categoryId` = ?, `price` = ?, `numeric_price` = ?, `merchantUrl` = ?
                    WHERE `id` = ?
                ");
                $stmt->execute([$title, $category, $categoryId, $priceStr, $priceNum, $affiliateUrl, $id]);
            }
            echo json_encode(['success' => true, 'message' => 'Product updated successfully!']);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Failed to update product.']);
        exit;
    }

    // 2.B DELETE PRODUCT: DELETE /api/v1/products/{id}
    if ($method === 'DELETE' && preg_match('#^/api/v1/products/(\d+)$#', $requestUri, $matches)) {
        $id = (int)$matches[1];
        if ($pdo) {
            $pdo->prepare("DELETE FROM `deals` WHERE `id` = ?")->execute([$id]);
            echo json_encode(['success' => true, 'message' => 'Product deleted successfully!']);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Failed to delete product.']);
        exit;
    }

    // 2.C GET PRODUCTS LIST with optional date filter: ?vip=1&date=YYYY-MM-DD
    if ($method === 'GET') {
        $isVip = isset($_GET['vip']) && $_GET['vip'] === '1';
        $dateFilter = $_GET['date'] ?? '';

        $deals = [];
        if ($pdo) {
            try {
                $sql = "SELECT * FROM `deals` WHERE `is_active` = 1";
                if (!empty($dateFilter)) {
                    $sql .= " AND DATE(`created_at`) = " . $pdo->quote($dateFilter);
                }
                $sql .= " ORDER BY `created_at` DESC, `id` DESC";
                $stmt = $pdo->query($sql);
                $deals = $stmt->fetchAll();
            } catch (\Throwable $e) {}
        }

        $sanitized = array_map(function ($p) use ($isVip) {
            $hiddenForFree = isDealHiddenForFree($p);
            $p['hide_for_free'] = $hiddenForFree ? 1 : 0;
            if (!$isVip && $hiddenForFree) {
                $p['price'] = '🔒 VIP Exclusive Deal';
                $p['original'] = '🔒 VIP Only';
                $p['merchantUrl'] = '#vip-pass-required';
                $p['isVipLocked'] = true;
            } else {
                $p['isVipLocked'] = false;
            }
            return $p;
        }, $deals);

        echo json_encode([
            'success' => true,
            'data' => $sanitized
        ]);
        exit;
    }
}


// 2.1 CATEGORIES API: GET /api/v1/categories, POST /api/v1/categories, DELETE /api/v1/categories/{id}
if (strpos($requestUri, '/api/v1/categories') === 0) {
    header('Content-Type: application/json');

    if ($method === 'GET') {
        $cats = [];
        if ($pdo) {
            $cats = $pdo->query("SELECT * FROM `custom_categories` ORDER BY `id` ASC")->fetchAll();
        }
        echo json_encode(['success' => true, 'data' => $cats]);
        exit;
    }

    if ($method === 'POST') {
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        $name = trim($body['name'] ?? '');
        $icon = trim($body['icon'] ?? '⚡') ?: '⚡';

        if (empty($name)) {
            echo json_encode(['success' => false, 'message' => 'Category name is required.']);
            exit;
        }

        $slug = strtolower(preg_replace('/[^a-z0-9]/i', '-', $name));
        $slug = trim(preg_replace('/-+/', '-', $slug), '-');

        if ($pdo) {
            $stmt = $pdo->prepare("INSERT INTO `custom_categories` (`name`, `slug`, `icon`) VALUES (?, ?, ?) ON DUPLICATE KEY UPDATE `icon` = VALUES(`icon`)");
            $stmt->execute([$name, $slug, $icon]);
            $fetch = $pdo->prepare("SELECT * FROM `custom_categories` WHERE `slug` = ? OR `name` = ? LIMIT 1");
            $fetch->execute([$slug, $name]);
            $saved = $fetch->fetch() ?: ['id' => (int)$pdo->lastInsertId(), 'name' => $name, 'slug' => $slug, 'icon' => $icon];
            echo json_encode([
                'success' => true,
                'message' => "Category '{$name}' added successfully!",
                'data' => $saved
            ]);
            exit;
        }

        echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
        exit;
    }

    if ($method === 'DELETE' && preg_match('#^/api/v1/categories/(\d+)$#', $requestUri, $matches)) {
        $catId = (int)$matches[1];
        if ($pdo) {
            $pdo->prepare("DELETE FROM `custom_categories` WHERE `id` = ?")->execute([$catId]);
            echo json_encode(['success' => true, 'message' => 'Category deleted successfully!']);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
        exit;
    }
}



function getOrderedPriceTiers(?PDO $pdo): array {
    $fallback = [
        ['id' => 1, 'tier_key' => '99', 'label' => 'Under ₹99', 'max_price' => 99, 'is_more_than' => 0, 'sort_order' => 99],
        ['id' => 2, 'tier_key' => '199', 'label' => 'Under ₹199', 'max_price' => 199, 'is_more_than' => 0, 'sort_order' => 199],
        ['id' => 3, 'tier_key' => '299', 'label' => 'Under ₹299', 'max_price' => 299, 'is_more_than' => 0, 'sort_order' => 299],
        ['id' => 4, 'tier_key' => '399', 'label' => 'Under ₹399', 'max_price' => 399, 'is_more_than' => 0, 'sort_order' => 399],
        ['id' => 5, 'tier_key' => '499', 'label' => 'Under ₹499', 'max_price' => 499, 'is_more_than' => 0, 'sort_order' => 499],
        ['id' => 6, 'tier_key' => '599', 'label' => 'Under ₹599', 'max_price' => 599, 'is_more_than' => 0, 'sort_order' => 599],
        ['id' => 7, 'tier_key' => 'more_than', 'label' => 'More than ₹599', 'max_price' => 599, 'is_more_than' => 1, 'sort_order' => 999999],
    ];
    if (!$pdo) return $fallback;
    try {
        $rows = $pdo->query("SELECT * FROM `price_tiers` ORDER BY `is_more_than` ASC, `max_price` ASC, `id` ASC")->fetchAll(PDO::FETCH_ASSOC);
        if (!$rows) return $fallback;
        return array_map(function ($r) {
            return [
                'id' => (int)$r['id'],
                'tier_key' => (string)$r['tier_key'],
                'label' => (string)$r['label'],
                'max_price' => (int)$r['max_price'],
                'is_more_than' => (int)$r['is_more_than'],
                'sort_order' => (int)$r['sort_order'],
            ];
        }, $rows);
    } catch (\Throwable $e) {
        return $fallback;
    }
}

function syncMoreThanPriceTier(PDO $pdo): void {
    try {
        $maxRow = $pdo->query("SELECT MAX(`max_price`) AS max_val FROM `price_tiers` WHERE `is_more_than` = 0")->fetch();
        $highest = (int)($maxRow['max_val'] ?? 599);
        if ($highest <= 0) $highest = 599;
        $moreLabel = 'More than ₹' . $highest;
        $stmt = $pdo->prepare("UPDATE `price_tiers` SET `max_price` = ?, `label` = ? WHERE `is_more_than` = 1");
        $stmt->execute([$highest, $moreLabel]);
    } catch (\Throwable $e) {}
}

// 2.2 PRICE TIERS API: GET/POST/PUT/DELETE /api/v1/price-tiers
if (strpos($requestUri, '/api/v1/price-tiers') === 0) {
    header('Content-Type: application/json');

    if ($method === 'GET') {
        echo json_encode(['success' => true, 'data' => getOrderedPriceTiers($pdo)]);
        exit;
    }

    if (($method === 'POST' || $method === 'PUT') && preg_match('#^/api/v1/price-tiers/(\d+)$#', $requestUri, $matches)) {
        $tierId = (int)$matches[1];
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        $maxPrice = (int)($body['max_price'] ?? 0);
        $customLabel = trim($body['label'] ?? '');

        if ($maxPrice < 1) {
            echo json_encode(['success' => false, 'message' => 'Price amount must be at least ₹1.']);
            exit;
        }
        if (!$pdo) {
            echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
            exit;
        }

        try {
            $curStmt = $pdo->prepare("SELECT * FROM `price_tiers` WHERE `id` = ? LIMIT 1");
            $curStmt->execute([$tierId]);
            $existing = $curStmt->fetch();
            if (!$existing) {
                echo json_encode(['success' => false, 'message' => 'Price tier not found.']);
                exit;
            }
            $isMore = (int)($existing['is_more_than'] ?? 0);
            $newLabel = $customLabel !== '' ? $customLabel : ($isMore ? "More than ₹{$maxPrice}" : "Under ₹{$maxPrice}");
            $newKey = $isMore ? 'more_than' : ('tier_' . $tierId . '_' . $maxPrice);
            $sortOrder = $isMore ? 999999 : $maxPrice;

            $upd = $pdo->prepare("UPDATE `price_tiers` SET `tier_key` = ?, `label` = ?, `max_price` = ?, `sort_order` = ? WHERE `id` = ?");
            $upd->execute([$newKey, $newLabel, $maxPrice, $sortOrder, $tierId]);
            if (!$isMore) {
                syncMoreThanPriceTier($pdo);
            }
            echo json_encode([
                'success' => true,
                'message' => "Price category updated to '{$newLabel}'!",
                'data' => getOrderedPriceTiers($pdo)
            ]);
            exit;
        } catch (\Throwable $e) {
            echo json_encode(['success' => false, 'message' => 'Error updating price category: ' . $e->getMessage()]);
            exit;
        }
    }

    if ($method === 'POST' && $requestUri === '/api/v1/price-tiers') {
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        $maxPrice = (int)($body['max_price'] ?? 0);
        $customLabel = trim($body['label'] ?? '');

        if ($maxPrice < 1) {
            echo json_encode(['success' => false, 'message' => 'Please enter a valid price amount (₹1 or higher).']);
            exit;
        }
        if (!$pdo) {
            echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
            exit;
        }

        try {
            $newLabel = $customLabel !== '' ? $customLabel : "Under ₹{$maxPrice}";
            $tierKey = 'tier_' . $maxPrice . '_' . substr(md5(uniqid()), 0, 4);
            $stmt = $pdo->prepare("INSERT INTO `price_tiers` (`tier_key`, `label`, `max_price`, `is_more_than`, `sort_order`) VALUES (?, ?, ?, 0, ?)");
            $stmt->execute([$tierKey, $newLabel, $maxPrice, $maxPrice]);
            syncMoreThanPriceTier($pdo);
            echo json_encode([
                'success' => true,
                'message' => "Price category '{$newLabel}' generated!",
                'data' => getOrderedPriceTiers($pdo)
            ]);
            exit;
        } catch (\Throwable $e) {
            echo json_encode(['success' => false, 'message' => 'Failed to create price category: ' . $e->getMessage()]);
            exit;
        }
    }

    if ($method === 'DELETE' && preg_match('#^/api/v1/price-tiers/(\d+)$#', $requestUri, $matches)) {
        $tierId = (int)$matches[1];
        if (!$pdo) {
            echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
            exit;
        }
        try {
            $check = $pdo->prepare("SELECT * FROM `price_tiers` WHERE `id` = ? LIMIT 1");
            $check->execute([$tierId]);
            $row = $check->fetch();
            if ($row && (int)$row['is_more_than'] === 1) {
                echo json_encode(['success' => false, 'message' => 'Cannot delete the top "More than" catch-all price category.']);
                exit;
            }
            $countUnder = (int)($pdo->query("SELECT COUNT(*) as cnt FROM `price_tiers` WHERE `is_more_than` = 0")->fetch()['cnt'] ?? 0);
            if ($countUnder <= 1) {
                echo json_encode(['success' => false, 'message' => 'At least one "Under" price category must remain.']);
                exit;
            }
            $pdo->prepare("DELETE FROM `price_tiers` WHERE `id` = ?")->execute([$tierId]);
            syncMoreThanPriceTier($pdo);
            echo json_encode([
                'success' => true,
                'message' => 'Price category deleted.',
                'data' => getOrderedPriceTiers($pdo)
            ]);
            exit;
        } catch (\Throwable $e) {
            echo json_encode(['success' => false, 'message' => 'Error deleting price category.']);
            exit;
        }
    }
}

// 3. ADMIN SUBMISSIONS: GET / POST / DELETE /api/v1/admin/submissions
if (strpos($requestUri, '/api/v1/admin/submissions') === 0) {
    header('Content-Type: application/json');

    // 3.B EDIT SUBMISSION: POST or PUT /api/v1/admin/submissions/{id}
    if (($method === 'POST' || $method === 'PUT') && preg_match('#^/api/v1/admin/submissions/(\d+)$#', $requestUri, $matches)) {
        $id = (int)$matches[1];
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $title = trim($body['title'] ?? '');
        $category = trim($body['category'] ?? '');
        $priceNum = isset($body['price']) ? (float)$body['price'] : null;
        $affiliateUrl = trim($body['affiliate_url'] ?? '');

        // Handle optional new image upload in edit
        $newImagePath = null;
        if (isset($_FILES['image']) && $_FILES['image']['error'] === UPLOAD_ERR_OK) {
            $uploadDir = __DIR__ . '/uploads/products/';
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }
            $ext = pathinfo($_FILES['image']['name'], PATHINFO_EXTENSION) ?: 'jpg';
            $filename = 'asset_' . time() . '_' . substr(md5(uniqid()), 0, 6) . '.' . $ext;
            $dest = $uploadDir . $filename;
            if (move_uploaded_file($_FILES['image']['tmp_name'], $dest)) {
                $newImagePath = '/uploads/products/' . $filename;
            }
        }

        if ($pdo && $title) {
            $categoryId = strtolower(preg_replace('/[^a-z0-9]/i', '-', $category));
            $priceStr = '₹' . number_format($priceNum ?: 99, 0, '.', ',');
            
            if ($newImagePath) {
                $stmt = $pdo->prepare("
                    UPDATE `submissions` SET `title` = ?, `category` = ?, `categoryId` = ?, `price` = ?, `numeric_price` = ?, `affiliate_url` = ?, `image_path` = ?
                    WHERE `id` = ?
                ");
                $stmt->execute([$title, $category, $categoryId, $priceStr, $priceNum, $affiliateUrl, $newImagePath, $id]);
            } else {
                $stmt = $pdo->prepare("
                    UPDATE `submissions` SET `title` = ?, `category` = ?, `categoryId` = ?, `price` = ?, `numeric_price` = ?, `affiliate_url` = ?
                    WHERE `id` = ?
                ");
                $stmt->execute([$title, $category, $categoryId, $priceStr, $priceNum, $affiliateUrl, $id]);
            }

            // Also update deals table if already approved
            try {
                if ($newImagePath) {
                    $pdo->prepare("
                        UPDATE `deals` SET `title` = ?, `category` = ?, `categoryId` = ?, `price` = ?, `numeric_price` = ?, `merchantUrl` = ?, `imageUrl` = ?
                        WHERE `sku` = ?
                    ")->execute([$title, $category, $categoryId, $priceStr, $priceNum, $affiliateUrl, $newImagePath, 'OSG-SUB-' . $id]);
                } else {
                    $pdo->prepare("
                        UPDATE `deals` SET `title` = ?, `category` = ?, `categoryId` = ?, `price` = ?, `numeric_price` = ?, `merchantUrl` = ?
                        WHERE `sku` = ?
                    ")->execute([$title, $category, $categoryId, $priceStr, $priceNum, $affiliateUrl, 'OSG-SUB-' . $id]);
                }
            } catch (\Throwable $e) {}

            echo json_encode(['success' => true, 'message' => 'Submission updated successfully!']);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Failed to update submission.']);
        exit;
    }

    if ($method === 'GET') {
        if ($pdo) {
            $stmt = $pdo->query("SELECT * FROM `submissions` WHERE `status` != 'removed' ORDER BY `id` DESC");
            $list = $stmt->fetchAll();
            echo json_encode(['success' => true, 'data' => $list]);
            exit;
        } else {
            $file = __DIR__ . '/submissions.json';
            $list = file_exists($file) ? json_decode(file_get_contents($file), true) : [];
            echo json_encode(['success' => true, 'data' => is_array($list) ? $list : []]);
            exit;
        }
    }

    if ($method === 'POST') {
        $title = trim($_POST['title'] ?? 'Curated Gadget Deal');
        $category = trim($_POST['category'] ?? 'Gadget Accessories');
        $categoryId = strtolower(preg_replace('/[^a-z0-9]/i', '-', $category));
        $priceNum = (float)($_POST['price'] ?? 99);
        $price = '₹' . number_format($priceNum, 0, '.', ',');
        $affiliateUrl = trim($_POST['affiliate_url'] ?? '');
        $hideForFree = isset($_POST['hide_for_free'])
            ? ((int)$_POST['hide_for_free'] === 1 ? 1 : 0)
            : ($priceNum >= 50000 ? 1 : 0);
        $imagePath = '';

        // Handle Image Upload
        if (isset($_FILES['image']) && $_FILES['image']['error'] === UPLOAD_ERR_OK) {
            $uploadDir = __DIR__ . '/uploads/products/';
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }
            $ext = pathinfo($_FILES['image']['name'], PATHINFO_EXTENSION) ?: 'jpg';
            $filename = 'asset_' . time() . '_' . substr(md5(uniqid()), 0, 6) . '.' . $ext;
            $dest = $uploadDir . $filename;
            if (move_uploaded_file($_FILES['image']['tmp_name'], $dest)) {
                $imagePath = '/uploads/products/' . $filename;
            }
        }

        if (empty($affiliateUrl) || empty($imagePath)) {
            echo json_encode(['success' => false, 'message' => 'Please provide both an image and an affiliate URL.']);
            exit;
        }

        $newItem = [
            'title' => $title,
            'category' => $category,
            'categoryId' => $categoryId,
            'price' => $price,
            'numeric_price' => $priceNum,
            'image_path' => $imagePath,
            'affiliate_url' => $affiliateUrl,
            'status' => 'pending'
        ];

        if ($pdo) {
            $stmt = $pdo->prepare("
                INSERT INTO `submissions` (`title`, `category`, `categoryId`, `price`, `numeric_price`, `image_path`, `affiliate_url`, `status`)
                VALUES (?, ?, ?, ?, ?, ?, ?, 'pending')
            ");
            $stmt->execute([$title, $category, $categoryId, $price, $priceNum, $imagePath, $affiliateUrl]);
            $newItem['id'] = (int)$pdo->lastInsertId();
        }

        // Also sync to local JSON
        $file = __DIR__ . '/submissions.json';
        $subs = file_exists($file) ? json_decode(file_get_contents($file), true) : [];
        if (!is_array($subs)) $subs = [];
        array_unshift($subs, $newItem);
        file_put_contents($file, json_encode($subs, JSON_PRETTY_PRINT));

        echo json_encode(['success' => true, 'message' => 'Product image and affiliate link saved successfully!', 'data' => $newItem]);
        exit;
    }

    if ($method === 'DELETE') {
        $parts = explode('/', trim($requestUri, '/'));
        $id = (int)end($parts);
        if ($pdo) {
            $pdo->prepare("UPDATE `submissions` SET `status` = 'removed' WHERE `id` = ?")->execute([$id]);
        }
        $file = __DIR__ . '/submissions.json';
        if (file_exists($file)) {
            $subs = json_decode(file_get_contents($file), true) ?: [];
            foreach ($subs as &$s) {
                if (($s['id'] ?? 0) === $id) $s['status'] = 'removed';
            }
            file_put_contents($file, json_encode($subs, JSON_PRETTY_PRINT));
        }
        echo json_encode(['success' => true, 'message' => 'Submission removed successfully.']);
        exit;
    }

}

// 4. SUPER ADMIN SUBMISSION APPROVAL: POST /api/v1/super-admin/submissions/{id}/approve
if (strpos($requestUri, '/api/v1/super-admin/submissions/') === 0 && $method === 'POST') {
    header('Content-Type: application/json');
    $parts = explode('/', trim($requestUri, '/'));
    $action = end($parts); // approve or reject
    $id = (int)$parts[count($parts) - 2];

    if ($pdo) {
        $stmt = $pdo->prepare("SELECT * FROM `submissions` WHERE `id` = ?");
        $stmt->execute([$id]);
        $sub = $stmt->fetch();

        if (!$sub) {
            echo json_encode(['success' => false, 'message' => 'Submission not found']);
            exit;
        }

        if ($action === 'approve') {
            $pdo->prepare("UPDATE `submissions` SET `status` = 'approved', `reviewed_at` = NOW() WHERE `id` = ?")->execute([$id]);

            // Add into `deals` table so it is instantly LIVE
            $stmtDeal = $pdo->prepare("
                INSERT INTO `deals` 
                (`sku`, `title`, `category`, `categoryId`, `brand`, `store`, `price`, `numeric_price`, `original`, `discount`, `dealType`, `icon`, `rating`, `reviews`, `merchantUrl`, `imageUrl`, `description`)
                VALUES (?, ?, ?, ?, 'Verified Partner', 'Affiliate Partner', ?, ?, '₹499', '80% OFF', 'product', ?, 5.0, 1, ?, ?, 'Approved by SuperAdmin')
            ");
            $icon = ($sub['category'] === 'Smartphones') ? '📱' : '🎁';
            $stmtDeal->execute([
                'OSG-SUB-' . $id,
                $sub['title'],
                $sub['category'],
                $sub['categoryId'],
                $sub['price'],
                (float)$sub['numeric_price'],
                $icon,
                $sub['affiliate_url'],
                $sub['image_path']
            ]);

            echo json_encode(['success' => true, 'message' => 'Submission approved! Product is now LIVE on website.']);
            exit;
        } elseif ($action === 'reject') {
            $pdo->prepare("UPDATE `submissions` SET `status` = 'rejected', `reviewed_at` = NOW() WHERE `id` = ?")->execute([$id]);
            echo json_encode(['success' => true, 'message' => 'Submission rejected.']);
            exit;
        }
    }

    echo json_encode(['success' => false, 'message' => 'Action failed.']);
    exit;
}

// 5. SUPER ADMIN SUBSCRIPTIONS: GET /api/v1/super-admin/subscriptions
if ($requestUri === '/api/v1/super-admin/subscriptions' && $method === 'GET') {
    header('Content-Type: application/json');
    $planFilter = $_GET['plan'] ?? 'all';

    $list = [];
    if ($pdo) {
        try {
            $sql = "SELECT * FROM `memberships`";
            if ($planFilter !== 'all') {
                $sql .= " WHERE `planId` = " . $pdo->quote($planFilter);
            }
            $sql .= " ORDER BY `id` DESC";
            $raw = $pdo->query($sql)->fetchAll();
            $list = array_map(function($r) {
                return [
                    'membershipId' => $r['membershipId'],
                    'user' => [
                        'name' => $r['name'],
                        'email' => $r['email'],
                        'phone' => $r['phone']
                    ],
                    'plan' => $r['plan'],
                    'planId' => $r['planId'],
                    'amountPaid' => (float)$r['amountPaid'],
                    'paymentMethod' => $r['paymentMethod'],
                    'status' => $r['status'],
                    'activatedAt' => $r['activatedAt'],
                    'expiresAt' => $r['expiresAt']
                ];
            }, $raw);
        } catch (\Throwable $e) {}
    }

    echo json_encode([
        'success' => true,
        'total' => count($list),
        'filteredTotal' => count($list),
        'data' => $list
    ]);
    exit;
}

// 5.B SUPER ADMIN ORDERS & REVENUE SUMMARY API: GET /api/v1/super-admin/orders
if ($requestUri === '/api/v1/super-admin/orders' && $method === 'GET') {
    header('Content-Type: application/json');
    $timeframe = $_GET['timeframe'] ?? 'monthly'; // weekly, monthly, yearly, all
    $dateFilter = $_GET['date'] ?? '';

    $orders = [];
    $summary = [
        'totalReceived' => 0.00,
        'pendingAmount' => 0.00,
        'totalOrders' => 0,
        'completedOrders' => 0,
        'pendingOrders' => 0
    ];

    if ($pdo) {
        try {
            $sql = "SELECT * FROM `orders` WHERE 1=1";
            if (!empty($dateFilter)) {
                $sql .= " AND DATE(`orderDate`) = " . $pdo->quote($dateFilter);
            } elseif ($timeframe === 'weekly') {
                $sql .= " AND `orderDate` >= DATE_SUB(NOW(), INTERVAL 7 DAY)";
            } elseif ($timeframe === 'monthly') {
                $sql .= " AND `orderDate` >= DATE_SUB(NOW(), INTERVAL 30 DAY)";
            } elseif ($timeframe === 'yearly') {
                $sql .= " AND `orderDate` >= DATE_SUB(NOW(), INTERVAL 1 YEAR)";
            }
            $sql .= " ORDER BY `orderDate` DESC, `id` DESC";

            $stmt = $pdo->query($sql);
            if ($stmt) {
                $orders = $stmt->fetchAll(PDO::FETCH_ASSOC);
                foreach ($orders as $ord) {
                    $summary['totalOrders']++;
                    $received = (float)($ord['amountReceived'] ?? 0);
                    $pending = (float)($ord['pendingAmount'] ?? 0);
                    $summary['totalReceived'] += $received;
                    $summary['pendingAmount'] += $pending;
                    if ($ord['paymentStatus'] === 'Completed') {
                        $summary['completedOrders']++;
                    } else {
                        $summary['pendingOrders']++;
                    }
                }
            }
        } catch (\Throwable $e) {}
    }

    echo json_encode([
        'success' => true,
        'timeframe' => $timeframe,
        'summary' => $summary,
        'data' => $orders
    ]);
    exit;
}

// 6. GIVEAWAY PRODUCTS API: GET /api/v1/giveaway-products & POST /api/v1/giveaway-products/{id}
if (strpos($requestUri, '/api/v1/giveaway-products') === 0) {
    header('Content-Type: application/json');

    if ($method === 'GET') {
        $list = [];
        if ($pdo) {
            try {
                $list = $pdo->query("SELECT * FROM `giveaway_products` ORDER BY FIELD(`id`, 'iphone16', 'ps5', 'dyson'), `id` ASC")->fetchAll();
            } catch (\Throwable $e) {}
        }
        if (empty($list)) {
            $list = [
                ['id' => 'iphone16', 'title' => 'Apple iPhone 16 Pro Max', 'specs' => '256GB • Desert Titanium • Official Apple Warranty', 'value' => '₹1,44,900', 'badge' => 'GRAND PRIZE #1', 'icon' => '📱', 'image' => '/assets/hero/iphone16.png'],
                ['id' => 'ps5', 'title' => 'Sony PlayStation 5 Console', 'specs' => '1TB SSD • DualSense Wireless Controller • Horizon Bundle', 'value' => '₹54,990', 'badge' => 'GRAND PRIZE #2', 'icon' => '🎮', 'image' => '/assets/hero/ps5.png'],
                ['id' => 'dyson', 'title' => 'Dyson Airwrap Multi-Styler Complete', 'specs' => 'Copper/Nickel Edition • Special Storage Case', 'value' => '₹49,900', 'badge' => 'GRAND PRIZE #3', 'icon' => '✨', 'image' => '/assets/hero/dyson.png']
            ];
        }
        echo json_encode(['success' => true, 'data' => $list]);
        exit;
    }

    if ($method === 'POST') {
        $parts = explode('/', trim($requestUri, '/'));
        $prodId = end($parts);
        $body = json_decode(file_get_contents('php://input'), true);
        if (!is_array($body)) $body = $_POST;

        $title = trim($body['title'] ?? '');
        $specs = trim($body['specs'] ?? '');
        $val = trim($body['value'] ?? '');
        $badge = trim($body['badge'] ?? 'GRAND PRIZE');
        $icon = trim($body['icon'] ?? '');
        $imageUrlInput = trim($body['image_url'] ?? '');

        $imagePath = $imageUrlInput ?: null;
        if (isset($_FILES['image']) && $_FILES['image']['error'] === UPLOAD_ERR_OK) {
            $uploadDir = __DIR__ . '/uploads/products/';
            if (!is_dir($uploadDir)) {
                mkdir($uploadDir, 0755, true);
            }
            $ext = pathinfo($_FILES['image']['name'], PATHINFO_EXTENSION) ?: 'jpg';
            $filename = 'gw_' . time() . '_' . substr(md5(uniqid()), 0, 6) . '.' . $ext;
            $dest = $uploadDir . $filename;
            if (move_uploaded_file($_FILES['image']['tmp_name'], $dest)) {
                $imagePath = '/uploads/products/' . $filename;
            }
        }

        if ($pdo && $title) {
            $defaultImg = $imagePath ?: '/assets/hero/iphone16.png';
            $defaultIcon = $icon ?: '🎁';
            $stmt = $pdo->prepare("
                INSERT INTO `giveaway_products` (`id`, `title`, `specs`, `value`, `badge`, `icon`, `image`)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                  `title` = VALUES(`title`),
                  `specs` = VALUES(`specs`),
                  `value` = VALUES(`value`),
                  `badge` = VALUES(`badge`),
                  `icon` = COALESCE(NULLIF(?, ''), `icon`),
                  `image` = COALESCE(NULLIF(?, ''), `image`)
            ");
            $stmt->execute([$prodId, $title, $specs, $val, $badge, $defaultIcon, $defaultImg, $icon, $imagePath ?? '']);

            $fetch = $pdo->prepare("SELECT * FROM `giveaway_products` WHERE `id` = ? LIMIT 1");
            $fetch->execute([$prodId]);
            $updated = $fetch->fetch();

            echo json_encode(['success' => true, 'message' => 'Giveaway product updated successfully!', 'data' => $updated]);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Failed to update giveaway product.']);
        exit;
    }
}

// 6.B PICK WINNER FOR GIVEAWAY: POST /api/v1/super-admin/giveaway-pick-winner
if ($requestUri === '/api/v1/super-admin/giveaway-pick-winner' && $method === 'POST') {
    header('Content-Type: application/json');
    $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
    $ticketNumber = trim($body['ticketNumber'] ?? '');
    $winnerId = (int)($body['id'] ?? 0);

    if ($pdo) {
        if ($winnerId > 0) {
            $pdo->prepare("UPDATE `giveaway_entries` SET `is_winner` = 1, `status` = '🎉 WINNER' WHERE `id` = ?")->execute([$winnerId]);
            echo json_encode(['success' => true, 'message' => 'Winner successfully chosen!']);
            exit;
        } elseif ($ticketNumber) {
            $pdo->prepare("UPDATE `giveaway_entries` SET `is_winner` = 1, `status` = '🎉 WINNER' WHERE `ticketNumber` = ?")->execute([$ticketNumber]);
            echo json_encode(['success' => true, 'message' => 'Winner successfully chosen!']);
            exit;
        }
    }
    echo json_encode(['success' => false, 'message' => 'Please provide participant ID or ticket number.']);
    exit;
}

// 6.B2 PUBLIC GIVEAWAY WINNERS & ENTRIES: GET /api/v1/giveaway-winners
if ($requestUri === '/api/v1/giveaway-winners' && $method === 'GET') {
    header('Content-Type: application/json');
    $winnersList = [];
    $allEntries = [];
    if ($pdo) {
        try {
            $stmt = $pdo->query("SELECT `id`, `ticketNumber`, `name`, `city`, `selectedProduct`, `productId`, `is_winner`, `created_at` FROM `giveaway_entries` WHERE `is_winner` = 1 ORDER BY `id` DESC");
            if ($stmt) {
                $winnersList = $stmt->fetchAll(PDO::FETCH_ASSOC);
            }
            $stmtEntries = $pdo->query("SELECT `id`, `ticketNumber`, `name`, `city`, `selectedProduct`, `productId`, `is_winner`, `attemptNumber`, `created_at` FROM `giveaway_entries` ORDER BY `id` DESC LIMIT 50");
            if ($stmtEntries) {
                $allEntries = $stmtEntries->fetchAll(PDO::FETCH_ASSOC);
            }
        } catch (\Throwable $e) {}
    }
    echo json_encode([
        'success' => true,
        'winners' => $winnersList,
        'entries' => $allEntries
    ]);
    exit;
}

// 6.C SUBMIT GIVEAWAY ENTRY: POST /api/v1/giveaway/enter
if ($requestUri === '/api/v1/giveaway/enter' && $method === 'POST') {
    header('Content-Type: application/json');
    $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;

    $ticketNumber = $body['ticketNumber'] ?? ('OSG-GIVE-' . rand(100000, 999999));
    $name = trim($body['name'] ?? '');
    $email = trim($body['email'] ?? '');
    $phone = trim($body['phone'] ?? '');
    $city = trim($body['city'] ?? 'India');
    $selectedProduct = trim($body['selectedProduct'] ?? 'Apple iPhone 16 Pro Max');
    $productId = trim($body['productId'] ?? 'iphone16');
    $attemptNumber = (int)($body['attemptNumber'] ?? 1);

    if ($pdo && $name && $email && $phone) {
        $stmt = $pdo->prepare("
            INSERT INTO `giveaway_entries` (`ticketNumber`, `name`, `email`, `phone`, `city`, `selectedProduct`, `productId`, `attemptNumber`, `status`)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Verified VIP')
        ");
        $stmt->execute([$ticketNumber, $name, $email, $phone, $city, $selectedProduct, $productId, $attemptNumber]);
        try {
            $pdo->prepare("
                INSERT INTO `users` (`username`, `email`, `phone`, `role`, `status`, `auth_provider`, `created_at`)
                VALUES (?, LOWER(?), ?, 'Giveaway Participant', 'Active', 'Website Registration', NOW())
                ON DUPLICATE KEY UPDATE
                `phone` = COALESCE(NULLIF(VALUES(`phone`), ''), `phone`)
            ")->execute([$name, $email, $phone]);
        } catch (\Throwable $e) {}
        echo json_encode(['success' => true, 'message' => 'Giveaway entry confirmed!', 'ticketNumber' => $ticketNumber]);
        exit;
    }
    echo json_encode(['success' => false, 'message' => 'Please provide Name, Phone, and Email.']);
    exit;
}

// 6.D SUPER ADMIN GIVEAWAY PARTICIPANTS: GET /api/v1/super-admin/giveaway-participants
if ($requestUri === '/api/v1/super-admin/giveaway-participants' && $method === 'GET') {
    header('Content-Type: application/json');
    $prodFilter = $_GET['product'] ?? 'all';

    $list = [];
    $counts = [
        'all' => 0,
        'iphone16' => 0,
        'ps5' => 0,
        'dyson' => 0
    ];
    if ($pdo) {
        try {
            // Count entries per product
            $allEntries = $pdo->query("SELECT `productId`, `selectedProduct` FROM `giveaway_entries`")->fetchAll();
            $counts['all'] = count($allEntries);
            foreach ($allEntries as $entry) {
                $pId = strtolower($entry['productId'] ?? '');
                $pTitle = strtolower($entry['selectedProduct'] ?? '');
                if ($pId === 'iphone16' || strpos($pTitle, 'iphone') !== false) {
                    $counts['iphone16']++;
                } elseif ($pId === 'ps5' || strpos($pTitle, 'playstation') !== false || strpos($pTitle, 'ps5') !== false) {
                    $counts['ps5']++;
                } elseif ($pId === 'dyson' || strpos($pTitle, 'dyson') !== false) {
                    $counts['dyson']++;
                }
            }

            $sql = "SELECT * FROM `giveaway_entries`";
            if ($prodFilter !== 'all' && !empty($prodFilter)) {
                $sql .= " WHERE `productId` = " . $pdo->quote($prodFilter) . " OR `selectedProduct` LIKE " . $pdo->quote('%' . $prodFilter . '%');
            }
            $sql .= " ORDER BY `is_winner` DESC, `id` DESC";
            $stmt = $pdo->query($sql);
            if ($stmt) {
                $list = $stmt->fetchAll(PDO::FETCH_ASSOC);
            }
        } catch (\Throwable $e) {
            $err = $e->getMessage();
        }
    }

    echo json_encode([
        'success' => true,
        'total' => $counts['all'] ?? count($list),
        'counts' => $counts,
        'filteredTotal' => count($list),
        'data' => $list,
        'err' => $err ?? null
    ]);
    exit;
}

// 7.0 VIP PLANS API: GET /api/v1/vip-plans & POST /api/v1/super-admin/vip-plans/{id}
if (strpos($requestUri, '/api/v1/vip-plans') === 0 || strpos($requestUri, '/api/v1/super-admin/vip-plans') === 0) {
    header('Content-Type: application/json');

    if ($method === 'GET') {
        $plans = array_values(getVipPlanMap($pdo));
        echo json_encode(['success' => true, 'data' => $plans]);
        exit;
    }

    if ($method === 'POST') {
        $parts = explode('/', trim($requestUri, '/'));
        $planId = end($parts);
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;

        $name = trim($body['name'] ?? '');
        $badge = trim($body['badge'] ?? 'VIP PASS');
        $price = (int)($body['price'] ?? 0);
        $duration = trim($body['duration'] ?? '');
        $days = (int)($body['days'] ?? 30);
        $entries = (int)($body['entries'] ?? 1);

        if ($price < 1 || $name === '' || $days < 1) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid plan name, price (>= ₹1), and validity days are required.']);
            exit;
        }

        if ($pdo) {
            $stmt = $pdo->prepare("
                INSERT INTO `vip_plans` (`id`, `name`, `badge`, `price`, `duration`, `days`, `entries`)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                ON DUPLICATE KEY UPDATE
                  `name` = VALUES(`name`),
                  `badge` = VALUES(`badge`),
                  `price` = VALUES(`price`),
                  `duration` = VALUES(`duration`),
                  `days` = VALUES(`days`),
                  `entries` = VALUES(`entries`)
            ");
            $stmt->execute([$planId, $name, $badge, $price, $duration ?: ($days . ' Days'), $days, max(1, $entries)]);
            echo json_encode([
                'success' => true,
                'message' => "Plan '{$name}' updated to ₹{$price} successfully!",
                'data' => array_values(getVipPlanMap($pdo))
            ]);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
        exit;
    }
}

// 7.0B COUPONS GENERATION & VALIDATION API: /api/v1/coupons
if (strpos($requestUri, '/api/v1/coupons') === 0 || strpos($requestUri, '/api/v1/super-admin/coupons') === 0) {
    header('Content-Type: application/json');

    // Validate coupon at checkout: POST /api/v1/coupons/validate
    if ($method === 'POST' && $requestUri === '/api/v1/coupons/validate') {
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        $code = trim($body['code'] ?? '');
        $planId = trim($body['planId'] ?? 'six-month');

        $planMap = getVipPlanMap($pdo);
        $plan = $planMap[$planId] ?? reset($planMap);
        $originalPrice = (int)($plan['price'] ?? 299);

        $result = calculateCouponDiscount($pdo, $code, $planId, $originalPrice);
        if (!$result['valid']) {
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'message' => $result['message'],
                'originalAmount' => $originalPrice,
                'discountAmount' => 0,
                'finalAmount' => $originalPrice
            ]);
            exit;
        }

        echo json_encode([
            'success' => true,
            'message' => $result['message'],
            'code' => $result['coupon']['code'],
            'discountType' => $result['coupon']['discount_type'],
            'discountValue' => (int)$result['coupon']['discount_value'],
            'originalAmount' => $result['originalAmount'],
            'discountAmount' => $result['discountAmount'],
            'finalAmount' => $result['finalAmount']
        ]);
        exit;
    }

    // Toggle active status: POST /api/v1/coupons/{id}/toggle
    if ($method === 'POST' && preg_match('#/coupons/(\d+)/toggle$#', $requestUri, $matches)) {
        $cId = (int)$matches[1];
        if ($pdo) {
            $pdo->prepare("UPDATE `coupons` SET `is_active` = IF(`is_active` = 1, 0, 1) WHERE `id` = ?")->execute([$cId]);
            echo json_encode(['success' => true, 'message' => 'Coupon status updated!']);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
        exit;
    }

    // Delete coupon: DELETE /api/v1/coupons/{id}
    if ($method === 'DELETE' && preg_match('#/coupons/(\d+)$#', $requestUri, $matches)) {
        $cId = (int)$matches[1];
        if ($pdo) {
            $pdo->prepare("DELETE FROM `coupons` WHERE `id` = ?")->execute([$cId]);
            echo json_encode(['success' => true, 'message' => 'Coupon deleted!']);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
        exit;
    }

    // GET list of coupons (?active=1 for website users)
    if ($method === 'GET') {
        $activeOnly = isset($_GET['active']) && $_GET['active'] === '1';
        $list = [];
        if ($pdo) {
            try {
                if ($activeOnly) {
                    $list = $pdo->query("SELECT `id`, `code`, `discount_type`, `discount_value`, `applicable_plan`, `description`, `is_active`, `show_on_website` FROM `coupons` WHERE `is_active` = 1 AND `show_on_website` = 1 ORDER BY `id` DESC")->fetchAll(PDO::FETCH_ASSOC);
                } else {
                    $list = $pdo->query("SELECT * FROM `coupons` ORDER BY `id` DESC")->fetchAll(PDO::FETCH_ASSOC);
                }
            } catch (\Throwable $e) {}
        }
        echo json_encode(['success' => true, 'data' => $list]);
        exit;
    }

    // Create new coupon: POST /api/v1/coupons
    if ($method === 'POST') {
        $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
        $code = strtoupper(preg_replace('/[^A-Za-z0-9_-]/', '', trim($body['code'] ?? '')));
        $discountType = ($body['discount_type'] ?? 'percent') === 'flat' ? 'flat' : 'percent';
        $discountValue = (int)($body['discount_value'] ?? 0);
        $applicablePlan = trim($body['applicable_plan'] ?? 'all') ?: 'all';
        $description = trim($body['description'] ?? '');
        $showOnWebsite = isset($body['show_on_website']) ? ((int)$body['show_on_website'] ? 1 : 0) : 1;

        if ($code === '' || $discountValue < 1) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Valid coupon code and discount value (> 0) are required.']);
            exit;
        }
        if ($discountType === 'percent' && $discountValue > 99) {
            http_response_code(400);
            echo json_encode(['success' => false, 'message' => 'Percentage discount must be between 1% and 99%.']);
            exit;
        }

        if ($pdo) {
            $stmt = $pdo->prepare("
                INSERT INTO `coupons` (`code`, `discount_type`, `discount_value`, `applicable_plan`, `description`, `is_active`, `show_on_website`)
                VALUES (?, ?, ?, ?, ?, 1, ?)
                ON DUPLICATE KEY UPDATE
                  `discount_type` = VALUES(`discount_type`),
                  `discount_value` = VALUES(`discount_value`),
                  `applicable_plan` = VALUES(`applicable_plan`),
                  `description` = VALUES(`description`),
                  `is_active` = 1,
                  `show_on_website` = VALUES(`show_on_website`)
            ");
            $stmt->execute([$code, $discountType, $discountValue, $applicablePlan, $description, $showOnWebsite]);
            echo json_encode([
                'success' => true,
                'message' => "Coupon '{$code}' generated and saved!",
                'code' => $code
            ]);
            exit;
        }
        echo json_encode(['success' => false, 'message' => 'Database unavailable.']);
        exit;
    }
}

// 6.B CHECK USER VIP MEMBERSHIP STATUS: GET /api/v1/vip/status?email=...
if ($requestUri === '/api/v1/vip/status' && $method === 'GET') {
    header('Content-Type: application/json');
    $email = trim($_GET['email'] ?? '');
    if ($email === '' || !$pdo) {
        echo json_encode(['success' => true, 'role' => 'free', 'membership' => null]);
        exit;
    }
    try {
        $stmt = $pdo->prepare("SELECT * FROM `memberships` WHERE LOWER(`email`) = LOWER(?) ORDER BY `id` DESC LIMIT 1");
        $stmt->execute([$email]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if (!$row) {
            echo json_encode(['success' => true, 'role' => 'free', 'membership' => null]);
            exit;
        }
        $expiresTs = strtotime($row['expiresAt'] ?? '');
        $isExpired = $expiresTs !== false && $expiresTs < time();
        $planMap = getVipPlanMap($pdo);
        $planId = $row['planId'] ?? '';
        $cleanPlanName = $planMap[$planId]['name'] ?? preg_replace('/\s*\(Coupon.*$/', '', (string)($row['plan'] ?? 'VIP Pass'));
        echo json_encode([
            'success' => true,
            'role' => $isExpired ? 'expired' : 'vip',
            'membership' => [
                'membershipId' => $row['membershipId'],
                'plan' => $row['plan'],
                'planName' => $cleanPlanName,
                'planId' => $planId,
                'amountPaid' => (float)($row['amountPaid'] ?? 0),
                'activatedAt' => !empty($row['activatedAt']) ? date('d M Y', strtotime($row['activatedAt'])) : '',
                'expiresAt' => !empty($row['expiresAt']) ? date('d M Y', strtotime($row['expiresAt'])) : '',
                'luckyDipEntries' => (int)($row['luckyDipTicketsAllocated'] ?? 1),
                'status' => $isExpired ? 'expired' : 'active'
            ]
        ]);
        exit;
    } catch (\Throwable $e) {}
    echo json_encode(['success' => true, 'role' => 'free', 'membership' => null]);
    exit;
}

// 7. VIP CREATE RAZORPAY ORDER: POST /api/v1/vip/create-order
if ($requestUri === '/api/v1/vip/create-order' && $method === 'POST') {
    header('Content-Type: application/json');
    $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;

    $planId = trim($body['planId'] ?? 'six-month');
    $couponCode = strtoupper(trim($body['couponCode'] ?? ''));
    $name = trim($body['name'] ?? 'VIP Customer');
    $email = trim($body['email'] ?? '');
    $phone = trim($body['phone'] ?? '');

    $planMap = getVipPlanMap($pdo);
    $plan = $planMap[$planId] ?? reset($planMap);
    $originalAmount = (int)$plan['price'];
    $discountAmount = 0;
    $finalAmount = $originalAmount;

    if ($couponCode !== '') {
        $couponEval = calculateCouponDiscount($pdo, $couponCode, $planId, $originalAmount);
        if (!$couponEval['valid']) {
            http_response_code(400);
            echo json_encode([
                'success' => false,
                'message' => $couponEval['message']
            ]);
            exit;
        }
        $discountAmount = $couponEval['discountAmount'];
        $finalAmount = $couponEval['finalAmount'];
    }

    $keyId = getEnvConfig('RAZORPAY_KEY_ID');
    $keySecret = getEnvConfig('RAZORPAY_KEY_SECRET');

    if (!$keyId || !$keySecret) {
        http_response_code(500);
        echo json_encode([
            'success' => false,
            'message' => 'Razorpay API keys are not configured on the server (.env missing).'
        ]);
        exit;
    }

    $orderPayload = json_encode([
        'amount' => (int)($finalAmount * 100),
        'currency' => 'INR',
        'receipt' => 'osg_vip_' . time() . '_' . rand(100, 999),
        'notes' => [
            'planId' => $planId,
            'planName' => $plan['name'],
            'originalAmount' => (string)$originalAmount,
            'couponCode' => $couponCode,
            'discountAmount' => (string)$discountAmount,
            'finalAmount' => (string)$finalAmount,
            'customerName' => $name,
            'customerEmail' => $email,
            'customerPhone' => $phone
        ]
    ]);

    $ch = curl_init('https://api.razorpay.com/v1/orders');
    curl_setopt_array($ch, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => $orderPayload,
        CURLOPT_USERPWD => $keyId . ':' . $keySecret,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json'],
        CURLOPT_IPRESOLVE => CURL_IPRESOLVE_V4,
        CURLOPT_TIMEOUT => 20,
    ]);

    $responseBody = curl_exec($ch);
    $httpCode = (int)curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($curlErr) {
        http_response_code(502);
        echo json_encode([
            'success' => false,
            'message' => 'Unable to reach Razorpay server: ' . $curlErr
        ]);
        exit;
    }

    $rzpData = json_decode((string)$responseBody, true);
    if ($httpCode < 200 || $httpCode >= 300 || empty($rzpData['id'])) {
        $errDesc = $rzpData['error']['description'] ?? $rzpData['error']['reason'] ?? 'Failed to create Razorpay order.';
        http_response_code($httpCode ?: 400);
        echo json_encode([
            'success' => false,
            'message' => 'Razorpay Error: ' . $errDesc,
            'httpCode' => $httpCode
        ]);
        exit;
    }

    echo json_encode([
        'success' => true,
        'orderId' => $rzpData['id'],
        'amount' => $rzpData['amount'],
        'originalAmount' => $originalAmount,
        'discountAmount' => $discountAmount,
        'finalAmount' => $finalAmount,
        'couponCode' => $couponCode,
        'currency' => $rzpData['currency'] ?? 'INR',
        'keyId' => $keyId,
        'planName' => $plan['name']
    ]);
    exit;
}

// 7.B VIP VERIFY PAYMENT (HMAC-SHA256 Signature Check & VIP Activation)
if ($requestUri === '/api/v1/vip/verify-payment' && $method === 'POST') {
    header('Content-Type: application/json');
    $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;

    $orderId = trim($body['razorpay_order_id'] ?? $body['orderId'] ?? '');
    $paymentId = trim($body['razorpay_payment_id'] ?? $body['paymentId'] ?? '');
    $signature = trim($body['razorpay_signature'] ?? $body['paymentSignature'] ?? '');
    $planId = trim($body['planId'] ?? 'six-month');
    $couponCode = strtoupper(trim($body['couponCode'] ?? ''));
    $name = trim($body['name'] ?? 'VIP Customer');
    $email = trim($body['email'] ?? 'vip@example.com');
    $phone = trim($body['phone'] ?? '+919876543210');
    $paymentMethod = trim($body['paymentMethod'] ?? 'Razorpay Live');

    $keySecret = getEnvConfig('RAZORPAY_KEY_SECRET');
    if (!$keySecret) {
        http_response_code(500);
        echo json_encode(['success' => false, 'message' => 'Razorpay server secret is not configured.']);
        exit;
    }

    if ($orderId === '' || $paymentId === '' || $signature === '') {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Missing Razorpay payment verification parameters.']);
        exit;
    }

    $expectedSignature = hash_hmac('sha256', $orderId . '|' . $paymentId, $keySecret);
    if (!hash_equals($expectedSignature, $signature)) {
        http_response_code(400);
        echo json_encode(['success' => false, 'message' => 'Invalid Razorpay signature. Payment verification failed.']);
        exit;
    }

    $planMap = getVipPlanMap($pdo);
    $plan = $planMap[$planId] ?? reset($planMap);
    $originalPrice = (int)$plan['price'];
    $paidAmount = $originalPrice;
    $discountApplied = 0;

    if ($couponCode !== '') {
        $couponEval = calculateCouponDiscount($pdo, $couponCode, $planId, $originalPrice);
        if ($couponEval['valid']) {
            $paidAmount = $couponEval['finalAmount'];
            $discountApplied = $couponEval['discountAmount'];
            try {
                $pdo->prepare("UPDATE `coupons` SET `usage_count` = `usage_count` + 1 WHERE UPPER(`code`) = ?")->execute([$couponCode]);
            } catch (\Throwable $e) {}
        }
    }

    $planLabel = $discountApplied > 0 ? "{$plan['name']} (Coupon {$couponCode} -₹{$discountApplied})" : $plan['name'];
    $membershipId = 'VIP-' . strtoupper(substr(md5(uniqid()), 0, 8));
    $activatedAt = date('Y-m-d H:i:s');
    $expiresAt = date('Y-m-d H:i:s', strtotime("+{$plan['days']} days"));

    if ($pdo) {
        $stmt = $pdo->prepare("
            INSERT INTO `memberships`
            (`membershipId`, `name`, `email`, `phone`, `plan`, `planId`, `amountPaid`, `paymentMethod`, `activatedAt`, `expiresAt`, `luckyDipTicketsAllocated`)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ");
        $stmt->execute([
            $membershipId,
            $name,
            $email,
            $phone,
            $planLabel,
            $planId,
            $paidAmount,
            $paymentMethod,
            $activatedAt,
            $expiresAt,
            $plan['entries']
        ]);

        // Also record in `orders` table so it immediately reflects in SuperAdmin Orders & Revenue!
        try {
            $stmtOrd = $pdo->prepare("
                INSERT INTO `orders` 
                (`orderId`, `customerName`, `customerEmail`, `customerPhone`, `customerCity`, `planOrItem`, `totalAmount`, `amountReceived`, `pendingAmount`, `paymentStatus`, `paymentMethod`, `orderDate`)
                VALUES (?, ?, ?, ?, 'India', ?, ?, ?, 0.00, 'Completed', ?, ?)
            ");
            $stmtOrd->execute([$orderId, $name, $email, $phone, $planLabel, $paidAmount, $paidAmount, $paymentMethod, $activatedAt]);
        } catch (\Throwable $e) {}

        // Promote matching registered user role to VIP Member
        if ($email !== '') {
            try {
                $stmtUser = $pdo->prepare("
                    INSERT INTO `users` (`username`, `email`, `phone`, `role`, `status`, `auth_provider`, `created_at`)
                    VALUES (?, ?, ?, 'VIP Member', 'Active', 'Website Registration', NOW())
                    ON DUPLICATE KEY UPDATE
                      `role` = 'VIP Member',
                      `phone` = COALESCE(NULLIF(VALUES(`phone`), ''), `phone`)
                ");
                $stmtUser->execute([$name, $email, $phone]);
            } catch (\Throwable $e) {}
        }
    }

    echo json_encode([
        'success' => true,
        'message' => 'Payment successfully verified. VIP membership activated!',
        'paymentId' => $paymentId,
        'orderId' => $orderId,
        'membership' => [
            'membershipId' => $membershipId,
            'plan' => $planLabel,
            'planName' => $plan['name'],
            'amountPaid' => $paidAmount,
            'status' => 'active',
            'expiresAt' => $expiresAt
        ]
    ]);
    exit;
}

// 8. REGISTER / SYNC USER API: POST /api/v1/users/register
if ($requestUri === '/api/v1/users/register' && $method === 'POST') {
    header('Content-Type: application/json');
    $body = json_decode(file_get_contents('php://input'), true) ?: $_POST;
    $username = trim($body['username'] ?? '');
    $email = strtolower(trim($body['email'] ?? ''));
    $phone = trim($body['phone'] ?? '');
    $role = trim($body['role'] ?? 'Registered Member');
    $authProvider = trim($body['auth_provider'] ?? 'Website Registration');

    if ($pdo && $username && $email) {
        try {
            $stmt = $pdo->prepare("
                INSERT INTO `users` (`username`, `email`, `phone`, `role`, `status`, `auth_provider`, `created_at`)
                VALUES (?, ?, ?, ?, 'Active', ?, NOW())
                ON DUPLICATE KEY UPDATE 
                `username` = VALUES(`username`),
                `phone` = COALESCE(NULLIF(VALUES(`phone`), ''), `phone`),
                `auth_provider` = CASE WHEN VALUES(`auth_provider`) = 'Website Profile Update' THEN `auth_provider` ELSE VALUES(`auth_provider`) END
            ");
            $stmt->execute([$username, $email, $phone, $role, $authProvider]);
            echo json_encode(['success' => true, 'message' => 'User registered successfully']);
            exit;
        } catch (\Throwable $e) {
            echo json_encode(['success' => false, 'message' => $e->getMessage()]);
            exit;
        }
    }
    echo json_encode(['success' => false, 'message' => 'Username and email are required']);
    exit;
}

// 8.B SUPER ADMIN DELETE USER: DELETE /api/v1/super-admin/users/{id}
if ($method === 'DELETE' && preg_match('#^/api/v1/super-admin/users/(\d+)$#', $requestUri, $matches)) {
    header('Content-Type: application/json');
    $userId = (int)$matches[1];
    if ($pdo && $userId > 0) {
        try {
            $pdo->prepare("DELETE FROM `users` WHERE `id` = ?")->execute([$userId]);
            echo json_encode(['success' => true, 'message' => 'User removed successfully']);
            exit;
        } catch (\Throwable $e) {
            echo json_encode(['success' => false, 'message' => $e->getMessage()]);
            exit;
        }
    }
    echo json_encode(['success' => false, 'message' => 'Invalid user ID']);
    exit;
}

// 8.C SUPER ADMIN USERS LIST (Date-ordered & Enriched with active VIP Plans & Phone fallback): GET /api/v1/super-admin/users
if ($requestUri === '/api/v1/super-admin/users' && $method === 'GET') {
    header('Content-Type: application/json');
    $dateFilter = trim($_GET['date'] ?? '');
    $fromDate = trim($_GET['from'] ?? '');
    $toDate = trim($_GET['to'] ?? '');
    $sortDir = strtolower(trim($_GET['sort'] ?? 'newest')) === 'oldest' ? 'ASC' : 'DESC';

    $users = [];
    if ($pdo) {
        try {
            // Backfill any VIP buyers into `users` if missing
            try {
                $memStmt = $pdo->query("SELECT `name`, `email`, `phone`, `plan`, `activatedAt` FROM `memberships` ORDER BY `id` DESC");
                $memRows = $memStmt ? $memStmt->fetchAll(PDO::FETCH_ASSOC) : [];
                $vipByEmail = [];
                foreach ($memRows as $mr) {
                    $em = strtolower(trim($mr['email'] ?? ''));
                    if ($em === '' || isset($vipByEmail[$em])) continue;
                    $vipByEmail[$em] = $mr;
                    $pdo->prepare("
                        INSERT IGNORE INTO `users` (`username`, `email`, `phone`, `role`, `status`, `auth_provider`, `created_at`)
                        VALUES (?, ?, ?, 'VIP Member', 'Active', 'Website Registration', COALESCE(NULLIF(?, ''), NOW()))
                    ")->execute([trim($mr['name'] ?: explode('@', $em)[0]), $em, trim($mr['phone'] ?? ''), $mr['activatedAt'] ?? null]);
                }
            } catch (\Throwable $e) {
                $vipByEmail = [];
            }

            // Build phone fallback map from giveaway entries
            $gwPhoneByEmail = [];
            try {
                $gwStmt = $pdo->query("SELECT `email`, `phone` FROM `giveaway_entries` ORDER BY `id` DESC");
                foreach (($gwStmt ? $gwStmt->fetchAll(PDO::FETCH_ASSOC) : []) as $gr) {
                    $em = strtolower(trim($gr['email'] ?? ''));
                    if ($em !== '' && !isset($gwPhoneByEmail[$em]) && trim($gr['phone'] ?? '') !== '') {
                        $gwPhoneByEmail[$em] = trim($gr['phone']);
                    }
                }
            } catch (\Throwable $e) {}

            $sql = "SELECT * FROM `users` WHERE 1=1";
            $params = [];
            if ($dateFilter !== '') {
                $sql .= " AND DATE(`created_at`) = ?";
                $params[] = $dateFilter;
            } else {
                if ($fromDate !== '') {
                    $sql .= " AND DATE(`created_at`) >= ?";
                    $params[] = $fromDate;
                }
                if ($toDate !== '') {
                    $sql .= " AND DATE(`created_at`) <= ?";
                    $params[] = $toDate;
                }
            }
            $sql .= " ORDER BY `created_at` {$sortDir}, `id` {$sortDir}";

            $stmt = $pdo->prepare($sql);
            $stmt->execute($params);
            $rawUsers = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];
            foreach ($rawUsers as $u) {
                $em = strtolower(trim($u['email'] ?? ''));
                $vipInfo = $vipByEmail[$em] ?? null;
                if (trim((string)($u['phone'] ?? '')) === '') {
                    if ($vipInfo && trim((string)($vipInfo['phone'] ?? '')) !== '') {
                        $u['phone'] = trim((string)$vipInfo['phone']);
                    } elseif (isset($gwPhoneByEmail[$em])) {
                        $u['phone'] = $gwPhoneByEmail[$em];
                    }
                }
                if ($vipInfo) {
                    $u['role'] = 'VIP Member';
                    $u['vipPlan'] = $vipInfo['plan'] ?? 'VIP Pass';
                }
                $u['registeredDate'] = !empty($u['created_at']) ? substr((string)$u['created_at'], 0, 10) : '';
                $users[] = $u;
            }
        } catch (\Throwable $e) {}
    }
    echo json_encode([
        'success' => true,
        'total' => count($users),
        'data' => $users
    ]);
    exit;
}

// Fallback 404
http_response_code(404);
header('Content-Type: application/json');
echo json_encode(['success' => false, 'message' => 'Endpoint not found: ' . $requestUri]);
