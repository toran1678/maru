export function MaruLogo({ size = 36 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      fill="none"
      aria-hidden="true"
      className="shrink-0"
    >
      <rect width="40" height="40" rx="10" fill="#B84A24" />
      <path
        d="M8.5 19.2 20 10.5l11.5 8.7"
        stroke="#F6F3EC"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M12.5 18.5V29h15V18.5"
        stroke="#F6F3EC"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <path
        d="M10 29.2h20"
        stroke="#F6F3EC"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </svg>
  );
}

