import { circle, clear, mix } from './brush.js'
import { smooth } from './outline.js'
import { boundsOf, retouch, surface } from './retouch.js'

// The photograph (made once by mountains.js) and what is where in it. The lines run along its ridges: they were
// traced from how far away each place was when it was made. Its sun and its mist can go: it was made without them
// too. All else in it is changed as in any picture from outside, by working on its pixels.
const along = (...rings) =>
  rings
    .map(ring => {
      const n = ring.trim().split(/\s+/).map(Number)
      return smooth(
        n.flatMap((x, i) => (i % 2 ? [] : [[x, n[i + 1]]])),
        1,
        9,
      )
    })
    .join('')
const regions = [
  {
    id: 'sky',
    name: '天空',
    d: along(`0 2 1198 0 1198 707 1182 715 1158 708 1118 714 1066 706 1022 711 1010 708 998 711 982 708 966 711 946 723 930 709 906 704
    886 713 854 708 818 709 806 714 790 705 754 709 738 706 722 713 678 708 658 712 642 710 606 715 594 720 570 719 538 728
    474 734 430 748 374 748 334 742 314 748 286 738 266 725 218 718 202 721 178 715 162 717 134 708 114 715 98 713 82 706 62 715
    38 713 26 707 10 711 2 710`),
  },
  { id: 'sun', name: '太阳', d: circle(822, 560, 122) },
  {
    id: 'far',
    name: '群山',
    d: along(`737 706 754 709 790 705 806 714 818 709 854 708 886 713 906 704 930 709 946 723 966 711 982 708 998 711 1010 708 1022 711
    1066 706 1118 714 1158 708 1182 715 1198 707 1198 1066 1154 1045 1134 1028 1118 1002 1100 962 1078 938 1034 928 982 928
    942 936 902 937 890 931 866 900 854 896 840 906 829 926 802 1018 766 1041 750 1045 739 1058 706 1083 709 1074 759 1026
    761 1018 750 1009 682 1012 650 1004 634 1004 594 1012 538 1012 510 1016 502 1014 494 1006 493 998 498 990 514 977 571 946
    596 922 610 902 610 894 600 878 604 846 598 833 582 828 534 832 502 824 470 824 457 830 443 846 430 854 398 860 370 851
    354 832 338 825 326 829 310 846 298 851 246 844 226 852 216 870 228 910 221 938 225 950 234 959 354 1022 358 1030 356 1038
    350 1042 322 1048 306 1048 274 1040 246 1042 241 1050 246 1062 266 1076 286 1085 287 1090 282 1093 270 1091 262 1082 242 1074
    222 1071 214 1065 210 1050 202 1051 194 1063 162 1063 153 1070 128 1110 66 1160 30 1175 2 1178 2 710 10 711 26 707 38 713
    62 715 82 706 98 713 114 715 134 708 162 717 178 715 202 721 218 718 266 725 286 738 314 748 334 742 374 748 430 748 474 734
    538 728 570 719 594 720 610 714 642 710 658 712 674 708 722 713`),
  },
  {
    id: 'mist',
    name: '云雾',
    d: along(
      `332 826 342 825 350 829 370 851 398 860 430 854 443 846 457 830 470 824 502 824 534 832 562 828 592 830 599 834 604 842
    600 878 610 894 610 902 596 922 571 946 514 977 498 990 493 1002 496 1010 506 1016 518 1016 538 1012 594 1012 634 1004
    650 1004 682 1012 730 1012 746 1009 758 1014 759 1026 696 1086 678 1099 646 1115 574 1135 470 1148 430 1148 370 1135 350 1127
    333 1118 302 1089 258 1071 242 1056 242 1046 250 1040 278 1040 306 1048 322 1048 350 1042 358 1030 354 1022 346 1017 228 954
    221 938 228 918 228 906 216 874 222 857 238 845 254 844 298 851 310 846 322 832`,
      `1100 1130 1138 1128 1199 1138 1198 1404 1142 1404 1126 1398 1110 1388 1093 1358 1092 1322 1097 1306 1114 1286 1114 1270
    1106 1264 1078 1259 1062 1251 1002 1211 994 1202 992 1190 997 1178 1026 1145 1058 1132`,
    ),
  },
  {
    id: 'mesa',
    name: '平顶山',
    d: along(`849 898 858 896 866 900 890 931 902 937 942 936 982 928 1034 928 1062 932 1079 938 1102 965 1118 1002 1134 1028 1154 1045
    1198 1066 1198 1136 1138 1128 1058 1132 1034 1141 1014 1155 1006 1155 958 1095 950 1080 935 1066 914 1057 906 1040 886 1044
    870 1031 846 1020 808 1014 807 1006 829 926 837 910`),
  },
  {
    id: 'peak',
    name: '山脊',
    d: along(`805 1018 822 1016 846 1020 870 1031 886 1044 906 1040 914 1057 940 1070 1007 1158 1007 1166 997 1178 992 1194 998 1209
    1013 1222 990 1215 954 1231 934 1229 902 1234 886 1232 870 1250 850 1258 806 1265 790 1263 762 1251 746 1259 658 1266
    634 1260 622 1262 610 1260 510 1268 458 1268 434 1263 374 1270 354 1266 342 1270 326 1270 310 1264 282 1268 226 1251 182 1224
    126 1201 46 1216 34 1222 1 1222 2 1178 30 1175 66 1160 128 1110 158 1065 194 1063 206 1049 210 1050 215 1066 222 1071
    242 1074 278 1094 294 1087 302 1089 333 1118 358 1131 426 1148 470 1148 570 1136 598 1128 622 1132 658 1118 687 1102 750 1046
    766 1040`),
  },
  {
    id: 'forest',
    name: '松林',
    d: along(`115 1202 126 1201 158 1214 186 1226 226 1251 278 1267 310 1264 326 1270 342 1270 354 1266 374 1270 434 1263 458 1268 510 1268
    610 1260 622 1262 634 1260 658 1266 746 1259 762 1251 790 1263 806 1265 850 1258 870 1250 886 1232 902 1234 934 1229 954 1231
    970 1222 994 1216 1022 1232 1050 1241 1078 1259 1098 1261 1114 1270 1114 1286 1097 1306 1092 1322 1093 1358 1110 1388
    1126 1398 1142 1404 1198 1404 1200 1598 2 1600 1 1226 34 1222 46 1216`),
  },
]
// Where a part is once it was moved or made larger.
const placed = ({ d }, { scale = 1, dx = 0, dy = 0 } = {}) => {
  if (scale === 1 && !dx && !dy) return [1, 0, 0, 1, 0, 0]
  const { x, y, w, h } = boundsOf(d)
  return [scale, 0, 0, scale, (x + w / 2) * (1 - scale) + dx, (y + h / 2) * (1 - scale) + dy]
}
const size = { w: 1200, h: 1600 },
  files = new Map()
