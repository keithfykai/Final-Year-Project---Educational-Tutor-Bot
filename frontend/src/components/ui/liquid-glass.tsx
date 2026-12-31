'use client';

import { useEffect, useId, useRef, useState, type CSSProperties, type HTMLAttributes } from 'react';
import { cn } from '@/lib/utils';

type Size = { w: number; h: number };

/**
 * Displacement map for a rounded slab: red encodes horizontal shift, blue
 * vertical. The blurred grey centre is neutral, so only the edges bend light.
 */
function lensMap({ w, h }: Size, radius: number, depth: number) {
  const r = Math.min(radius, h / 2, w / 2);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}">
<defs>
<linearGradient id="x"><stop offset="0" stop-color="#f00"/><stop offset="1" stop-color="#000"/></linearGradient>
<linearGradient id="y" x2="0" y2="1"><stop offset="0" stop-color="#00f"/><stop offset="1" stop-color="#000"/></linearGradient>
<filter id="b"><feGaussianBlur stdDeviation="${depth / 2}"/></filter>
</defs>
<rect width="${w}" height="${h}" fill="#000"/>
<rect width="${w}" height="${h}" rx="${r}" fill="url(#x)"/>
<rect width="${w}" height="${h}" rx="${r}" fill="url(#y)" style="mix-blend-mode:screen"/>
<rect x="${depth}" y="${depth}" width="${Math.max(0, w - depth * 2)}" height="${Math.max(0, h - depth * 2)}" rx="${Math.max(0, r - depth)}" fill="#800080" filter="url(#b)"/>
</svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

/** Only Chromium renders SVG filters in backdrop-filter; others claim support but drop the blur. */
function supportsLens() {
  const brands = (navigator as Navigator & { userAgentData?: { brands: { brand: string }[] } }).userAgentData?.brands;
  return !!brands?.some((b) => b.brand === 'Chromium');
}

/**
 * A floating glass slab for controls. Refracts the page at its edges in
 * Chromium and falls back to the frosted `.glass` material elsewhere.
 */
export function LiquidGlass({
  radius = 28,
  className,
  style,
  children,
  ...rest
}: HTMLAttributes<HTMLDivElement> & { radius?: number }) {
  const ref = useRef<HTMLDivElement>(null);
  const id = `lens-${useId().replace(/[^a-zA-Z0-9]/g, '')}`;
  const [size, setSize] = useState<Size | null>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el || !supportsLens()) return;
    if (window.matchMedia('(prefers-reduced-transparency: reduce)').matches) return;
    const ro = new ResizeObserver(() => {
      const w = Math.round(el.offsetWidth);
      const h = Math.round(el.offsetHeight);
      setSize((prev) => (!w || !h || (prev?.w === w && prev?.h === h) ? prev : { w, h }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const vars = {
    '--r': `${radius}px`,
    ...(size ? { '--lens': `url(#${id})`, '--glass-blur': '7px' } : {}),
    ...style,
  } as CSSProperties;

  return (
    <div ref={ref} className={cn('glass', className)} style={vars} {...rest}>
      {size && (
        <svg aria-hidden width="0" height="0" className="pointer-events-none absolute">
          <filter id={id} x="0" y="0" width={size.w} height={size.h} filterUnits="userSpaceOnUse" primitiveUnits="userSpaceOnUse" colorInterpolationFilters="sRGB">
            <feImage href={lensMap(size, radius, 14)} x="0" y="0" width={size.w} height={size.h} result="map" />
            <feDisplacementMap in="SourceGraphic" in2="map" scale={-46} xChannelSelector="R" yChannelSelector="B" />
          </filter>
        </svg>
      )}
      {children}
    </div>
  );
}
