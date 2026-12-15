export function Logo({ size = 32, light = false }: { size?: number; light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2 font-bold tracking-tight" style={{ fontSize: size * 0.62 }}>
      <svg width={size} height={size} viewBox="0 0 40 40" aria-hidden="true">
        <circle cx="20" cy="20" r="19" fill={light ? "white" : "#0F5C5C"} />
        <path d="M6 22h7l3-7 5 14 4-10 2 3h7" fill="none" stroke={light ? "#0F5C5C" : "#F2994A"} strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <span className={light ? "text-white" : "text-teal-800"}>Kinora</span>
    </span>
  );
}
