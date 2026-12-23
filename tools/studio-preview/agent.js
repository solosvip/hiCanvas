import { atom } from '@tldraw/state'
import { createMakers } from './makers.js'
import { fresh, readWishes, variants } from './wishes.js'

// The preview's stand-in for the conversation's agent: it reads a message by rule (wishes.js), says what it
// is doing step by step, holds a place on the board, and puts the new picture beside the old one. Nothing
// is asked of any model. What the interface sees is what a real one would have to give it: the chats, what
// is under way, and send, stop, retry.
let made = 0
const newId = kind => `${kind}-${++made}`
const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    if (signal.aborted) return reject(signal.reason)
    const stop = () => {
        clearTimeout(timer)
        reject(signal.reason)
      },
      timer = setTimeout(() => {
        signal.removeEventListener('abort', stop)
        resolve()
      }, ms)
    signal.addEventListener('abort', stop, { once: true })
  })
const models = Object.freeze([
  { id: 'standard', name: '标准', note: '出图快，适合来回改', ready: true, pace: 1 },
  { id: 'fine', name: '精细', note: '细节更足，慢一些', ready: true, pace: 1.7 },
  { id: 'draft', name: '草图', note: '最快，先看方向', ready: true, pace: 0.5 },
  { id: 'own', name: '自己接的模型', note: '还没填密钥', ready: false, pace: 1 },
])
const skills = Object.freeze([
  { id: 'poster', name: '节气海报', note: '一句话出一张节气主题的海报', words: '做一张立春的节气海报，暖一点' },
  { id: 'cover', name: '竖版封面', note: '把选中的图改成封面，标题放大', words: '把标题放大 20%，整体提亮，做成封面' },
  { id: 'night', name: '一图多景', note: '同一张图出白天、夜里、雨雪几个样子', words: '同一张图来三个方向' },
  { id: 'clean', name: '去背景', note: '抠出主体，背景透明', words: '去背景' },
])

