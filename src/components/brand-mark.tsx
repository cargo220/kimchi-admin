import { Gauge } from "lucide-react";
import { cn } from "@/lib/utils";

// 사이트 로고: 검은 사각형 안의 계기판 아이콘 (app/icon.svg 와 같은 모양)
export function BrandMark({ className }: { className?: string }) {
  return (
    <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground", className)} aria-hidden>
      <Gauge className="size-[62%]" strokeWidth={2.2} />
    </span>
  );
}
