-- ============================================================================
-- SECOND (Barang Bekas) — Lean Essential MySQL Schema (12 Core Tables)
-- Compatible with MySQL 8.4+ (Laragon) and MariaDB 10.4+ (XAMPP)
-- Engine: InnoDB | Charset: utf8mb4 | Collation: utf8mb4_unicode_ci
-- ============================================================================

CREATE DATABASE IF NOT EXISTS `second`
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE `second`;

SET NAMES utf8mb4;
SET time_zone = '+00:00';

-- 1. USERS (Pembeli, Penjual, serta Admin & Petugas App Pengelola)
CREATE TABLE IF NOT EXISTS `users` (
  `id` VARCHAR(64) NOT NULL,
  `username` VARCHAR(64) NOT NULL,
  `email` VARCHAR(191) NULL,
  `phone` VARCHAR(32) NULL,
  `password_hash` VARCHAR(255) NOT NULL,
  `full_name` VARCHAR(120) NOT NULL,
  `city` VARCHAR(100) NOT NULL DEFAULT 'Jakarta Selatan',
  `avatar_url` VARCHAR(512) NULL,
  `role` VARCHAR(32) NOT NULL DEFAULT 'USER',
  `status` VARCHAR(32) NOT NULL DEFAULT 'ACTIVE',
  `verified_kyc` TINYINT(1) NOT NULL DEFAULT 0,
  `kyc_json` JSON NULL,
  `addresses_json` JSON NULL,
  `bank_accounts_json` JSON NULL,
  `wallet_balance` BIGINT NOT NULL DEFAULT 0,
  `held_balance` BIGINT NOT NULL DEFAULT 0,
  `refresh_token_hash` VARCHAR(128) NULL,
  `version` INT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_users_username` (`username`),
  UNIQUE KEY `uq_users_email` (`email`),
  UNIQUE KEY `uq_users_phone` (`phone`),
  KEY `idx_users_role_status` (`role`, `status`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 2. CATEGORIES (Master Kategori Barang Bekas)
CREATE TABLE IF NOT EXISTS `categories` (
  `id` VARCHAR(64) NOT NULL,
  `slug` VARCHAR(64) NOT NULL,
  `name` VARCHAR(100) NOT NULL,
  `is_active` TINYINT(1) NOT NULL DEFAULT 1,
  `sort_order` INT NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_categories_slug` (`slug`),
  UNIQUE KEY `uq_categories_name` (`name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 3. LISTINGS (Iklan Barang Bekas + Foto JSON + Status Moderasi)
CREATE TABLE IF NOT EXISTS `listings` (
  `id` VARCHAR(64) NOT NULL,
  `seller_id` VARCHAR(64) NOT NULL,
  `category_id` VARCHAR(64) NOT NULL,
  `title` VARCHAR(180) NOT NULL,
  `slug` VARCHAR(220) NOT NULL,
  `summary` TEXT NOT NULL,
  `condition_grade` VARCHAR(48) NOT NULL,
  `condition_notes` TEXT NOT NULL,
  `price` BIGINT NOT NULL,
  `net_price` BIGINT NOT NULL,
  `negotiable` TINYINT(1) NOT NULL DEFAULT 1,
  `stock_qty` INT NOT NULL DEFAULT 1,
  `city` VARCHAR(100) NOT NULL,
  `tag` VARCHAR(64) NOT NULL DEFAULT 'VERIFIED CURATION',
  `photos_json` JSON NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'PENDING_REVIEW',
  `moderation_reason` TEXT NULL,
  `views_count` INT NOT NULL DEFAULT 0,
  `offers_count` INT NOT NULL DEFAULT 0,
  `reserved_until` DATETIME NULL,
  `reserved_by_user_id` VARCHAR(64) NULL,
  `version` INT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_listings_status_cat` (`status`, `category_id`, `created_at`),
  KEY `idx_listings_seller` (`seller_id`, `status`),
  KEY `idx_listings_price` (`price`),
  CONSTRAINT `fk_listings_seller` FOREIGN KEY (`seller_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_listings_category` FOREIGN KEY (`category_id`) REFERENCES `categories` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 4. SAVED LISTINGS (Wishlist / Favorit User)
CREATE TABLE IF NOT EXISTS `saved_listings` (
  `user_id` VARCHAR(64) NOT NULL,
  `listing_id` VARCHAR(64) NOT NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`user_id`, `listing_id`),
  CONSTRAINT `fk_saved_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_saved_listing` FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 5. CART ITEMS (Keranjang Belanja)
CREATE TABLE IF NOT EXISTS `cart_items` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `listing_id` VARCHAR(64) NOT NULL,
  `selected` TINYINT(1) NOT NULL DEFAULT 1,
  `note` VARCHAR(255) NOT NULL DEFAULT '',
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_cart_user_listing` (`user_id`, `listing_id`),
  CONSTRAINT `fk_cart_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_cart_listing` FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 6. CONVERSATIONS (Ruang Chat & Nego per Barang)
CREATE TABLE IF NOT EXISTS `conversations` (
  `id` VARCHAR(64) NOT NULL,
  `listing_id` VARCHAR(64) NOT NULL,
  `buyer_id` VARCHAR(64) NOT NULL,
  `seller_id` VARCHAR(64) NOT NULL,
  `latest_offer_amount` BIGINT NULL,
  `latest_offer_status` VARCHAR(48) NOT NULL DEFAULT 'NONE',
  `latest_offer_by_user_id` VARCHAR(64) NULL,
  `offer_listing_version` INT NULL,
  `offer_expires_at` DATETIME NULL,
  `buyer_unread_count` INT NOT NULL DEFAULT 0,
  `seller_unread_count` INT NOT NULL DEFAULT 0,
  `last_message_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_conv_listing_buyer_seller` (`listing_id`, `buyer_id`, `seller_id`),
  KEY `idx_conv_buyer` (`buyer_id`, `last_message_at`),
  KEY `idx_conv_seller` (`seller_id`, `last_message_at`),
  CONSTRAINT `fk_conv_listing` FOREIGN KEY (`listing_id`) REFERENCES `listings` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_conv_buyer` FOREIGN KEY (`buyer_id`) REFERENCES `users` (`id`) ON DELETE CASCADE,
  CONSTRAINT `fk_conv_seller` FOREIGN KEY (`seller_id`) REFERENCES `users` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 7. CHAT MESSAGES (Pesan Chat & Kartu Tawaran Nego)
CREATE TABLE IF NOT EXISTS `chat_messages` (
  `id` VARCHAR(64) NOT NULL,
  `conversation_id` VARCHAR(64) NOT NULL,
  `sender_role` VARCHAR(16) NOT NULL,
  `sender_user_id` VARCHAR(64) NULL,
  `body` TEXT NOT NULL,
  `offer_amount` BIGINT NULL,
  `offer_state` VARCHAR(48) NULL,
  `is_net_price` TINYINT(1) NOT NULL DEFAULT 0,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_msg_conv_created` (`conversation_id`, `created_at`),
  CONSTRAINT `fk_msg_conv` FOREIGN KEY (`conversation_id`) REFERENCES `conversations` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 8. ORDERS (Transaksi, Escrow, Pembayaran, Snapshot Item, Kurir & Resi)
CREATE TABLE IF NOT EXISTS `orders` (
  `id` VARCHAR(64) NOT NULL,
  `order_code` VARCHAR(48) NOT NULL,
  `payment_reference` VARCHAR(128) NOT NULL,
  `payment_method` VARCHAR(32) NOT NULL,
  `payment_status` VARCHAR(48) NOT NULL DEFAULT 'PENDING',
  `buyer_id` VARCHAR(64) NOT NULL,
  `seller_id` VARCHAR(64) NOT NULL,
  `fulfillment_method` VARCHAR(16) NOT NULL DEFAULT 'DELIVERY',
  `meetup_location` VARCHAR(255) NULL,
  `courier_code` VARCHAR(32) NULL,
  `courier_name` VARCHAR(64) NULL,
  `tracking_number` VARCHAR(128) NULL,
  `items_json` JSON NOT NULL,
  `tracking_events_json` JSON NULL,
  `fee_config_snapshot_json` JSON NOT NULL,
  `subtotal_amount` BIGINT NOT NULL,
  `shipping_fee` BIGINT NOT NULL DEFAULT 0,
  `delivery_tax_fee` BIGINT NOT NULL DEFAULT 0,
  `platform_fee` BIGINT NOT NULL DEFAULT 500,
  `total_amount` BIGINT NOT NULL,
  `stage` VARCHAR(48) NOT NULL DEFAULT 'WAITING_PAYMENT',
  `escrow_status` VARCHAR(32) NOT NULL DEFAULT 'PENDING',
  `idempotency_key` VARCHAR(128) NULL,
  `idempotency_hash` VARCHAR(64) NULL,
  `ship_sla_due_at` DATETIME NULL,
  `delivered_at` DATETIME NULL,
  `auto_complete_at` DATETIME NULL,
  `completed_at` DATETIME NULL,
  `version` INT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_orders_code` (`order_code`),
  UNIQUE KEY `uq_orders_courier_tracking` (`courier_code`, `tracking_number`),
  KEY `idx_orders_payment_ref` (`payment_reference`),
  KEY `idx_orders_buyer_stage` (`buyer_id`, `stage`),
  KEY `idx_orders_seller_stage` (`seller_id`, `stage`),
  KEY `idx_orders_idempotency` (`buyer_id`, `idempotency_key`),
  CONSTRAINT `fk_orders_buyer` FOREIGN KEY (`buyer_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_orders_seller` FOREIGN KEY (`seller_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 9. DISPUTES (Komplain Pesanan, Bukti & Retur Barang)
CREATE TABLE IF NOT EXISTS `disputes` (
  `id` VARCHAR(64) NOT NULL,
  `order_id` VARCHAR(64) NOT NULL,
  `opened_by_user_id` VARCHAR(64) NOT NULL,
  `reason_code` VARCHAR(64) NOT NULL,
  `description` TEXT NOT NULL,
  `status` VARCHAR(48) NOT NULL DEFAULT 'OPEN',
  `evidence_json` JSON NULL,
  `seller_response` TEXT NULL,
  `return_courier_code` VARCHAR(32) NULL,
  `return_tracking_number` VARCHAR(128) NULL,
  `return_status` VARCHAR(32) NULL,
  `resolution_decision` VARCHAR(48) NULL,
  `resolution_note` TEXT NULL,
  `maker_staff_id` VARCHAR(64) NULL,
  `checker_staff_id` VARCHAR(64) NULL,
  `resolved_at` DATETIME NULL,
  `version` INT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_disputes_order` (`order_id`),
  UNIQUE KEY `uq_disputes_return_awb` (`return_courier_code`, `return_tracking_number`),
  KEY `idx_disputes_status` (`status`),
  CONSTRAINT `fk_disputes_order` FOREIGN KEY (`order_id`) REFERENCES `orders` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `fk_disputes_user` FOREIGN KEY (`opened_by_user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 10. WALLET TRANSACTIONS (Mutasi Saldo, Escrow, Refund & Pencairan/Payout)
CREATE TABLE IF NOT EXISTS `wallet_transactions` (
  `id` VARCHAR(64) NOT NULL,
  `user_id` VARCHAR(64) NOT NULL,
  `order_id` VARCHAR(64) NULL,
  `order_code` VARCHAR(64) NOT NULL,
  `tx_type` VARCHAR(48) NOT NULL,
  `amount` BIGINT NOT NULL,
  `status` VARCHAR(32) NOT NULL DEFAULT 'SETTLED',
  `description` VARCHAR(255) NOT NULL,
  `bank_info_json` JSON NULL,
  `maker_staff_id` VARCHAR(64) NULL,
  `checker_staff_id` VARCHAR(64) NULL,
  `idempotency_key` VARCHAR(128) NULL,
  `version` INT NOT NULL DEFAULT 1,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_wallet_user_idem` (`user_id`, `idempotency_key`),
  KEY `idx_wallet_user_created` (`user_id`, `created_at`),
  KEY `idx_wallet_type_status` (`tx_type`, `status`),
  CONSTRAINT `fk_wallet_user` FOREIGN KEY (`user_id`) REFERENCES `users` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 11. AUDIT LOGS (Jejak Aksi Admin/Staff, Laporan User & Event Sinkronisasi)
CREATE TABLE IF NOT EXISTS `audit_logs` (
  `id` BIGINT NOT NULL AUTO_INCREMENT,
  `actor_id` VARCHAR(64) NOT NULL,
  `actor_role` VARCHAR(32) NOT NULL,
  `action` VARCHAR(64) NOT NULL,
  `entity_type` VARCHAR(48) NOT NULL,
  `entity_id` VARCHAR(64) NOT NULL,
  `detail` TEXT NULL,
  `metadata_json` JSON NULL,
  `created_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  KEY `idx_audit_entity` (`entity_type`, `entity_id`),
  KEY `idx_audit_actor` (`actor_id`, `created_at`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- 12. SETTINGS (Konfigurasi Tarif Fee, Kurir & Daftar Kata Terlarang)
CREATE TABLE IF NOT EXISTS `settings` (
  `setting_key` VARCHAR(64) NOT NULL,
  `setting_value_json` JSON NOT NULL,
  `description` VARCHAR(255) NULL,
  `updated_at` DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`setting_key`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
