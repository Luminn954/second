-- MySQL dump 10.13  Distrib 8.4.3, for Win64 (x86_64)
--
-- Host: 127.0.0.1    Database: second
-- ------------------------------------------------------
-- Server version	8.4.3

/*!40101 SET @OLD_CHARACTER_SET_CLIENT=@@CHARACTER_SET_CLIENT */;
/*!40101 SET @OLD_CHARACTER_SET_RESULTS=@@CHARACTER_SET_RESULTS */;
/*!40101 SET @OLD_COLLATION_CONNECTION=@@COLLATION_CONNECTION */;
/*!50503 SET NAMES utf8mb4 */;
/*!40103 SET @OLD_TIME_ZONE=@@TIME_ZONE */;
/*!40103 SET TIME_ZONE='+00:00' */;
/*!40014 SET @OLD_UNIQUE_CHECKS=@@UNIQUE_CHECKS, UNIQUE_CHECKS=0 */;
/*!40014 SET @OLD_FOREIGN_KEY_CHECKS=@@FOREIGN_KEY_CHECKS, FOREIGN_KEY_CHECKS=0 */;
/*!40101 SET @OLD_SQL_MODE=@@SQL_MODE, SQL_MODE='NO_AUTO_VALUE_ON_ZERO' */;
/*!40111 SET @OLD_SQL_NOTES=@@SQL_NOTES, SQL_NOTES=0 */;

--
-- Table structure for table `barang`
--

DROP TABLE IF EXISTS `barang`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `barang` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_penjual` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_kategori` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `judul` varchar(180) COLLATE utf8mb4_unicode_ci NOT NULL,
  `slug` varchar(220) COLLATE utf8mb4_unicode_ci NOT NULL,
  `ringkasan` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `kondisi` varchar(48) COLLATE utf8mb4_unicode_ci NOT NULL,
  `catatan_kondisi` text COLLATE utf8mb4_unicode_ci NOT NULL,
  `harga` bigint NOT NULL,
  `harga_pas` bigint NOT NULL,
  `bisa_nego` tinyint(1) NOT NULL,
  `stok` int NOT NULL,
  `kota` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `label` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `foto_json` json NOT NULL,
  `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `alasan_moderasi` text COLLATE utf8mb4_unicode_ci,
  `jumlah_dilihat` int NOT NULL,
  `jumlah_tawaran` int NOT NULL,
  `dipesan_sampai` datetime DEFAULT NULL,
  `dipesan_oleh` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `versi` int NOT NULL,
  `dibuat_pada` datetime NOT NULL,
  `diperbarui_pada` datetime NOT NULL,
  PRIMARY KEY (`id`),
  KEY `ix_barang_harga` (`harga`),
  KEY `ix_barang_id_kategori` (`id_kategori`),
  KEY `ix_barang_id_penjual` (`id_penjual`),
  CONSTRAINT `barang_ibfk_1` FOREIGN KEY (`id_penjual`) REFERENCES `pengguna` (`id`) ON DELETE RESTRICT,
  CONSTRAINT `barang_ibfk_2` FOREIGN KEY (`id_kategori`) REFERENCES `kategori` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `chat_nego`
--

DROP TABLE IF EXISTS `chat_nego`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `chat_nego` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_barang` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_pembeli` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_penjual` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nominal_tawaran` bigint DEFAULT NULL,
  `status_tawaran` varchar(48) COLLATE utf8mb4_unicode_ci NOT NULL,
  `penawar_terakhir_id` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `versi_barang_tawaran` int DEFAULT NULL,
  `tawaran_berlaku_sampai` datetime DEFAULT NULL,
  `belum_dibaca_pembeli` int NOT NULL,
  `belum_dibaca_penjual` int NOT NULL,
  `pesan_terakhir_pada` datetime NOT NULL,
  `pesan_json` json NOT NULL,
  `dibuat_pada` datetime NOT NULL,
  `diperbarui_pada` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_chat_nego_barang_pembeli_penjual` (`id_barang`,`id_pembeli`,`id_penjual`),
  KEY `id_pembeli` (`id_pembeli`),
  KEY `id_penjual` (`id_penjual`),
  CONSTRAINT `chat_nego_ibfk_1` FOREIGN KEY (`id_barang`) REFERENCES `barang` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chat_nego_ibfk_2` FOREIGN KEY (`id_pembeli`) REFERENCES `pengguna` (`id`) ON DELETE CASCADE,
  CONSTRAINT `chat_nego_ibfk_3` FOREIGN KEY (`id_penjual`) REFERENCES `pengguna` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `dompet`
--

DROP TABLE IF EXISTS `dompet`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `dompet` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_pengguna` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_pesanan` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kode_pesanan` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `jenis_transaksi` varchar(48) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nominal` bigint NOT NULL,
  `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `keterangan` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `rekening_json` json DEFAULT NULL,
  `id_petugas_maker` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `id_petugas_checker` varchar(64) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kunci_idempoten` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `versi` int NOT NULL,
  `dibuat_pada` datetime NOT NULL,
  `diperbarui_pada` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_dompet_pengguna_idempoten` (`id_pengguna`,`kunci_idempoten`),
  KEY `ix_dompet_id_pengguna` (`id_pengguna`),
  CONSTRAINT `dompet_ibfk_1` FOREIGN KEY (`id_pengguna`) REFERENCES `pengguna` (`id`) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `kategori`
