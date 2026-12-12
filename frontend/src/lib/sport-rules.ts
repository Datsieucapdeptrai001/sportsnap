/**
 * Official rules, scoring, fouls, glossary, visual cues, and quick quiz data
 * for all 20 SportSnap classes in backend/models/labels.json.
 *
 * Pure data + pure helper functions (no DOM, no React) so everything is unit-testable.
 */

export type SportRuleCategory = 'team' | 'combat-speed' | 'individual'

export type SportFoulSeverity = 'danger' | 'warn' | 'muted'

export type SportDiagramType =
  | 'soccer'
  | 'basketball'
  | 'volleyball'
  | 'baseball'
  | 'american-football'
  | 'hockey'
  | 'field-hockey'
  | 'polo'
  | 'boxing'
  | 'wrestling'
  | 'roller-derby'
  | 'f1'
  | 'canoe'
  | 'swimming'
  | 'tennis'
  | 'archery'
  | 'golf'
  | 'high-jump'
  | 'skating'
  | 'uneven-bars'

export interface SportScoringItem {
  label: string
  value: string
  desc: string
}

export interface SportRuleItem {
  title: string
  desc: string
}

export interface SportFoulItem {
  name: string
  severity: SportFoulSeverity
  desc: string
}

export interface SportGlossaryItem {
  term: string
  def: string
}

export interface SportQuizQuestion {
  q: string
  options: readonly [string, string, string]
  answer: 0 | 1 | 2
  explain: string
}

export interface SportRuleFacts {
  players: string
  duration: string
  venue: string
  equipment: string
}

export interface SportRule {
  /** Exact API / training label from backend/models/labels.json. */
  key: string
  name: string
  icon: string
  category: SportRuleCategory
  catLabel: string
  federation: string
  summary: string
  facts: SportRuleFacts
  scoring: readonly SportScoringItem[]
  objective: string
  rules: readonly SportRuleItem[]
  fouls: readonly SportFoulItem[]
  glossary: readonly SportGlossaryItem[]
  aiCues: string
  confusedWith: readonly string[]
  diagramType: SportDiagramType
  diagramLegend: readonly string[]
  quiz: readonly SportQuizQuestion[]
}

export interface SportRuleCategoryOption {
  id: SportRuleCategory | 'all'
  label: string
}

export interface SportComparePreset {
  a: string
  b: string
  label: string
}

export const SPORT_RULE_CATEGORIES: readonly SportRuleCategoryOption[] = [
  { id: 'all', label: 'Tất cả' },
  { id: 'team', label: 'Đồng đội & Bóng' },
  { id: 'combat-speed', label: 'Đối kháng & Tốc độ' },
  { id: 'individual', label: 'Cá nhân & Kỹ thuật' },
]

export const SPORT_RULE_ALIASES: Readonly<Record<string, string>> = {
  football: 'american football',
}

export const COMPARE_PRESETS: readonly SportComparePreset[] = [
  { a: 'hockey', b: 'field hockey', label: 'Hockey băng vs Hockey cỏ' },
  { a: 'soccer', b: 'american football', label: 'Bóng đá vs Bóng bầu dục Mỹ' },
  { a: 'basketball', b: 'volleyball', label: 'Bóng rổ vs Bóng chuyền' },
  { a: 'figure skating women', b: 'roller derby', label: 'Trượt băng vs Trượt patin' },
  { a: 'boxing', b: 'olympic wrestling', label: 'Quyền anh vs Đấu vật' },
]

