import { BellRing, BookOpen, Calculator, Cpu, LayoutDashboard, Package, Users } from "lucide-react";

// 사이드바 메뉴와 머리글 이동 경로가 함께 쓰는 메뉴 목록
export const NAV = [
  { group: "운영", items: [
    { href: "/", label: "대시보드", icon: LayoutDashboard },
    { href: "/lots", label: "로트 관리", icon: Package },
    { href: "/alerts", label: "알림 처리", icon: BellRing, badge: true },
  ] },
  { group: "도구", items: [
    { href: "/calculator", label: "출하 역산기", icon: Calculator },
    { href: "/devices", label: "장치 상태", icon: Cpu },
    { href: "/guide", label: "사용자 설명서", icon: BookOpen },
  ] },
  { group: "설정", items: [{ href: "/accounts", label: "계정 관리", icon: Users, adminOnly: true }] },
];
