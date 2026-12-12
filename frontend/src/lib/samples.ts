// Sample photos copied unchanged from datasets/anh-ngoai or datasets/sports-classification
// (Wikimedia Commons / curated test frames).
export interface SamplePhoto {
  id: string
  /** Short Vietnamese caption for the button; the model's answer is never assumed. */
  caption: string
  src: string
  credit: string
  isHard?: boolean
}

export const SAMPLE_PHOTOS: readonly SamplePhoto[] = [
  { id: 'soccer', caption: 'Bóng đá', src: '/samples/soccer.jpg', credit: 'Wikimedia Commons: Nicaragua vs Costa Rica final women football' },
  { id: 'basketball', caption: 'Bóng rổ', src: '/samples/basketball.jpg', credit: 'Wikimedia Commons: Lewis Clinch dunking' },
  { id: 'formula-1', caption: 'Đua xe', src: '/samples/formula-1.jpg', credit: 'Wikimedia Commons: 2010 Malaysian GP opening lap' },
  { id: 'swimming', caption: 'Bơi lội', src: '/samples/swimming.jpg', credit: 'Wikimedia Commons: Aliena Start 50S WM 2017' },
  { id: 'golf', caption: 'Gôn', src: '/samples/golf.jpg', credit: 'Wikimedia Commons: DSC 7011 A golfer in mid-swing tees off' },
  { id: 'volleyball', caption: 'Bóng chuyền', src: '/samples/volleyball.jpg', credit: 'Wikimedia Commons: Volleyball match' },
]

export const HARD_SAMPLE_PHOTO: SamplePhoto = {
  id: 'hard-field-hockey',
  caption: 'Ảnh khó (<60%)',
  src: '/samples/hard-field-hockey.jpg',
  credit: 'Ảnh góc cận dễ gây nhầm lẫn (<60%) để kiểm chứng ngưỡng không chắc chắn và gợi ý chọn môn',
  isHard: true,
}

const preloadedSampleImages: HTMLImageElement[] = []
if (typeof window !== 'undefined' && typeof Image !== 'undefined') {
  for (const sample of [...SAMPLE_PHOTOS, HARD_SAMPLE_PHOTO]) {
    const img = new Image()
    img.decoding = 'sync'
    img.src = sample.src
    preloadedSampleImages.push(img)
  }
}

export const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const

export function isAcceptedImage(file: Pick<File, 'type' | 'name'>): boolean {
  if ((ACCEPTED_TYPES as readonly string[]).includes(file.type)) return true
  return !file.type && /\.(jpe?g|png|webp)$/i.test(file.name)
}

export function isHeicFile(file: Pick<File, 'type' | 'name'>): boolean {
  const mime = (file.type || '').toLowerCase()
  if (mime === 'image/heic' || mime === 'image/heif' || mime === 'image/heic-sequence' || mime === 'image/heif-sequence') {
    return true
  }
  return /\.hei[cf]$/i.test(file.name)
}
