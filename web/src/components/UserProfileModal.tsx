"use client";

import Image from "next/image";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { Camera, LoaderCircle, UserRound, X } from "lucide-react";
import { getApiOrigin, SecondApiError, secondApi } from "@/lib/apiClient";

export interface EditableUserProfile {
  name: string;
  username: string;
  city: string;
  email?: string;
  phone?: string;
  avatarUrl?: string;
}

interface UserProfileModalProps {
  open: boolean;
  profile: EditableUserProfile;
  onClose: () => void;
  onSaved: (profile: EditableUserProfile) => void;
}

function resolveAvatarUrl(value?: string): string {
  if (!value) return "";
  if (/^(https?:|blob:|data:)/i.test(value)) return value;
  return `${getApiOrigin()}${value.startsWith("/") ? "" : "/"}${value}`;
}

export default function UserProfileModal({
  open,
  profile,
  onClose,
  onSaved,
}: UserProfileModalProps) {
  const [name, setName] = useState(profile.name);
  const [city, setCity] = useState(profile.city);
  const [email, setEmail] = useState(profile.email || "");
  const [phone, setPhone] = useState(profile.phone || "");
  const [avatarUrl, setAvatarUrl] = useState(profile.avatarUrl || "");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const localAvatarPreview = useMemo(
    () => (avatarFile ? URL.createObjectURL(avatarFile) : ""),
    [avatarFile]
  );
  const avatarPreview = localAvatarPreview || resolveAvatarUrl(avatarUrl);

  useEffect(() => {
    if (!localAvatarPreview) return;
    return () => URL.revokeObjectURL(localAvatarPreview);
  }, [localAvatarPreview]);

  useEffect(() => {
    if (!open) return;
    setName(profile.name);
    setCity(profile.city);
    setEmail(profile.email || "");
    setPhone(profile.phone || "");
    setAvatarUrl(profile.avatarUrl || "");
    setAvatarFile(null);
    setError("");
  }, [open, profile]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !saving) onClose();
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, saving, onClose]);

  if (!open) return null;

  const handleAvatarChange = (file: File | undefined) => {
    setError("");
    if (!file) return;
    if (!(["image/jpeg", "image/png", "image/webp"] as string[]).includes(file.type)) {
      setError("Foto harus berformat JPG, PNG, atau WEBP.");
      return;
    }
    setAvatarFile(file);
  };

  const handleSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleanName = name.trim();
    const cleanCity = city.trim();
    if (cleanName.length < 2 || cleanCity.length < 2) {
      setError("Nama dan kota harus diisi minimal 2 karakter.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      let nextAvatarUrl = avatarUrl;
      if (avatarFile) {
        const uploaded = await secondApi.uploadImage(avatarFile, "avatars");
        nextAvatarUrl = uploaded.data.url;
      }

      const response = await secondApi.updateProfile({
        full_name: cleanName,
        city: cleanCity,
        email: email.trim() || null,
        phone: phone.trim() || null,
        avatar_url: nextAvatarUrl,
      });
      const saved = response.data;
      onSaved({
        name: String(saved.full_name || saved.name || cleanName),
        username: String(saved.username || profile.username),
        city: String(saved.city || cleanCity),
        email: String(saved.email || "") || undefined,
        phone: String(saved.phone || "") || undefined,
        avatarUrl: String(saved.avatar_url || "") || undefined,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof SecondApiError
          ? err.message
          : "Profil belum tersimpan. Periksa koneksi lalu coba lagi."
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[100] flex items-end justify-center bg-black/65 p-0 backdrop-blur-sm sm:items-center sm:p-5"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-modal-title"
        className="max-h-[92dvh] w-full max-w-[500px] overflow-y-auto rounded-t-[28px] border border-white/10 bg-[#171a1f] px-5 pb-[max(20px,env(safe-area-inset-bottom))] pt-5 text-white shadow-[0_24px_100px_rgba(0,0,0,0.55)] animate-[viewEnter_0.22s_ease-out] sm:rounded-[28px] sm:px-7 sm:pb-7"
      >
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <div className="font-mono text-[10px] uppercase tracking-[0.2em] text-[#00c4a2]">
              Akun SECOND
            </div>
            <h2 id="profile-modal-title" className="mt-1 text-[24px] font-medium tracking-[-0.04em]">
              Atur profil
            </h2>
            <p className="mt-1 text-[12.5px] text-white/55">
              Perubahan tersimpan ke akun yang dipakai web dan aplikasi.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Tutup pengaturan profil"
            className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-white/65 transition hover:bg-white/10 hover:text-white disabled:opacity-40"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="flex items-center gap-4 pb-1">
            <div className="relative h-[76px] w-[76px] shrink-0 overflow-hidden rounded-full bg-white/[0.07] ring-1 ring-white/15">
              {avatarPreview ? (
                <Image
                  src={avatarPreview}
                  alt="Foto profil"
                  fill
                  sizes="76px"
                  unoptimized
                  className="object-cover"
                />
              ) : (
                <div className="flex h-full items-center justify-center text-white/40">
                  <UserRound className="h-8 w-8" strokeWidth={1.4} />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-full bg-white/[0.08] px-3.5 text-[12px] font-medium transition hover:bg-white/[0.13]">
                <Camera className="h-3.5 w-3.5" />
                <span>{avatarFile ? "Ganti foto" : "Unggah foto"}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  onChange={(event) => handleAvatarChange(event.target.files?.[0])}
                />
              </label>
              {(avatarUrl || avatarFile) && (
                <button
                  type="button"
                  onClick={() => {
                    setAvatarUrl("");
                    setAvatarFile(null);
                  }}
                  className="ml-2 text-[11.5px] text-white/50 underline underline-offset-2 hover:text-white"
                >
                  Hapus foto
                </button>
              )}
              <p className="mt-1.5 text-[11px] text-white/40">JPG, PNG, atau WEBP</p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block sm:col-span-2">
              <span className="mb-1.5 block text-[11.5px] text-white/60">Nama lengkap</span>
              <input
                required
                minLength={2}
                maxLength={120}
                value={name}
                onChange={(event) => setName(event.target.value)}
                autoComplete="name"
                className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 text-[13px] outline-none transition placeholder:text-white/30 focus:border-[#00b99a]/70"
                placeholder="Nama yang ditampilkan"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-white/60">Kota</span>
              <input
                required
                minLength={2}
                maxLength={100}
                value={city}
                onChange={(event) => setCity(event.target.value)}
                autoComplete="address-level2"
                className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 text-[13px] outline-none transition placeholder:text-white/30 focus:border-[#00b99a]/70"
                placeholder="Kota domisili"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-white/60">Username</span>
              <input
                readOnly
                value={`@${profile.username}`}
                className="h-11 w-full cursor-not-allowed rounded-xl border border-white/[0.07] bg-white/[0.035] px-3.5 font-mono text-[12px] text-white/45 outline-none"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-white/60">Email</span>
              <input
                type="email"
                maxLength={191}
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                autoComplete="email"
                className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 text-[13px] outline-none transition placeholder:text-white/30 focus:border-[#00b99a]/70"
                placeholder="nama@email.com"
              />
            </label>
            <label className="block">
              <span className="mb-1.5 block text-[11.5px] text-white/60">Nomor HP</span>
              <input
                type="tel"
                maxLength={32}
                value={phone}
                onChange={(event) => setPhone(event.target.value)}
                autoComplete="tel"
                className="h-11 w-full rounded-xl border border-white/10 bg-black/20 px-3.5 text-[13px] outline-none transition placeholder:text-white/30 focus:border-[#00b99a]/70"
                placeholder="08xxxxxxxxxx"
              />
            </label>
          </div>

          {error && (
            <p role="alert" className="rounded-xl bg-[#d9432b]/10 px-3.5 py-2.5 text-[12px] leading-relaxed text-[#ff8c7a]">
              {error}
            </p>
          )}

          <div className="flex gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="h-11 flex-1 rounded-full bg-white/[0.07] text-[12.5px] font-medium transition hover:bg-white/[0.11] disabled:opacity-50"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex h-11 flex-1 items-center justify-center gap-2 rounded-full bg-[#00a884] text-[12.5px] font-semibold text-white transition hover:bg-[#00b894] disabled:cursor-wait disabled:opacity-60"
            >
              {saving && <LoaderCircle className="h-4 w-4 animate-spin" />}
              <span>{saving ? "Menyimpan..." : "Simpan profil"}</span>
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