export const SPORT_RULES: readonly SportRule[] = [
  {
    key: 'soccer',
    name: 'Bóng đá',
    icon: '⚽',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'FIFA',
    summary: 'Hai đội 11 người tranh tài đưa bóng vào khung thành đối phương chủ yếu bằng chân, đầu và thân trên.',
    facts: {
      players: '11 vs 11 (1 thủ môn)',
      duration: '2 hiệp × 45 phút',
      venue: 'Sân cỏ 105 × 68 m',
      equipment: 'Bóng tròn size 5, giày đinh',
    },
    scoring: [
      { label: 'Bàn thắng', value: '+1 bàn', desc: 'Toàn bộ quả bóng vượt qua vạch vôi khung thành' },
      { label: 'Thắng / Hòa', value: '3đ / 1đ', desc: 'Cách tính điểm vòng bảng giải đấu' },
    ],
    objective: 'Đưa bóng vào lưới đối phương nhiều lần hơn trong 90 phút thi đấu chính thức. Chỉ thủ môn được phép dùng tay khi đứng trong khu vực 16m50 của đội nhà.',
    rules: [
      { title: 'Không dùng tay chơi bóng', desc: 'Cầu thủ ngoài thủ môn trong vòng cấm không được cố ý chạm bóng bằng tay hoặc cánh tay.' },
      { title: 'Luật Việt vị (Offside)', desc: 'Cầu thủ tấn công ở phần sân đối phương không được đứng gần đường biên ngang hơn bóng và cầu thủ phòng ngự áp chót tại thời điểm đồng đội chuyền bóng.' },
      { title: 'Bóng ngoài cuộc & tái khởi động', desc: 'Bóng đi hết biên dọc → ném biên; biên ngang chạm hậu vệ → phạt góc; chạm tiền đạo → phát bóng lên.' },
      { title: 'Phạt đền (Penalty 11m)', desc: 'Lỗi trực tiếp của đội phòng ngự xảy ra bên trong vòng cấm địa 16m50 dẫn đến quả sút phạt đền 1 đấu 1.' },
      { title: 'Thay người & bù giờ', desc: 'Mỗi đội được thay tối đa 5 cầu thủ trong 3 lượt dừng trận (chuẩn FIFA hiện hành).' },
    ],
    fouls: [
      { name: 'Thẻ vàng (Cảnh cáo)', severity: 'warn', desc: 'Phạm lỗi phi thể thao, kéo áo, câu giờ, phản ứng trọng tài hoặc cởi áo ăn mừng.' },
      { name: 'Thẻ đỏ (Truất quyền)', severity: 'danger', desc: '2 thẻ vàng, vào bóng ác ý, bạo lực hoặc dùng tay cản bàn thắng rõ ràng (DOGSO).' },
      { name: 'Đá phạt gián tiếp', severity: 'muted', desc: 'Chơi bóng nguy hiểm, thủ môn bắt bóng từ đường chuyền chân cố ý về của đồng đội.' },
    ],
    glossary: [
      { term: 'Việt vị (Offside)', def: 'Vị trí đứng bất hợp lệ phía sau hàng thủ đối phương khi đồng đội chuyền bóng.' },
      { term: 'Vòng cấm (16m50)', def: 'Khu vực chữ nhật trước khung thành, nơi thủ môn được bắt bóng bằng tay.' },
      { term: 'VAR', def: 'Trợ lý trọng tài video kiểm tra bàn thắng, phạt đền, thẻ đỏ trực tiếp.' },
      { term: 'Hat-trick', def: 'Một cầu thủ ghi 3 bàn thắng trong cùng một trận đấu.' },
    ],
    aiCues: 'Quả bóng tròn họa tiết trắng-đen/màu sáng, sân cỏ xanh kẻ vạch trắng rộng, khung thành lưới chữ nhật, cầu thủ mang giày đinh và tất cao ống đồng (không đội mũ bảo hiểm như bóng bầu dục Mỹ).',
    confusedWith: ['american football', 'field hockey', 'polo'],
    diagramType: 'soccer',
    diagramLegend: ['Sân chuẩn: 105 × 68 m', 'Vòng cấm: 40,3 × 16,5 m', 'Chấm phạt đền: 11 m', 'Khung thành: 7,32 × 2,44 m'],
    quiz: [
      {
        q: 'Một cầu thủ nhận bóng trực tiếp từ quả ném biên ở vị trí đứng sau hậu vệ cuối cùng có bị thổi việt vị không?',
        options: ['Có, luôn bị thổi việt vị', 'Không, luật việt vị không áp dụng cho ném biên, phạt góc và phát bóng lên', 'Chỉ bị thổi nếu ở trong vòng 16m50'],
        answer: 1,
        explain: 'Theo Luật 11 của FIFA, cầu thủ không thể bị việt vị nếu nhận bóng trực tiếp từ quả phát bóng lên, ném biên hoặc phạt góc.',
      },
      {
        q: 'Khoảng cách từ chấm phạt đền đến vạch khung thành là bao nhiêu?',
        options: ['9,15 m', '11 m', '16,5 m'],
        answer: 1,
        explain: 'Chấm phạt đền nằm cách chính giữa đường cầu môn đúng 11 m (12 yard).',
      },
    ],
  },
  {
    key: 'basketball',
    name: 'Bóng rổ',
    icon: '🏀',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'FIBA / NBA',
    summary: 'Hai đội 5 người dẫn bóng, chuyền và ném bóng vào rổ cao 3,05 m trong giới hạn đồng hồ tấn công 24 giây.',
    facts: {
      players: '5 vs 5 trên sân',
      duration: '4 hiệp × 10 phút (FIBA)',
      venue: 'Sân gỗ 28 × 15 m',
      equipment: 'Bóng cam rãnh đen, rổ 3,05 m',
    },
    scoring: [
      { label: 'Ném phạt', value: '+1 điểm', desc: 'Thực hiện tại vạch ném phạt không bị kèm' },
      { label: 'Trong vòng 3đ', value: '+2 điểm', desc: 'Lên rổ, úp rổ hoặc ném trung bình' },
      { label: 'Ngoài vạch 3đ', value: '+3 điểm', desc: 'Từ ngoài cung 6,75 m (FIBA) / 7,24 m (NBA)' },
    ],
    objective: 'Ghi nhiều điểm hơn đối thủ bằng cách đưa bóng lọt qua vành rổ từ trên xuống dưới. Bóng chỉ được di chuyển bằng cách nhồi bóng (dribble) hoặc chuyền cho đồng đội.',
    rules: [
      { title: 'Đồng hồ tấn công 24 giây', desc: 'Đội kiểm soát bóng phải thực hiện cú ném chạm vành rổ trong vòng 24 giây, nếu không sẽ mất quyền kiểm soát.' },
      { title: 'Luật 8 giây qua nửa sân', desc: 'Đội tấn công phải đưa bóng từ sân nhà sang phần sân đối phương trong tối đa 8 giây và không được đưa ngược lại (Backcourt).' },
      { title: 'Cấm chạy bước (Traveling)', desc: 'Khi cầm bóng dừng lại, cầu thủ chỉ được bước tối đa 2 bước theo nhịp lên rổ hoặc xoay quanh 1 chân trụ cố định.' },
      { title: 'Cấm nhồi bóng hai lần (Double Dribble)', desc: 'Đã ngừng nhồi và giữ bóng bằng hai tay thì không được nhồi tiếp mà phải chuyền hoặc ném.' },
      { title: 'Luật 3 giây khu vực hình thang', desc: 'Cầu thủ tấn công không được đứng liên tục quá 3 giây trong khu vực sơn (Paint) dưới rổ đối phương.' },
    ],
    fouls: [
      { name: 'Lỗi cá nhân (Personal Foul)', severity: 'warn', desc: 'Đẩy, kéo tay, chặn người trái luật. Đủ 5 lỗi (FIBA) hoặc 6 lỗi (NBA) bị truất quyền thi đấu.' },
      { name: 'Lỗi đồng đội (Team Bonus)', severity: 'warn', desc: 'Từ lỗi đồng đội thứ 5 trong cùng 1 hiệp, mọi lỗi tiếp theo đều thưởng 2 quả ném phạt.' },
      { name: 'Lỗi phản thể thao / Kỹ thuật', severity: 'danger', desc: 'Phạm lỗi nguy hiểm không nhằm vào bóng hoặc tranh cãi trọng tài → đối phương ném phạt + giữ quyền kiểm soát bóng.' },
    ],
    glossary: [
      { term: 'Double Dribble', def: 'Nhồi bóng bằng cả 2 tay cùng lúc hoặc ngừng rồi nhồi lại.' },
      { term: 'Rebound', def: 'Bắt bóng bật ra từ bảng rổ hoặc vành rổ sau một cú ném trượt.' },
      { term: 'Alley-oop', def: 'Đường chuyền bổng gần rổ để đồng đội bật nhảy bắt bóng và úp rổ trên không.' },
      { term: 'Goaltending', def: 'Chặn bóng trái luật khi bóng đang trên đà rơi xuống vành rổ.' },
    ],
    aiCues: 'Sân sàn gỗ bóng có vạch cung 3 điểm và hình thang dưới rổ, bảng rổ kính trong suốt kèm vành sắt cam và lưới trắng, cầu thủ mặc áo sát nách cầm bóng cam đặc trưng.',
    confusedWith: ['volleyball', 'american football'],
    diagramType: 'basketball',
    diagramLegend: ['Sân FIBA: 28 × 15 m', 'Cung 3 điểm: 6,75 m', 'Chiều cao vành rổ: 3,05 m', 'Đồng hồ tấn công: 24 giây'],
    quiz: [
      {
        q: 'Theo luật FIBA, một cầu thủ phạm bao nhiêu lỗi cá nhân sẽ bị truất quyền thi đấu trong trận đó?',
        options: ['4 lỗi', '5 lỗi', '6 lỗi'],
        answer: 1,
        explain: 'FIBA quy định 5 lỗi cá nhân (foul out); NBA là 6 lỗi cá nhân.',
      },
      {
        q: 'Một cầu thủ ném bóng có 1 mũi chân dẫm lên vạch 3 điểm và bóng vào rổ. Đội đó được bao nhiêu điểm?',
        options: ['2 điểm', '3 điểm', 'Không tính điểm'],
        answer: 0,
        explain: 'Chân chạm vạch 3 điểm khi bật nhảy chỉ được tính là 2 điểm; cả hai chân phải hoàn toàn ở ngoài vạch.',
      },
    ],
  },
  {
    key: 'volleyball',
    name: 'Bóng chuyền',
    icon: '🏐',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'FIVB',
    summary: 'Hai đội 6 người phân cách bởi lưới cao, mỗi bên được chạm bóng tối đa 3 lần để đưa bóng sang sân đối phương.',
    facts: {
      players: '6 vs 6 (có Libero)',
      duration: 'Thắng 3/5 set (BO5)',
      venue: 'Sân 18 × 9 m, lưới giữa',
      equipment: 'Bóng chuyền nhẹ, lưới 2,43/2,24 m',
    },
    scoring: [
      { label: 'Set 1 – 4', value: '25 điểm', desc: 'Tính điểm trực tiếp (Rally Point), cách biệt >= 2' },
      { label: 'Set 5 (quyết định)', value: '15 điểm', desc: 'Đổi sân khi 1 đội đạt 8 điểm, cách biệt >= 2' },
    ],
    objective: 'Đánh bóng qua lưới sao cho bóng chạm mặt sân trong vạch biên đối phương, hoặc buộc đối phương đánh hỏng/phạm lỗi. Mọi pha bóng đều ghi điểm bất kể bên nào phát bóng.',
    rules: [
      { title: 'Tối đa 3 lần chạm bóng', desc: 'Mỗi đội được chạm bóng tối đa 3 lần (bước 1 → chuyền hai → đập) để đưa sang lưới. Pha chắn bóng (Block) không tính vào 3 lần này.' },
      { title: 'Không chạm bóng 2 lần liên tiếp', desc: 'Một cầu thủ không được chạm bóng 2 nhịp liền nhau (trừ sau pha chắn bóng).' },
      { title: 'Xoay vòng vị trí', desc: 'Khi đội đỡ phát bóng giành điểm và lấy lại quyền phát bóng, cả 6 cầu thủ phải xoay 1 vị trí theo chiều kim đồng hồ.' },
      { title: 'Luật hàng sau & vạch 3 mét', desc: '3 cầu thủ hàng sau (vị trí 1, 6, 5) chỉ được nhảy đập bóng tấn công từ sau vạch 3 m (không dẫm vạch).' },
      { title: 'Vai trò Libero', desc: 'Cầu thủ mặc áo khác màu chuyên phòng thủ hàng sau: ra vào không giới hạn lượt nhưng không được đập bóng trên mép lưới hoặc chắn bóng.' },
    ],
    fouls: [
      { name: 'Chạm lưới (Net Touch)', severity: 'warn', desc: 'Chạm vào lưới trong khi thực hiện hành động chơi bóng → mất điểm ngay.' },
      { name: 'Dính bóng / Hai chạm', severity: 'warn', desc: 'Giữ, ném bóng hoặc đánh bóng chạm 2 bộ phận liên tiếp khi chuyền hai.' },
      { name: 'Dẫm vạch phát bóng / Lỗi vị trí', severity: 'muted', desc: 'Chân chạm vạch biên ngang khi phát bóng hoặc đứng sai thứ tự xoay vòng lúc phát.' },
    ],
    glossary: [
      { term: 'Libero', def: 'Chuyên gia phòng thủ mặc áo khác màu, chỉ chơi ở hàng sau.' },
      { term: 'Ăng-ten (Antenna)', def: '2 thanh sọc đỏ-trắng gắn hai bên lưới xác định không gian bóng qua hợp lệ.' },
      { term: 'Ace', def: 'Quả phát bóng ăn điểm trực tiếp mà đối phương không đỡ được.' },
      { term: 'Block (Chắn bóng)', def: 'Cầu thủ hàng trước bật cao sát lưới cản cú đập của đối phương.' },
    ],
    aiCues: 'Lưới căng ngang chia đôi sân với 2 thanh ăng-ten đỏ-trắng, cầu thủ nhảy đập hoặc đệm bóng bằng cẳng tay, có 1 cầu thủ Libero mặc áo màu khác nổi bật, không có bảng rổ.',
    confusedWith: ['basketball', 'tennis'],
    diagramType: 'volleyball',
    diagramLegend: ['Sân chuẩn: 18 × 9 m', 'Vạch tấn công: cách lưới 3 m', 'Lưới Nam: 2,43 m · Nữ: 2,24 m', 'Vị trí 1–6 xoay theo chiều kim đồng hồ'],
    quiz: [
      {
        q: 'Một cầu thủ chắn bóng (Block) chạm tay vào bóng, bóng bật ngược lại sân nhà. Đội đó còn tối đa bao nhiêu lần chạm bóng nữa?',
        options: ['2 lần chạm', '3 lần chạm', '1 lần chạm'],
        answer: 1,
        explain: 'Pha chạm bóng khi chắn (Block) không tính là 1 trong 3 lần chạm của đội, và chính người chắn vẫn được chạm bóng tiếp theo.',
      },
      {
        q: 'Set đấu thứ 5 (set quyết định) kết thúc khi một đội đạt bao nhiêu điểm (cách biệt tối thiểu 2 điểm)?',
        options: ['15 điểm', '21 điểm', '25 điểm'],
        answer: 0,
        explain: 'Set 1–4 đánh đến 25 điểm; riêng set 5 đánh đến 15 điểm (cách biệt ít nhất 2 điểm).',
      },
    ],
  },
  {
    key: 'baseball',
    name: 'Bóng chày',
    icon: '⚾',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'WBSC / MLB',
    summary: 'Hai đội 9 người luân phiên đánh bóng (tấn công) và ném/bắt bóng (phòng thủ) qua 9 hiệp để ghi Run về chốt nhà.',
    facts: {
      players: '9 vs 9 trên sân',
      duration: '9 hiệp (Innings)',
      venue: 'Sân kim cương (4 chốt)',
      equipment: 'Gậy gỗ/nhôm, găng bắt, bóng da',
    },
    scoring: [
      { label: 'Ghi điểm (Run)', value: '+1 Run', desc: 'Chạy vòng qua chốt 1 → 2 → 3 và chạm chốt nhà' },
      { label: 'Home Run', value: '+1 đến +4', desc: 'Đánh bóng bay qua hàng rào biên ngoài sân (Grand Slam = 4 Run)' },
    ],
    objective: 'Đội tấn công cử từng người (Batter) dùng gậy đánh bóng do Pitcher ném để chạy qua 4 chốt ghi điểm. Đội phòng thủ tìm cách loại 3 cầu thủ (3 Outs) để đổi vai.',
    rules: [
      { title: '3 Strike = Bị loại (Strikeout)', desc: 'Vung gậy trượt, không đánh bóng bay vào vùng Strike, hoặc đánh bóng ra biên (Foul tính tối đa đến Strike thứ 2).' },
      { title: '4 Ball = Lên chốt miễn phí (Walk)', desc: 'Nếu Pitcher ném 4 quả ngoài vùng Strike mà Batter không vung gậy, Batter được đi bộ lên chốt 1.' },
      { title: 'Cách loại cầu thủ chạy chốt (Out)', desc: 'Bắt sống bóng bay trên không (Fly out), ném bóng chạm chốt trước người chạy bắt buộc (Force out), hoặc dùng găng có bóng chạm vào người chạy ngoài chốt (Tag out).' },
      { title: '9 hiệp không hòa', desc: 'Mỗi hiệp có nửa đầu (đội khách đánh) và nửa sau (đội nhà đánh). Nếu hòa sau 9 hiệp sẽ đấu hiệp phụ (Extra Innings).' },
      { title: 'Cướp chốt (Stealing Base)', desc: 'Người đang ở chốt có thể chạy sang chốt kế tiếp ngay khi Pitcher bắt đầu động tác ném, nhưng dễ bị Catcher ném bắt loại.' },
    ],
    fouls: [
      { name: 'Foul Ball (Bóng ngoài biên)', severity: 'muted', desc: 'Bóng rơi ngoài 2 đường biên 90 độ → tính 1 Strike (không gây Strike thứ 3 trừ lỗi Bunt).' },
      { name: 'Balk (Động tác giả lỗi)', severity: 'warn', desc: 'Pitcher làm động tác lừa sai quy định khi có người trên chốt → mọi người chạy được tiến thêm 1 chốt.' },
      { name: 'Hit by Pitch (Ném trúng người)', severity: 'warn', desc: 'Pitcher ném bóng trúng người đánh → Batter được lên chốt 1 ngay.' },
    ],
    glossary: [
      { term: 'Inning (Hiệp)', def: 'Một lượt gồm cả hai đội đều được tấn công (mỗi bên đến 3 Outs).' },
      { term: 'Strike Zone', def: 'Vùng không gian phía trên chốt nhà, từ đầu gối đến giữa ngực người đánh.' },
      { term: 'Double Play', def: 'Một pha phòng thủ liên hoàn loại liền 2 cầu thủ tấn công.' },
      { term: 'Grand Slam', def: 'Cú Home Run khi cả 3 chốt đều đang có người → ghi liền 4 điểm.' },
    ],
    aiCues: 'Sân đất hình kim cương xen cỏ xanh, cầu thủ đội mũ lưỡi trai hoặc mũ bảo hộ cầm gậy dài, người bắt bóng (Catcher) đeo mặt nạ giáp ngực ngồi xổm sau chốt nhà, găng tay da cỡ lớn.',
    confusedWith: ['golf', 'american football'],
    diagramType: 'baseball',
    diagramLegend: ['Khoảng cách giữa các chốt: 27,43 m (90 ft)', 'Gò ném → Chốt nhà: 18,44 m', 'Góc sân hợp lệ: 90°', '3 Outs = đổi lượt tấn công'],
    quiz: [
      {
        q: 'Một đội tấn công kết thúc nửa hiệp đấu của mình khi nào?',
        options: ['Khi hết 10 phút', 'Khi có 3 cầu thủ bị loại (3 Outs)', 'Khi cả 9 người đều đã đánh'],
        answer: 1,
        explain: 'Bóng chày không giới hạn thời gian hiệp; nửa hiệp kết thúc khi đội phòng thủ tạo ra đúng 3 Outs.',
      },
      {
        q: 'Cú đánh "Grand Slam" mang lại tối đa bao nhiêu điểm (Run)?',
        options: ['2 điểm', '3 điểm', '4 điểm'],
        answer: 2,
        explain: 'Khi chốt 1, 2, 3 đều có người (bases loaded) và người đánh ghi Home Run, cả 4 người về chốt nhà = 4 điểm.',
      },
    ],
  },
  {
    key: 'american football',
    name: 'Bóng bầu dục Mỹ',
    icon: '🏈',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'NFL / IFAF',
    summary: 'Hai đội 11 người mặc giáp vai và mũ bảo hộ, dùng chiến thuật 4 lượt (Down) tiến 10 yard để đưa bóng bầu dục vào End Zone.',
    facts: {
      players: '11 vs 11 trên sân',
      duration: '4 hiệp × 15 phút',
      venue: 'Sân 100 yard + 2 End Zone',
      equipment: 'Bóng bầu dục, mũ lưới, giáp vai',
    },
    scoring: [
      { label: 'Touchdown', value: '+6 điểm', desc: 'Cầm bóng chạy vào hoặc bắt bóng trong End Zone đối phương' },
      { label: 'Extra Point / 2-Pt', value: '+1 / +2đ', desc: 'Đá qua chữ Y (+1đ) hoặc đánh thêm 1 lượt vào End Zone (+2đ)' },
      { label: 'Field Goal', value: '+3 điểm', desc: 'Đá bóng từ sân bay qua giữa hai cột chữ Y' },
      { label: 'Safety', value: '+2 điểm', desc: 'Đốn ngã người cầm bóng ngay trong End Zone đội nhà của họ' },
    ],
    objective: 'Đội tấn công có tối đa 4 lượt đánh (Downs) để đưa bóng tiến ít nhất 10 yard. Đạt đủ 10 yard sẽ được cấp lại 4 lượt mới (First Down) cho đến khi ghi Touchdown hoặc đá Field Goal.',
    rules: [
      { title: 'Quy tắc 4 lượt – 10 yard (Downs)', desc: 'Nếu sau 3 lượt chưa đủ 10 yard, lượt thứ 4 đội thường chọn đá phát bóng xa (Punt) hoặc đá ghi 3 điểm (Field Goal).' },
      { title: 'Một đường ném tới mỗi lượt', desc: 'Chỉ được thực hiện tối đa 1 đường ném bóng về phía trước (Forward Pass) từ phía sau vạch phát bóng (Line of Scrimmage).' },
      { title: 'Bắt bóng hợp lệ (Complete Pass)', desc: 'Người nhận phải khống chế bóng gọn gàng và chạm cả 2 chân (NFL) hoặc 1 chân (NCAA) trong sân.' },
      { title: 'Cướp bóng (Turnover)', desc: 'Đội phòng thủ có thể đoạt bóng ngay lập tức nếu cắt đường chuyền trên không (Interception) hoặc nhặt bóng rơi (Fumble).' },
      { title: 'Kết thúc một pha bóng', desc: 'Pha bóng dừng khi đầu gối/khuỷu tay người cầm bóng chạm đất sau khi bị cản, bóng ra biên, hoặc đường chuyền không thành công.' },
    ],
    fouls: [
      { name: 'False Start / Offside', severity: 'warn', desc: 'Di chuyển sớm trước khi phát bóng (Snap) hoặc đứng lấn vạch → phạt lùi 5 yard.' },
      { name: 'Holding (Kéo giữ trái phép)', severity: 'warn', desc: 'Túm áo, ôm giữ cầu thủ không cầm bóng → phạt 10 yard (tấn công) hoặc 5 yard + First Down (phòng thủ).' },
      { name: 'Pass Interference / Personal Foul', severity: 'danger', desc: 'Cản người bắt bóng trước khi bóng tới hoặc húc mũ bảo hiểm (Targeting) → phạt 15 yard hoặc đặt bóng tại điểm lỗi.' },
    ],
    glossary: [
      { term: 'Quarterback (QB)', def: 'Nhạc trưởng hàng công, người nhận bóng Snap để chuyền hoặc điều phối lối chơi.' },
      { term: 'End Zone', def: 'Vùng cấm địa dài 10 yard ở hai đầu sân nơi ghi Touchdown.' },
      { term: 'Sack', def: 'Cầu thủ phòng thủ quật ngã Quarterback phía sau vạch phát bóng trước khi kịp chuyền.' },
      { term: 'Line of Scrimmage', def: 'Vạch tưởng tượng đánh dấu vị trí bắt đầu mỗi lượt đánh.' },
    ],
    aiCues: 'Bóng hình bầu dục màu nâu da, cầu thủ mặc giáp vai to bản và đội mũ bảo hiểm có lồng sắt che mặt, sân cỏ có các vạch ngang đánh số 10-20-30-40-50 yard và cột gôn hình chữ Y màu vàng.',
    confusedWith: ['soccer', 'baseball'],
    diagramType: 'american-football',
    diagramLegend: ['Sân chính: 100 yard (91,4 m)', '2 End Zone: mỗi bên 10 yard', 'Cột gôn chữ Y cao 3,05 m', 'Mục tiêu: tiến 10 yard / 4 lượt'],
    quiz: [
      {
        q: 'Một pha Touchdown (chưa tính lượt đá phụ) mang lại bao nhiêu điểm?',
        options: ['3 điểm', '6 điểm', '7 điểm'],
        answer: 1,
        explain: 'Touchdown trị giá 6 điểm; sau đó đội được thực hiện cú đá Extra Point (+1đ) hoặc 2-Point Conversion (+2đ).',
      },
      {
        q: 'Trọng tài ném cờ vàng xuống sân trong bóng bầu dục Mỹ có ý nghĩa gì?',
        options: ['Báo hiệu có lỗi vi phạm (Penalty)', 'Báo hiệu hết giờ hiệp đấu', 'Yêu cầu hội ý chiến thuật'],
        answer: 0,
        explain: 'Trọng tài ném cờ vàng đánh dấu vị trí xảy ra lỗi phạt yard.',
      },
    ],
  },
  {
    key: 'hockey',
    name: 'Khúc côn cầu trên băng',
    icon: '🏒',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'IIHF / NHL',
    summary: 'Hai đội 6 người trượt băng tốc độ cao, dùng gậy cong đưa đĩa cao su (Puck) vào khung thành đối phương.',
    facts: {
      players: '6 vs 6 (1 thủ môn)',
      duration: '3 hiệp × 20 phút',
      venue: 'Sân băng 60 × 30 m',
      equipment: 'Gậy hockey băng, puck đen, giày trượt băng',
    },
    scoring: [
      { label: 'Bàn thắng', value: '+1 bàn', desc: 'Đĩa puck vượt hoàn toàn qua vạch đỏ khung thành' },
      { label: 'Power Play', value: 'Lợi thế hơn người', desc: 'Khi đối thủ có cầu thủ bị phạt ngồi Penalty Box' },
    ],
    objective: 'Trượt băng điều khiển đĩa cao su cứng (Puck) bằng gậy và sút vào khung thành đối phương. Cho phép thay người liên tục ngay cả khi trận đấu đang diễn ra.',
    rules: [
      { title: 'Việt vị tại vạch xanh (Offside)', desc: 'Đĩa puck phải vượt qua vạch xanh dương vào vùng tấn công trước khi bất kỳ cầu thủ tấn công nào trượt vào vùng đó.' },
      { title: 'Luật Icing (Phá puck vượt tuyến)', desc: 'Cầu thủ không được đánh puck từ sau vạch giữa sân bay thẳng qua vạch cầu môn đối phương mà không chạm ai (trừ khi đang thiếu người).' },
      { title: 'Đồng hồ dừng (Stop Clock)', desc: 'Mỗi hiệp kéo dài 20 phút thời gian bóng sống; đồng hồ dừng mỗi khi trọng tài cắt còi.' },
      { title: 'Body Checking hợp lệ', desc: 'Ở giải nam, được phép tì đè bằng vai/hông vào cầu thủ đang giữ puck, nhưng cấm húc từ phía sau hoặc vào vùng đầu.' },
      { title: 'Hiệp phụ & Luân lưu', desc: 'Hòa sau 3 hiệp thường đấu hiệp phụ 3 đấu 3 (bàn thắng vàng) rồi đến loạt luân lưu (Shootout).' },
    ],
    fouls: [
      { name: 'Lỗi nhẹ (Minor Penalty — 2 phút)', severity: 'warn', desc: 'Ngáng chân (Tripping), móc gậy (Hooking), gậy cao (High-sticking). Đội bị thiếu 1 người trong 2 phút hoặc tới khi bị thủng lưới.' },
      { name: 'Lỗi nặng (Major Penalty — 5 phút)', severity: 'danger', desc: 'Đánh nhau, va chạm mạnh gây chấn thương → ngồi ghế phạt đủ 5 phút dù đội nhà bị ghi bàn.' },
      { name: 'Lỗi truất quyền (Game Misconduct)', severity: 'danger', desc: 'Hành vi nguy hiểm cực đoan hoặc xúc phạm trọng tài → rời sân cả trận.' },
    ],
    glossary: [
      { term: 'Puck', def: 'Đĩa cao su lưu hóa màu đen đường kính 7,6 cm, nặng ~170 g.' },
      { term: 'Power Play', def: 'Trạng thái đội được thi đấu hơn người (vd 5 vs 4) nhờ đối thủ nhận án phạt.' },
      { term: 'Face-off', def: 'Trọng tài thả puck giữa 2 cầu thủ tại chấm tròn để bắt đầu lại pha bóng.' },
      { term: 'Hat-trick', def: 'Ghi 3 bàn trong 1 trận — khán giả thường ném mũ xuống sân băng ăn mừng.' },
    ],
    aiCues: 'Mặt sân băng trắng phản sáng được bao quanh bởi thành chắn kính cao, cầu thủ đi giày trượt băng lưỡi thép mặc giáp bảo hộ dày & mũ bảo hiểm, đánh đĩa puck đen (không phải bóng tròn trên cỏ).',
    confusedWith: ['field hockey', 'figure skating women', 'roller derby'],
    diagramType: 'hockey',
    diagramLegend: ['Sân băng IIHF: 60 × 30 m', '2 vạch xanh: chia vùng Việt vị', 'Vùng Goal Crease của thủ môn', 'Hàng ghế phạt (Penalty Box)'],
    quiz: [
      {
        q: 'Mỗi đội khúc côn cầu trên băng có bao nhiêu cầu thủ thi đấu trên sân cùng lúc (khi không bị phạt)?',
        options: ['5 người (1 thủ môn + 4 cầu thủ)', '6 người (1 thủ môn + 5 cầu thủ)', '11 người (1 thủ môn + 10 cầu thủ)'],
        answer: 1,
        explain: 'Khúc côn cầu trên băng gồm 6 người/đội (1 thủ môn + 5 skater); còn khúc côn cầu trên cỏ mới là 11 người/đội.',
      },
      {
        q: 'Khi bị phạt lỗi nhẹ (Minor Penalty), cầu thủ phải ngồi ghế phạt bao lâu?',
        options: ['2 phút', '5 phút', '10 phút'],
        answer: 0,
        explain: 'Minor Penalty kéo dài 2 phút và kết thúc sớm nếu đội đối phương ghi được bàn thắng trong thời gian Power Play.',
      },
    ],
  },
  {
    key: 'field hockey',
    name: 'Khúc côn cầu trên cỏ',
    icon: '🏑',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'FIH',
    summary: 'Hai đội 11 người thi đấu trên sân cỏ nhân tạo, chỉ được dùng mặt phẳng của gậy cong chữ J đánh bóng tròn vào lưới.',
    facts: {
      players: '11 vs 11 (1 thủ môn)',
      duration: '4 hiệp × 15 phút',
      venue: 'Sân cỏ nhân tạo 91,4 × 55 m',
      equipment: 'Gậy chữ J, bóng cứng tròn, bảo vệ ống đồng',
    },
    scoring: [
      { label: 'Bàn thắng hợp lệ', value: '+1 bàn', desc: 'Bóng phải được cầu thủ tấn công chạm trong vòng chữ D (14,63 m)' },
      { label: 'Penalty Corner', value: 'Phạt góc ngắn', desc: 'Tình huống cố định cực nguy hiểm từ lỗi phòng ngự trong vòng D' },
    ],
    objective: 'Điều khiển quả bóng nhựa cứng bằng mặt phẳng của gậy cong để ghi bàn. Khác với bóng đá, bàn thắng CHỈ được công nhận nếu cú chạm bóng cuối của bên tấn công diễn ra trong vòng bán nguyệt (Shooting Circle).',
    rules: [
      { title: 'Chỉ dùng MẶT PHẲNG của gậy', desc: 'Gậy khúc côn cầu trên cỏ có 1 mặt phẳng (bên trái) và 1 mặt tròn; chạm bóng bằng mặt lưng tròn là phạm lỗi.' },
      { title: 'Quy tắc vòng tròn ghi bàn (D)', desc: 'Cú sút từ ngoài vòng 14,63 m bay thẳng vào lưới không được tính bàn thắng trừ khi chạm gậy đồng đội trong vòng D.' },
      { title: 'Không dùng chân hay cơ thể', desc: 'Cầu thủ ngoài thủ môn không được để bóng chạm chân hoặc thân người tạo lợi thế (Obstruction / Foot foul).' },
      { title: 'Không có luật Việt vị', desc: 'Khác bóng đá và hockey băng, khúc côn cầu trên cỏ đã bỏ luật việt vị từ năm 1996 giúp nhịp độ rất nhanh.' },
      { title: 'Bóng nguy hiểm (Dangerous Play)', desc: 'Không được hất bóng bổng nguy hiểm hướng vào người đối thủ ở cự ly gần.' },
    ],
    fouls: [
      { name: 'Thẻ xanh (Cảnh cáo + 2 phút)', severity: 'warn', desc: 'Phạm lỗi nhẹ hoặc câu giờ → rời sân tạm thời 2 phút.' },
      { name: 'Thẻ vàng (Tối thiểu 5 phút)', severity: 'warn', desc: 'Phạm lỗi lặp lại hoặc vào gậy nguy hiểm → rời sân từ 5 đến 10 phút.' },
      { name: 'Thẻ đỏ & Penalty Stroke', severity: 'danger', desc: 'Lỗi nghiêm trọng bị truất quyền; lỗi ngăn bàn thắng rõ ràng trong vòng D chịu phạt đền 1 vs 1 ở cự ly 6,4 m.' },
    ],
    glossary: [
      { term: 'Shooting Circle (Vòng D)', def: 'Vòng bán nguyệt bán kính 14,63 m trước cầu môn — nơi duy nhất được dứt điểm ghi bàn.' },
      { term: 'Penalty Corner', def: 'Phạt góc ngắn: 1 người đẩy bóng từ biên ngang lên đỉnh vòng D để đồng đội kéo sút (Drag Flick).' },
      { term: 'Drag Flick', def: 'Kỹ thuật xúc và vẩy bóng tốc độ cực cao trong tình huống phạt góc ngắn.' },
      { term: 'Obstruction', def: 'Lỗi dùng thân người chắn giữa bóng và đối thủ để ngăn đối thủ tranh cướp.' },
    ],
    aiCues: 'Sân cỏ nhân tạo xanh dương hoặc xanh lá ngoài trời, cầu thủ chạy bộ mang giày thể thao & váy/quần short (không trượt băng, không mặc giáp dày), cầm gậy đầu cong ngắn hình chữ J với quả bóng tròn sáng màu.',
    confusedWith: ['hockey', 'soccer', 'polo'],
    diagramType: 'field-hockey',
    diagramLegend: ['Sân chuẩn: 91,4 × 55 m', 'Vòng ghi bàn (D): bán kính 14,63 m', 'Vạch 23 m (vùng tấn công)', 'Bóng tròn cứng đường kính ~7,2 cm'],
    quiz: [
      {
        q: 'Một cầu thủ khúc côn cầu trên cỏ sút bóng từ giữa sân bay thẳng vào lưới mà không chạm thêm ai. Bàn thắng có được công nhận không?',
        options: ['Có, là siêu phẩm hợp lệ', 'Không, bóng bắt buộc phải được chạm trong vòng D trước khi vào lưới', 'Chỉ công nhận ở hiệp 4'],
        answer: 1,
        explain: 'Luật FIH yêu cầu cầu thủ tấn công phải chạm bóng ở bên trong vòng tròn ghi bàn (Shooting Circle / D) thì bàn thắng mới hợp lệ.',
      },
      {
        q: 'Trong khúc côn cầu trên cỏ, thẻ xanh có ý nghĩa gì?',
        options: ['Thưởng thêm điểm', 'Cảnh cáo và tạm rời sân 2 phút', 'Bắt buộc thay người'],
        answer: 1,
        explain: 'Hệ thống 3 thẻ của FIH: Thẻ xanh (tạm rời sân 2 phút), Thẻ vàng (>= 5 phút), Thẻ đỏ (truất quyền thi đấu).',
      },
    ],
  },
  {
    key: 'polo',
    name: 'Mã cầu',
    icon: '🐎',
    category: 'team',
    catLabel: 'Đồng đội & Bóng',
    federation: 'FIP',
    summary: 'Hai đội 4 kỵ sĩ cưỡi ngựa trên sân cỏ khổng lồ, bắt buộc cầm gậy dài bằng tay phải đánh bóng vào khung thành.',
    facts: {
      players: '4 vs 4 kỵ sĩ + ngựa',
      duration: '4–6 hiệp (Chukker 7p)',
      venue: 'Sân cỏ 275 × 146 m',
      equipment: 'Ngựa mã cầu, gậy mallet tre, bóng nhựa',
    },
    scoring: [
      { label: 'Bàn thắng', value: '+1 bàn', desc: 'Đánh bóng vượt qua giữa 2 cột khung thành rộng 7,3 m (không có xà ngang)' },
      { label: 'Đổi sân ngay lập tức', value: 'Luật đặc biệt', desc: 'Sau mỗi bàn thắng, hai đội đổi hướng tấn công để công bằng gió & nắng' },
    ],
    objective: 'Cưỡi ngựa phối hợp 4 người đưa bóng qua cột gôn đối phương. Toàn bộ luật mã cầu xoay quanh nguyên tắc an toàn tuyệt đối cho ngựa và người cưỡi.',
    rules: [
      { title: 'Bắt buộc cầm gậy bằng TAY PHẢI', desc: 'Mọi kỵ sĩ kể cả người thuận tay trái đều phải cầm gậy Mallet bằng tay phải và dây cương bằng tay trái để tránh đấu đầu trực diện.' },
      { title: 'Quyền ưu tiên Đường bóng (Line of the Ball)', desc: 'Đường bóng chạy tạo thành làn đường tưởng tượng. Kỵ sĩ đang chạy song song gần nhất với đường bóng có quyền ưu tiên; cấm cắt ngang mặt ngựa đối thủ.' },
      { title: 'Hiệp đấu Chukker & thay ngựa', desc: 'Mỗi hiệp (Chukker) kéo dài 7 phút; kỵ sĩ thay ngựa mới giữa các hiệp để đảm bảo sức khỏe cho ngựa.' },
      { title: 'Tì vai (Ride-off) & Móc gậy (Hooking)', desc: 'Được phép cho ngựa ép vai song song để đẩy đối thủ ra khỏi đường bóng hoặc móc gậy đối thủ khi gậy ở dưới tầm vai ngựa.' },
      { title: 'Đổi sân sau mỗi bàn thắng', desc: 'Để triệt tiêu lợi thế hướng gió và ánh nắng trên sân rộng 275 m, cứ có 1 bàn thắng là hai đội lập tức đổi bên.' },
    ],
    fouls: [
      { name: 'Crossing the Line (Cắt đường bóng)', severity: 'danger', desc: 'Cắt ngang trước mũi ngựa đang có quyền ưu tiên → lỗi nguy hiểm nhất trong mã cầu.' },
      { name: 'Móc gậy trái luật (Improper Hook)', severity: 'warn', desc: 'Vươn gậy qua lưng ngựa đối thủ hoặc móc gậy cao hơn vai người cưỡi.' },
      { name: 'Phạt đánh tự do (30 / 40 / 60 yard)', severity: 'warn', desc: 'Tùy mức độ lỗi, đội hưởng phạt được đánh bóng không bị kèm từ cự ly 30 yard (gôn trống) đến 60 yard.' },
    ],
    glossary: [
      { term: 'Chukker', def: 'Tên gọi mỗi hiệp đấu dài 7 phút (hoặc 7 phút 30 giây) trong mã cầu.' },
      { term: 'Mallet', def: 'Cây gậy đánh mã cầu cán dài ~1,3 m có đầu hình trụ ngang để đánh bóng.' },
      { term: 'Ride-off', def: 'Kỹ thuật ép hông ngựa song song để giành vị trí trước đối thủ.' },
      { term: 'Handicap', def: 'Chỉ số trình độ kỵ sĩ từ -2 đến +10 dùng cân bằng thực lực hai đội.' },
    ],
    aiCues: 'Vận động viên cưỡi ngựa phi trên bãi cỏ rộng mênh mông, đội mũ bảo hiểm cưỡi ngựa, đi ủng da cao cổ, tay phải vung gậy cán dài (Mallet) đánh quả bóng trắng nhỏ dưới mặt cỏ.',
    confusedWith: ['field hockey', 'soccer'],
    diagramType: 'polo',
    diagramLegend: ['Sân chuẩn: 275 × 146 m (~9 sân bóng đá)', 'Khung thành rộng 7,3 m (vô hạn chiều cao)', 'Đường bóng (Line of the Ball)', 'Đổi sân sau mỗi bàn thắng'],
    quiz: [
      {
        q: 'Trong mã cầu, vận động viên thuận tay trái được phép cầm gậy (Mallet) bằng tay nào?',
        options: ['Tay trái thoải mái', 'Bắt buộc cầm bằng tay phải', 'Được đổi hai tay tùy ý'],
        answer: 1,
        explain: 'Vì lý do an toàn tránh va chạm trực diện giữa 2 con ngựa phi tốc độ cao, luật bắt buộc mọi kỵ sĩ đều cầm gậy tay phải.',
      },
      {
        q: 'Điều gì đặc biệt xảy ra ngay sau khi một đội ghi bàn trong mã cầu?',
        options: ['Hai đội lập tức đổi hướng sân tấn công', 'Ngựa được nghỉ 10 phút', 'Khung thành thu hẹp lại'],
        answer: 0,
        explain: 'Hai đội đổi sân ngay sau mỗi bàn thắng để cân bằng ảnh hưởng của gió và hướng mặt trời.',
      },
    ],
  },
  {
    key: 'boxing',
    name: 'Quyền anh',
    icon: '🥊',
    category: 'combat-speed',
    catLabel: 'Đối kháng & Tốc độ',
    federation: 'IBA (Liên đoàn Quyền anh Quốc tế)',
    summary: 'Hai võ sĩ cùng hạng cân đối kháng trên võ đài hình vuông, chỉ sử dụng các cú đấm bằng găng tay vào vùng đầu và thân trên.',
    facts: {
      players: '1 vs 1 theo hạng cân',
      duration: '3 hiệp × 3p (Olympic)',
      venue: 'Võ đài 6,1 × 6,1 m (4 dây)',
      equipment: 'Găng đấm bọc đệm, bọc răng',
    },
    scoring: [
      { label: 'Thắng hiệp (10-Point Must)', value: '10 – 9', desc: '5 giám định chấm riêng từng hiệp; bị Knockdown thường trừ còn 10–8' },
      { label: 'KO / TKO (RSC)', value: 'Thắng trực tiếp', desc: 'Đối thủ không đứng dậy sau 10 tiếng đếm hoặc trọng tài dừng trận' },
    ],
    objective: 'Ghi nhiều đòn đấm chính xác, rõ ràng vào vùng hợp lệ hơn đối thủ để thắng điểm sau các hiệp đấu, hoặc hạ gục đối thủ (Knockout / RSC).',
    rules: [
      { title: 'Vùng đánh hợp lệ', desc: 'Chỉ được đấm vào mặt trước và hai bên đầu, cũng như phần thân trên tính từ đường thắt lưng trở lên.' },
      { title: 'Chỉ dùng phần khớp tay trước của găng', desc: 'Không được tát bằng lòng bàn tay mở, không đấm bằng cổ tay hay cùi chỏ.' },
      { title: 'Đếm 8 & Đếm 10 (Knockdown)', desc: 'Khi võ sĩ ngã hoặc không còn khả năng tự vệ, trọng tài yêu cầu đối thủ về góc trung lập và đếm. Không tiếp tục được ở tiếng đếm 10 là thua KO.' },
      { title: 'Tuân lệnh "Break" và "Stop"', desc: 'Khi hai võ sĩ ôm ghì (Clinch), trọng tài hô "Break" thì cả hai phải lùi 1 bước mới được ra đòn lại.' },
      { title: 'Hệ thống 10-Point Must', desc: 'Người thắng hiệp luôn nhận 10 điểm, người thua nhận 9 (hiệp sát nút), 8 (áp đảo hoặc bị đếm), 7 (áp đảo hoàn toàn).' },
    ],
    fouls: [
      { name: 'Đấm dưới thắt lưng (Low Blow) / Đấm gáy', severity: 'danger', desc: 'Vùng cấm cực kỳ nguy hiểm → bị cảnh cáo, trừ 1 điểm hoặc truất quyền ngay nếu cố ý.' },
      { name: 'Húc đầu / Giữ và đấm (Holding)', severity: 'warn', desc: 'Ôm giữ đối thủ kéo dài hoặc cúi thấp đầu dưới thắt lưng đối phương.' },
      { name: 'Đánh sau tiếng kẻng / Đánh người đã ngã', severity: 'danger', desc: 'Vi phạm nghiêm trọng tinh thần thể thao → trừ điểm nặng hoặc xử thua (DQ).' },
    ],
    glossary: [
      { term: 'Jab / Cross / Hook / Uppercut', def: '4 đòn đấm cơ bản: đấm thẳng tay trước, đấm thẳng tay sau, móc ngang và móc ngược.' },
      { term: 'Knockout (KO)', def: 'Võ sĩ bị đánh ngã không thể đứng dậy tiếp tục trước tiếng đếm thứ 10.' },
      { term: 'RSC / TKO', def: 'Trọng tài dừng trận đấu để bảo vệ an toàn cho võ sĩ bị áp đảo.' },
      { term: 'Clinch', def: 'Hành động áp sát ôm ghì đối thủ để giảm nhịp hoặc tránh bị dồn đòn.' },
    ],
    aiCues: 'Võ đài hình vuông có 4 sợi dây căng nối 4 cột góc xanh/đỏ, hai võ sĩ mang đôi găng tay đệm tròn lớn (không đấu trần tay), mặc quần short boxing và có trọng tài mặc áo sơ mi đứng giữa đài.',
    confusedWith: ['olympic wrestling'],
    diagramType: 'boxing',
    diagramLegend: ['Sàn đài chuẩn: 6,1 × 6,1 m', 'Góc Đỏ & Góc Xanh (2 võ sĩ)', '2 Góc Trắng (góc trung lập khi đếm)', '4 sợi dây căng bao quanh'],
    quiz: [
      {
        q: 'Một trận quyền anh Olympic (nghiệp dư) tiêu chuẩn gồm mấy hiệp?',
        options: ['3 hiệp × 3 phút', '5 hiệp × 5 phút', '12 hiệp × 3 phút'],
        answer: 0,
        explain: 'Quyền anh Olympic thi đấu 3 hiệp × 3 phút (nghỉ giữa hiệp 1 phút); 12 hiệp là ở các trận tranh đai chuyên nghiệp.',
      },
      {
        q: 'Trong hệ thống chấm điểm 10-Point Must, tỷ số phổ biến nhất của một hiệp đấu bình thường là gì?',
        options: ['10 – 5', '10 – 9', '10 – 10'],
        answer: 1,
        explain: 'Võ sĩ chơi tốt hơn trong hiệp nhận 10 điểm, đối thủ nhận 9 điểm (chỉ xuống 8 khi bị đánh ngã hoặc áp đảo hoàn toàn).',
      },
    ],
  },
  {
    key: 'olympic wrestling',
    name: 'Đấu vật Olympic',
    icon: '🤼',
    category: 'combat-speed',
    catLabel: 'Đối kháng & Tốc độ',
    federation: 'UWW',
    summary: 'Hai đô vật thi đấu tay không trên thảm tròn, tìm cách quật ngã, khống chế ghi điểm hoặc đè 2 vai đối thủ chạm thảm (Pin).',
    facts: {
      players: '1 vs 1 theo hạng cân',
      duration: '2 hiệp × 3 phút',
      venue: 'Thảm tròn đường kính 9 m',
      equipment: 'Áo liền thân (Singlet), giày vật mềm',
    },
    scoring: [
      { label: 'Đè 2 vai (Pin / Fall)', value: 'Thắng ngay', desc: 'Giữ chặt cả 2 bả vai đối thủ chạm thảm để kết thúc trận lập tức' },
      { label: 'Quật ngã (Takedown)', value: '+2 điểm', desc: 'Vật đối thủ từ tư thế đứng xuống thảm và kiểm soát từ phía sau' },
      { label: 'Quật biên độ lớn', value: '+4 / +5 điểm', desc: 'Nhấc bổng đối thủ khỏi thảm và quật ngửa vào thế nguy hiểm' },
      { label: 'Đẩy ra ngoài (Step-out)', value: '+1 điểm', desc: 'Đẩy đối thủ bước chân ra ngoài vòng tròn màu cam/đỏ' },
    ],
    objective: 'Chiến thắng bằng đè 2 vai đối thủ chạm thảm (Pin), tạo cách biệt kỹ thuật (10 điểm ở Vật Tự do / 8 điểm ở Vật Cổ điển), hoặc dẫn điểm khi hết 6 phút thi đấu.',
    rules: [
      { title: 'Hai thể thức: Tự do & Cổ điển', desc: 'Vật Tự do (Freestyle) cho phép tấn công và khóa chân; Vật Cổ điển (Greco-Roman) chỉ được nắm giữ và tấn công từ thắt lưng trở lên.' },
      { title: 'Thắng cách biệt kỹ thuật (Technical Superiority)', desc: 'Trận đấu kết thúc ngay nếu một đô vật dẫn trước 10 điểm (Tự do) hoặc 8 điểm (Cổ điển).' },
      { title: 'Quy tắc chống thụ động (Passivity)', desc: 'Đô vật né tránh giao tranh sẽ bị cảnh cáo; ở Vật Tự do có đồng hồ 30 giây buộc ghi điểm, nếu không đối phương được +1đ.' },
      { title: 'Tiêu chí phá hòa (Criteria)', desc: 'Nếu bằng điểm khi hết giờ: ưu tiên người có đòn ghi điểm giá trị cao nhất → ít cảnh cáo hơn → người ghi điểm cuối cùng.' },
      { title: 'Không đánh đấm hay bẻ khớp', desc: 'Đấu vật hoàn toàn dựa trên kỹ thuật vật, đè, quật; tuyệt đối cấm đấm, đá, siết cổ hoặc bẻ ngược khớp.' },
    ],
    fouls: [
      { name: 'Chạm chân (Ở Vật Cổ điển)', severity: 'warn', desc: 'Dùng chân gài hoặc nắm dưới thắt lưng → phạt cảnh cáo và cộng 2 điểm cho đối thủ.' },
      { name: 'Khóa siết nguy hiểm / Chạy ra ngoài né đòn', severity: 'danger', desc: 'Khóa cổ ngạt thở, bẻ ngón tay hoặc cố tình chạy khỏi thảm tránh bị đè vai → trừ điểm hoặc truất quyền.' },
      { name: 'Thụ động lặp lại', severity: 'muted', desc: 'Nhận cảnh cáo dẫn đến mất 1 điểm hoặc bị đặt vào tư thế phòng thủ nằm sàn (Par Terre).' },
    ],
    glossary: [
      { term: 'Pin / Fall', def: 'Đè hai bả vai đối thủ áp xuống mặt thảm → thắng tuyệt đối lập tức.' },
      { term: 'Takedown', def: 'Kỹ thuật đưa đối thủ từ tư thế đứng xuống sàn và chiếm thế khống chế.' },
      { term: 'Par Terre', def: 'Tư thế nằm sấp phòng thủ trên thảm trong khi đối phương áp sát từ trên.' },
      { term: 'Singlet', def: 'Trang phục áo liền quần ôm sát màu xanh hoặc đỏ đặc trưng của đô vật.' },
    ],
    aiCues: 'Thảm vật phẳng hình vuông có vòng tròn thi đấu màu vàng/cam lớn ở giữa (không có dây võ đài), hai đô vật tay trần mặc áo liền quần ôm sát (Singlet) màu xanh và đỏ đang ghì vật sát sàn.',
    confusedWith: ['boxing'],
    diagramType: 'wrestling',
    diagramLegend: ['Vòng tròn trung tâm: Ø 7 m', 'Vùng cảnh báo thụ động màu đỏ: rộng 1 m', 'Đường kính thi đấu: 9 m', 'Thảm an toàn ngoài biên: 12 × 12 m'],
    quiz: [
      {
        q: 'Sự khác biệt cốt lõi giữa Vật Tự do (Freestyle) và Vật Cổ điển (Greco-Roman) là gì?',
        options: ['Vật Cổ điển cấm tấn công hoặc dùng chân dưới thắt lưng', 'Vật Tự do được phép đấm vào đầu', 'Vật Cổ điển đấu trên võ đài có dây'],
        answer: 0,
        explain: 'Trong Greco-Roman, đô vật chỉ được tác động từ thắt lưng trở lên; còn Freestyle cho phép ôm, khóa và gài chân.',
      },
      {
        q: 'Cách biệt bao nhiêu điểm giúp thắng kỹ thuật ngay lập tức ở Vật Tự do?',
        options: ['6 điểm', '10 điểm', '15 điểm'],
        answer: 1,
        explain: 'Cách biệt kỹ thuật (Technical Superiority) là 10 điểm ở Vật Tự do và 8 điểm ở Vật Cổ điển.',
      },
    ],
  },
  {
    key: 'roller derby',
    name: 'Trượt patin đối kháng',
    icon: '🛼',
    category: 'combat-speed',
    catLabel: 'Đối kháng & Tốc độ',
    federation: 'WFTDA',
    summary: 'Hai đội 5 người đi giày patin 4 bánh chạy ngược chiều kim đồng hồ trên đường oval; Jammer vượt qua Blocker đối thủ để ghi điểm.',
    facts: {
      players: '5 vs 5 (1 Jammer + 4 Blocker)',
      duration: '2 hiệp × 30 phút (Jam 2p)',
      venue: 'Đường đua oval phẳng trong nhà',
      equipment: 'Giày patin 4 bánh (Quad), mũ bảo hiểm',
    },
    scoring: [
      { label: 'Vượt Blocker đối thủ', value: '+1 điểm / người', desc: 'Từ vòng thứ 2 trở đi, mỗi lần Jammer vượt hợp lệ 1 đối thủ' },
      { label: 'Lead Jammer', value: 'Quyền chủ động', desc: 'Jammer qua Pack đầu tiên có quyền chạm hông dừng Jam sớm để bảo toàn điểm' },
    ],
    objective: 'Mỗi lượt chạy (Jam) kéo dài tối đa 2 phút. 4 Blocker vừa chặn đường Jammer đối phương vừa mở lối cho Jammer đội nhà (đội mũ gắn ngôi sao) vượt qua đám đông (Pack) để ăn điểm.',
    rules: [
      { title: 'Nhận diện qua mũ bảo hiểm', desc: 'Jammer (người ghi điểm) đội bọc mũ có hình NGÔI SAO; Pivot (đội trưởng hàng chắn) đội bọc mũ có SỌC DỌC.' },
      { title: 'Vòng đầu không tính điểm', desc: 'Vòng đầu tiên Jammer vượt qua Pack dùng để xác định Lead Jammer; từ vòng thứ 2 trở đi mỗi đối thủ vượt qua hợp lệ mới tính +1 điểm.' },
      { title: 'Vùng va chạm hợp lệ', desc: 'Chỉ được dùng vai, cánh tay trên, hông và đùi để tì đè vào mặt trước/hông của đối phương.' },
      { title: 'Giữ phạm vi đám đông (Pack)', desc: 'Các Blocker chỉ được chặn đối thủ khi ở trong vùng Engagement Zone (cách Pack tối đa 6 m / 20 feet).' },
      { title: 'Chuyền ngôi sao (Star Pass)', desc: 'Khi bế tắc, Jammer có thể tháo bọc mũ ngôi sao chuyền tận tay cho Pivot để Pivot tiếp tục nhiệm vụ ghi điểm.' },
    ],
    fouls: [
      { name: 'Back Block / High Block', severity: 'danger', desc: 'Đẩy từ sau lưng hoặc va chạm vào vùng đầu/cổ → ngồi ghế phạt Penalty Box 30 giây.' },
      { name: 'Forearms / Direction', severity: 'warn', desc: 'Dùng cùi chỏ đẩy, kéo áo hoặc chặn khi đang trượt ngược chiều kim đồng hồ → phạt 30 giây.' },
      { name: 'Cutting the Track', severity: 'warn', desc: 'Bị đẩy ra ngoài vạch biên rồi quay vào sân ở vị trí phía trước đối thủ đã đẩy mình → phạt 30 giây.' },
    ],
    glossary: [
      { term: 'Jam', def: 'Mỗi lượt thi đấu ngắn kéo dài tối đa 2 phút trong hiệp 30 phút.' },
      { term: 'Jammer', def: 'VĐV duy nhất được ghi điểm trên sân, đội mũ gắn bọc ngôi sao.' },
      { term: 'Pack', def: 'Nhóm đông nhất các Blocker của cả hai đội đang trượt sát nhau trên đường đua.' },
      { term: 'Lead Jammer', def: 'Jammer vượt qua Pack hợp lệ đầu tiên, được quyền kết thúc Jam bất cứ lúc nào.' },
    ],
    aiCues: 'Đường đua sàn nhà phẳng hình bầu dục (không phải băng), nhóm VĐV mang giày patin 4 bánh song song (Quad skates), đội mũ bảo hiểm có hình ngôi sao/sọc, đeo bảo vệ đầu gối, khuỷu tay và số áo trên bắp tay.',
    confusedWith: ['figure skating women', 'hockey'],
    diagramType: 'roller-derby',
    diagramLegend: ['Đường chạy hình bầu dục phẳng', 'Hướng trượt: Ngược chiều kim đồng hồ', 'Vạch Pivot & Vạch Jammer', 'Penalty Box: 30 giây/lỗi'],
    quiz: [
      {
        q: 'Trong Trượt patin đối kháng (Roller Derby), vị trí nào là người ghi điểm chính và nhận biết bằng dấu hiệu gì?',
        options: ['Blocker — mũ trơn', 'Jammer — bọc mũ có hình ngôi sao', 'Pivot — mũ màu đỏ'],
        answer: 1,
        explain: 'Jammer đội bọc mũ gắn ngôi sao và ghi +1 điểm mỗi khi vượt qua hông một đối thủ ở các vòng tính điểm.',
      },
      {
        q: 'Thời gian mỗi án phạt ngồi Penalty Box trong Roller Derby là bao lâu?',
        options: ['30 giây', '2 phút', '5 phút'],
        answer: 0,
        explain: 'Mọi lỗi bị thổi phạt trong Roller Derby đều khiến VĐV phải ngồi Penalty Box trong đúng 30 giây thời gian Jam.',
      },
    ],
  },
  {
    key: 'formula 1 racing',
    name: 'Đua xe Công thức 1',
    icon: '🏎️',
    category: 'combat-speed',
    catLabel: 'Đối kháng & Tốc độ',
    federation: 'FIA',
    summary: '20 tay đua điều khiển xe đua bánh trần khí động học tốc độ >330 km/h qua các vòng đua Grand Prix với chiến thuật lốp và Pit Stop.',
    facts: {
      players: '20 tay đua (10 đội)',
      duration: '~305 km (tối đa 2 giờ)',
      venue: 'Trường đua nhựa đường',
      equipment: 'Xe F1 bánh trần, lốp Soft/Med/Hard',
    },
    scoring: [
      { label: 'Hạng 1 – 2 – 3', value: '25 – 18 – 15đ', desc: 'Top 3 bước lên bục nhận giải Podium' },
      { label: 'Hạng 4 – 10', value: '12 → 1 điểm', desc: '12 – 10 – 8 – 6 – 4 – 2 – 1 cho vị trí thứ 4 đến 10' },
    ],
    objective: 'Hoàn thành đủ số vòng của chặng đua Grand Prix trong thời gian ngắn nhất để tích lũy điểm cho cả Bảng xếp hạng Tay đua và Đội đua (Constructors) suốt mùa giải.',
    rules: [
      { title: 'Vòng phân hạng Q1 – Q2 – Q3', desc: 'Diễn ra ngày thứ Bảy để xếp vị trí xuất phát (Grid); người nhanh nhất Q3 giành vị trí đầu tiên (Pole Position).' },
      { title: 'Bắt buộc dùng 2 loại lốp khi trời khô', desc: 'Nếu chặng đua không mưa, mọi tay đua phải sử dụng tối thiểu 2 hợp chất lốp khác nhau (Đỏ Mềm / Vàng Trung / Trắng Cứng) → bắt buộc tối thiểu 1 lần vào Pit Stop.' },
      { title: 'Hệ thống mở cánh gió (DRS)', desc: 'Khi cách xe trước dưới 1 giây tại điểm đo, tay đua được mở cánh gió sau trong vùng DRS để tăng tốc vượt mặt.' },
      { title: 'Giới hạn đường đua (Track Limits)', desc: 'Cả 4 bánh xe không được cùng lúc vượt qua vạch trắng mép đường để trục lợi thời gian.' },
      { title: 'Hệ thống cờ hiệu trường đua', desc: 'Cờ vàng: nguy hiểm, giảm tốc & cấm vượt; Xe an toàn (Safety Car): gom đoàn; Cờ xanh dương: nhường đường cho xe dẫn đầu sắp bắt vòng; Cờ đỏ: tạm dừng đua.' },
    ],
    fouls: [
      { name: 'Phạt +5 giây / +10 giây', severity: 'warn', desc: 'Xuất phát sớm (Jump Start), cắt cua vượt mặt không trả vị trí, vượt quá số lần vi phạm Track Limits hoặc gây va chạm nhẹ.' },
      { name: 'Vượt tốc độ Pit Lane', severity: 'warn', desc: 'Chạy quá giới hạn tốc độ (thường 80 km/h) trong khu vực kỹ thuật → phạt tiền hoặc phạt thời gian.' },
      { name: 'Cờ đen (Loại khỏi chặng)', severity: 'danger', desc: 'Phớt lờ án phạt, lái xe gây nguy hiểm đặc biệt nghiêm trọng hoặc xe không đạt tiêu chuẩn kỹ thuật FIA.' },
    ],
    glossary: [
      { term: 'Pit Stop', def: 'Lần rẽ vào làn kỹ thuật để thay 4 bánh lốp (chỉ mất ~2 giây) hoặc sửa cánh gió.' },
      { term: 'Pole Position', def: 'Vị trí xuất phát số 1 dành cho tay đua chạy nhanh nhất vòng phân hạng.' },
      { term: 'Undercut', def: 'Chiến thuật vào thay lốp sớm hơn đối thủ 1–2 vòng để tận dụng độ bám lốp mới vượt lên.' },
      { term: 'Halo', def: 'Khung titan bảo vệ vùng đầu tay đua phía trên buồng lái.' },
    ],
    aiCues: 'Xe đua 1 chỗ ngồi buồng lái mở có khung bảo vệ Halo, bánh xe to trần (không có vè che bánh), cánh gió khí động học lớn trước/sau nhiều logo tài trợ chạy trên đường đua nhựa đường có dải sơn đỏ-trắng ở cua.',
    confusedWith: ['canoe slamon'],
    diagramType: 'f1',
    diagramLegend: ['Vạch xuất phát (Starting Grid)', 'Vùng DRS hỗ trợ vượt', 'Làn kỹ thuật Pit Lane (giới hạn 80 km/h)', 'Dải gờ cua đỏ-trắng (Kerbs)'],
    quiz: [
      {
        q: 'Trong một chặng đua Công thức 1 trời khô ráo, tay đua bắt buộc phải làm gì?',
        options: ['Chạy hết chặng bằng đúng 1 bộ lốp', 'Sử dụng ít nhất 2 loại hợp chất lốp khô khác nhau (tối thiểu 1 Pit Stop)', 'Vào Pit Stop đủ 3 lần'],
        answer: 1,
        explain: 'Quy định FIA yêu cầu sử dụng ít nhất 2 hợp chất lốp khô (Soft/Medium/Hard) khi đường khô, khiến mỗi xe phải vào Pit tối thiểu 1 lần.',
      },
      {
        q: 'Khi trọng tài phất Cờ Vàng trên một đoạn đường đua F1, tay đua phải làm gì?',
        options: ['Tăng tốc tối đa để vượt', 'Giảm tốc độ, sẵn sàng dừng và tuyệt đối không được vượt', 'Lập tức rẽ vào Pit Lane'],
        answer: 1,
        explain: 'Cờ vàng cảnh báo chướng ngại vật hoặc tai nạn phía trước; cấm vượt cho tới khi qua vùng cờ xanh.',
      },
    ],
  },
  {
    key: 'canoe slamon',
    name: 'Đua thuyền vượt chướng ngại vật',
    icon: '🛶',
    category: 'combat-speed',
    catLabel: 'Đối kháng & Tốc độ',
    federation: 'ICF (Liên đoàn Đua thuyền Quốc tế)',
    summary: 'Vận động viên chèo thuyền Kayak hoặc Canoe qua dòng nước xiết, luồn lách chính xác qua 18–25 cổng xanh (xuôi) và cổng đỏ (ngược).',
    facts: {
      players: 'Cá nhân (K1 hoặc C1)',
      duration: '~90–110 giây / lượt',
      venue: 'Kênh nước xiết 250–300 m',
      equipment: 'Thuyền đơn, mái chèo, mũ & áo phao',
    },
    scoring: [
      { label: 'Tổng thời gian', value: 'Nhỏ nhất thắng', desc: 'Thời gian chạy thực tế (giây) + tổng giây phạt cổng' },
      { label: 'Chạm cọc cổng', value: '+2 giây', desc: 'Thuyền, mái chèo hoặc người chạm vào cọc cổng khi đi qua' },
      { label: 'Bỏ sót / sai chiều', value: '+50 giây', desc: 'Không qua cổng, qua sai chiều hoặc đẩy cọc để lách qua' },
    ],
    objective: 'Hoàn thành đường đua ghềnh nước xiết nhân tạo hoặc tự nhiên qua tất cả các cổng đánh số theo đúng thứ tự và chiều quy định với tổng thời gian thấp nhất.',
    rules: [
      { title: 'Cổng Xanh xuôi dòng – Cổng Đỏ ngược dòng', desc: 'Đường đua có 18–25 cổng treo bằng 2 cọc sọc màu: cổng Xanh lá đi xuôi dòng nước; tối thiểu 6 cổng Đỏ phải xoay thuyền đi ngược dòng.' },
      { title: 'Tiêu chuẩn vượt cổng hợp lệ', desc: 'Toàn bộ phần đầu VĐV và một phần thân thuyền phải vượt qua đường thẳng nối giữa hai cọc cổng đúng hướng và đúng số thứ tự.' },
      { title: 'Phân biệt Kayak (K1) và Canoe (C1)', desc: 'Kayak (K1): ngồi thẳng, dùng mái chèo 2 đầu. Canoe (C1): quỳ gối cố định trong khoang thuyền, dùng mái chèo 1 đầu.' },
      { title: 'Tối đa 1 lỗi phạt mỗi cổng', desc: 'Dù chạm cả 2 cọc cùng 1 cổng cũng chỉ cộng 1 lần (+2 giây); nhưng nếu vừa chạm vừa bỏ sót thì tính lỗi nặng hơn (+50 giây).' },
      { title: 'An toàn bắt buộc', desc: 'VĐV bắt buộc đội mũ bảo hiểm, mặc áo phao nổi tiêu chuẩn và gắn tấm chắn nước (Spraydeck) quanh khoang thuyền.' },
    ],
    fouls: [
      { name: 'Chạm cổng (+2 giây)', severity: 'warn', desc: 'Bất kỳ phần nào của thân thể, thuyền hoặc mái chèo chạm vào cọc cổng.' },
      { name: 'Bỏ sót cổng / Đi sai chiều (+50 giây)', severity: 'danger', desc: 'Gần như chắc chắn loại khỏi nhóm tranh huy chương do mức phạt rất lớn.' },
      { name: 'Xuất phát sai / Bỏ thuyền', severity: 'danger', desc: 'Xuất phát trước hiệu lệnh (+50 giây) hoặc rời khỏi thuyền giữa dòng (DNF).' },
    ],
    glossary: [
      { term: 'Eddy (Vùng nước xoáy)', def: 'Khoảng nước lặng/chảy ngược sau tảng đá giúp VĐV xoay mũi thuyền chui qua cổng đỏ.' },
      { term: 'Eskimo Roll', def: 'Kỹ thuật lật thuyền đứng dậy dưới nước bằng mái chèo mà không cần thoát khỏi thuyền.' },
      { term: 'Spraydeck', def: 'Tấm vải chống nước bọc quanh eo và miệng khoang thuyền ngăn nước tràn vào.' },
      { term: 'K1 / C1', def: 'Ký hiệu nội dung Kayak đơn (chèo 2 đầu) và Canoe đơn (chèo 1 đầu).' },
    ],
    aiCues: 'Dòng thác nước xiết bọt trắng xóa, phía trên mặt nước treo lơ lửng các cọc sọc Xanh-Trắng hoặc Đỏ-Trắng đánh số, VĐV đội mũ bảo hiểm và áo phao ngồi trong chiếc thuyền hẹp cầm mái chèo.',
    confusedWith: ['swimming'],
    diagramType: 'canoe',
    diagramLegend: ['Cổng Xanh: đi xuôi dòng nước', 'Cổng Đỏ: xoay ngược dòng qua cổng', 'Chạm cọc: +2 giây · Bỏ cổng: +50 giây', 'Chiều dài đường đua: 250–300 m'],
    quiz: [
      {
        q: 'Trong Canoe Slalom, cổng treo có hai cọc sọc màu Đỏ – Trắng yêu cầu VĐV phải đi theo hướng nào?',
        options: ['Đi xuôi dòng nước', 'Đi ngược dòng nước', 'Đi hướng nào cũng được'],
        answer: 1,
        explain: 'Cổng Xanh đi xuôi dòng (Downstream), còn cổng Đỏ bắt buộc VĐV xoay thuyền chèo ngược dòng nước (Upstream).',
      },
      {
        q: 'Nếu thuyền chạm nhẹ vào cọc cổng khi đang vượt qua hợp lệ, VĐV bị phạt bao nhiêu giây?',
        options: ['+2 giây', '+10 giây', '+50 giây'],
        answer: 0,
        explain: 'Chạm cổng bị cộng +2 giây; chỉ khi bỏ sót cổng hoặc đi sai chiều mới bị phạt nặng +50 giây.',
      },
    ],
  },
  {
    key: 'swimming',
    name: 'Bơi lội',
    icon: '🏊',
    category: 'combat-speed',
    catLabel: 'Đối kháng & Tốc độ',
    federation: 'World Aquatics',
    summary: 'Thi đấu tốc độ trong hồ bơi phân làn theo 4 kiểu bơi chuẩn: Tự do, Ngửa, Ếch, Bướm và Hỗn hợp; về đích nhanh nhất thắng.',
    facts: {
      players: 'Cá nhân / Tiếp sức 4 người',
      duration: '50 m → 1.500 m',
      venue: 'Hồ 50 m (8–10 làn)',
      equipment: 'Kính bơi, mũ bơi, phao ngăn làn',
    },
    scoring: [
      { label: 'Chạm bảng đích điện tử', value: '1/100 giây', desc: 'Xếp hạng trực tiếp theo thời gian hoàn thành nhỏ nhất' },
      { label: '4 kiểu bơi chính', value: 'Sải · Ngửa · Ếch · Bướm', desc: 'Bơi Hỗn hợp cá nhân theo thứ tự: Bướm → Ngửa → Ếch → Tự do' },
    ],
    objective: 'Hoàn thành đúng cự ly quy định nhanh nhất mà không phạm lỗi xuất phát, kỹ thuật kiểu bơi hay chạm thành quay vòng.',
    rules: [
      { title: 'Xuất phát 1 lần duy nhất (One-Start Rule)', desc: 'VĐV xuất phát trước tiếng còi hiệu lệnh (False Start) bị loại trực tiếp (DQ) ngay lần vi phạm đầu tiên.' },
      { title: 'Giới hạn lặn 15 mét', desc: 'Ở bơi Tự do, Ngửa và Bướm, đầu VĐV phải trồi lên mặt nước trước khi vượt quá vạch đánh dấu 15 m sau xuất phát và sau mỗi lần quay vòng.' },
      { title: 'Chạm thành 2 tay ở Bơi Ếch & Bướm', desc: 'Khi quay vòng và chạm đích, cả hai tay phải chạm tường cùng một lúc và tách biệt nhau (không chồng lên nhau).' },
      { title: 'Bơi Ngửa xuất phát dưới nước', desc: 'Kiểu bơi duy nhất xuất phát từ dưới nước bám tay vào thanh ngang; phải duy trì tư thế nằm ngửa suốt đường bơi trừ lúc xoay người quay vòng.' },
      { title: 'Thứ tự Bơi Hỗn hợp (Medley)', desc: 'Cá nhân: Bướm → Ngửa → Ếch → Tự do. Tiếp sức 4×100m hỗn hợp: Ngửa → Ếch → Bướm → Tự do (vì Ngửa xuất phát dưới nước).' },
    ],
    fouls: [
      { name: 'Xuất phát phạm quy (False Start)', severity: 'danger', desc: 'Cử động rời bục trước tín hiệu → bị loại (DQ) ngay lập tức.' },
      { name: 'Sai kỹ thuật kiểu bơi / Chạm 1 tay', severity: 'danger', desc: 'Đập chân sải khi bơi ếch, hoặc chỉ chạm 1 tay khi quay vòng/về đích bơi ếch & bướm → DQ.' },
      { name: 'Lặn quá vạch 15 m / Chuyển tiếp sức sớm', severity: 'danger', desc: 'Lặn vượt phao đỏ 15 m hoặc người tiếp sức rời bục trước khi đồng đội chạm thành (-0,03s dung sai) → DQ.' },
    ],
    glossary: [
      { term: 'Flip Turn (Quay vòng lộn)', def: 'Kỹ thuật lộn người đạp chân đẩy thành bể mà không cần chạm tay (dùng cho Tự do & Ngửa).' },
      { term: 'Touchpad', def: 'Bảng cảm ứng điện tử gắn cuối làn bể tự động bấm giờ khi VĐV chạm vào.' },
      { term: 'Cờ 5 mét (Backstroke Flags)', def: 'Dây cờ tam giác treo ngang cách thành bể 5 m giúp VĐV bơi ngửa căn khoảng cách quay vòng.' },
      { term: 'DQ (Disqualified)', def: 'Bị hủy thành tích thi đấu do vi phạm luật bơi hoặc xuất phát.' },
    ],
    aiCues: 'Hồ bơi nước xanh trong có các dây phao nhựa nổi phân làn thẳng tắp, vạch kẻ chữ T đen dưới đáy bể, VĐV đội mũ bơi cao su và đeo kính bơi đang sải tay hoặc bật từ bục xuất phát.',
    confusedWith: ['canoe slamon'],
    diagramType: 'swimming',
    diagramLegend: ['Chiều dài hồ Olympic: 50 m', 'Vạch giới hạn lặn: 15 m', 'Dây cờ báo quay vòng: 5 m', '8 làn thi đấu rộng 2,5 m/làn'],
    quiz: [
      {
        q: 'Hai kiểu bơi nào bắt buộc VĐV phải chạm thành quay vòng và về đích bằng CẢ HAI TAY cùng lúc?',
        options: ['Tự do và Ngửa', 'Ếch và Bướm', 'Tự do và Bướm'],
        answer: 1,
        explain: 'Luật World Aquatics quy định Bơi Ếch và Bơi Bướm bắt buộc chạm tường đồng thời bằng hai tay khi quay vòng và về đích.',
      },
      {
        q: 'Giới hạn khoảng cách lặn tối đa sau xuất phát và sau mỗi lần quay vòng ở bơi Tự do, Ngửa, Bướm là bao nhiêu?',
        options: ['10 mét', '15 mét', '25 mét'],
        answer: 1,
        explain: 'Đầu VĐV phải phá vỡ mặt nước trước khi vượt qua mốc 15 m (được đánh dấu bằng phao đỏ trên dây làn).',
      },
    ],
  },
  {
    key: 'tennis',
    name: 'Quần vợt',
    icon: '🎾',
    category: 'individual',
    catLabel: 'Cá nhân & Kỹ thuật',
    federation: 'ITF / ATP / WTA',
    summary: 'Thi đấu đơn hoặc đôi trên sân chia lưới thấp, dùng vợt đánh bóng nỉ vàng sang sân đối thủ với hệ điểm 15 – 30 – 40 – Game – Set.',
    facts: {
      players: 'Đơn (1v1) hoặc Đôi (2v2)',
      duration: 'Thắng 2/3 hoặc 3/5 Set',
      venue: 'Sân cứng / Đất nện / Cỏ',
      equipment: 'Vợt lưới dây, bóng nỉ vàng',
    },
    scoring: [
      { label: 'Điểm trong Game', value: '0 → 15 → 30 → 40', desc: 'Hòa 40–40 (Deuce) cần thắng 2 điểm liên tiếp (Advantage → Game)' },
      { label: 'Thắng Set', value: '6 Game (cách >= 2)', desc: 'Hòa 6–6 đánh loạt Tie-break đến 7 điểm (cách biệt >= 2)' },
    ],
    objective: 'Đánh quả bóng qua lưới rơi vào phần sân hợp lệ của đối phương sao cho đối phương không thể đánh trả hợp lệ trước lần nảy thứ hai.',
    rules: [
      { title: 'Giao bóng chéo ô (2 cơ hội)', desc: 'Người giao đứng sau vạch cuối sân, giao bóng sang ô giao bóng chéo phía đối diện. Lỗi lần 1 được giao lại lần 2; lỗi cả 2 (Double Fault) mất điểm.' },
      { title: 'Tối đa 1 lần nảy trên sân', desc: 'Người chơi có thể đánh bóng sống trên không (Volley) hoặc sau 1 lần bóng nảy; để nảy 2 lần là mất điểm.' },
      { title: 'Bóng chạm vạch là TRONG SÂN', desc: 'Nếu chỉ cần 1 phần nhỏ của quả bóng chạm mép ngoài vạch biên, pha bóng vẫn hợp lệ (In).' },
      { title: 'Luật giao bóng chạm mép lưới (Let)', desc: 'Khi giao bóng, nếu bóng chạm mép lưới nhưng vẫn rơi đúng ô giao bóng chéo thì được giao lại lượt đó mà không tính lỗi.' },
      { title: 'Đổi sân & nghỉ ngắn', desc: 'Hai tay vợt đổi bên sân sau các game tổng lẻ (1, 3, 5, 7...) trong mỗi set để cân bằng nắng và gió.' },
    ],
    fouls: [
      { name: 'Lỗi giao bóng kép (Double Fault)', severity: 'warn', desc: 'Cả 2 lượt giao bóng đều rúc lưới hoặc ra ngoài ô chéo → đối thủ lập tức có điểm.' },
      { name: 'Foot Fault (Lỗi dẫm vạch giao bóng)', severity: 'muted', desc: 'Chân chạm hoặc bước qua vạch cuối sân trước khi vợt tiếp xúc bóng → tính 1 lỗi giao bóng.' },
      { name: 'Chạm lưới / Đánh bóng chưa qua lưới', severity: 'warn', desc: 'Người hoặc vợt chạm vào lưới khi bóng còn sống → mất điểm pha đó.' },
    ],
    glossary: [
      { term: 'Deuce (Hòa 40–40)', def: 'Trạng thái cần thắng liên tiếp 2 điểm (Lợi điểm Advantage + điểm quyết định) để thắng game.' },
      { term: 'Tie-break', def: 'Loạt đánh luân phiên giao bóng đến 7 điểm (cách >= 2) khi tỷ số set là 6–6.' },
      { term: 'Ace', def: 'Quả giao bóng hợp lệ ăn điểm ngay mà đối phương không kịp chạm vợt.' },
      { term: 'Break Point', def: 'Điểm cơ hội để người đỡ giao bóng thắng game cầm giao của đối thủ.' },
    ],
    aiCues: 'Tay vợt cầm vợt căng dây cỡ lớn, đánh quả bóng tròn màu vàng dạ quang qua lưới thấp sát mặt sân (cứng xanh dương, đất nện đỏ cam hoặc cỏ xanh) có 2 hành lang biên dọc cho đánh đôi.',
    confusedWith: ['volleyball', 'golf'],
    diagramType: 'tennis',
    diagramLegend: ['Chiều dài sân: 23,77 m', 'Rộng đơn: 8,23 m · Rộng đôi: 10,97 m', 'Ô giao bóng (Service Box): 6,40 m', 'Lưới giữa cao 0,914 m'],
    quiz: [
      {
        q: 'Khi bóng quần vợt rơi chạm vào mép ngoài của vạch biên sân thì trọng tài tính là gì?',
        options: ['Ra ngoài (Out)', 'Trong sân hợp lệ (In)', 'Đánh lại (Let)'],
        answer: 1,
        explain: 'Vạch biên là một phần của sân hợp lệ; bóng chạm vạch dù rất nhỏ vẫn tính là In.',
      },
      {
        q: 'Ở tỷ số 40–40 (Deuce), một tay vợt cần thắng bao nhiêu điểm liên tiếp để giành chiến thắng game đó?',
        options: ['1 điểm', '2 điểm', '3 điểm'],
        answer: 1,
        explain: 'Từ Deuce cần thắng 1 điểm lên Advantage (Lợi điểm) và thêm 1 điểm nữa để thắng Game.',
      },
    ],
  },
  {
    key: 'archery',
    name: 'Bắn cung',
    icon: '🏹',
    category: 'individual',
    catLabel: 'Cá nhân & Kỹ thuật',
    federation: 'WA (Liên đoàn Bắn cung Thế giới)',
    summary: 'Cung thủ giương cung bắn mũi tên vào bia 10 vòng đồng tâm ở cự ly 70 m; càng gần tâm vàng (10 điểm) điểm càng cao.',
    facts: {
      players: 'Cá nhân / Đồng đội 3 người',
      duration: '72 mũi vòng loại + đấu Set',
      venue: 'Trường bắn cự ly 70 m',
      equipment: 'Cung Recurve, mũi tên, bia 122 cm',
    },
    scoring: [
      { label: 'Vòng Vàng (tâm)', value: '10 – 9 điểm', desc: 'Chính giữa có vòng X nhỏ dùng phân định khi bằng điểm' },
      { label: 'Đỏ / Xanh / Đen / Trắng', value: '8–7 / 6–5 / 4–3 / 2–1', desc: 'Mỗi màu gồm 2 vòng điểm giảm dần từ trong ra ngoài' },
      { label: 'Đấu loại trực tiếp', value: 'Đạt 6 điểm Set', desc: 'Mỗi set 3 mũi: thắng = 2đ, hòa = 1đ; hòa 5–5 bắn 1 mũi Shoot-off' },
    ],
    objective: 'Đạt tổng điểm cao nhất ở vòng phân hạng 72 mũi (tối đa 720đ) và vượt qua đối thủ theo thể thức đấu Set (chạm 6 điểm trước) ở vòng loại trực tiếp.',
    rules: [
      { title: 'Cự ly và kích thước bia chuẩn Olympic', desc: 'Bắn cung 1 dây (Recurve) thi đấu ngoài trời ở cự ly 70 m với mặt bia đường kính 122 cm (vòng 10 điểm chỉ rộng 12,2 cm).' },
      { title: 'Mũi tên chạm vạch tính vòng điểm cao hơn', desc: 'Nếu thân mũi tên cắm chạm vào đường ranh giới giữa hai vòng, cung thủ luôn được hưởng điểm của vòng bên trong cao hơn.' },
      { title: 'Giới hạn thời gian bắn', desc: 'Vòng loại: 4 phút/6 mũi (hoặc 2 phút/3 mũi). Đấu loại trực tiếp luân phiên: chỉ 20 giây cho mỗi mũi tên.' },
      { title: 'Loạt bắn quyết định (Shoot-off)', desc: 'Khi tỷ số Set hòa 5–5, mỗi người bắn đúng 1 mũi tên; ai điểm cao hơn hoặc mũi tên gần tâm bia hơn (đo bằng thước) sẽ thắng.' },
      { title: 'An toàn vạch bắn', desc: 'Chỉ được giương cung khi đèn xanh và tiếng còi hiệu lệnh vang lên; mũi tên không rời vạch 3 m phía trước được phép bắn lại.' },
    ],
    fouls: [
      { name: 'Bắn quá thời gian quy định', severity: 'danger', desc: 'Mũi tên bắn sau tiếng còi hết giờ khiến cung thủ bị trừ mất mũi tên cao điểm nhất trong loạt đó (tính 0 điểm).' },
      { name: 'Bước qua vạch bắn', severity: 'warn', desc: 'Cung thủ phải đứng dạng hai chân hai bên vạch bắn (Shooting Line), không lấn sang phía bia.' },
      { name: 'Vi phạm quy chuẩn trang bị', severity: 'warn', desc: 'Cung Recurve Olympic không được gắn thấu kính phóng đại hay bộ thả dây cơ học (chỉ dùng cho cung Compound).' },
    ],
    glossary: [
      { term: 'Recurve Bow', def: 'Cung 1 dây cánh cong ngược hai đầu — loại cung chuẩn duy nhất tại Olympic.' },
      { term: 'Vòng X (Inner 10)', def: 'Vòng tròn nhỏ nhất giữa tâm 10 điểm, dùng làm chỉ số phụ xếp hạng khi hòa điểm.' },
      { term: 'Shoot-off', def: 'Loạt bắn 1 mũi tên sinh tử khi hai cung thủ hòa 5–5 ở vòng loại trực tiếp.' },
      { term: 'Quiver', def: 'Ống đeo hông đựng mũi tên của cung thủ.' },
    ],
    aiCues: 'Vận động viên đứng nghiêng người giương cung có thanh ổn định dài (Stabilizer) hướng về phía trước, tay kéo dây đặt sát cằm, đeo ống tên ở hông hoặc có bia mục tiêu 5 vòng màu vàng-đỏ-xanh-đen-trắng.',
    confusedWith: ['golf', 'high jump'],
    diagramType: 'archery',
    diagramLegend: ['Cự ly Olympic: 70 m · Bia Ø 122 cm', 'Vàng: 10–9 · Đỏ: 8–7 · Xanh: 6–5', 'Đen: 4–3 · Trắng: 2–1 · Ngoài bia: 0', 'Chạm vạch = tính vòng điểm cao hơn'],
    quiz: [
      {
        q: 'Nếu một mũi tên cắm trúng đúng đường vạch ngăn cách giữa vòng 9 và vòng 10, cung thủ được tính mấy điểm?',
        options: ['9 điểm', '9,5 điểm', '10 điểm'],
        answer: 2,
        explain: 'Theo luật World Archery, mũi tên chạm vạch chia giữa hai vòng luôn được tính điểm của vòng cao hơn (10 điểm).',
      },
      {
        q: 'Vòng tròn nhỏ có ký hiệu chữ X ở chính giữa tâm vàng dùng để làm gì?',
        options: ['Cộng thành 12 điểm', 'Làm tiêu chí phụ phân hạng khi bằng điểm (vẫn tính 10 điểm)', 'Không có tác dụng'],
        answer: 1,
        explain: 'Vòng X vẫn tính 10 điểm nhưng số mũi trúng X được dùng để xếp hạng trên nếu hai VĐV cùng tổng điểm.',
      },
    ],
  },
  {
    key: 'golf',
    name: 'Đánh gôn',
    icon: '⛳',
    category: 'individual',
    catLabel: 'Cá nhân & Kỹ thuật',
    federation: 'R&A / USGA',
    summary: 'Người chơi dùng bộ gậy (tối đa 14 cây) đưa bóng nhỏ vào 18 lỗ trên sân cỏ với tổng số gậy ít nhất có thể.',
    facts: {
      players: 'Cá nhân (hoặc đội 2 người)',
      duration: '18 lỗ / vòng (giải 4 vòng)',
      venue: 'Sân cỏ rộng 50–70 ha',
      equipment: 'Tối đa 14 gậy, bóng gôn lõm',
    },
    scoring: [
      { label: 'Albatross / Eagle', value: '-3 / -2 so với Par', desc: 'Đưa bóng vào lỗ ít hơn chuẩn 2 hoặc 3 gậy; 1 gậy vào lỗ = Hole-in-One' },
      { label: 'Birdie / Par', value: '-1 / 0 so với Par', desc: 'Par là số gậy chuẩn của lỗ (Par 3, Par 4 hoặc Par 5)' },
      { label: 'Bogey / Double', value: '+1 / +2 so với Par', desc: 'Càng ít tổng gậy (điểm âm sâu) càng xếp hạng cao' },
    ],
    objective: 'Hoàn thành 18 lỗ golf (thường chuẩn Par 72) từ khu vực phát bóng (Tee Box) vào hố cắm cờ trên Green bằng tổng số gậy thấp nhất (Stroke Play) hoặc thắng nhiều lỗ hơn đối thủ (Match Play).',
    rules: [
      { title: 'Đánh bóng đúng nơi bóng nằm', desc: 'Nguyên tắc vàng "Play the ball as it lies": không được tự ý nhặt, di chuyển bóng hay bẻ cành cây chắn hướng đánh (trừ khi lên Green được đánh dấu nhấc lau bóng).' },
      { title: 'Giới hạn tối đa 14 cây gậy', desc: 'Túi gậy mang ra sân chỉ được chứa tối đa 14 cây (Driver, Wood, Iron, Wedge, Putter). Mang dư bị phạt gậy.' },
      { title: 'Khu vực phát bóng (Teeing Area)', desc: 'Cú phát bóng đầu mỗi lỗ phải đặt bóng giữa và ngang/sau 2 cọc đánh dấu Tee Marker (tối đa 2 chiều dài gậy về phía sau).' },
      { title: 'Luật trong hố cát (Bunker)', desc: 'Trước khi thực hiện cú đánh trong bẫy cát, không được chạm đầu gậy xuống mặt cát để thử độ cứng hoặc làm phẳng cát.' },
      { title: 'Thứ tự đánh bóng', desc: 'Ở mỗi lỗ mới, người có điểm tốt nhất lỗ trước phát bóng đầu tiên (Honour). Trên sân, người có bóng xa cờ nhất đánh trước.' },
    ],
    fouls: [
      { name: 'Out of Bounds (Cọc trắng) / Mất bóng', severity: 'danger', desc: 'Bóng bay ngoài biên hoặc tìm quá 3 phút không thấy → phạt +1 gậy và quay về vị trí cũ đánh lại (Stroke & Distance).' },
      { name: 'Vùng phạt nước (Cọc đỏ / vàng)', severity: 'warn', desc: 'Bóng rơi ao hồ → phạt +1 gậy để thả bóng (Drop) bên ngoài theo điểm bóng cắt biên vùng phạt.' },
      { name: 'Chạm cát trong Bunker / Đánh nhầm bóng', severity: 'warn', desc: 'Bị cộng phạt +2 gậy ở thể thức Đấu gậy (Stroke Play) hoặc xử thua lỗ đó ở Đấu lỗ (Match Play).' },
    ],
    glossary: [
      { term: 'Par', def: 'Số gậy tiêu chuẩn để hoàn thành 1 lỗ (Par 3, 4, 5) hoặc cả sân (thường Par 72).' },
      { term: 'Fairway & Rough', def: 'Fairway là dải cỏ cắt ngắn mịn giữa sân; Rough là cỏ rậm hai bên gây khó đánh.' },
      { term: 'Green & Putter', def: 'Vùng cỏ cực mịn quanh lỗ cắm cờ, nơi dùng gậy gạt Putter lăn bóng vào hố.' },
      { term: 'Bunker', def: 'Hố cát chướng ngại vật đặt dọc đường bóng hoặc quanh Green.' },
    ],
    aiCues: 'Bãi cỏ xanh rộng mênh mông có hố cát trắng, cờ nhỏ trên thảm cỏ mịn, người chơi mặc áo polo đội mũ lưỡi trai đang thực hiện động tác vung gậy cán mảnh (Swing) hoặc cúi người gạt bóng (Putt).',
    confusedWith: ['baseball', 'field hockey'],
    diagramType: 'golf',
    diagramLegend: ['Tee Box: điểm phát bóng', 'Fairway (cỏ ngắn) & Rough (cỏ dày)', 'Bunker (hố cát) & bẫy nước', 'Green: vùng cỏ mịn có lỗ cờ Ø 10,8 cm'],
    quiz: [
      {
        q: 'Trên một lỗ Par 4, người chơi hoàn thành bằng đúng 3 gậy thì kết quả đó gọi là gì?',
        options: ['Eagle', 'Birdie', 'Bogey'],
        answer: 1,
        explain: 'Ít hơn Par 1 gậy gọi là Birdie (-1); ít hơn 2 gậy gọi là Eagle (-2); nhiều hơn 1 gậy gọi là Bogey (+1).',
      },
      {
        q: 'Một vận động viên golf được phép mang tối đa bao nhiêu cây gậy trong túi khi thi đấu?',
        options: ['10 cây gậy', '14 cây gậy', '18 cây gậy'],
        answer: 1,
        explain: 'Theo Luật 4.1b của R&A/USGA, số gậy tối đa được mang trong vòng đấu là 14 cây.',
      },
    ],
  },
  {
    key: 'high jump',
    name: 'Nhảy cao',
    icon: '🏃',
    category: 'individual',
    catLabel: 'Cá nhân & Kỹ thuật',
    federation: 'World Athletics',
    summary: 'Nội dung điền kinh cá nhân: chạy đà hình chữ J, giậm nhảy bằng MỘT CHÂN duy nhất để đưa thân người vượt qua xà ngang không làm rơi xà.',
    facts: {
      players: 'Thi đấu cá nhân',
      duration: 'Tối đa 3 lần / mức xà',
      venue: 'Khu chạy đà + đệm dày',
      equipment: '2 cột đỡ, xà dài 4 m, giày đinh',
    },
    scoring: [
      { label: 'Thành tích chính', value: 'Mức xà cao nhất (m)', desc: 'Ai vượt qua mức xà cao nhất sẽ giành chiến thắng' },
      { label: 'Phân định khi hòa', value: 'Ít lần nhảy hỏng', desc: 'Xét ít lần hỏng ở mức xà đó → ít tổng lần hỏng cả giải → Jump-off' },
    ],
    objective: 'Chạy đà và bật nhảy vượt qua thanh xà ngang đặt ở độ cao tăng dần sau mỗi lượt mà không làm xà rơi khỏi giá đỡ.',
    rules: [
      { title: 'Bắt buộc giậm nhảy bằng MỘT CHÂN', desc: 'Luật quan trọng nhất của nhảy cao: VĐV chỉ được phép bật nhảy lên bằng 1 chân duy nhất; giậm cả 2 chân là phạm quy.' },
      { title: 'Kỹ thuật Fosbury Flop', desc: 'Hầu hết VĐV hiện đại chạy đà theo đường cong chữ J, bật nhảy xoay lưng uốn cong qua xà và tiếp đất bằng lưng trên tấm đệm dày.' },
      { title: 'Tối đa 3 lần hỏng liên tiếp', desc: 'Ở mỗi mức xà có 3 lượt nhảy (ký hiệu O = qua, X = hỏng, - = bỏ qua). Ba lần X liên tiếp (dù cùng hay khác mức xà) sẽ bị loại.' },
      { title: 'Chiến thuật bỏ qua mức xà (Pass)', desc: 'VĐV có quyền bỏ qua một mức xà (hoặc giữ lượt còn lại sau 1–2 lần hỏng) để nhảy thẳng lên mức cao hơn.' },
      { title: 'Hòa vị trí nhất (Jump-off hoặc đồng HCV)', desc: 'Nếu bằng toàn bộ chỉ số phụ ở vị trí tranh HCV, hai VĐV có thể đấu Jump-off (mỗi người 1 lượt, hạ/nâng xà) hoặc đồng thuận chia sẻ HCV.' },
    ],
    fouls: [
      { name: 'Làm rơi xà khỏi giá đỡ (X)', severity: 'danger', desc: 'Bất kỳ phần nào của cơ thể chạm làm thanh xà rơi xuống (chạm rung nhưng không rơi vẫn tính qua!).' },
      { name: 'Giậm nhảy bằng 2 chân', severity: 'danger', desc: 'Vi phạm nguyên tắc cơ bản của môn nhảy cao → tính 1 lần hỏng.' },
      { name: 'Chạm mặt đất/đệm bên kia xà hoặc quá giờ', severity: 'warn', desc: 'Chạy đà chạm đệm bên kia mặt phẳng cột xà mà không nhảy qua, hoặc quá thời gian chuẩn bị (1 phút).' },
    ],
    glossary: [
      { term: 'Fosbury Flop', def: 'Kỹ thuật nhảy ngửa lưng qua xà nổi tiếng do Dick Fosbury phổ biến tại Olympic 1968.' },
      { term: 'Jump-off', def: 'Loạt nhảy phân định thắng thua trực tiếp khi 2 VĐV dẫn đầu hòa mọi chỉ số.' },
      { term: 'Chạy đà chữ J', def: 'Quỹ đạo chạy thẳng rồi bo cong giúp tạo lực ly tâm xoay thân qua xà.' },
      { term: 'Ký hiệu O / X / -', def: 'Bảng điểm chuẩn điền kinh: O (qua xà), X (hỏng), - (bỏ qua mức xà).' },
    ],
    aiCues: 'Vận động viên mặc đồ điền kinh uốn cong lưng bay ngược trên không vượt qua 1 thanh xà mảnh nằm ngang giữa 2 cột đứng, phía dưới là tấm đệm hạ cánh dày hình chữ nhật lớn trên sân vận động điền kinh.',
    confusedWith: ['uneven bars'],
    diagramType: 'high-jump',
    diagramLegend: ['Thanh xà dài 4 m đặt trên 2 cột', 'Đệm hạ cánh dày >= 0,6 m', 'Quỹ đạo chạy đà cong chữ J', 'Bắt buộc giậm nhảy bằng 1 chân'],
    quiz: [
      {
        q: 'Nếu VĐV nhảy qua xà, lưng chạm nhẹ làm thanh xà rung lắc mạnh nhưng xà KHÔNG rơi khỏi giá đỡ, cú nhảy có hợp lệ không?',
        options: ['Không hợp lệ, chạm xà là hỏng', 'Hợp lệ, miễn thanh xà không rơi khỏi giá đỡ', 'Phải nhảy lại'],
        answer: 1,
        explain: 'Cú nhảy chỉ bị tính hỏng (X) khi thanh xà rơi khỏi giá đỡ do tác động của VĐV; chạm rung mà vẫn giữ nguyên trên giá là hợp lệ (O).',
      },
      {
        q: 'Quy định bắt buộc về chân giậm nhảy trong môn Nhảy cao là gì?',
        options: ['Phải giậm nhảy bằng đúng 1 chân', 'Phải giậm nhảy bằng cả 2 chân', '1 chân hay 2 chân đều được'],
        answer: 0,
        explain: 'Luật World Athletics bắt buộc VĐV nhảy cao chỉ được giậm nhảy bằng một chân duy nhất.',
      },
    ],
  },
  {
    key: 'figure skating women',
    name: 'Trượt băng nghệ thuật nữ',
    icon: '⛸️',
    category: 'individual',
    catLabel: 'Cá nhân & Kỹ thuật',
    federation: 'ISU',
    summary: 'VĐV nữ biểu diễn các cú nhảy xoay trên không, động tác xoay trục và vũ đạo trên mặt băng kết hợp âm nhạc, chấm điểm theo hệ thống IJS.',
    facts: {
      players: 'Cá nhân nữ (Singles)',
      duration: 'Ngắn 2p40 + Tự do 4p',
      venue: 'Sân băng 60 × 30 m',
      equipment: 'Giày trượt lưỡi răng cưa, váy biểu diễn',
    },
    scoring: [
      { label: 'Điểm Kỹ thuật (TES)', value: 'Base + GOE (-5..+5)', desc: 'Cộng giá trị độ khó cú nhảy/xoay/bước + điểm chất lượng thực hiện' },
      { label: 'Điểm Nghệ thuật (PCS)', value: '3 tiêu chí (0–10)', desc: 'Bố cục (Composition), Trình diễn (Presentation), Kỹ năng trượt' },
      { label: 'Tổng điểm', value: 'Ngắn + Tự do − Trừ', desc: 'Cộng tổng 2 bài thi sau khi trừ lỗi ngã hoặc quá giờ' },
    ],
    objective: 'Trình diễn hai bài thi trên nền nhạc — Bài ngắn (Short Program) với 7 yếu tố bắt buộc và Bài tự do (Free Skating) với tối đa 12 yếu tố — đạt tổng điểm kỹ thuật và nghệ thuật cao nhất.',
    rules: [
      { title: 'Hai phần thi bắt buộc', desc: 'Bài ngắn (2 phút 40 giây ±10s) gồm 3 cú nhảy, 3 động tác xoay, 1 chuỗi bước. Bài tự do (4 phút ±10s) cho phép sáng tạo đến 7 cú nhảy, 3 xoay, 2 chuỗi bước/biên đạo.' },
      { title: '6 kiểu nhảy chính', desc: 'Gồm 3 nhảy mũi lưỡi (Toe Loop, Flip, Lutz) và 3 nhảy cạnh lưỡi (Salchow, Loop, Axel — duy nhất nhảy xuất phát hướng mặt về trước, dư nửa vòng).' },
      { title: 'Thưởng hiệp hai (10% Bonus)', desc: 'Các cú nhảy thực hiện ở nửa sau bài thi (khi thể lực suy giảm) được nhân thêm 10% giá trị cơ bản.' },
      { title: 'Giới hạn lặp nhảy (Zayak Rule)', desc: 'Trong Bài tự do, VĐV không được lặp lại quá nhiều lần cùng một kiểu nhảy 3 vòng/4 vòng (tối đa 2 loại nhảy được lặp và 1 trong 2 lần phải nằm trong tổ hợp).' },
      { title: 'Hạ cánh 1 chân mượt mà', desc: 'Cú nhảy đẹp đòi hỏi quay đủ vòng trên không và đáp xuống băng vững vàng bằng cạnh ngoài của 1 chân.' },
    ],
    fouls: [
      { name: 'Ngã trên băng (Fall)', severity: 'danger', desc: 'Mất thăng bằng chống tay/ngã → trừ trực tiếp -1,0 điểm mỗi lần ngã (ngã lần 3–4 trừ nặng hơn).' },
      { name: 'Thiếu vòng quay (< / <<)', severity: 'warn', desc: 'Đáp băng khi còn thiếu từ 1/4 vòng trở lên → giảm mạnh giá trị cơ bản và nhận điểm GOE âm.' },
      { name: 'Vi phạm thời lượng / Rơi phụ kiện', severity: 'muted', desc: 'Quá hoặc thiếu thời gian (-1,0đ mỗi 5 giây); rơi vật trang trí trang phục xuống băng (-1,0đ).' },
    ],
    glossary: [
      { term: 'Triple Axel (3A)', def: 'Cú nhảy khó bậc nhất ở nội dung nữ gồm 3,5 vòng xoay trên không vì bật hướng mặt về trước.' },
      { term: 'GOE (Grade of Execution)', def: 'Điểm thưởng/phạt chất lượng thực hiện từ -5 đến +5 do hội đồng giám khảo chấm.' },
      { term: 'Kiss & Cry', def: 'Khu vực ghế ngồi cạnh sân băng nơi VĐV và HLV chờ công bố điểm.' },
      { term: 'Spin (Động tác xoay)', def: 'Xoay tại chỗ trên một điểm của lưỡi giày (Layback, Camel, Sit, Biellmann Spin).' },
    ],
    aiCues: 'Sân băng trượt trong nhà sáng bóng có khán đài xung quanh, một VĐV nữ duy nhất mặc váy biểu diễn đính đá đi giày trượt băng trắng đang nhảy xoay trên không hoặc tạo dáng uốn dẻo trên 1 chân (không có gậy hay puck).',
    confusedWith: ['hockey', 'roller derby', 'uneven bars'],
    diagramType: 'skating',
    diagramLegend: ['Sân băng chuẩn ISU: 60 × 30 m', 'Bài ngắn: 2p40s (7 yếu tố)', 'Bài tự do: 4p00s (12 yếu tố)', 'Tổng điểm = TES + PCS − Lỗi trừ'],
    quiz: [
      {
        q: 'Trong 6 kiểu nhảy cơ bản của trượt băng nghệ thuật, kiểu nhảy nào duy nhất bật nhảy hướng mặt về phía trước và có thêm nửa vòng xoay?',
        options: ['Lutz', 'Salchow', 'Axel'],
        answer: 2,
        explain: 'Axel là kiểu nhảy duy nhất xuất phát hướng về trước nhưng đáp lùi, nên Triple Axel thực chất xoay tới 3,5 vòng!',
      },
      {
        q: 'Khi VĐV trượt băng nghệ thuật bị ngã lần đầu tiên trên băng, họ bị trừ trực tiếp bao nhiêu điểm?',
        options: ['-0,5 điểm', '-1,0 điểm', '-2,0 điểm'],
        answer: 1,
        explain: 'Mỗi lần ngã đầu và thứ hai bị trừ trực tiếp -1,0 điểm vào tổng điểm, đồng thời cú nhảy đó nhận GOE âm tối đa.',
      },
    ],
  },
  {
    key: 'uneven bars',
    name: 'Thể dục xà lệch',
    icon: '🤸',
    category: 'individual',
    catLabel: 'Cá nhân & Kỹ thuật',
    federation: 'FIG (Thể dục dụng cụ)',
    summary: 'Nội dung thể dục dụng cụ nữ trên hai thanh xà song song đặt lệch độ cao, kết hợp các vòng quay, động tác bay buông tay và cú xuống xà.',
    facts: {
      players: 'Cá nhân nữ (TDDC)',
      duration: '~30–45 giây liên hoàn',
      venue: 'Nhà thi đấu TDDC',
      equipment: 'Xà cao 2,50 m · Xà thấp 1,70 m',
    },
    scoring: [
      { label: 'Điểm Độ khó (D-Score)', value: 'Không giới hạn trần', desc: 'Tổng 8 kỹ năng khó nhất + 2,0đ yêu cầu cấu trúc + thưởng nối liền' },
      { label: 'Điểm Thực hiện (E-Score)', value: 'Khởi điểm 10,00', desc: 'Trừ dần lỗi tư thế, gập chân, dừng nhịp, ngã xà và tiếp đất' },
    ],
    objective: 'Thực hiện chuỗi động tác liên hoàn, trôi chảy không ngừng nghỉ giữa hai thanh xà lệch độ cao, thể hiện sức mạnh cánh tay, độ dẻo và khả năng kiểm soát trên không.',
    rules: [
      { title: 'Yêu cầu cấu trúc bắt buộc (Composition Requirements)', desc: 'Bài thi phải có đủ: động tác bay chuyển từ xà cao sang xà thấp (và ngược lại), động tác bay buông tay bắt lại trên cùng thanh xà (Release), kỹ năng đổi hướng nắm, và cú xuống xà (Dismount).' },
      { title: 'Nhịp điệu trôi chảy không dừng', desc: 'Mọi động tác phải nối tiếp nhịp nhàng; dừng lại lấy đà thừa (Empty swing) hoặc đứng yên trên xà thấp đều bị trừ điểm E-Score.' },
      { title: 'Lên lại xà trong 30 giây khi ngã', desc: 'Nếu bị ngã khỏi xà, VĐV bị trừ 1,0 điểm nhưng có tối đa 30 giây để trèo lên tiếp tục hoàn thành bài thi.' },
      { title: 'Điểm thưởng nối tổ hợp (Connection Value)', desc: 'Nối trực tiếp 2 kỹ năng độ khó cao (D/E+) không dừng sẽ nhận thêm +0,1 đến +0,2 điểm thưởng D-Score.' },
      { title: 'Tiếp đất vững chắc (Stick the Landing)', desc: 'Cú bật nhảy xuống xà cuối bài cần đáp bằng 2 chân khép sát, không bước thêm bước phụ hay chống tay.' },
    ],
    fouls: [
      { name: 'Ngã khỏi xà (Fall)', severity: 'danger', desc: 'Trừ trực tiếp -1,0 điểm thực hiện; quá 30 giây không lên lại sẽ kết thúc bài thi.' },
      { name: 'Lỗi tư thế (Form Deductions)', severity: 'warn', desc: 'Co đầu gối, tách chân, mũi chân không duỗi thẳng hoặc lệch trồng chuối quá 10 độ (-0,1 đến -0,3đ/lỗi).' },
      { name: 'Bước chân / Mất thăng bằng khi tiếp đất', severity: 'warn', desc: 'Nhảy lò cò nhỏ (-0,1đ), bước chân lớn (-0,3đ), chạm tay xuống thảm (-0,5đ), ngã ngồi (-1,0đ).' },
    ],
    glossary: [
      { term: 'Release Move', def: 'Động tác văng mình buông cả hai tay bay lên không rồi bắt lại thanh xà (vd Tkatchev, Jaeger).' },
      { term: 'Giant Swing', def: 'Động tác quay thẳng người 360 độ vòng quanh thanh xà cao để tích lũy đà.' },
      { term: 'Dismount', def: 'Động tác bật nhào lộn rời xà kết thúc bài thi và đáp xuống thảm.' },
      { term: 'Grips & Chalk', def: 'Miếng da bảo vệ lòng bàn tay và phấn magie trắng giúp tăng độ bám thanh xà.' },
    ],
    aiCues: 'Hai thanh xà gỗ bọc sợi thủy tinh song song ở 2 độ cao khác nhau nối với khung sắt và dây cáp căng, VĐV nữ mặc áo liền thân (Leotard) tay phủ phấn trắng đang đu, trồng chuối hoặc bay giữa hai thanh xà.',
    confusedWith: ['high jump', 'figure skating women'],
    diagramType: 'uneven-bars',
    diagramLegend: ['Thanh xà cao: ~2,50 m', 'Thanh xà thấp: ~1,70 m', 'Khoảng cách ngang: 1,30–1,80 m', 'Tổng điểm = D-Score + E-Score'],
    quiz: [
      {
        q: 'Nếu VĐV bị ngã khỏi xà lệch trong lúc thi đấu, họ bị trừ bao nhiêu điểm và có bao nhiêu giây để lên lại xà?',
        options: ['Bị loại ngay lập tức', 'Trừ 1,0 điểm và có 30 giây để lên lại xà', 'Trừ 0,5 điểm và có 60 giây'],
        answer: 1,
        explain: 'Theo Code of Points của FIG, ngã khỏi xà trừ -1,0 điểm thực hiện và VĐV có 30 giây để tiếp tục bài thi.',
      },
      {
        q: 'Hệ thống chấm điểm thể dục dụng cụ hiện đại gồm hai thành phần nào?',
        options: ['D-Score (Độ khó) + E-Score (Thực hiện)', 'TES + PCS', 'Điểm vòng loại + Điểm chung kết'],
        answer: 0,
        explain: 'FIG tính tổng điểm = D-Score (Difficulty — độ khó) + E-Score (Execution — thực hiện, xuất phát từ 10,00 trừ lỗi).',
      },
    ],
  },
]

