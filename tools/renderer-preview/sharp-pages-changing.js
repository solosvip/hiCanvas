// Pages that change while they are drawn without layers, for sharp-pages-check.mjs, as in sharp-pages-passing.js. In these
// something comes, goes or is moved by the page's own script, or its rules and animations change.
export const changing = {
  '换动画（类名切换）': {
    css: '.m{animation:rise 60s both}.on{animation:spin 1s linear infinite}@keyframes rise{from{opacity:0;transform:translateY(20px)}}'
      + '@keyframes spin{to{transform:rotate(1turn)}}',
    async steps() {
      await frame()
      document.getAnimations()[0].finish()
      await begin()
      await frame()
      $('.m').classList.add('on')
      await frame(1)
      hold(300)
      see(look())
      await frame()
      see(look(), list())
      $('.m').classList.remove('on')
      await frame(1)
      hold(30000)
      see(look())
      await frame()
      see(look(), list())
      await back()
      see(look())
    },
  },
  '后来才加进来的，第一帧就对': {
    css: '.m{animation:rise 60s linear both}.n{left:300px}@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await frame()
      await begin()
      await frame()
      const n = Object.assign(document.createElement('div'), { className: 'm n' })
      document.body.append(n)
      await Promise.resolve()
      hold(30000)
      see(look('.n'))
      await frame(1)
      see(look('.n'))
      await frame()
      see(look('.n'))
    },
  },
  '后来用脚本动的': {
    async steps() {
      await begin()
      $('.m').animate([{ transform: 'none' }, { transform: 'translateX(80px) rotate(90deg)' }], { duration: 1000 })
      hold(500)
      see(look())
      await frame(1)
      see(look())
      await frame()
      see(look())
      hold(1000)
      await frame()
      see(look())
    },
  },
  '看见了才动（IntersectionObserver）': {
    css: '@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    body: '<div class="m"></div><div style="height:900px"></div>',
    async steps() {
      await begin()
      await new Promise(done => new IntersectionObserver(([one]) => {
        if (one.isIntersecting) {
          $('.m').style.animation = 'rise 60s linear both'
          done()
        }
      }).observe($('.m')))
      hold(30000)
      see(look())
      await frame(1)
      see(look())
      await frame()
      see(look())
    },
  },
  '样式表整个换掉、同名动画': {
    css: '.m{animation:k 1s linear infinite}@keyframes k{to{transform:rotate(1turn)}}',
    async steps() {
      await frame()
      await begin()
      await frame()
      hold(250)
      see(look())
      const s = document.querySelector('style')
      s.textContent = s.textContent.replace('rotate(1turn)', 'translateX(100px)')
      await frame(1)
      hold(250)
      await frame()
      see(look())
      await frame(3)
      see(look())
      await back()
      see(look())
    },
  },
  '后来加的样式表': {
    css: '.m{animation:k 1s linear infinite}@keyframes k{to{transform:rotate(1turn)}}',
    body: '<div class="m"></div>',
    async steps() {
      await frame()
      await begin()
      await frame()
      const s = document.createElement('style')
      s.textContent = '.m{animation:z 1s linear infinite}@keyframes z{to{transform:translateX(100px)}}'
      document.head.append(s)
      await frame(1)
      hold(250)
      see(look())
      await frame()
      see(look())
    },
  },
  '网页自己改 adoptedStyleSheets': {
    css: '.m{animation:k 1s linear infinite}@keyframes k{to{transform:rotate(1turn)}}',
    async steps() {
      await frame()
      await begin()
      await frame()
      const s = new CSSStyleSheet()
      s.replaceSync('.m{opacity:.5}')
      document.adoptedStyleSheets = [s]
      await frame(1)
      hold(250)
      await frame()
      see(look())
      document.adoptedStyleSheets = [s]
      await frame(2)
      hold(300)
      await pause(600)
      see(look())
      await end()
      see(document.adoptedStyleSheets.length, look())
    },
  },
  'commitStyles 再取消': {
    async steps() {
      const a = $('.m').animate([{ transform: 'none', opacity: 1 }, { transform: 'translateX(80px)', opacity: 0.5 }], { duration: 1000, fill: 'forwards' })
      await begin()
      await frame()
      a.pause()
      a.currentTime = 1000
      await frame()
      a.commitStyles()
      a.cancel()
      await frame(1)
      see(look(), new DOMMatrix($('.m').style.transform).e, $('.m').style.opacity)
      await frame(3)
      see(look())
      await back()
      see(look(), new DOMMatrix($('.m').style.transform).e, $('.m').getAttribute('style').includes('hicanvas'))
    },
  },
  '脚本每帧改 style': {
    css: '.m{animation:rise 60s linear both}@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await begin()
      await frame()
      hold(30000)
      for (let i = 0; i < 4; i++) {
        $('.m').style.transform = `rotate(${i * 20}deg)`
        await frame(1)
        see(look())
        await frame(1)
        see(look())
      }
      await back()
      see(look(), $('.m').getAttribute('style'))
    },
  },
  '框的大小变了，按 vh 走的': {
    css: '.m{animation:k 60s linear both}@keyframes k{to{transform:translate(10vw,10vh)}}',
    async steps() {
      await begin()
      await frame()
      hold(30000)
      await frame()
      see(look())
      await resize(800, 600)
      await frame(4)
      see(look())
      hold(60000)
      await frame()
      see(look())
      await back()
      see(look())
      await resize(640, 360)
      await frame(2)
      see(look())
    },
  },
  '放回去以后再拖演完的': {
    css: '.m{animation:pop .1s,spin 1s linear infinite}@keyframes pop{from{transform:scale(0)}}@keyframes spin{to{opacity:.2}}',
    async steps() {
      const all = await anew()
      await begin()
      await pause(300)
      await frame()
      for (const a of all) {
        a.pause()
        a.currentTime = 50
      }
      await frame(1)
      see(look())
      for (const a of all) a.currentTime = 700
      await frame(3)
      await back()
      for (const a of all) a.currentTime = 50
      see(look())
      await begin()
      await frame()
      for (const a of all) a.currentTime = 700
      await frame()
      for (const a of all) a.currentTime = 30
      await frame(1)
      see(look())
    },
  },
  '换之前早就演完的，拖回来': {
    css: '.m{animation:pop .1s,spin 1s linear infinite}@keyframes pop{from{transform:scale(0)}}@keyframes spin{to{opacity:.2}}',
    async steps() {
      const all = await anew()
      await pause(300)
      await frame()
      await begin()
      await frame(4)
      for (const a of all) {
        a.pause()
        a.currentTime = 50
      }
      await frame(1)
      see(look())
      await frame()
      see(look())
      await back()
      see(look())
      for (const a of all) a.currentTime = 20
      see(look())
    },
  },
  '伪元素后来才有': {
    css: '.on::before{content:"";position:absolute;inset:0;animation:k 60s linear both}@keyframes k{to{transform:rotate(90deg)}}',
    async steps() {
      await begin()
      await frame()
      $('.m').classList.add('on')
      await frame(1)
      hold(30000)
      see(look('.m', '::before'))
      await frame()
      see(look('.m', '::before'))
    },
  },
  '元素搬家、删掉再放回': {
    css: '.m{animation:k 60s linear both}@keyframes k{to{transform:rotate(90deg)}}',
    body: '<section></section><div class="m"></div>',
    async steps() {
      await begin()
      await frame()
      const m = $('.m')
      $('section').append(m)
      await frame(1)
      hold(30000)
      await frame()
      see(look())
      m.remove()
      await frame(3)
      document.body.append(m)
      await frame(1)
      hold(18000)
      see(look())
      await frame()
      see(look())
      await back()
      see(look(), document.documentElement.outerHTML.includes('hicanvas'))
    },
  },
  '网页自己 setKeyframes': {
    async steps() {
      const a = $('.m').animate([{ transform: 'none' }, { transform: 'translateX(80px)' }], { duration: 1000 })
      a.pause()
      a.currentTime = 500
      await begin()
      await frame()
      a.effect.setKeyframes([{ transform: 'none' }, { transform: 'rotate(90deg)' }])
      await pause(600)
      see(look())
      await back()
      see(look(), a.effect.getKeyframes().map(one => one.transform))
    },
  },
  '取消再放一遍': {
    css: '.m{animation:k 60s linear both}@keyframes k{to{transform:rotate(90deg)}}',
    async steps() {
      const [a] = document.getAnimations()
      await begin()
      await frame()
      a.cancel()
      await frame()
      see(look())
      a.play()
      await frame(1)
      a.pause()
      a.currentTime = 30000
      see(look())
      await frame()
      see(look())
      await back()
      see(look())
    },
  },
  '一个接一个冒出来，个个都对': {
    css: '.p{position:absolute;left:300px;top:90px;height:20px;transform:translate(-50%,-50%) rotate(9deg);animation:pop 60s linear both}'
      + '@keyframes pop{from{opacity:0;transform:translate(-50%,-50%) scale(0)}}',
    async steps() {
      await frame()
      await begin()
      await frame()
      for (let i = 0; i < 4; i++) {
        const one = Object.assign(document.createElement('div'), { className: 'p', style: `width:${30 + i * 9}px` })
        document.body.append(one)
        await Promise.resolve()
        hold(30000)
        see(look('.p'))
        await frame(1)
        see(look('.p'))
        hold(20000 + i * 5000)
        await frame(3)
        see(look('.p'))
        one.remove()
        await frame(i)
      }
      await back()
      see(list())
    },
  },
  '用脚本一个接一个动，个个都对': {
    css: '.m{transform:rotate(20deg)}',
    body: '',
    async steps() {
      await begin()
      await frame()
      for (let i = 0; i < 4; i++) {
        const one = Object.assign(document.createElement('div'), { className: 'm' })
        document.body.append(one)
        one.animate([{ opacity: 0, transform: `translateY(${i * 10 + 10}px)`, offset: 0 }], { duration: 60000, fill: 'both' })
        await Promise.resolve()
        hold(30000)
        see(look())
        await frame(1)
        see(look())
        hold(20000 + i * 5000)
        await frame(3)
        see(look())
        one.remove()
        await frame(i)
      }
    },
  },
}

