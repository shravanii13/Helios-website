import { SiteHeader } from "@/components/layout/site-header";
import { SiteFooter } from "@/components/layout/site-footer";
import { Suspense } from "react";
import { ChatWidget } from "@/components/chat/chat-widget";

export default function SiteLayout({ children }: LayoutProps<"/">) {
  return (
    <>
      <SiteHeader />
      {/* A screenful at least, so content that streams in can't push a visible footer around. */}
      <main id="main" tabIndex={-1} className="min-h-svh flex-1 outline-none">
        {children}
      </main>
      <SiteFooter />
      <Suspense fallback={null}>
        <ChatWidget />
      </Suspense>
    </>
  );
}
