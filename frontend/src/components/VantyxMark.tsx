export function VantyxMark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="64" height="64" rx="14" fill="#121215" />
      <rect
        x="1"
        y="1"
        width="62"
        height="62"
        rx="13"
        stroke="#222228"
        strokeWidth="2"
      />
      <rect x="15" y="13" width="34" height="2.5" rx="1.25" fill="#FF2E4C" />
      <path
        d="M15 20H24L32 42.5L40 20H49L36 51H28L15 20Z"
        fill="#FAFAFA"
      />
      <path d="M28 51L32 42.5L36 51H28Z" fill="#FF2E4C" />
    </svg>
  );
}