async function load(name) {
  if (files.has(name)) return
  const image = new Image()
  image.src = new URL(`../assets/${name}.jpg`, import.meta.url).href
  await image.decode()
  files.set(name, image)
}
// Which of its pictures a wish starts from, and what is done to the sun by itself.
function plan({ parts = {}, time }) {
  const { sun = {}, mist = {} } = parts,
    painted = time === 'night' || Boolean(sun.tint) || sun.swap === 'moon',
    carried = !painted && ((sun.scale ?? 1) !== 1 || Boolean(sun.dx) || Boolean(sun.dy)),
    [whole, still] = mist.hidden ? ['photo-clear', 'photo-bare'] : ['photo', 'photo-still']
  return { sun, painted, carried, from: sun.hidden || painted || carried ? still : whole }
}
// The light of its own sun somewhere else, or larger: the same three falls of light it was made with (mountains.js),
// two of them in the sky alone.
const falls = [
  { reach: 0.86, at: d => Math.exp(-d * d * 7), adds: [0.12, 0.05, 0], takes: [0, 0, 0.09], sky: true },
  { reach: 0.3, at: d => Math.exp(-d * d * 60), adds: [0.16, 0.16, 0.12], sky: true },
  { reach: 1.1, at: d => Math.exp(-d * 4.6), adds: [0.15, 0.108, 0.063] },
]
function inSky(ctx) {
  ctx.globalCompositeOperation = 'destination-in'
  ctx.fillStyle = '#000'
  ctx.shadowColor = '#000'
  ctx.shadowBlur = 4
  ctx.fill(new Path2D(regions[0].d))
}
function carry(on, { x, y, scale }) {
  for (const { reach, at, adds, takes, sky } of falls)
    for (const [share, how] of [
      [adds, 'lighter'],
      [takes, 'difference'],
    ]) {
      if (!share) continue
      const layer = surface(size.w, size.h),
        ctx = layer.getContext('2d'),
        r = reach * size.w,
        g = ctx.createRadialGradient(x, y, 0, x, y, r * scale)
      for (let i = 0; i <= 24; i++) {
        const t = i / 24,
          light = at(t * reach) - at(reach) * t
        g.addColorStop(t, `rgb(${share.map(part => Math.round(part * light * 255)).join(',')})`)
      }
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size.w, size.h)
      if (sky) inSky(ctx)
      on.save()
      on.globalCompositeOperation = how
      on.drawImage(layer, 0, 0)
      on.restore()
    }
}
// Another sun, or a moon: a disc and the light round it, behind the mountains.
function shine(on, { x, y, w }, wish, night) {
  const moon = night || wish.swap === 'moon',
    r = (w / 2) * (moon ? 0.6 : 0.94),
    core = wish.tint ? mix(wish.tint, '#fff3d6', 0.12) : moon ? '#f6f7fb' : '#fffdc6',
    rim = wish.tint ?? core,
    halo = wish.tint ?? (moon ? '#c3d2f5' : '#ffd793')
  const layer = surface(size.w, size.h),
    ctx = layer.getContext('2d'),
    round = (radius, stops) => {
      const g = ctx.createRadialGradient(x + w / 2, y + w / 2, 0, x + w / 2, y + w / 2, radius)
      for (const [at, color, alpha] of stops) g.addColorStop(at, clear(color, alpha))
      ctx.fillStyle = g
      ctx.fillRect(0, 0, size.w, size.h)
    }
  round(r * (moon ? 3.4 : 5), [
    [0, halo, moon ? 0.5 : 0.8],
    [0.2, halo, moon ? 0.42 : 0.62],
    [0.42, halo, moon ? 0.15 : 0.26],
    [0.7, halo, moon ? 0.04 : 0.07],
    [1, halo, 0],
  ])
  round(moon ? r : r * 1.16, [
    [0, core, 1],
    [moon ? 0.96 : 0.62, mix(core, rim, 0.6), 1],
    [moon ? 0.96 : 0.82, rim, moon ? 1 : 0.86],
    [1, rim, 0],
  ])
  inSky(ctx)
  on.drawImage(layer, 0, 0)
}

