import * as React from "react";

export function BrandLogo({ className = "h-5 w-5" }: { className?: string }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox="0 0 256 256"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <defs>
        <mask id="od-orbit-cutout">
          <rect width="256" height="256" fill="#fff" />
          <circle cx="187" cy="69" r="24" fill="#000" />
          <path d="M128 240 L74 186 L92 168 L128 204 L164 168 L182 186 Z" fill="#000" />
          <polygon points="104,226 152,226 128,250" fill="#000" />
        </mask>
      </defs>
      <circle
        cx="128"
        cy="128"
        r="94"
        stroke="currentColor"
        strokeWidth="18"
        mask="url(#od-orbit-cutout)"
      />
      <path
        d="M119 128 H137 V195 L164 168 L177 181 L128 230 L79 181 L92 168 L119 195 Z"
        fill="currentColor"
      />
      <circle cx="187" cy="69" r="14" fill="#2563EB" />
    </svg>
  );
}
