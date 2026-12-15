import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, Shield } from "lucide-react";
import { useAuth } from "../context/AuthContext.js";

export function PlaceholderTabPage({
  title,
  stage,
  description,
  features,
  icon,
}: {
  title: string;
  stage: string;
  description: string;
  features: string[];
  icon: ReactNode;
}) {
  const { user } = useAuth();

  return (
    <div className="space-y-5" data-enter="">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <h1 className="text-[1.5rem] font-bold tracking-[-0.02em]">
              {title}
            </h1>
            <span className="rounded-[6px] bg-[#EFEAE0] px-2.5 py-0.5 text-[13px] font-semibold text-[#625C53]">
              {stage} 예정
            </span>
          </div>
          <p className="text-[15px] text-[#625C53]">{description}</p>
        </div>
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-[10px] bg-[#F9EBE5] text-[#B84A24]">
          {icon}
        </div>
      </div>

      <section className="maru-surface overflow-hidden">
        <div className="border-b border-[#191714]/12 px-5 py-3.5 text-[13px] font-semibold text-[#625C53]">
          연결될 주요 기능
        </div>
        <ul className="maru-rows">
          {features.map((item) => (
            <li
              key={item}
              className="flex items-center justify-between px-5 py-3.5 text-[15px]"
            >
              <span>{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {user?.role === "admin" && (
        <Link
          to="/admin"
          className="maru-surface maru-card-link flex min-h-16 items-center justify-between gap-3 px-5 py-4"
        >
          <div className="flex items-center gap-3">
            <Shield className="h-5 w-5 shrink-0 text-[#B84A24]" />
            <div>
              <p className="font-semibold">가족 초대 링크 먼저 준비하기</p>
              <p className="text-[13px] text-[#625C53]">
                관리 메뉴에서 가족별 1회용 초대 링크를 만들 수 있습니다
              </p>
            </div>
          </div>
          <ArrowRight className="h-5 w-5 shrink-0 text-[#B84A24]" />
        </Link>
      )}
    </div>
  );
}