export const photo = {
  id: 'photo',
  name: '晨雾山林',
  ...size,
  season: '照片',
  file: 'assets/photo.jpg',
  exact: true,
  async prepare(state = {}) {
    await load(plan(state).from)
  },
  paint(ctx, state) {
    const { sun, painted, carried, from } = plan(state),
      place = regions.map(region => ({ ...region, matrix: placed(region, state.parts?.[region.id]) })),
      { sun: _, mist, ...others } = state.parts ?? {}
    const image = carried ? surface(size.w, size.h) : files.get(from)
    if (carried) {
      const on = image.getContext('2d')
      on.drawImage(files.get(from), 0, 0)
      // Where the light is thickest in the sky it was made in, a little over the middle of its disc.
      const [a, , , , x, y] = place[1].matrix
      carry(on, { x: 828 * a + x, y: 536 * a + y, scale: a })
    }
    const parts = { ...others, ...(mist && !mist.hidden && { mist }) }
    retouch(ctx, image, size.w, size.h, { ...state, parts }, regions, on => {
      if (!painted || sun.hidden) return
      const [a, , , , x, y] = place[1].matrix,
        disc = boundsOf(regions[1].d)
      shine(on, { x: disc.x * a + x, y: disc.y * a + y, w: disc.w * a }, sun, state.time === 'night')
    })
    return place.filter(({ id }) => !state.parts?.[id]?.hidden)
  },
}
