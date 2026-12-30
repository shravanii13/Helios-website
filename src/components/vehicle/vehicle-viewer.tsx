"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Box, Smartphone } from "lucide-react";
import { cn } from "cn";
import type { HotspotView, ImageRef, SpecGroupView } from "@/lib/catalogue/queries";
import { HudFrame } from "@/components/brand/brand";
import { PhotoCarousel } from "./photo-carousel";
import { imageLabel, type GalleryImage } from "@/lib/gallery";

type ModelViewerEl = HTMLElement & {
  loaded: boolean;
  cameraTarget: string;
  model?: { materials: { name: string; pbrMetallicRoughness: { setBaseColorFactor(c: string): void } }[] };
};

/** Without WebGL model-viewer draws nothing and fires no error event, so ask first. */
function hasWebGL() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
  gl?.getExtension("WEBGL_lose_context")?.loseContext();
  return Boolean(gl);
}

export type VehicleViewerProps = {
  name: string;
  modelPath: string | null;
  posterPath: string | null;
  images: ImageRef[];
  hotspots: HotspotView[];
  /** Spec groups of the selected variant, for the hotspot / part panel. */
  specGroups?: SpecGroupView[];
  variantSlug?: string;
  /** glTF material name → hex, from the selected livery. */
  materials?: Record<string, string>;
  /** Shown, labelled and untinted, when there is no 3D model or it fails to load. */
  fallbackRender?: GalleryImage;
  onModelError?: () => void;
  /** Show the "Explore the car" part list under the viewer. */
  showParts?: boolean;
  className?: string;
};

/**
 * Helios 3D viewer (PROMPT.md §4.1).
 * - The model-viewer library (~1 MB) and the GLB (~3 MB) load when the viewer
 *   scrolls into view on a desktop. Phones and tablets get the poster and a
 *   "Load 3D model" button: it saves mobile data, and drawing the car freezes
 *   slow devices for seconds.
 * - Auto-rotates until the visitor touches it (and never with reduced motion).
 * - Hotspots come from vehicle.json and open the matching spec group.
 * - Livery choices recolour the named materials.
 * - "View in your space" uses AR where the phone supports it.
 * - If 3D can't be drawn (no WebGL, or a load error), the variant render or the
 *   poster stays up instead.
 * - Without a GLB: photo carousel if photos exist, else a "coming soon" panel,
 *   and never a stand-in model.
 */
