// Pages that change while they are drawn without layers, for sharp-pages-check.mjs: each a page, and `steps` that run in it and
// say what is to be the same with the drawing changed and without (`see()`; the helpers are sharp-pages-compare.mjs's). In these
// the look of something passes from one to another, by a class or a style attribute, with a transition or without. A
// transition takes a minute, so that it is where the steps put it however busy the machine is.
export const passing = {
  '演完以后改类名，过渡照走': {
    css: '.m{animation:rise .1s both;transition:transform 60s linear}.on{transform:scale(2) translateX(9px)}'
      + '@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await rested()
      see(look())
      $('.m').classList.add('on')
      await frame(1)
      const has = document.getAnimations().filter(a => a.transitionProperty).length
      halfway()
      await frame()
      see(has, look(), list())
      await arrive()
      see(look(), list())
      await back()
      see(look(), list())
    },
  },
  '演完以后改类名，transition: all': {
    css: '.m{animation:rise .1s both;transition:all 60s linear;color:rgb(0,0,0)}.on{transform:rotate(90deg);color:rgb(200,0,0);width:90px}'
      + '@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await rested()
      see(look())
      $('.m').classList.add('on')
      await frame(1)
      halfway()
      await frame()
      see(look(), list())
      await arrive()
      see(look(), list())
      $('.m').classList.remove('on')
      await frame(1)
      halfway()
      see(look(), list())
    },
  },
  '演完停在写明的 none，改类名不该有过渡': {
    css: '.m{animation:up .1s both;transition:transform 60s linear}.on{transform:scale(2)}@keyframes up{from{transform:translateY(20px)}'
      + 'to{transform:none}}',
    async steps() {
      await rested()
      $('.m').classList.add('on')
      await frame(1)
      see(look(), list())
      await frame(3)
      see(look(), list())
      await back()
      see(look(), list())
    },
  },
  '行内改，过渡照走': {
    css: '.m{animation:rise .1s both;transition:transform 60s linear}@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await rested()
      $('.m').style.transform = 'rotate(80deg)'
      await frame(1)
      halfway()
      await frame()
      see(look(), list())
      await arrive()
      see(look(), list(), $('.m').getAttribute('style'))
      await back()
      see(look(), list(), $('.m').getAttribute('style'))
    },
  },
  '改类名和收工在同一刻': {
    css: '.m{animation:rise .1s both;transition:transform 60s linear}.on{transform:scale(2)}'
      + '@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await rested()
      $('.m').classList.add('on')
      await end()
      await frame(1)
      halfway()
      await frame()
      see(look(), list())
    },
  },
  '一群卡片，一张改了类名，别的照动': {
    css: 'section{animation:rise .1s both;transition:transform 60s linear,color 60s}.on{transform:scale(2)}'
      + 'i{position:absolute;width:9px;height:9px;animation:spin 1s linear infinite}'
      + '@keyframes rise{from{opacity:0;transform:translateY(20px)}}@keyframes spin{to{transform:rotate(1turn)}}',
    body: '<section class="m"></section><section></section><section></section><i></i>',
    async steps() {
      await rested()
      $('.m').classList.add('on')
      await frame(1)
      halfway()
      hold(150)
      await frame()
      see(look(), look('i'), look('section + section'), list())
      await arrive()
      hold(400)
      await frame()
      see(look(), look('i'), list())
      await back()
      see(look(), look('i'), list())
    },
  },
  '过渡走着，另一个开始动': {
    css: '.m{animation:rise .1s both;transition:transform 60s linear}.on{transform:scale(2)}'
      + '@keyframes rise{from{opacity:0;transform:translateY(20px)}}@keyframes spin{to{transform:rotate(1turn)}}',
    async steps() {
      await rested()
      $('.m').classList.add('on')
      await frame(1)
      halfway()
      const i = Object.assign(document.createElement('div'), { className: 'n', style: 'width:9px;height:9px;animation:spin 1s linear infinite' })
      document.body.append(i)
      await pause(700)
      hold(150)
      await frame()
      see(look(), look('.n'), list())
      await arrive()
      hold(300)
      await frame()
      see(look(), look('.n'), list())
      await back()
      see(look(), look('.n'), list())
    },
  },
  '过渡走到一半，按钮改回去': {
    css: '.m{animation:rise .1s both;transition:transform 60s linear}.on{transform:scale(2)}'
      + '@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await rested()
      $('.m').classList.add('on')
      await frame(1)
      halfway()
      await frame()
      see(look())
      for (const a of document.getAnimations()) if (a.transitionProperty) a.play()
      $('.m').classList.remove('on')
      await frame(1)
      const t = document.getAnimations().find(a => a.transitionProperty)
      see(Math.round(t.effect.getTiming().duration / 10000))
      await arrive()
      see(look(), list())
      await back()
      see(look(), list())
    },
  },
  '正在过渡颜色时换': {
    css: '.m{animation:spin 1s linear infinite;transition:all 60s linear;color:rgb(0,0,0)}.on{color:rgb(200,0,0)}'
      + '@keyframes spin{to{transform:rotate(1turn)}}',
    async steps() {
      await frame()
      $('.m').classList.add('on')
      await frame()
      const [t] = document.getAnimations().filter(a => a.transitionProperty)
      halfway()
      await begin()
      await frame(4)
      see(t.playState, t === document.getAnimations().find(a => a.transitionProperty))
      hold(250)
      await frame()
      see(look(), list())
      await back()
      see(look(), list(), t.playState)
    },
  },
  '改类名、没有过渡': {
    css: '.m{animation:rise .1s both}.on{transform:scale(2) translateX(9px)}@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    async steps() {
      await rested()
      see(look())
      $('.m').classList.add('on')
      await frame(1)
      see(look())
      await frame()
      see(look())
      await back()
      see(look())
    },
  },
  '父级改类名、带着孩子变': {
    css: '.m{animation:rise .1s both}.on .m{transform:rotate(45deg)}@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    body: '<section><div class="m"></div></section>',
    async steps() {
      await rested()
      see(look())
      $('section').classList.add('on')
      await frame(1)
      see(look())
      await frame()
      see(look())
    },
  },
  '兄弟改属性、带着变': {
    css: '.m{animation:rise .1s both}b[data-k="1"]+.m{transform:rotate(45deg)}@keyframes rise{from{opacity:0;transform:translateY(20px)}}',
    body: '<b data-k="0"></b><div class="m"></div>',
    async steps() {
      await rested()
      see(look())
      $('b').dataset.k = 1
      await frame(1)
      see(look())
      await frame()
      see(look())
    },
  },
}