const SPORT_RULES_BY_KEY: Readonly<Record<string, SportRule>> = Object.fromEntries(
  SPORT_RULES.map((rule) => [rule.key, rule]),
)

export function resolveSportRuleKey(label: string): string {
  const normalized = label.trim().toLowerCase()
  return Object.hasOwn(SPORT_RULE_ALIASES, normalized) ? SPORT_RULE_ALIASES[normalized] : normalized
}

export function getSportRule(label: string | null | undefined): SportRule | null {
  if (!label) return null
  const key = resolveSportRuleKey(label)
  return Object.hasOwn(SPORT_RULES_BY_KEY, key) ? SPORT_RULES_BY_KEY[key] : null
}

export function stripVietnameseDiacritics(input: string): string {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
}

export function filterSportRules(
  rules: readonly SportRule[],
  category: SportRuleCategory | 'all',
  query: string,
): SportRule[] {
  const q = stripVietnameseDiacritics(query.trim())
  return rules.filter((rule) => {
    if (category !== 'all' && rule.category !== category) return false
    if (!q) return true
    const haystack = stripVietnameseDiacritics(
      [
        rule.name,
        rule.key,
        rule.federation,
        rule.summary,
        rule.objective,
        rule.facts.players,
        rule.facts.duration,
        rule.facts.venue,
        rule.facts.equipment,
        ...rule.scoring.map((sc) => `${sc.label} ${sc.value} ${sc.desc}`),
        ...rule.rules.map((r) => `${r.title} ${r.desc}`),
        ...rule.fouls.map((f) => `${f.name} ${f.desc}`),
        ...rule.glossary.map((g) => `${g.term} ${g.def}`),
      ].join(' '),
    )
    return haystack.includes(q)
  })
}

export function getRuleCategoryCounts(
  rules: readonly SportRule[],
): Record<SportRuleCategory | 'all', number> {
  return {
    all: rules.length,
    team: rules.filter((r) => r.category === 'team').length,
    'combat-speed': rules.filter((r) => r.category === 'combat-speed').length,
    individual: rules.filter((r) => r.category === 'individual').length,
  }
}
