// The ways of writing something that moves, as the pages an AI makes have them, for sharp-pages-check.mjs: each a page with
// `css` for its .m (or `body`), or with `frames`, `options` and a style of its own (`base`) for Element.animate(), or
// a script (`before`). `refused`: one that cannot be moved without a layer of its own, and is left as it is.
export const kinds = {
  '转圈（只写终点）': { css: '.m{animation:a 1s linear infinite}@keyframes a{to{transform:rotate(1turn)}}' },
  '转圈（360deg）': { css: '.m{animation:a 1s linear infinite}@keyframes a{100%{transform:rotate(360deg)}}' },
  '转圈、本来就斜着': { css: '.m{transform:rotate(20deg);animation:a 1s linear infinite}@keyframes a{to{transform:rotate(380deg)}}' },
  '变量': {
    css: '.m{animation:a 1s ease-in-out infinite alternate}@keyframes a{to{transform:translate(var(--dx),var(--dy)) rotate(var(--r))}}',
    body: '<div class="m" style="--dx:20px;--dy:-10px;--r:90deg"></div><div class="m" style="--dx:50px;--dy:-17px;--r:180deg"></div>'
      + '<div class="m" style="--dx:80px;--dy:-24px;--r:270deg"></div>',
  },
  '变量、本来就有变换': {
    css: '.m{transform:scale(1.5);animation:a 1s infinite alternate}@keyframes a{from{transform:scale(1) translateX(0)}'
      + 'to{transform:scale(1) translate(var(--dx),var(--dy))}}',
    body: '<div class="m" style="--dx:20px;--dy:-10px;--r:90deg"></div><div class="m" style="--dx:50px;--dy:-17px;--r:180deg"></div>'
      + '<div class="m" style="--dx:80px;--dy:-24px;--r:270deg"></div>',
  },
  '每段自己的缓动、本来就有变换': {
    css: '.m{transform:scale(1.5);animation:a 1s infinite}'
      + '@keyframes a{0%,100%{transform:scale(1)}50%{transform:scale(2);animation-timing-function:ease-in}}',
  },
  '相对单位': {
    css: '.m{font-size:22px;animation:a 1s both}@keyframes a{from{transform:translate(2em,10vh)}'
      + 'to{transform:translate(calc(100% - 20px),5vw)}}',
  },
  '两个动画各管一样': { css: '.m{animation:a 1s both,b .7s both}@keyframes a{from{transform:translateY(40px)}}@keyframes b{from{opacity:0}}' },
  '叠：升起接转圈': {
    css: '.m{animation:a 1s both,b .7s .2s}@keyframes a{from{transform:translateY(40px)}}@keyframes b{to{transform:rotate(200deg)}}',
  },
  '叠：升起到 none 接转圈': {
    css: '.m{animation:a .8s both,b 2s .3s linear infinite}@keyframes a{from{opacity:0;transform:translateY(40px)}'
      + 'to{opacity:1;transform:none}}@keyframes b{to{transform:rotate(360deg)}}',
  },
  '叠：弹出不留末帧、一直转': {
    css: '.m{animation:pop .5s backwards,spin 1.7s linear infinite}@keyframes pop{0%{transform:scale(0)}60%{transform:scale(1.2)}}'
      + '@keyframes spin{to{transform:rotate(1turn)}}',
  },
  '叠：弹出接浮动': {
    css: '.m{animation:pop .6s both,float 1.4s .6s ease-in-out infinite}@keyframes pop{from{transform:scale(.2)}}'
      + '@keyframes float{50%{transform:translateY(-12px)}}',
  },
  '叠：升起接浮动': {
    css: '.m{animation:rise .8s both,float 1.2s .8s ease-in-out infinite}@keyframes rise{from{transform:translateY(40px)}}'
      + '@keyframes float{50%{transform:translateY(-10px)}}',
  },
  '叠：居中的升起接转圈': {
    css: '.m{transform:translate(-50%,-50%);animation:a 1s both,b .7s .2s}@keyframes a{from{transform:translate(-50%,40px)}}'
      + '@keyframes b{to{transform:translate(-50%,-50%) rotate(200deg)}}',
  },
  '叠：两处用同一段，只有一处叠着': {
    css: '.m{animation:a .8s both}.n{left:300px;animation:a .8s both,b 1s .3s linear infinite}'
      + '@keyframes a{from{transform:translateY(40px)}}@keyframes b{to{transform:rotate(1turn)}}',
    body: '<div class="m"></div><div class="m n"></div>',
  },
  '叠：另一处本来就有变换（换不了）': {
    css: '.m{transform:rotate(30deg);animation:a .8s both}.n{left:300px;transform:none;animation:a .8s both,b 1s .3s linear infinite}'
      + '@keyframes a{from{transform:translateY(40px)}}@keyframes b{to{transform:rotate(1turn)}}',
    body: '<div class="m"></div><div class="m n"></div>',
    refused: true,
  },
  '叠加合成': { css: '.m{transform:translateX(9px);animation:a 1s both;animation-composition:add}@keyframes a{to{transform:rotate(200deg)}}' },
  '居中、动画里带着居中': {
    css: '.m{transform:translate(-50%,-50%);animation:a 1s both}@keyframes a{from{transform:translate(-50%,-50%) scale(.2)}}',
  },
  '脉动': { css: '.m{animation:a 1s infinite}@keyframes a{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.3);opacity:.4}}' },
  '弹跳带各自缓动': {
    css: '.m{animation:a 1s both}'
      + '@keyframes a{0%{transform:translateY(-90px);animation-timing-function:ease-in}60%{transform:none;'
      + 'animation-timing-function:ease-out}80%{transform:translateY(-20px)}}',
  },
  '打字机 steps': { css: '.m{animation:a 1s steps(8) both}@keyframes a{to{transform:translateX(120px)}}' },
  '负的延迟、倒放': { css: '.m{animation:a 1s -.4s reverse both}@keyframes a{to{transform:translateX(120px) rotate(300deg)}}' },
  '外层里层都在动': {
    css: '.o{position:absolute;left:100px;top:100px;animation:a 1s both}.m{animation:b 1s both}@keyframes a{to{transform:rotate(90deg)}}'
      + '@keyframes b{to{transform:translateX(70px)}}',
    body: '<div class="o"><div class="m"></div></div>',
  },
  '单独写的三样': { css: '.m{animation:a 1s both}@keyframes a{from{translate:0 40px;rotate:-20deg;scale:.4}}' },
  '中间 none、两边不同': {
    css: '.m{animation:a 1s both}@keyframes a{0%{transform:rotate(200deg)}40%{transform:none}100%{transform:scale(2) translateX(9px)}}',
  },
  '几处 none': {
    css: '.m{animation:a 1s both}'
      + '@keyframes a{0%{transform:none}20%{transform:rotate(200deg)}40%{transform:none}60%{transform:scale(2) translateX(9px)}'
      + '80%{transform:none}100%{transform:skewX(20deg)}}',
  },
  '只写中间两帧、两种函数': { css: '.m{animation:a 1s infinite}@keyframes a{30%{transform:rotate(200deg)}60%{transform:scale(2)}}' },
  '平的三维写法': {
    css: '.m{animation:a 1s infinite}@keyframes a{from{transform:translate3d(0,40px,0) rotateZ(10deg)}'
      + 'to{transform:translate3d(10px,0,0) rotateZ(300deg)}}',
  },
  '真三维（换不了）': { css: '.m{animation:a 1s infinite}@keyframes a{to{transform:perspective(300px) rotateY(180deg)}}', refused: true },
  '伪元素': {
    css: '.m::before{content:"";position:absolute;inset:0;background:blue;animation:a 1s infinite}'
      + '@keyframes a{to{transform:rotate(1turn) scale(2);opacity:.2}}',
  },
  '伪元素和自己都动': {
    css: '.m{animation:b 1s infinite}.m::after{content:"";position:absolute;inset:0;animation:a 1s infinite}'
      + '@keyframes a{to{transform:rotate(1turn)}}@keyframes b{50%{transform:translateX(30px)}}',
  },
  '模糊入场': {
    css: '.m{animation:a 1s both}@keyframes a{from{filter:blur(12px);opacity:0;transform:translateY(20px)}'
      + 'to{filter:blur(0);opacity:1;transform:none}}',
  },
  '模糊到没有': { css: '.m{animation:a 1s both}@keyframes a{from{filter:blur(12px) brightness(1.4)}to{filter:none}}' },
  '滤镜只写中间': { css: '.m{animation:a 1s infinite}@keyframes a{50%{filter:brightness(1.6) saturate(180%)}}' },
  '滤镜、本来就有': { css: '.m{filter:brightness(.6);animation:a 1s infinite}@keyframes a{50%{filter:brightness(1.6)}}' },
  '投影': {
    css: '.m{color:green;animation:a 1s infinite alternate}@keyframes a{from{filter:drop-shadow(0 0 2px red)}'
      + 'to{filter:drop-shadow(4px 8px 12px rgb(0 0 255 / .5))}}',
  },
  '色相转圈': { css: '.m{animation:a 1s linear infinite}@keyframes a{to{filter:hue-rotate(360deg)}}' },
  '滤镜函数对不上（换不了）': { css: '.m{animation:a 1s infinite}@keyframes a{from{filter:blur(4px)}to{filter:brightness(2)}}', refused: true },
  '同一时刻写两回': {
    css: '.m{animation:a 1s both}@keyframes a{0%{opacity:.2;transform:scale(9)}0%{transform:scale(3)}100%{transform:scale(1);opacity:1}}',
  },
  '毛玻璃动画（换不了）': { css: '.m{animation:a 1s both}@keyframes a{from{backdrop-filter:blur(0)}to{backdrop-filter:blur(8px)}}', refused: true },
  '图里图外用同一段': {
    css: '.m{animation:a 1s both}g{animation:a 1s both}@keyframes a{from{opacity:0;transform:translateY(20px)}}',
    body: '<div class="m"></div><svg width="200" height="200"><g><rect width="20" height="20"/></g></svg>',
  },
  '只有图里在动（不用换）': {
    css: 'g{animation:a 1s both}@keyframes a{from{opacity:0;transform:translateY(20px)}}',
    body: '<svg width="200" height="200"><g><rect width="20" height="20"/></g></svg>',
    refused: true,
  },
  '图里带着 transform 属性（换不了）': {
    css: '.m{animation:a 1s both}g{animation:a 1s both}@keyframes a{from{opacity:0;transform:translateY(20px)}}',
    body: '<div class="m"></div><svg width="200" height="200"><g transform="translate(9 9)"><rect width="20" height="20"/></g></svg>',
    refused: true,
  },
  '带前缀的老写法': {
    css: '.m{animation:a 1s infinite}@-webkit-keyframes a{to{-webkit-transform:rotate(1turn)}}@keyframes a{to{transform:rotate(1turn)}}',
  },
  '别的属性带变量的简写': {
    css: '.m{--c:3px;animation:a 1s both}@keyframes a{from{border:var(--c) solid blue;transform:scale(.3)}to{transform:scale(1)}}',
  },
  '元素带 transition: all': { css: '.m{transition:all .3s;animation:a 1s both}@keyframes a{from{transform:translateX(40px);opacity:.3}}' },
  '脚本：平移': { frames: [{ transform: 'translateX(0px)' }, { transform: 'translateX(80px)' }] },
  '脚本：只写终点': { frames: [{ transform: 'translateX(80px)' }] },
  '脚本：只写终点、本来就有变换': { frames: [{ transform: 'translateX(80px)' }], base: { transform: 'rotate(20deg)' } },
  '脚本：多段同样的函数': {
    frames: [{ transform: 'translate(0px,10px) rotate(0deg) scale(1)' }, { transform: 'translate(60px,-8px) rotate(200deg) scale(1.6)' }],
  },
  '脚本：百分比平移': { frames: [{ transform: 'translate(-50%,-50%)' }, { transform: 'translate(50%,10%)' }] },
  '脚本：像素对百分比': { frames: [{ transform: 'translateX(30px)' }, { transform: 'translateX(150%)' }] },
  '脚本：none 到多段': { frames: [{ transform: 'none' }, { transform: 'translate(60px,20px) rotate(270deg) scale(2)' }] },
  '脚本：多段到 none': { frames: [{ transform: 'translate(60px,20px) rotate(270deg) scale(2)' }, { transform: 'none' }] },
  '脚本：none 到转三圈': { frames: [{ transform: 'none' }, { transform: 'rotate(1080deg)' }], options: { easing: 'ease-in-out' } },
  '脚本：中间一帧 none': { frames: [{ transform: 'rotate(200deg)' }, { transform: 'none' }, { transform: 'scale(2) translateX(9px)' }] },
  '脚本：函数对不上': { frames: [{ transform: 'translateX(40px) rotate(30deg)' }, { transform: 'scale(2) skewX(10deg)' }] },
  '脚本：前一半对得上': { frames: [{ transform: 'translateX(10px) rotate(30deg)' }, { transform: 'translateX(50px) scale(2)' }] },
  '脚本：长短不一': { frames: [{ transform: 'translateX(10px)' }, { transform: 'translateX(50px) rotate(90deg)' }] },
  '脚本：translate 对 translateX': { frames: [{ transform: 'translate(10px,20px)' }, { transform: 'translateX(70px)' }] },
  '脚本：scaleX 对 scaleY': { frames: [{ transform: 'scaleX(2)' }, { transform: 'scaleY(.5)' }] },
  '脚本：斜切': { frames: [{ transform: 'skew(10deg,5deg)' }, { transform: 'skewY(30deg)' }] },
  '脚本：矩阵': { frames: [{ transform: 'matrix(1,0,0,1,0,0)' }, { transform: 'matrix(.5,.8,-.8,.5,40,10)' }] },
  '脚本：来回三遍转一圈': { frames: [{ transform: 'none' }, { transform: 'rotate(1turn)' }], options: { iterations: 3, direction: 'alternate' } },
  '脚本：三帧带各自缓动': {
    frames: [
      { transform: 'translateX(0)', easing: 'ease-in' },
      { transform: 'translateX(60px)', easing: 'steps(3)', offset: 0.3 },
      { transform: 'translateX(10px)' },
    ],
  },
  '脚本：steps': { frames: [{ transform: 'translateX(0)' }, { transform: 'translateX(100px)' }], options: { easing: 'steps(5, jump-none)' } },
  '脚本：弹过头': { frames: [{ transform: 'scale(.3)' }, { transform: 'scale(1)' }], options: { easing: 'cubic-bezier(.2,2.4,.3,-1)' } },
  '脚本：平的三维写法': { frames: [{ transform: 'translate3d(0,0,0)' }, { transform: 'translate3d(50px,20px,0) scale3d(2,2,1)' }] },
  '脚本：绕 Z 轴转': { frames: [{ transform: 'rotateZ(0deg)' }, { transform: 'rotateZ(300deg)' }] },
  '脚本：加在底下的变换上': {
    frames: [{ transform: 'translateX(20px)' }, { transform: 'translateX(60px)' }],
    options: { composite: 'add' },
    base: { transform: 'rotate(45deg)' },
  },
  '脚本：倒着放、慢半拍': {
    frames: [{ transform: 'translateX(0)' }, { transform: 'translateX(90px)' }],
    options: { direction: 'reverse', delay: 200 },
  },
  '脚本：不留末帧': {
    frames: [{ transform: 'translateX(20px)' }, { transform: 'translateX(90px)' }],
    options: { fill: 'none', delay: 200, endDelay: 200 },
    base: { transform: 'scale(1.5)' },
  },
  '脚本：translate 单独写': { frames: [{ translate: '0px 0px' }, { translate: '40px 30px' }] },
  '脚本：translate 从 none': { frames: [{ translate: 'none' }, { translate: '40px' }] },
  '脚本：translate 百分比': { frames: [{ translate: '10% 0' }, { translate: '80% -30%' }] },
  '脚本：rotate 单独写': { frames: [{ rotate: '0deg' }, { rotate: '1turn' }] },
  '脚本：rotate 从 none': { frames: [{ rotate: 'none' }, { rotate: '200deg' }] },
  '脚本：scale 单独写': { frames: [{ scale: '1' }, { scale: '2 .5' }] },
  '脚本：scale 从 none': { frames: [{ scale: 'none' }, { scale: '3' }] },
  '脚本：scale 只写一个数': { frames: [{ scale: '.5' }, { scale: '2' }] },
  '脚本：三样一起': {
    frames: [
      { translate: '0 0', rotate: '0deg', scale: '1', transform: 'skewX(0deg)' },
      { translate: '30px 8px', rotate: '90deg', scale: '2', transform: 'skewX(20deg)' },
    ],
  },
  '脚本：只写中间一帧': { frames: [{ transform: 'translateY(-30px) rotate(270deg)', offset: 0.5 }] },
  '脚本：只写起点': { frames: [{ transform: 'rotate(270deg) scale(2)', offset: 0 }] },
  '脚本：只写终点转一圈、来回': { frames: [{ transform: 'rotate(1turn)' }], options: { iterations: 2, direction: 'alternate', easing: 'ease-in' } },
  '脚本：只写终点、加在底下': { frames: [{ transform: 'rotate(270deg)' }], options: { composite: 'add' }, base: { transform: 'translateX(30px)' } },
  '脚本：两头 none 中间转': { frames: [{ transform: 'none' }, { transform: 'rotate(300deg)' }, { transform: 'none' }] },
  '脚本：变换和透明度的帧错开': {
    frames: [{ opacity: 0 }, { transform: 'rotate(250deg)', offset: 0.4 }, { opacity: 1, offset: 0.6 }, { transform: 'none' }],
  },
  '脚本：透明度': { frames: [{ opacity: 0 }, { opacity: 1 }] },
  '脚本：透明度弹过头': { frames: [{ opacity: 0.2 }, { opacity: 1 }], options: { easing: 'cubic-bezier(.2,2.4,.3,1)' } },
  '脚本：透明度只写终点': { frames: [{ opacity: 0.2 }], base: { opacity: 0.7 } },
  '脚本：模糊弹过头': {
    frames: [{ filter: 'blur(8px) brightness(1)' }, { filter: 'blur(0px) brightness(1.5)' }],
    options: { easing: 'cubic-bezier(.2,2.4,.3,1)' },
  },
  '脚本：叠两个、后一个没写起点': {
    before: `const m = document.querySelector('.m');`
      + `m.animate([{ transform: 'translateY(40px)' }, { transform: 'none' }], { duration: 800, fill: 'both' });`
      + `m.animate([{ transform: 'rotate(300deg)' }], { duration: 900, delay: 400, iterations: 2 })`,
  },
  '脚本叠在样式表的上面': {
    css: '.m{animation:a .8s both}@keyframes a{from{transform:translateY(40px)}}',
    before: `document.querySelector('.m').animate([{ transform: 'rotate(300deg)' }], { duration: 900, delay: 400, iterations: 2 })`,
  },
}
