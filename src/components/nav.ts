import { BellRing, BookOpen, Calculator, Container, Cpu, Earth, KeyRound, LayoutDashboard, MessageCircleQuestion, Package, ScanLine, UserPlus, Users } from "lucide-react";

// 사이드바 메뉴와 머리글 이동 경로가 함께 쓰는 메뉴 목록
export const NAV = [
  { group: "운영", items: [
    { href: "/", label: "대시보드", icon: LayoutDashboard },
    { href: "/containers", label: "컨테이너", icon: Container },
    { href: "/map", label: "운송 지도", icon: Earth },
    { href: "/lots", label: "로트 관리", icon: Package },
    // 휴대폰 카메라로 쓰는 화면이라 휴대폰에서만 메뉴에 보여요 (PC에서는 컨테이너 화면의 「QR 라벨」로)
    { href: "/scan", label: "상자 스캔", icon: ScanLine, phoneOnly: true },
    { href: "/alerts", label: "알림 처리", icon: BellRing, badge: true },
  ] },
  { group: "도구", items: [
    { href: "/calculator", label: "출하 역산기", icon: Calculator },
    { href: "/ask", label: "AI 질문", icon: MessageCircleQuestion },
    { href: "/devices", label: "장치 상태", icon: Cpu },
    { href: "/guide", label: "사용자 설명서", icon: BookOpen },
  ] },
  { group: "설정", items: [
    { href: "/accounts", label: "계정 관리", icon: Users, adminOnly: true },
    { href: "/users", label: "사용자 등록", icon: UserPlus, adminOnly: true },
    { href: "/ai-settings", label: "AI 설정", icon: KeyRound, adminOnly: true },
  ] },
];
