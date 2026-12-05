import type { SportDiagramType } from '../lib/sport-rules'

const LINE = 'var(--primary)'
const MUTED_FILL = 'color-mix(in srgb, var(--primary) 14%, transparent)'
const LABEL_TEXT = 'var(--muted-foreground)'

export function SportDiagram({
  type,
  sportName,
}: {
  type: SportDiagramType
  sportName: string
}) {
  return (
    <div className="rounded-2xl border border-primary/25 bg-primary-soft/45 p-3.5 dark:bg-lane/80">
      <svg
        viewBox="0 0 360 200"
        fill="none"
        role="img"
        aria-label={`Sơ đồ khu vực thi đấu môn ${sportName}`}
        className="block h-auto w-full"
      >
        {renderDiagramContent(type)}
      </svg>
    </div>
  )
}

function renderDiagramContent(type: SportDiagramType) {
  switch (type) {
    case 'soccer':
      return (
        <>
          <rect x="20" y="18" width="320" height="164" rx="4" stroke={LINE} strokeWidth="2" />
          <line x1="180" y1="18" x2="180" y2="182" stroke={LINE} strokeWidth="1.8" />
          <circle cx="180" cy="100" r="28" stroke={LINE} strokeWidth="1.8" />
          <circle cx="180" cy="100" r="3" fill={LINE} />
          <rect x="20" y="54" width="52" height="92" stroke={LINE} strokeWidth="1.8" />
          <rect x="20" y="76" width="18" height="48" stroke={LINE} strokeWidth="1.4" />
          <circle cx="56" cy="100" r="2.5" fill={LINE} />
          <path d="M72 80 A24 24 0 0 1 72 120" stroke={LINE} strokeWidth="1.4" />
          <rect x="288" y="54" width="52" height="92" stroke={LINE} strokeWidth="1.8" />
          <rect x="322" y="76" width="18" height="48" stroke={LINE} strokeWidth="1.4" />
          <circle cx="304" cy="100" r="2.5" fill={LINE} />
          <path d="M288 80 A24 24 0 0 0 288 120" stroke={LINE} strokeWidth="1.4" />
          <text x="180" y="196" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            105 m × 68 m · Vòng cấm 16,5 m · Chấm phạt đền 11 m
          </text>
        </>
      )

    case 'basketball':
      return (
        <>
          <rect x="24" y="20" width="312" height="160" rx="4" stroke={LINE} strokeWidth="2" />
          <line x1="180" y1="20" x2="180" y2="180" stroke={LINE} strokeWidth="1.8" />
          <circle cx="180" cy="100" r="22" stroke={LINE} strokeWidth="1.8" />
          <rect x="24" y="70" width="60" height="60" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.6" />
          <circle cx="84" cy="100" r="20" stroke={LINE} strokeWidth="1.4" strokeDasharray="3 3" />
          <path d="M24 38 H58 A62 62 0 0 1 58 162 H24" stroke={LINE} strokeWidth="1.8" />
          <circle cx="38" cy="100" r="5" stroke={LINE} strokeWidth="2" />
          <rect x="276" y="70" width="60" height="60" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.6" />
          <circle cx="276" cy="100" r="20" stroke={LINE} strokeWidth="1.4" strokeDasharray="3 3" />
          <path d="M336 38 H302 A62 62 0 0 0 302 162 H336" stroke={LINE} strokeWidth="1.8" />
          <circle cx="322" cy="100" r="5" stroke={LINE} strokeWidth="2" />
          <text x="180" y="196" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Sân 28 × 15 m · Vạch 3 điểm 6,75 m · Rổ cao 3,05 m
          </text>
        </>
      )

    case 'volleyball':
      return (
        <>
          <rect x="34" y="28" width="292" height="144" stroke={LINE} strokeWidth="2" />
          <line x1="180" y1="18" x2="180" y2="182" stroke={LINE} strokeWidth="3" />
          <line x1="130" y1="28" x2="130" y2="172" stroke={LINE} strokeWidth="1.6" strokeDasharray="5 3" />
          <line x1="230" y1="28" x2="230" y2="172" stroke={LINE} strokeWidth="1.6" strokeDasharray="5 3" />
          <rect x="130" y="28" width="100" height="144" fill={MUTED_FILL} />
          <text x="155" y="103" textAnchor="middle" fill={LINE} fontSize="11" fontWeight="700">3 m</text>
          <text x="205" y="103" textAnchor="middle" fill={LINE} fontSize="11" fontWeight="700">3 m</text>
          <text x="82" y="103" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">Hàng sau</text>
          <text x="278" y="103" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">Hàng sau</text>
          <text x="180" y="196" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            18 m × 9 m · Lưới giữa · Vùng tấn công 3 m
          </text>
        </>
      )

    case 'baseball':
      return (
        <>
          <path d="M180 176 L58 70 A170 170 0 0 1 302 70 Z" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.8" />
          <polygon points="180,168 232,116 180,64 128,116" fill="none" stroke={LINE} strokeWidth="2" />
          <circle cx="180" cy="118" r="8" fill={LINE} opacity="0.25" stroke={LINE} strokeWidth="1.5" />
          <rect x="175" y="163" width="10" height="10" fill={LINE} />
          <rect x="227" y="111" width="9" height="9" fill={LINE} />
          <rect x="175" y="59" width="9" height="9" fill={LINE} />
          <rect x="123" y="111" width="9" height="9" fill={LINE} />
          <text x="180" y="186" textAnchor="middle" fill={LINE} fontSize="9.5" fontWeight="700">Chốt nhà</text>
          <text x="252" y="119" fill={LABEL_TEXT} fontSize="9.5">Chốt 1</text>
          <text x="180" y="53" textAnchor="middle" fill={LABEL_TEXT} fontSize="9.5">Chốt 2</text>
          <text x="108" y="119" textAnchor="end" fill={LABEL_TEXT} fontSize="9.5">Chốt 3</text>
          <text x="180" y="198" textAnchor="middle" fill={LABEL_TEXT} fontSize="9.5">
            Khoảng cách mỗi chốt: 27,43 m · Gò ném: 18,44 m
          </text>
        </>
      )

    case 'american-football':
      return (
        <>
          <rect x="20" y="26" width="320" height="148" rx="4" stroke={LINE} strokeWidth="2" />
          <rect x="20" y="26" width="36" height="148" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.6" />
          <rect x="304" y="26" width="36" height="148" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.6" />
          {[80, 105, 130, 155, 180, 205, 230, 255, 280].map((x) => (
            <line key={x} x1={x} y1="26" x2={x} y2="174" stroke={LINE} strokeWidth={x === 180 ? 2 : 1} opacity={x === 180 ? 1 : 0.55} />
          ))}
          <text x="38" y="104" textAnchor="middle" fill={LINE} fontSize="9" fontWeight="700" transform="rotate(-90 38 104)">
            END ZONE
          </text>
          <text x="322" y="104" textAnchor="middle" fill={LINE} fontSize="9" fontWeight="700" transform="rotate(90 322 104)">
            END ZONE
          </text>
          <text x="180" y="104" textAnchor="middle" fill={LINE} fontSize="14" fontWeight="700">50</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            100 yard chính + 2 End Zone (10 yard mỗi đầu)
          </text>
        </>
      )

    case 'hockey':
      return (
        <>
          <rect x="22" y="22" width="316" height="156" rx="40" stroke={LINE} strokeWidth="2.2" />
          <line x1="180" y1="22" x2="180" y2="178" stroke="#dc2626" strokeWidth="2" opacity="0.75" />
          <line x1="126" y1="22" x2="126" y2="178" stroke="#2563eb" strokeWidth="2.5" opacity="0.75" />
          <line x1="234" y1="22" x2="234" y2="178" stroke="#2563eb" strokeWidth="2.5" opacity="0.75" />
          <line x1="54" y1="28" x2="54" y2="172" stroke="#dc2626" strokeWidth="1.4" opacity="0.65" />
          <line x1="306" y1="28" x2="306" y2="172" stroke="#dc2626" strokeWidth="1.4" opacity="0.65" />
          <circle cx="180" cy="100" r="22" stroke="#2563eb" strokeWidth="1.5" opacity="0.7" />
          <circle cx="88" cy="64" r="16" stroke="#dc2626" strokeWidth="1.2" opacity="0.55" />
          <circle cx="88" cy="136" r="16" stroke="#dc2626" strokeWidth="1.2" opacity="0.55" />
          <circle cx="272" cy="64" r="16" stroke="#dc2626" strokeWidth="1.2" opacity="0.55" />
          <circle cx="272" cy="136" r="16" stroke="#dc2626" strokeWidth="1.2" opacity="0.55" />
          <path d="M54 88 A12 12 0 0 1 54 112" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.6" />
          <path d="M306 88 A12 12 0 0 0 306 112" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.6" />
          <text x="180" y="195" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Sân băng 60 × 30 m · 2 vạch xanh (Việt vị) · Goal Crease
          </text>
        </>
      )

    case 'field-hockey':
      return (
        <>
          <rect x="24" y="20" width="312" height="160" rx="4" stroke={LINE} strokeWidth="2" />
          <line x1="180" y1="20" x2="180" y2="180" stroke={LINE} strokeWidth="1.8" />
          <line x1="102" y1="20" x2="102" y2="180" stroke={LINE} strokeWidth="1.3" strokeDasharray="4 3" />
          <line x1="258" y1="20" x2="258" y2="180" stroke={LINE} strokeWidth="1.3" strokeDasharray="4 3" />
          <path d="M24 52 A48 48 0 0 1 24 148" fill={MUTED_FILL} stroke={LINE} strokeWidth="2" />
          <path d="M336 52 A48 48 0 0 0 336 148" fill={MUTED_FILL} stroke={LINE} strokeWidth="2" />
          <text x="48" y="104" textAnchor="middle" fill={LINE} fontSize="11" fontWeight="700">D</text>
          <text x="312" y="104" textAnchor="middle" fill={LINE} fontSize="11" fontWeight="700">D</text>
          <text x="180" y="196" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            91,4 × 55 m · Chỉ ghi bàn khi chạm bóng trong vòng D (14,63 m)
          </text>
        </>
      )

    case 'polo':
      return (
        <>
          <rect x="18" y="26" width="324" height="148" rx="4" stroke={LINE} strokeWidth="2" />
          <line x1="180" y1="26" x2="180" y2="174" stroke={LINE} strokeWidth="1.5" strokeDasharray="5 4" />
          <line x1="78" y1="26" x2="78" y2="174" stroke={LINE} strokeWidth="1" opacity="0.5" />
          <line x1="282" y1="26" x2="282" y2="174" stroke={LINE} strokeWidth="1" opacity="0.5" />
          <line x1="18" y1="86" x2="18" y2="114" stroke={LINE} strokeWidth="5" />
          <line x1="342" y1="86" x2="342" y2="114" stroke={LINE} strokeWidth="5" />
          <path d="M90 120 L270 80" stroke={LINE} strokeWidth="2" strokeDasharray="6 4" />
          <circle cx="270" cy="80" r="4" fill={LINE} />
          <text x="180" y="114" textAnchor="middle" fill={LINE} fontSize="10" fontWeight="700">
            Đường bóng (Line of the Ball)
          </text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Sân cực lớn 275 × 146 m · Cột gôn rộng 7,3 m · Đổi sân sau mỗi bàn
          </text>
        </>
      )

    case 'boxing':
      return (
        <>
          <rect x="92" y="18" width="176" height="156" rx="8" fill={MUTED_FILL} stroke={LINE} strokeWidth="2.5" />
          <rect x="104" y="30" width="152" height="132" stroke={LINE} strokeWidth="1.4" strokeDasharray="4 3" />
          <circle cx="98" cy="24" r="7" fill="#dc2626" />
          <circle cx="262" cy="168" r="7" fill="#2563eb" />
          <circle cx="262" cy="24" r="6" fill="var(--card)" stroke={LINE} strokeWidth="1.5" />
          <circle cx="98" cy="168" r="6" fill="var(--card)" stroke={LINE} strokeWidth="1.5" />
          <text x="72" y="28" textAnchor="end" fill="#dc2626" fontSize="10" fontWeight="700">Góc Đỏ</text>
          <text x="288" y="172" fill="#2563eb" fontSize="10" fontWeight="700">Góc Xanh</text>
          <text x="180" y="100" textAnchor="middle" fill={LINE} fontSize="12" fontWeight="700">6,1 m × 6,1 m</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Võ đài 4 dây căng · 2 góc trung lập trắng
          </text>
        </>
      )

    case 'wrestling':
      return (
        <>
          <rect x="86" y="14" width="188" height="164" rx="6" stroke={LINE} strokeWidth="1.8" />
          <circle cx="180" cy="96" r="68" fill={MUTED_FILL} stroke="#ea580c" strokeWidth="8" opacity="0.8" />
          <circle cx="180" cy="96" r="56" fill="var(--card)" stroke={LINE} strokeWidth="1.6" />
          <circle cx="180" cy="96" r="10" stroke={LINE} strokeWidth="1.6" />
          <text x="180" y="100" textAnchor="middle" fill={LINE} fontSize="9" fontWeight="700">Ø 9m</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Vòng tròn thi đấu Ø 9 m · Vùng đỏ cảnh báo Step-out rộng 1 m
          </text>
        </>
      )

    case 'roller-derby':
      return (
        <>
          <rect x="34" y="22" width="292" height="150" rx="75" fill={MUTED_FILL} stroke={LINE} strokeWidth="2" />
          <rect x="82" y="54" width="196" height="86" rx="43" fill="var(--card)" stroke={LINE} strokeWidth="1.8" />
          <line x1="210" y1="140" x2="210" y2="172" stroke={LINE} strokeWidth="2.5" />
          <line x1="150" y1="140" x2="150" y2="172" stroke={LINE} strokeWidth="2" strokeDasharray="3 2" />
          <path d="M206 38 H160 M167 33 L158 38 L167 43" stroke={LINE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M158 156 H202 M195 151 L204 156 L195 161" stroke={LINE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
          <text x="180" y="101" textAnchor="middle" fill={LINE} fontSize="11" fontWeight="700">↺ Ngược chiều kim đồng hồ</text>
          <text x="210" y="186" textAnchor="middle" fill={LABEL_TEXT} fontSize="9">Vạch Pivot</text>
          <text x="148" y="186" textAnchor="middle" fill={LABEL_TEXT} fontSize="9">Vạch Jammer</text>
        </>
      )

    case 'f1':
      return (
        <>
          <path
            d="M60 142 C30 142 30 56 88 52 L175 46 C225 44 230 92 268 84 C312 74 334 106 312 138 C292 166 235 150 198 144 Z"
            fill="none"
            stroke={LINE}
            strokeWidth="14"
            opacity="0.22"
          />
          <path
            d="M60 142 C30 142 30 56 88 52 L175 46 C225 44 230 92 268 84 C312 74 334 106 312 138 C292 166 235 150 198 144 Z"
            fill="none"
            stroke={LINE}
            strokeWidth="2.5"
          />
          <path d="M98 142 L180 142" stroke="#f59e0b" strokeWidth="4" strokeDasharray="5 3" />
          <rect x="115" y="154" width="60" height="12" rx="4" stroke={LINE} strokeWidth="1.3" strokeDasharray="3 2" />
          <text x="145" y="163" textAnchor="middle" fill={LABEL_TEXT} fontSize="8.5">Pit Lane</text>
          <text x="135" y="38" textAnchor="middle" fill={LINE} fontSize="10" fontWeight="700">Vùng DRS (cách &lt; 1s)</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Đường đua Grand Prix ~305 km · Bắt buộc ≥ 1 Pit Stop khi khô
          </text>
        </>
      )

    case 'canoe':
      return (
        <>
          <path d="M24 55 Q100 32 180 95 T336 135" stroke={LINE} strokeWidth="26" opacity="0.16" strokeLinecap="round" />
          <path d="M24 55 Q100 32 180 95 T336 135" stroke={LINE} strokeWidth="2" strokeDasharray="6 4" />
          <g stroke="#16a34a" strokeWidth="3">
            <line x1="90" y1="36" x2="90" y2="62" />
            <line x1="112" y1="36" x2="112" y2="62" />
          </g>
          <g stroke="#dc2626" strokeWidth="3">
            <line x1="175" y1="78" x2="175" y2="108" />
            <line x1="198" y1="78" x2="198" y2="108" />
          </g>
          <g stroke="#16a34a" strokeWidth="3">
            <line x1="265" y1="114" x2="265" y2="144" />
            <line x1="288" y1="114" x2="288" y2="144" />
          </g>
          <text x="101" y="28" textAnchor="middle" fill="#16a34a" fontSize="9.5" fontWeight="700">Cổng Xanh (Xuôi ↓)</text>
          <text x="186" y="70" textAnchor="middle" fill="#dc2626" fontSize="9.5" fontWeight="700">Cổng Đỏ (Ngược ↑)</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Kênh nước xiết 250–300 m · 18–25 cổng · Chạm +2s, Bỏ +50s
          </text>
        </>
      )

    case 'swimming':
      return (
        <>
          <rect x="24" y="24" width="312" height="148" rx="4" fill={MUTED_FILL} stroke={LINE} strokeWidth="2" />
          {[48, 73, 98, 123, 148].map((y) => (
            <line key={y} x1="24" y1={y} x2="336" y2={y} stroke={LINE} strokeWidth="1.2" strokeDasharray="6 3" />
          ))}
          <line x1="116" y1="24" x2="116" y2="172" stroke="#dc2626" strokeWidth="1.8" strokeDasharray="4 3" />
          <line x1="56" y1="24" x2="56" y2="172" stroke={LINE} strokeWidth="1.5" />
          <line x1="304" y1="24" x2="304" y2="172" stroke={LINE} strokeWidth="1.5" />
          <text x="116" y="18" textAnchor="middle" fill="#dc2626" fontSize="9.5" fontWeight="700">Mốc lặn 15 m</text>
          <text x="56" y="18" textAnchor="middle" fill={LABEL_TEXT} fontSize="9">Cờ 5 m</text>
          <text x="304" y="18" textAnchor="middle" fill={LABEL_TEXT} fontSize="9">Cờ 5 m</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Hồ bơi chuẩn Olympic 50 m · Phao phân làn · Bảng cảm ứng 2 đầu
          </text>
        </>
      )

    case 'tennis':
      return (
        <>
          <rect x="30" y="24" width="300" height="150" stroke={LINE} strokeWidth="2" />
          <line x1="30" y1="42" x2="330" y2="42" stroke={LINE} strokeWidth="1.4" />
          <line x1="30" y1="156" x2="330" y2="156" stroke={LINE} strokeWidth="1.4" />
          <line x1="180" y1="18" x2="180" y2="180" stroke={LINE} strokeWidth="2.8" />
          <line x1="100" y1="42" x2="100" y2="156" stroke={LINE} strokeWidth="1.5" />
          <line x1="260" y1="42" x2="260" y2="156" stroke={LINE} strokeWidth="1.5" />
          <line x1="100" y1="99" x2="260" y2="99" stroke={LINE} strokeWidth="1.5" />
          <rect x="100" y="42" width="160" height="114" fill={MUTED_FILL} opacity="0.7" />
          <text x="140" y="74" textAnchor="middle" fill={LINE} fontSize="9.5" fontWeight="700">Ô giao bóng</text>
          <text x="220" y="130" textAnchor="middle" fill={LINE} fontSize="9.5" fontWeight="700">Ô giao bóng</text>
          <text x="180" y="195" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            23,77 m × 8,23 m (đơn) / 10,97 m (đôi) · Chạm vạch = Trong sân
          </text>
        </>
      )

    case 'archery':
      return (
        <>
          <circle cx="180" cy="94" r="76" fill="#ffffff" stroke={LINE} strokeWidth="1.5" />
          <circle cx="180" cy="94" r="61" fill="#1e293b" />
          <circle cx="180" cy="94" r="46" fill="#0284c7" />
          <circle cx="180" cy="94" r="31" fill="#dc2626" />
          <circle cx="180" cy="94" r="16" fill="#facc15" />
          <circle cx="180" cy="94" r="5" fill="none" stroke="#92400e" strokeWidth="1" />
          <text x="180" y="97" textAnchor="middle" fill="#78350f" fontSize="8.5" fontWeight="800">10</text>
          <text x="272" y="48" fill={LABEL_TEXT} fontSize="10">Vàng: 10–9đ</text>
          <text x="272" y="66" fill={LABEL_TEXT} fontSize="10">Đỏ: 8–7đ</text>
          <text x="272" y="84" fill={LABEL_TEXT} fontSize="10">Xanh: 6–5đ</text>
          <text x="272" y="102" fill={LABEL_TEXT} fontSize="10">Đen: 4–3đ</text>
          <text x="272" y="120" fill={LABEL_TEXT} fontSize="10">Trắng: 2–1đ</text>
          <text x="180" y="193" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Bia chuẩn Olympic Ø 122 cm · Cự ly bắn 70 m
          </text>
        </>
      )

    case 'golf':
      return (
        <>
          <path
            d="M40 130 C90 110 150 65 250 72 C295 75 322 92 315 120 C306 146 250 142 195 135 C120 128 80 155 40 130 Z"
            fill={MUTED_FILL}
            stroke={LINE}
            strokeWidth="1.8"
          />
          <rect x="34" y="118" width="24" height="22" rx="4" fill={LINE} opacity="0.35" stroke={LINE} strokeWidth="1.5" />
          <ellipse cx="282" cy="104" rx="28" ry="20" fill={LINE} opacity="0.3" stroke={LINE} strokeWidth="2" />
          <line x1="286" y1="104" x2="286" y2="66" stroke={LINE} strokeWidth="2" />
          <polygon points="286,66 306,74 286,82" fill="#dc2626" />
          <ellipse cx="225" cy="144" rx="20" ry="10" fill="#fde68a" stroke="#d97706" strokeWidth="1.2" />
          <text x="46" y="156" textAnchor="middle" fill={LABEL_TEXT} fontSize="9.5">Tee Box</text>
          <text x="152" y="96" textAnchor="middle" fill={LINE} fontSize="10" fontWeight="700">Fairway</text>
          <text x="225" y="168" textAnchor="middle" fill={LABEL_TEXT} fontSize="9">Bunker (Cát)</text>
          <text x="282" y="138" textAnchor="middle" fill={LINE} fontSize="9.5" fontWeight="700">Green</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            18 lỗ (Par 3 / 4 / 5) · Tổng số gậy ít nhất chiến thắng
          </text>
        </>
      )

    case 'high-jump':
      return (
        <>
          <rect x="190" y="28" width="136" height="82" rx="10" fill={MUTED_FILL} stroke={LINE} strokeWidth="2" />
          <line x1="184" y1="24" x2="184" y2="114" stroke="#dc2626" strokeWidth="3" />
          <circle cx="184" cy="24" r="4" fill={LINE} />
          <circle cx="184" cy="114" r="4" fill={LINE} />
          <path d="M46 164 L115 148 Q166 132 174 74" stroke={LINE} strokeWidth="2.2" strokeDasharray="5 4" />
          <circle cx="172" cy="80" r="5" fill={LINE} />
          <text x="258" y="73" textAnchor="middle" fill={LINE} fontSize="11" fontWeight="700">Đệm hạ cánh</text>
          <text x="108" y="136" textAnchor="middle" fill={LABEL_TEXT} fontSize="9.5">Chạy đà chữ J</text>
          <text x="155" y="58" textAnchor="end" fill="#dc2626" fontSize="9.5" fontWeight="700">Xà ngang 4 m</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Giậm nhảy 1 chân · Tối đa 3 lượt/mức xà · Không làm rơi xà
          </text>
        </>
      )

    case 'skating':
      return (
        <>
          <rect x="28" y="22" width="304" height="150" rx="44" fill={MUTED_FILL} stroke={LINE} strokeWidth="2" />
          <path d="M72 134 C112 62 165 148 215 74 C245 112 278 134 292 84" stroke={LINE} strokeWidth="2" strokeDasharray="5 4" />
          <circle cx="115" cy="84" r="9" stroke={LINE} strokeWidth="1.6" />
          <circle cx="215" cy="76" r="9" stroke={LINE} strokeWidth="1.6" />
          <circle cx="268" cy="116" r="13" stroke={LINE} strokeWidth="1.6" strokeDasharray="2 2" />
          <text x="115" y="54" textAnchor="middle" fill={LINE} fontSize="9.5" fontWeight="700">Nhảy xoay</text>
          <text x="215" y="48" textAnchor="middle" fill={LINE} fontSize="9.5" fontWeight="700">Tổ hợp nhảy</text>
          <text x="268" y="148" textAnchor="middle" fill={LINE} fontSize="9.5" fontWeight="700">Spin</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Sân băng 60 × 30 m · Chấm điểm TES + PCS (Hệ thống IJS)
          </text>
        </>
      )

    case 'uneven-bars':
      return (
        <>
          <line x1="40" y1="166" x2="320" y2="166" stroke={LINE} strokeWidth="2.5" />
          <rect x="70" y="156" width="220" height="10" rx="3" fill={MUTED_FILL} stroke={LINE} strokeWidth="1.2" />
          <line x1="114" y1="156" x2="114" y2="44" stroke={LINE} strokeWidth="4" />
          <line x1="236" y1="156" x2="236" y2="88" stroke={LINE} strokeWidth="4" />
          <circle cx="114" cy="44" r="6" fill={LINE} />
          <circle cx="236" cy="88" r="6" fill={LINE} />
          <line x1="114" y1="44" x2="66" y2="156" stroke={LINE} strokeWidth="1.2" strokeDasharray="4 3" />
          <line x1="236" y1="88" x2="288" y2="156" stroke={LINE} strokeWidth="1.2" strokeDasharray="4 3" />
          <path d="M120 44 Q175 18 230 84" stroke="#f59e0b" strokeWidth="2" strokeDasharray="4 3" />
          <line x1="122" y1="124" x2="228" y2="124" stroke={LABEL_TEXT} strokeWidth="1" strokeDasharray="2 2" />
          <text x="114" y="28" textAnchor="middle" fill={LINE} fontSize="10" fontWeight="700">Xà cao ~2,50 m</text>
          <text x="248" y="74" fill={LINE} fontSize="10" fontWeight="700">Xà thấp ~1,70 m</text>
          <text x="175" y="140" textAnchor="middle" fill={LABEL_TEXT} fontSize="9.5">1,30–1,80 m</text>
          <text x="180" y="194" textAnchor="middle" fill={LABEL_TEXT} fontSize="10">
            Mặt cắt ngang khung xà lệch · Quỹ đạo chuyển xà &amp; buông tay
          </text>
        </>
      )
  }
}
