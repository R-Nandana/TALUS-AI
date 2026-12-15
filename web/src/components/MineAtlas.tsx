export default function MineAtlas() {
  return (
    <svg className="mine-atlas" viewBox="0 0 480 300" aria-hidden="true">
      <defs>
        <linearGradient id="rock">
          <stop stopColor="#fca665" />
          <stop offset=".42" stopColor="#b25343" />
          <stop offset="1" stopColor="#502c61" />
        </linearGradient>
        <pattern id="survey" width="24" height="24" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#b4b7ff" opacity=".42" />
        </pattern>
      </defs>
      <rect width="480" height="300" fill="url(#survey)" />
      <g transform="translate(240 148) rotate(-12)">
        <ellipse rx="231" ry="126" fill="none" stroke="#aaaaff" strokeDasharray="3 7" opacity=".65"/>
        <circle cx="0" cy="-126" r="4" fill="#ffd298"/>
        {Array.from({length: 12}, (_, i) => (
          <g key={i} transform={`translate(${i * 2} ${i * 2}) scale(${1 - i * .078})`}>
            <path d="M-205 0 Q-202 -53 -119 -80 L-31 -108 Q30 -122 106 -83 L185 -37 Q224 -9 181 40 L122 85 Q88 108 2 105 L-114 86 Q-207 60 -205 0Z"
              stroke="#ffd19e" strokeWidth="1.5" fill="url(#rock)" />
            <ellipse cy="-2" rx="190" ry="92" fill="#160f2e" opacity={.25 + i * .05}/>
          </g>
        ))}
      </g>
    </svg>
  );
}