export function createAgent({ pictures, board, library, speed = 1 }) {
  const makers = createMakers({ pictures })
  const firstChat = () => ({ id: newId('chat'), title: '新对话', at: Date.now(), messages: [] })
  const start = firstChat()
  const state = atom('studio agent', {
    chats: [start],
    current: start.id,
    working: null,
    queue: [],
    pending: [],
    models,
    model: 'standard',
    mode: 'agent',
    deep: false,
    keys: {},
  })
  const change = patch => state.set({ ...state.get(), ...(typeof patch === 'function' ? patch(state.get()) : patch) })
  const chatOf = id => state.get().chats.find(chat => chat.id === id)
  const setMessage = (chatId, id, patch) =>
    change(now => ({
      chats: now.chats.map(chat =>
        chat.id !== chatId
          ? chat
          : {
              ...chat,
              messages: chat.messages.map(message =>
                message.id !== id ? message : { ...message, ...(typeof patch === 'function' ? patch(message) : patch) },
              ),
            },
      ),
    }))
  const add = (chatId, ...messages) =>
    change(now => ({
      chats: now.chats.map(chat =>
        chat.id !== chatId
          ? chat
          : {
              ...chat,
              at: Date.now(),
              messages: [...chat.messages, ...messages],
              title: chat.title === '新对话' && messages[0].from === 'user' ? titleOf(messages[0].parts) : chat.title,
            },
      ),
    }))
  const titleOf = parts =>
    (
      parts
        .map(part => part.text ?? ` ${(part.mark ?? part.picture ?? part.file)?.name ?? ''} `)
        .join('')
        .replace(/\s+/g, ' ')
        .trim() || '看图'
    ).slice(0, 60)
  const modelOf = id => state.get().models.find(model => model.id === id),
    ready = id => modelOf(id)?.ready || Boolean(state.get().keys[id])
  // What went wrong, in words meant to be read; anything else is not.
  const fault = (text, kind) => Object.assign(new Error(text), { told: true, kind })
  const setPending = (id, patch) => change(now => ({ pending: now.pending.map(one => (one.id === id ? { ...one, ...patch } : one)) }))
  const dropPending = test => change(now => ({ pending: now.pending.filter(one => !test(one.id)) }))
  let abort = null

  // `doing` is what a step is called while it goes on, `label` once it is done.
  async function step(chatId, id, [doing, label], ms, signal) {
    setMessage(chatId, id, message => ({ steps: [...message.steps.map(one => ({ ...one, state: 'done' })), { doing, label, state: 'working' }] }))
    await wait(ms * speed, signal)
  }

  async function run(chatId, request, id) {
    abort = new AbortController()
    const { signal } = abort,
      here = board(),
      pace = modelOf(state.get().model).pace
    change({ working: { chatId, id } })
    const names = here.pictures(),
      nameOf = shapeId => names.find(one => one.id === shapeId)?.name ?? '图片'
    const partsOf = shapeId => {
      const picture = here.picture(shapeId)
      return picture ? pictures.parts(picture.src) : []
    }
    try {
      if (!ready(state.get().model)) {
        await step(chatId, id, ['正在连接模型', '连接模型'], 700, signal)
        throw fault('这个模型还没填密钥，请求没发出去。', 'key')
      }
      if (request.deep) await step(chatId, id, ['先想一想', '想过了'], 1500, signal)
      if (request.fill) return await fillFrame(chatId, id, request, pace, signal)
      const asked = await readWishes(request.parts, { partsOf, chosen: request.chosen, names })
      const seen = asked.targets?.length ? asked.targets.map(nameOf) : []
      const about = `${seen
        .slice(0, 3)
        .map(name => `「${name}」`)
        .join('')}${seen.length > 3 ? ` 等 ${seen.length} 张` : ''}`
      if (seen.length) await step(chatId, id, [`正在看${about}`, `看了${about}`], 850, signal)
      if (request.mode === 'ask' || (!asked.make && !asked.tasks.length)) return await answer(chatId, id, request, asked, { nameOf, partsOf }, signal)
      const jobs = asked.make ? newOnes(asked.make) : asked.tasks.flatMap(task => changed(task, here))
      if (asked.tasks.length && asked.tasks.some(task => task.says.length))
        await step(chatId, id, ['正在想怎么改', `想好了，要改 ${asked.tasks.reduce((sum, task) => sum + task.says.length, 0)} 处`], 800, signal)
      const places = here.placesFor(jobs.map(job => ({ anchor: job.anchor, w: job.w, h: job.h })))
      change(now => ({
        pending: [...now.pending, ...jobs.map((job, i) => ({ id: `${id}:${i}`, chatId, name: job.name, box: places[i], progress: 0 }))],
      }))
      here.show(places, jobs.map(job => job.anchor).filter(Boolean))
      const results = []
      for (const [i, job] of jobs.entries()) {
        const label = jobs.length > 1 ? `出了 ${jobs.length} 张图` : '出了图',
          doing = jobs.length > 1 ? `正在出第 ${i + 1} 张，一共 ${jobs.length} 张` : '正在出图',
          began = performance.now(),
          length = 2600 * pace * speed
        setMessage(chatId, id, message => ({
          steps: [...message.steps.filter(one => one.label !== label).map(one => ({ ...one, state: 'done' })), { doing, label, state: 'working' }],
        }))
        const painting = job.paint()
        for (let t = 0; t < 1; ) {
          await wait(60, signal)
          t = Math.min(1, (performance.now() - began) / Math.max(1, length))
          setPending(`${id}:${i}`, { progress: t * (2 - t) })
        }
        const image = await painting
        signal.throwIfAborted()
        const shapeId = await here.put(image, places[i], { from: job.anchor, name: job.name })
        setPending(`${id}:${i}`, { progress: 1, done: true })
        const result = {
          shapeId,
          name: job.name,
          src: image.src,
          w: image.w,
          h: image.h,
          from: job.anchor ?? null,
          fromSrc: job.fromSrc ?? null,
          note: job.note,
        }
        result.far = Boolean(job.anchor) && places[i].x - (here.box(job.anchor)?.x ?? 0) > job.w * 1.6
        results.push(result)
        library.add(result)
        setMessage(chatId, id, { results: [...results] })
      }
      setMessage(chatId, id, message => ({
        state: 'done',
        steps: message.steps.map(one => ({ ...one, state: 'done' })),
        text: request.mode === 'image' ? '' : told(asked, results, nameOf),
        next: request.mode === 'image' ? [] : nextOf(results, asked),
      }))
      setTimeout(() => dropPending(one => one.startsWith(`${id}:`)), 900)
    } catch (error) {
      dropPending(one => one.startsWith(`${id}:`))
      const stopped = signal.aborted
      if (!stopped && !error?.told) console.error(error)
      setMessage(chatId, id, message => ({
        state: stopped ? 'stopped' : 'failed',
        steps: message.steps.filter(one => one.state === 'done'),
        kind: error?.kind,
        text: stopped
          ? message.results?.length
            ? `停下了，前面出好的 ${message.results.length} 张留在画板上。`
            : '停下了，画板没有改动。'
          : error?.told
            ? error.message
            : '没做成，再试一次。',
      }))
    } finally {
      abort = null
      change({ working: null })
      const [next, ...queue] = state.get().queue
      if (next) {
        change({ queue })
        setMessage(next.chatId, next.id, { state: 'working' })
        void run(next.chatId, next.request, next.id)
      }
    }
  }

  // An AI frame, filled with what was asked for in its line.
  async function fillFrame(chatId, id, { fill: { frame, ai }, text }, pace, signal) {
    const here = board(),
      box = here.box(frame),
      names = { image: '图片', page: '网页', film: '影片', slides: '幻灯片' },
      ways = {
        image: ['正在构图', '构好图了'],
        page: ['正在排版面', '排好版面了'],
        film: ['正在排镜头', '排好镜头了'],
        slides: ['正在列每页讲什么', '列好了四页'],
      }
    if (!box) throw fault('这个框已经不在画板上了。')
    change(now => ({ pending: [...now.pending, { id: `${id}:0`, chatId, name: names[ai], box, progress: 0, frame }] }))
    const onProgress = t => setPending(`${id}:0`, { progress: t })
    await step(chatId, id, ways[ai], 900, signal)
    setMessage(chatId, id, message => ({
      steps: [
        ...message.steps.map(one => ({ ...one, state: 'done' })),
        { doing: `正在做${names[ai]}`, label: `做好了${names[ai]}`, state: 'working' },
      ],
    }))
    const began = performance.now(),
      length = 2600 * pace * speed
    const going = async () => {
      for (let t = 0; t < 1; ) {
        await wait(60, signal)
        t = Math.min(1, (performance.now() - began) / Math.max(1, length))
        onProgress(t * (2 - t))
      }
    }
    const [made] =
      ai === 'film'
        ? [await makers.film(text, { seconds: Math.max(1, 4 * speed), onProgress, signal })]
        : await Promise.all([makers[ai](text), going()])
    signal.throwIfAborted()
    const laid = await here.fill(frame, ai, made, text)
    const results = laid.map(({ id: shapeId, picture, file }) => ({
      shapeId,
      name: picture.name,
      src: picture.src,
      w: picture.w,
      h: picture.h,
      from: null,
      fromSrc: null,
      ...(file && { file: file.src }),
    }))
    for (const result of results.slice(0, 1)) if (ai === 'image') library.add(result)
    setPending(`${id}:0`, { progress: 1, done: true })
    const told = {
      image: '画好了，就在框的位置上。',
      page: '网页排好了，放在框里。',
      film: made.file ? '影片做好了，在框里放着。' : '这台浏览器录不了影片，先放一张定格画面。',
      slides: '四页都放在框里了。选中它，点「演示」就能全屏放。',
    }
    setMessage(chatId, id, message => ({
      state: 'done',
      steps: message.steps.map(one => ({ ...one, state: 'done' })),
      text: told[ai],
      results,
      next: ai === 'image' ? nextOf(results, { tasks: [] }) : [],
    }))
    setTimeout(() => dropPending(one => one === `${id}:0`), 900)
  }

  function changed(task, here) {
    const picture = here.picture(task.shapeId)
    if (!picture) return []
    const base = { anchor: task.shapeId, w: picture.w, h: picture.h, fromSrc: picture.src }
    if (task.expand !== undefined) {
      const info = pictures.info(picture.src),
        ratio = task.expand || (info.w / info.h) * 1.5,
        w = Math.max(picture.w, picture.h * ratio)
      return [
        { ...base, w, h: w / ratio, name: `${picture.name} · 扩图`, note: task.says.join('，'), paint: () => pictures.expand(picture.src, ratio) },
      ]
    }
    return variants.slice(0, task.count).map(([extra, label]) => {
      const plain = !task.says.length,
        [more, said] = plain ? fresh[variants.findIndex(([, name]) => name === label)] : [extra, label]
      const wish = { ...task.wish, ...more },
        name = task.count > 1 ? `${picture.name} · ${said}` : `${picture.name} · 改`
      return {
        ...base,
        name,
        note: plain ? said : task.count > 1 ? `${task.says.join('，')}；${said}` : task.says.join('，'),
        paint: () => pictures.change(picture.src, wish, { name, scale: task.scale ?? 1 }),
      }
    })
  }
  function newOnes({ scene, count, said }) {
    const words = { lichun: '立春', dashu: '大暑', bailu: '白露', daxue: '大雪', photo: '晨雾山林', app: '节气历界面' }[scene],
      wide = scene === 'app'
    const wish = {
      ...(/夜/.test(said) && { time: 'night' }),
      ...(/暖/.test(said) && { tone: 1 }),
      ...(/雪/.test(said) && scene !== 'daxue' && { weather: 'snow' }),
      seed: said.length + 7,
    }
    return Array.from({ length: count }, (_, i) => {
      const [extra, label] = count > 1 ? variants[i] : [{}, ''],
        name = label && i ? `${words} · ${label}` : words
      return {
        anchor: null,
        w: wide ? 480 : 300,
        h: wide ? 300 : 400,
        name,
        note: said,
        paint: () => pictures.make(scene, { ...wish, ...extra }, name),
      }
    })
  }

  // 只聊: what is in the picture, or what it did not make out, with things it can do.
  async function answer(chatId, id, request, asked, { nameOf, partsOf }, signal) {
    const shapeId = asked.targets?.[0],
      parts = shapeId ? [...new Set((await partsOf(shapeId)).map(part => part.name))] : []
    await wait(500 * speed, signal)
    const words = request.parts
        .map(part => part.text ?? '')
        .join('')
        .trim(),
      marks = request.parts.map(part => part.mark).filter(Boolean)
    const text = !shapeId
      ? '画板上还没有图。放一张进来，或者直接告诉我想要什么样的画面，我来画第一张。'
      : request.mode === 'ask'
        ? `「${nameOf(shapeId)}」里能认出 ${parts.length || 1} 处：${parts.join('、') || '整张图'}。现在是「只聊」，我不会动画板；要改的话换成「智能体」再说一遍。`
        : marks.length && !words
          ? `看到你标了 ${marks.map(mark => `${mark.n} ${mark.name}`).join('、')}。想怎么改？可以说放大、换颜色、去掉，或者改成别的。`
          : `这句我没听出要改什么。可以点图上的某一处，再说「放大」「换成红色」「去掉」这类话。`
    let shown = ''
    for (const piece of text.match(/.{1,6}/gsu)) {
      shown += piece
      setMessage(chatId, id, { text: shown })
      await wait(34 * speed, signal)
    }
    setMessage(chatId, id, message => ({
      state: 'done',
      steps: message.steps.map(one => ({ ...one, state: 'done' })),
      next: shapeId ? suggestions(parts) : ['做一张冬天的海报', '画一张白露'],
    }))
  }
  const suggestions = parts =>
    [
      parts.includes('标题') && '把标题放大 20%',
      parts.includes('太阳') ? '把太阳换成月亮' : parts.includes('月亮') && '把月亮换成太阳',
      '换成夜景',
      '下点雪',
      '来三个方向',
    ]
      .filter(Boolean)
      .slice(0, 3)
  function told(asked, results, nameOf) {
    if (asked.make) return results.length > 1 ? `画了 ${results.length} 张，都放在画板上了。` : `画好了「${results[0].name}」，放在画板上。`
    const [first] = asked.tasks,
      done = [...new Set(asked.tasks.flatMap(task => task.says))]
    const list = done.length > 1 ? `\n${done.map(one => `- ${one}`).join('\n')}` : ''
    const where = results[0].far ? '这一排的最右边' : `「${nameOf(first.shapeId)}」右边`
    if (results.length > 1) return `出了 ${results.length} 张，放在${where}，原图没动。${list}`
    return done.length === 1 ? `${done[0]}，新图在${where}，原图没动。` : `改好了，新图在${where}，原图没动。${list}`
  }
  const nextOf = (results, asked) => {
    const did = asked.tasks[0]?.wish ?? {},
      ideas = [did.time !== 'night' && '换成夜景', !did.weather && '下点雪', !did.tone && '再暖一点', '来三个方向', '变清晰'].filter(Boolean)
    return ideas.slice(0, 3)
  }

  function send(parts, { chosen = [], mode = state.get().mode, deep = state.get().deep, fill, text } = {}) {
    const chatId = state.get().current,
      request = { parts, chosen, mode, deep, fill, text }
    const user = { id: newId('said'), from: 'user', parts, chosen, at: Date.now() },
      reply = { id: newId('reply'), from: 'agent', state: 'working', steps: [], text: '', results: [], next: [], request, at: Date.now() }
    if (state.get().working) {
      add(chatId, user, { ...reply, state: 'queued' })
      change(now => ({ queue: [...now.queue, { chatId, id: reply.id, request }] }))
    } else {
      add(chatId, user, reply)
      void run(chatId, request, reply.id)
    }
    return reply.id
  }
  return {
    state,
    skills,
    ready,
    send,
    stop: () => abort?.abort(new Error('stopped')),
    unqueue(id) {
      change(now => ({ queue: now.queue.filter(one => one.id !== id) }))
      setMessage(state.get().current, id, { state: 'stopped', text: '没开始就取消了。' })
    },
    retry(id) {
      const chat = chatOf(state.get().current),
        message = chat.messages.find(one => one.id === id)
      if (!message || state.get().working) return
      setMessage(chat.id, id, { state: 'working', steps: [], text: '', results: [], next: [], kind: undefined })
      void run(chat.id, message.request, id)
    },
    rate: (id, liked) => setMessage(state.get().current, id, message => ({ liked: message.liked === liked ? null : liked })),
    set: patch => change(patch),
    setKey: (id, value) => change(now => ({ keys: { ...now.keys, [id]: value } })),
    addModel({ name, key }) {
      const id = newId('model')
      change(now => ({
        models: [...now.models, { id, name, note: '自己加的', ready: false, pace: 1, own: true }],
        keys: { ...now.keys, [id]: key },
        model: id,
      }))
      return id
    },
    removeModel: id => change(now => ({ models: now.models.filter(one => one.id !== id), model: now.model === id ? 'standard' : now.model })),
    newChat() {
      const chat = chatOf(state.get().current)
      if (!chat.messages.length) return
      const next = firstChat()
      change(now => ({ chats: [next, ...now.chats], current: next.id }))
    },
    openChat: id => change({ current: id }),
    renameChat: (id, title) => change(now => ({ chats: now.chats.map(chat => (chat.id === id ? { ...chat, title } : chat)) })),
    removeChat(id) {
      if (state.get().working?.chatId === id) abort?.abort(new Error('stopped'))
      change(now => {
        const chats = now.chats.filter(chat => chat.id !== id),
          kept = chats.length ? chats : [firstChat()]
        return { chats: kept, current: now.current === id ? kept[0].id : now.current }
      })
    },
    // Made straight from a button over a picture: told in the conversation as any request.
    fill: (frame, ai, text) => send([{ text }], { mode: 'agent', fill: { frame, ai }, text }),
    // What is written in a page, a film or slides, changed by hand: made again with it, without a word in the conversation.
    async rewrite(frame, ai, words) {
      const here = board(),
        { asked } = here.madeOf(frame),
        id = newId('words')
      change(now => ({ pending: [...now.pending, { id, name: '改字', box: here.box(frame), progress: 0, frame }] }))
      try {
        const made = await makers[ai](asked, { words, seconds: Math.max(1, 4 * speed), onProgress: progress => setPending(id, { progress }) })
        await here.fill(frame, ai, made, asked)
        setPending(id, { progress: 1, done: true })
        setTimeout(() => dropPending(one => one === id), 900)
      } catch (error) {
        dropPending(one => one === id)
        throw error
      }
    },
    expand(shapeId, ratio, name) {
      return this.ask(shapeId, `扩图，补成${name}`)
    },
    // What might be done with a picture, or with the one place in it a mark is on.
    async ideas(shapeId, mark) {
      const picture = board().picture(shapeId),
        [parts] = await Promise.all([pictures.parts(picture.src), wait(520 * speed, new AbortController().signal)]),
        names = parts.map(part => part.name)
      if (!mark) return suggestions(names)
      const own = {
        太阳: ['换成月亮', '放大 30%', '换成朱砂色'],
        月亮: ['换成太阳', '放大 30%', '换成金色'],
        标题: ['放大 20%', '加粗', '换成朱砂色'],
        天空: ['换成夜景', '下点雪', '去掉'],
      }[mark.name]
      return own ?? ['放大 30%', '换成朱砂色', '去掉']
    },
    ask(shapeId, words) {
      return send([{ picture: { shapeId, name: board().picture(shapeId)?.name ?? '图片' } }, { text: ` ${words}` }], {
        chosen: [shapeId],
        mode: 'agent',
      })
    },
    seed(chats) {
      change({ chats, current: chats[0].id })
    },
    dispose: () => abort?.abort(new Error('stopped')),
  }
}
