import { circle, ellipse } from './brush.js'
import { retouch } from './retouch.js'

// The photograph (made once by mountains.js): what is where in it, by outline. It is changed as any
// picture from outside is, by working on its pixels.
const ridgeLine = 'L0 712L130 724L270 742L410 728L560 716L700 712L880 704L1040 706L1200 704V0H0Z'
const regions = [
  { id: 'sky', name: '天空', d: `M0 0${ridgeLine}` },
  { id: 'sun', name: '太阳', d: circle(846, 520, 128) },
  { id: 'far', name: '远山', d: 'M0 712L270 742L560 716L880 704L1200 704V900L960 860L700 900L420 880L200 850L0 880Z' },
  { id: 'mist', name: '云雾', d: ellipse(500, 1010, 330, 128) },
  { id: 'peak', name: '山峰', d: 'M650 1010L760 900L840 842L930 780L1010 770L1100 850L1200 1010V1250L1000 1230L860 1180L740 1100Z' },
  { id: 'forest', name: '松林', d: 'M0 1240L130 1080L260 1110L420 1150L560 1140L720 1050L860 1060L1000 1160L1200 1300V1600H0Z' },
]
let image = null

export const photo = {
  id: 'photo',
  name: '晨雾山林',
  w: 1200,
  h: 1600,
  season: '照片',
  file: 'assets/photo.jpg',
  async prepare() {
    if (!image) {
      image = new Image()
      image.src = new URL('../assets/photo.jpg', import.meta.url).href
      await image.decode()
    }
  },
  paint(ctx, state) {
    retouch(ctx, image, this.w, this.h, state, regions)
    return regions.map(region => ({ ...region, matrix: [1, 0, 0, 1, 0, 0] }))
  },
}