export function VehicleViewer({
  name,
  modelPath,
  posterPath,
  images,
  hotspots,
  specGroups,
  variantSlug,
  materials,
  fallbackRender,
  onModelError,
  showParts = false,
  className,
}: VehicleViewerProps) {
  const box = useRef<HTMLDivElement>(null);
  const mv = useRef<ModelViewerEl>(null);
  const [inView, setInView] = useState(false);
  /** null until we know the device; false = wait to be asked. */
  const [wanted, setWanted] = useState<boolean | null>(null);
  const [ready, setReady] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [userTouched, setUserTouched] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(false);
  const [active, setActive] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const showModel = Boolean(modelPath) && !(failed && fallbackRender);
  const live = ready && !failed;

  // Lazy-load: only when the viewer is near the viewport.
  useEffect(() => {
    if (!modelPath || !box.current) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setInView(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px" },
    );
    io.observe(box.current);
    return () => io.disconnect();
  }, [modelPath]);

  useEffect(() => {
    const auto = window.matchMedia("(min-width: 1024px) and (pointer: fine)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows the device
    setWanted((cur) => cur || auto);
  }, []);

  useEffect(() => {
    if (!inView || !wanted) return;
    if (!hasWebGL()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- only the browser knows this
      setFailed(true);
      onModelError?.();
      return;
    }
    const w = window as unknown as { ModelViewerElement?: Record<string, unknown> };
    // Self-hosted decoder; model-viewer only enables meshopt once this is set.
    w.ModelViewerElement = { ...(w.ModelViewerElement ?? {}), meshoptDecoderLocation: "/vendor/meshopt_decoder.js" };
    let cancelled = false;
    import("@google/model-viewer").then(() => !cancelled && setReady(true));
    return () => {
      cancelled = true;
    };
  }, [inView, wanted, onModelError]);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReducedMotion(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);

  const applyMaterials = useCallback(() => {
    const el = mv.current;
    if (!el?.model || !materials) return;
    for (const [matName, hex] of Object.entries(materials)) {
      el.model.materials.find((m) => m.name === matName)?.pbrMetallicRoughness.setBaseColorFactor(hex);
    }
  }, [materials]);

  useEffect(() => {
    const el = mv.current;
    if (!el || !ready) return;
    const onLoad = () => {
      setLoaded(true);
      applyMaterials();
    };
    const onCamera = (e: Event) => {
      if ((e as CustomEvent<{ source: string }>).detail?.source === "user-interaction") setUserTouched(true);
    };
    const onError = () => {
      setFailed(true);
      onModelError?.();
    };
    el.addEventListener("load", onLoad);
    el.addEventListener("error", onError);
    el.addEventListener("camera-change", onCamera);
    if (el.loaded) onLoad();
    return () => {
      el.removeEventListener("load", onLoad);
      el.removeEventListener("error", onError);
      el.removeEventListener("camera-change", onCamera);
    };
  }, [ready, applyMaterials, onModelError]);

  useEffect(() => {
    if (loaded) applyMaterials();
  }, [loaded, applyMaterials]);

  const placed = hotspots.filter((h) => h.position);
  const activeHotspot = hotspots.find((h) => h.key === active);
  const activeGroup = activeHotspot && specGroups?.find((g) => g.key === activeHotspot.specGroupKey);

  const choose = (key: string) => {
    setActive((cur) => (cur === key ? null : key));
    const h = hotspots.find((x) => x.key === key);
    if (h?.position && mv.current) mv.current.cameraTarget = h.position;
  };

  return (
    <div className={cn("space-y-4", className)}>
      {/* A little padding so the HUD corner brackets stay visible around the canvas. */}
      <HudFrame className="relative p-1.5 md:p-2">
        <div ref={box} className="relative aspect-[4/3] w-full overflow-hidden bg-carbon/60">
          {showModel && modelPath ? (
            <>
              {!live && posterPath && (
                // eslint-disable-next-line @next/next/no-img-element -- rendered by npm run model
                <img src={posterPath} alt={`${name}, rendered from the 3D model`} fetchPriority="high" className="absolute inset-0 h-full w-full object-contain" />
              )}
              {!ready && !failed && !posterPath && wanted !== false && <LoadingPanel name={name} />}
              {!ready && !failed && wanted === false && (
                <button
                  type="button"
                  onClick={() => {
                    setInView(true);
                    setWanted(true);
                  }}
                  className="absolute bottom-3 left-1/2 inline-flex min-h-11 -translate-x-1/2 items-center gap-2 whitespace-nowrap bg-helios-yellow px-4 font-display font-semibold uppercase tracking-[0.08em] text-asphalt"
                >
                  <Box aria-hidden="true" className="size-4" /> Load 3D model
                </button>
              )}
              {!ready && !failed && wanted && posterPath && (
                <p role="status" className="hud-label absolute left-3 top-3 bg-asphalt/85 px-2 py-1 text-bone">
                  Loading 3D…
                </p>
              )}
              {failed && (
                <p role="status" className="hud-label absolute left-3 top-3 bg-asphalt/85 px-2 py-1 text-bone">
                  3D view unavailable in this browser
                </p>
              )}
              {live && (
                <model-viewer
                  ref={mv}
                  src={modelPath}
                  poster={posterPath ?? undefined}
                  alt={`Interactive 3D model of ${name}. Drag to rotate, pinch or scroll to zoom.`}
                  loading="lazy"
                  reveal="auto"
                  camera-controls=""
                  touch-action="pan-y"
                  interaction-prompt="none"
                  shadow-intensity="1"
                  exposure="1.05"
                  ar
                  ar-modes="webxr scene-viewer quick-look"
                  {...(!userTouched && !reducedMotion ? { "auto-rotate": "", "rotation-per-second": "18deg", "auto-rotate-delay": "0" } : {})}
                  style={{ width: "100%", height: "100%", background: "transparent", ["--poster-color" as string]: "transparent" }}
                >
                  {placed.map((h) => (
                    <button
                      key={h.key}
                      type="button"
                      slot={`hotspot-${h.key}`}
                      data-position={h.position!}
                      data-normal={h.normal ?? undefined}
                      onClick={() => choose(h.key)}
                      aria-pressed={active === h.key}
                      className={cn(
                        "group/hs relative grid size-7 place-items-center rounded-full border-2 border-asphalt bg-helios-yellow shadow-lg",
                        active === h.key && "ring-2 ring-bone",
                      )}
                    >
                      <span className="sr-only">{h.label}: show specs</span>
                      <span
                        aria-hidden="true"
                        className="hud-label pointer-events-none absolute left-8 top-1/2 hidden -translate-y-1/2 whitespace-nowrap bg-asphalt/90 px-2 py-1 text-[0.6rem] text-bone group-hover/hs:block group-focus-visible/hs:block"
                      >
                        {h.label}
                      </span>
                    </button>
                  ))}
                  <button
                    type="button"
                    slot="ar-button"
                    className="absolute bottom-3 right-3 inline-flex min-h-11 items-center gap-2 bg-helios-yellow px-4 font-display font-semibold uppercase tracking-[0.08em] text-asphalt"
                  >
                    <Smartphone aria-hidden="true" className="size-4" /> View in your space
                  </button>
                  <div slot="progress-bar" className="absolute inset-x-0 top-0 h-0.5 bg-helios-yellow/70" />
                </model-viewer>
              )}
            </>
          ) : fallbackRender ? (
            <figure className="absolute inset-0 bg-white">
              {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized by npm run photos */}
              <img key={fallbackRender.file} src={fallbackRender.file} alt={fallbackRender.alt} className="h-full w-full object-contain" />
              <figcaption className="hud-label absolute left-3 top-3 bg-asphalt/85 px-2 py-1 text-bone">{imageLabel(fallbackRender)}</figcaption>
            </figure>
          ) : images.length ? (
            <>
              <PhotoCarousel images={images} />
              <p className="hud-label absolute left-3 top-3 inline-flex items-center gap-2 bg-asphalt/85 px-2 py-1 text-bone">
                <Box aria-hidden="true" className="size-3.5 text-helios-yellow" /> 3D model coming soon
              </p>
            </>
          ) : (
            <ComingSoonPanel />
          )}
        </div>
      </HudFrame>

      {showParts && (
        <div>
          <p className="hud-label mb-2 text-steel">{placed.length ? "Explore the vehicle" : "Explore by system"}</p>
          <ul className="flex flex-wrap gap-2">
            {hotspots.map((h) => (
              <li key={h.key}>
                <button
                  type="button"
                  onClick={() => choose(h.key)}
                  aria-pressed={active === h.key}
                  aria-controls="part-panel"
                  className={cn(
                    "hud-label inline-flex min-h-11 items-center border px-3 transition-colors",
                    active === h.key ? "border-helios-yellow bg-helios-yellow text-asphalt" : "border-graphite text-bone hover:border-helios-yellow",
                  )}
                >
                  {h.label}
                </button>
              </li>
            ))}
          </ul>
          <div id="part-panel" aria-live="polite" className="mt-3">
            {activeHotspot && activeGroup && (
              <div className="border border-graphite bg-carbon p-4">
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-2xl">
                    {activeHotspot.label} <span className="text-steel">· {activeGroup.title}</span>
                  </h3>
                </div>
                <dl className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
                  {activeGroup.items.slice(0, 6).map((i) => (
                    <div key={i.key} className="flex justify-between gap-4 border-b border-graphite/70 py-1.5 text-sm">
                      <dt className="text-steel">{i.label}</dt>
                      <dd className="font-hud tabular-nums">{i.value ? `${i.value}${i.unit ? ` ${i.unit}` : ""}` : <span className="text-steel">TBC</span>}</dd>
                    </div>
                  ))}
                </dl>
                <Link
                  href={`/vehicles/specs${variantSlug ? `?v=${variantSlug}` : ""}#${activeGroup.key}`}
                  className="mt-3 inline-flex min-h-11 items-center text-sm underline decoration-helios-yellow underline-offset-4"
                >
                  All {activeGroup.title.toLowerCase()} specs
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function ComingSoonPanel() {
  return (
    <div className="grid h-full place-items-center p-6 text-center">
      <div className="max-w-xs space-y-3">
        {/* eslint-disable-next-line @next/next/no-img-element -- pre-sized static asset */}
        <img src="/brand/thr-bull-320.webp" alt="" width={320} height={235} className="mx-auto h-auto w-32 opacity-90 sm:w-40" />
        <p className="font-display text-2xl font-extrabold italic uppercase">3D model coming soon</p>
        <p className="text-sm text-steel">The interactive Helios model will appear here.</p>
      </div>
    </div>
  );
}

function LoadingPanel({ name }: { name: string }) {
  return (
    <div className="grid h-full place-items-center">
      <p className="hud-label text-steel">Loading {name} in 3D…</p>
    </div>
  );
}
