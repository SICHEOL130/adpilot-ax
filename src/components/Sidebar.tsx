"use client";

import React from "react";
import {
  LayoutDashboard,
  Megaphone,
  MessagesSquare,
  ShieldAlert,
  PanelsTopLeft,
  Workflow,
  FileText,
  Database,
  FlaskConical,
  BookOpen,
  X,
} from "lucide-react";
import { NavSection, useAdPilot } from "@/context/AdPilotContext";

interface NavItem {
  id: NavSection;
  label: string;
  subLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

interface NavGroup {
  section: string;
  items: NavItem[];
}

const NAV_GROUPS: NavGroup[] = [
  {
    section: "ANALYTICS",
    items: [
      {
        id: "overview",
        label: "Overview",
        subLabel: "통합 성과 대시보드",
        icon: LayoutDashboard,
      },
      {
        id: "campaigns",
        label: "Campaigns",
        subLabel: "캠페인 · 키워드 · 예산",
        icon: Megaphone,
      },
      {
        id: "diagnostics",
        label: "Diagnostics",
        subLabel: "이상 탐지 · 세팅 검수",
        icon: ShieldAlert,
      },
    ],
  },
  {
    section: "OPERATIONS",
    items: [
      {
        id: "agent",
        label: "AI Agent",
        subLabel: "운영 분석 에이전트",
        icon: MessagesSquare,
      },
      {
        id: "creative",
        label: "Creative Studio",
        subLabel: "소재 생성 · 컴플라이언스",
        icon: PanelsTopLeft,
      },
      {
        id: "automation",
        label: "Automation",
        subLabel: "워크플로우 · 효과 측정",
        icon: Workflow,
      },
      {
        id: "reports",
        label: "Reports",
        subLabel: "자동 리포트 · PDF",
        icon: FileText,
      },
      {
        id: "data-sources",
        label: "Data Sources",
        subLabel: "CSV · Excel 데이터 관리",
        icon: Database,
      },
    ],
  },
  {
    section: "RESEARCH & DOCS",
    items: [
      {
        id: "research",
        label: "Research Lab",
        subLabel: "ML · 최적화 · A/B 연구",
        icon: FlaskConical,
      },
      {
        id: "about",
        label: "About Project",
        subLabel: "프로젝트 소개 · 문서",
        icon: BookOpen,
      },
    ],
  },
];

export function Sidebar({
  mobileOpen,
  onCloseMobile,
}: {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}) {
  const { activeNav, setActiveNav, anomalies, auditSummary, dataSourceMode } =
    useAdPilot();

  const openCriticalCount = anomalies.filter(
    (a) => a.status === "open" && a.severity === "critical"
  ).length;
  const issueBadgeCount = openCriticalCount + auditSummary.errorCount;

  const content = (
    <div className="rail">
      <div className="brand">
        <svg width="33" height="30" viewBox="0 0 33 30" fill="currentColor" aria-hidden>
          <path d="M0 27 14 3h8L8 27zm12 0L24 6l8 21h-8l-2-7-4 7Z"/>
        </svg>
        AdPilot <small>AX</small>
        <button className="ml-auto lg:hidden" aria-label="메뉴 닫기" onClick={onCloseMobile}><X size={18}/></button>
      </div>
      <nav className="flex-1 overflow-y-auto">
        {NAV_GROUPS.map(group => <section key={group.section}>
          <h2>{group.section}</h2>
          {group.items.map(({id,label,subLabel,icon: Icon}) =>
            <button key={id} title={subLabel} aria-current={id===activeNav?"page":undefined}
              onClick={()=>{ setActiveNav(id); onCloseMobile(); }}>
              <Icon className="w-[17px] h-[17px]"/>{label}
              {id==="diagnostics" && issueBadgeCount>0 && <b>{issueBadgeCount}</b>}
            </button>)}
        </section>)}
      </nav>
      <button className="source" onClick={()=>{setActiveNav("data-sources");onCloseMobile()}}>
        <Database size={17}/>{dataSourceMode==="demo"?"데모 데이터 · 90일":"업로드 데이터"}<span className="ml-auto">↗</span>
      </button>
    </div>
  );

  return (
    <>
      <aside className="hidden lg:block shrink-0 h-screen sticky top-0">
        {content}
      </aside>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/35 backdrop-blur-[1px]"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full shadow-xl">{content}</div>
        </div>
      )}
    </>
  );
}
