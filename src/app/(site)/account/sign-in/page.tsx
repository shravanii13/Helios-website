import type { Metadata } from "next";
import { Suspense } from "react";
import { SignInForm } from "@/components/account/sign-in-form";
import { FormAlert } from "@/components/forms/field";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: false } };

async function SignIn({ searchParams }: { searchParams: PageProps<"/account/sign-in">["searchParams"] }) {
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "/account";
  return (
    <div className="space-y-5">
      {sp.error && (
        <FormAlert kind="error" title="That sign-in link didn't work">
          It may have expired or been used already. Ask for a new one below.
        </FormAlert>
      )}
      {sp.signedOut && <FormAlert kind="success" title="You've signed out" />}
      <SignInForm next={next} />
    </div>
  );
}

export default function Page({ searchParams }: PageProps<"/account/sign-in">) {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-14">
      <h1 className="font-display text-4xl font-bold uppercase italic">Sign in</h1>
      <p className="mt-3 mb-8 text-steel">No password: we email you a link. Signing in is optional, and lets you see your vehicles, bookings, orders and claims in one place.</p>
      <Suspense fallback={<p className="text-steel">Loading…</p>}>
        <SignIn searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