--

DROP TABLE IF EXISTS `kategori`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `kategori` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `slug` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nama` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `aktif` tinyint(1) NOT NULL,
  `urutan` int NOT NULL,
  `dibuat_pada` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `slug` (`slug`),
  UNIQUE KEY `nama` (`nama`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `keranjang`
--

DROP TABLE IF EXISTS `keranjang`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `keranjang` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_pengguna` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_barang` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `dipilih` tinyint(1) NOT NULL,
  `catatan` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `dibuat_pada` datetime NOT NULL,
  `diperbarui_pada` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_keranjang_pengguna_barang` (`id_pengguna`,`id_barang`),
  KEY `id_barang` (`id_barang`),
  CONSTRAINT `keranjang_ibfk_1` FOREIGN KEY (`id_pengguna`) REFERENCES `pengguna` (`id`) ON DELETE CASCADE,
  CONSTRAINT `keranjang_ibfk_2` FOREIGN KEY (`id_barang`) REFERENCES `barang` (`id`) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `pengguna`
--

DROP TABLE IF EXISTS `pengguna`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pengguna` (
  `id` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `username` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `email` varchar(191) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `telepon` varchar(32) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `kata_sandi_hash` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nama_lengkap` varchar(120) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kota` varchar(100) COLLATE utf8mb4_unicode_ci NOT NULL,
  `foto_profil` varchar(512) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `peran` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `status` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `kyc_terverifikasi` tinyint(1) NOT NULL,
  `data_kyc_json` json DEFAULT NULL,
  `alamat_json` json DEFAULT NULL,
  `rekening_json` json DEFAULT NULL,
  `favorit_json` json DEFAULT NULL,
  `saldo_dompet` bigint NOT NULL,
  `saldo_ditahan` bigint NOT NULL,
  `token_refresh_hash` varchar(128) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `versi` int NOT NULL,
  `dibuat_pada` datetime NOT NULL,
  `diperbarui_pada` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `username` (`username`),
  UNIQUE KEY `email` (`email`),
  UNIQUE KEY `telepon` (`telepon`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `pengaturan`
--

DROP TABLE IF EXISTS `pengaturan`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `pengaturan` (
  `kunci` varchar(96) COLLATE utf8mb4_unicode_ci NOT NULL,
  `nilai_json` json NOT NULL,
  `keterangan` varchar(255) COLLATE utf8mb4_unicode_ci NOT NULL,
  `dibuat_pada` datetime NOT NULL,
  `diperbarui_pada` datetime NOT NULL,
  PRIMARY KEY (`kunci`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Table structure for table `jejak_aktivitas`
--

DROP TABLE IF EXISTS `jejak_aktivitas`;
/*!40101 SET @saved_cs_client     = @@character_set_client */;
/*!50503 SET character_set_client = utf8mb4 */;
CREATE TABLE `jejak_aktivitas` (
  `id` bigint NOT NULL AUTO_INCREMENT,
  `id_pelaku` varchar(64) COLLATE utf8mb4_unicode_ci NOT NULL,
  `peran_pelaku` varchar(32) COLLATE utf8mb4_unicode_ci NOT NULL,
  `aksi` varchar(80) COLLATE utf8mb4_unicode_ci NOT NULL,
  `jenis_entitas` varchar(48) COLLATE utf8mb4_unicode_ci NOT NULL,
  `id_entitas` varchar(128) COLLATE utf8mb4_unicode_ci NOT NULL,
  `detail` text COLLATE utf8mb4_unicode_ci,
  `metadata_json` json NOT NULL,
  `kunci_idempoten` varchar(160) COLLATE utf8mb4_unicode_ci DEFAULT NULL,
  `dibuat_pada` datetime NOT NULL,
  PRIMARY KEY (`id`),
  UNIQUE KEY `uq_jejak_aktivitas_idempoten` (`kunci_idempoten`),
  KEY `ix_jejak_aktivitas_aksi` (`aksi`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
/*!40101 SET character_set_client = @saved_cs_client */;

--
-- Dumping routines for database 'second'
--
/*!40103 SET TIME_ZONE=@OLD_TIME_ZONE */;

/*!40101 SET SQL_MODE=@OLD_SQL_MODE */;
/*!40014 SET FOREIGN_KEY_CHECKS=@OLD_FOREIGN_KEY_CHECKS */;
/*!40014 SET UNIQUE_CHECKS=@OLD_UNIQUE_CHECKS */;
/*!40101 SET CHARACTER_SET_CLIENT=@OLD_CHARACTER_SET_CLIENT */;
/*!40101 SET CHARACTER_SET_RESULTS=@OLD_CHARACTER_SET_RESULTS */;
/*!40101 SET COLLATION_CONNECTION=@OLD_COLLATION_CONNECTION */;
/*!40111 SET SQL_NOTES=@OLD_SQL_NOTES */;

-- Dump completed on 2026-12-08 22:00:28
