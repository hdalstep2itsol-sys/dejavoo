import Image from "next/image";

export function BrandLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-xl bg-white p-1 shadow-sm ${compact ? "h-12 w-16" : "h-16 w-[86px]"}`}>
      <Image
        src="/branding/logo-250.webp"
        alt="Spring Back Mattress Recycling"
        fill
        sizes={compact ? "64px" : "86px"}
        className="object-contain p-1"
        priority
      />
    </span>
  );
}