// Pages that go on changing by themselves (`before`: the script that makes them). In most, what begins is like what was
// before, and after a moment nothing in them has a layer any more, not for a moment. `restless`: one that passes from one
// look to another all the time, and is to be left as it is.
const popping = '.p{position:absolute;left:300px;width:9px;height:9px;background:blue;transform:translate(-50%,0);animation:pop .3s both}'
  + '@keyframes pop{from{transform:translate(-50%,0) scale(0)}}'
const every = (time, stay) => `setInterval(() => {
  const one = Object.assign(document.createElement('div'), { className: 'p' })
  document.body.append(one)
  setTimeout(() => one.remove(), ${stay})
}, ${time})`
export const going = {
  '总有几个在冒': { css: popping, before: every(150, 400) },
  '冒一个，没了，再冒一个': { css: popping, before: every(400, 200) },
  '用脚本动，一个接一个': {
    before: `let count = 0
setInterval(() => {
  const frames = [{ transform: 'scale(0)' }, { transform: \`translateX(\${count++ % 9}px) scale(1)\` }]
  document.querySelector('.m').animate(frames, { duration: 300 })
}, 400)`,
    steady: true,
  },
  '用脚本两种动法轮着来': {
    before: `let count = 0
setInterval(() => {
  const frames = count++ % 2 ? [{ opacity: .2 }, { opacity: 1 }] : [{ transform: 'scale(0)' }, { transform: 'scale(1)' }]
  document.querySelector('.m').animate(frames, { duration: 300 })
}, 400)`,
    steady: true,
  },
  '用脚本冒一个、动一个': {
    css: '.p{position:absolute;left:300px;width:20px;height:20px;background:blue}',
    before: `let count = 0
setInterval(() => {
  const one = Object.assign(document.createElement('div'), { className: 'p' })
  document.body.append(one)
  one.animate([{ transform: 'scale(0)' }, { transform: \`translateY(\${-count++ % 9}px) scale(1)\` }], { duration: 500, fill: 'both' })
  setTimeout(() => one.remove(), 1500)
}, 600)`,
    // There is one or more of them at any moment: at every frame something is to be drawn flat.
    steady: true,
  },
  '整页的类名换来换去': {
    css: '.m{animation:spin 1s linear infinite}.on .m{width:60px}@keyframes spin{to{transform:rotate(1turn)}}',
    before: `setInterval(() => document.body.classList.toggle('on'), 200)`,
  },
  '一直在过渡': {
    css: '.m{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(1turn)}}'
      + '.t{width:30px;height:30px;background:green;transition:transform .1s linear}.on .t{transform:translateX(50px)}',
    body: '<div class="m"></div><div class="t"></div>',
    before: `setInterval(() => document.body.classList.toggle('on'), 300)`,
    restless: true,
  },
  '不停地加样式': {
    css: '.m{animation:spin 1s linear infinite}@keyframes spin{to{transform:rotate(1turn)}}',
    before: `let count = 0
setInterval(() => {
  const style = document.createElement('style')
  style.textContent = '@keyframes other' + count++ + '{to{opacity:.5}}'
  document.head.append(style)
}, 520)`,
    restless: true,
  },
}
