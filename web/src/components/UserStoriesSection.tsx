"use client";

import { useState } from "react";
import { USER_STORIES } from "@/data/marketplace";

interface UserStoriesSectionProps {
  onOpenSellModal: () => void;
}

export default function UserStoriesSection({
  onOpenSellModal,
}: UserStoriesSectionProps) {
  const [activeIndex, setActiveIndex] = useState(0);
  const active = USER_STORIES[activeIndex];

  return (
    <section
      id="cerita"
      data-polarity="light"
      className="bg-[#e6e4e2] text-[#111214] py-24 sm:py-32 px-5 sm:px-8 lg:px-10"
    >
      <div className="max-w-6xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-10 border-b border-black/12">
          <div>
            <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#111214]/55 block mb-2">
              CONTOH SKENARIO — DATA SIMULASI
            </span>
            <h2 className="text-[38px] sm:text-[54px] tracking-[-0.04em] leading-none font-normal">
              Contoh alur transaksi
            </h2>
          </div>
          <span className="font-mono text-[10px] tracking-[0.12em] uppercase text-[#111214]/55">
            ILUSTRASI PEMBELI &amp; PENJUAL DI EKOSISTEM C2C
          </span>
        </div>

        {/* Exact Trionn 2-Column Interactive Story Selector */}
        <div className="mt-12 grid grid-cols-1 lg:grid-cols-[320px_1fr] gap-10 lg:gap-16 items-start">
          {/* Left Interactive Name List */}
          <div className="flex flex-row lg:flex-col gap-2 overflow-x-auto lg:overflow-visible pb-2 lg:pb-0">
            {USER_STORIES.map((story, idx) => {
              const isActive = idx === activeIndex;
              return (
                <button
                  key={story.id}
                  type="button"
                  onClick={() => setActiveIndex(idx)}
                  className={`text-left px-4 py-3.5 rounded-lg border transition-all duration-300 shrink-0 lg:shrink cursor-pointer ${
                    isActive
                      ? "bg-[#111214] text-white border-[#111214]"
                      : "bg-transparent text-[#111214]/65 border-black/10 hover:border-black/30 hover:text-[#111214]"
                  }`}
                >
                  <div className="font-mono text-[11px] tracking-[0.1em] uppercase font-medium">
                    {story.name}
                  </div>
                  <div
                    className={`text-[12px] mt-0.5 ${
                      isActive ? "text-white/65" : "text-[#111214]/50"
                    }`}
                  >
                    {story.role}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Right Scenario Stage */}
          <div className="flex flex-col justify-between min-h-[290px] lg:pl-6 lg:border-l border-black/10">
            <div key={active.id} className="animate-[fadeIn_0.45s_ease-out]">
              <span className="font-mono text-[10px] tracking-[0.14em] uppercase text-[#d9432b] block mb-5">
                {active.transaction}
              </span>
              <p className="text-[22px] sm:text-[30px] lg:text-[34px] leading-[1.24] tracking-[-0.025em] font-normal text-[#111214]">
                {active.description}
              </p>
            </div>

            <div className="mt-10 pt-6 border-t border-black/10 flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="font-medium text-[15px] text-[#111214]">
                  {active.name}
                </div>
                <div className="font-mono text-[10px] tracking-[0.1em] uppercase text-[#111214]/55 mt-0.5">
                  {active.role}
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenSellModal}
                className="px-6 py-3 rounded-full bg-[#111214] text-white font-mono text-[11px] tracking-[0.08em] uppercase hover:bg-[#d9432b] transition-colors cursor-pointer"
              >
                GABUNG SEKARANG →
              </button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
