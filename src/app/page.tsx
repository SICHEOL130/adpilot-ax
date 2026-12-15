"use client";

import React, { useState } from "react";
import { AdPilotProvider, useAdPilot } from "@/context/AdPilotContext";
import { Sidebar } from "@/components/Sidebar";
import { TopBar } from "@/components/TopBar";
import { OverviewView } from "@/components/views/OverviewView";
import { CampaignsView } from "@/components/views/CampaignsView";
import { AgentView } from "@/components/views/AgentView";
import { DiagnosticsView } from "@/components/views/DiagnosticsView";
import { CreativeStudioView } from "@/components/views/CreativeStudioView";
import { AutomationView } from "@/components/views/AutomationView";
import { ReportsView } from "@/components/views/ReportsView";
import { DataSourcesView } from "@/components/views/DataSourcesView";
import { ResearchLabView } from "@/components/views/ResearchLabView";
import { AboutProjectView } from "@/components/views/AboutProjectView";

function AppShell() {
  const { activeNav } = useAdPilot();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen flex bg-white text-slate-900">
      <Sidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />
      <div className="flex-1 flex flex-col min-w-0">
        <TopBar onOpenMobile={() => setMobileOpen(true)} />
        <main className="flex-1 px-4 py-5 sm:px-8 sm:py-5 max-w-[1520px] w-full mx-auto">
          <div key={activeNav} className="ax-fade-in">
            {activeNav === "overview" && <OverviewView />}
            {activeNav === "campaigns" && <CampaignsView />}
            {activeNav === "agent" && <AgentView />}
            {activeNav === "diagnostics" && <DiagnosticsView />}
            {activeNav === "creative" && <CreativeStudioView />}
            {activeNav === "automation" && <AutomationView />}
            {activeNav === "reports" && <ReportsView />}
            {activeNav === "data-sources" && <DataSourcesView />}
            {activeNav === "research" && <ResearchLabView />}
            {activeNav === "about" && <AboutProjectView />}
          </div>
        </main>
      </div>
    </div>
  );
}

export default function HomePage() {
  return (
    <AdPilotProvider>
      <AppShell />
    </AdPilotProvider>
  );
}
