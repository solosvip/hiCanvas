import { centre, over, still, underPointer } from './steps.mjs'

// A slide set's 按标注修改 (#443 part 5b), met as a person meets it, after the slides toolbar's other
// steps (slides-toolbar-scenario.mjs) on the same board, whose set of two pages has a red note below
// it: the set chosen, the button and its hint; pressed, as it is once sent and after its time; pressed
// again while the first request waits (the service refuses a second for the same set); what reached the
// Agent: the request's words, what it is about, and the screenshot's kind and what it holds; and the
// board after: the new set below (where, how big, what it is called and says) and the set marked as
// waiting. Each run's board has its own ids for the pages, the new set and the screenshot: they are
// read as shape:page-1, shape:page-2, shape:revised and assets/reference.png.
// The screenshot covers the set and the note out to whole points, as every picture the new editor
// exports; the old one's for a set (and a web page) was cut at the exact edge, so with an edge between
// points it could be a pixel shorter (an intentional difference, 功能清单). The note's foot is put
// where the two agree (the old one rounding 707.8 points × 1.5 to 1062, the new one taking 708), so
// that its size, said in the request, is compared.
// `helpers` are the toolbar's (image-toolbar-scenario.mjs). The request stays on the synthetic board.
const full = [140, 546], away = [700, 120]
const id = 'tool.cowart-slides-annotation-edit'

export async function readSlidesAnnotation(driver, { read, choose, press, steps }) {
  const r = {}
  const status = () => read(`t => t.find(${JSON.stringify(id)})?.dataset.status`)
  const look = async () => [await status(), (await read('t => t.looks()')).find(([found]) => found === id)?.[1], await read('t => t.active()')]
  const settled = async () => { await steps.move(away); await driver.wait(300); await still(driver) }
  // Pressed: as it is once sent (or not), and after its time.
  const pressed = async () => {
    await press(id)
    await over(driver, async () => await status() === 'sending')
    await underPointer(driver, id)
    const done = await look()
    await steps.move(away); await driver.wait(2400); await still(driver)
    return { done, after: await look() }
  }

  await choose(away); await choose(full); await settled()
  r.looks = await look()
  await steps.move(centre(await read(`t => t.box(t.find(${JSON.stringify(id)}))`))); await driver.wait(1000); await still(driver)
  r.hint = await read(`t => t.tooltip(${JSON.stringify(id)})`)
  await settled()
  r.pressed = await pressed()
  r.again = await pressed()
  r.bar = await read('t => t.bar()')
  Object.assign(r, await driver.run(`(async () => {
    const id = new URLSearchParams(location.search).get('conversation'), headers = { 'content-type': 'application/json', 'x-hicanvas-client': '1' }
    const claim = { method: 'POST', headers, body: JSON.stringify({ includeFinished: true }) }
    const answer = await (await fetch('/api/agent/requests/claim?conversation=' + id, claim)).json()
    const { store } = (await (await fetch('/api/canvas?conversation=' + id, { headers })).json()).snapshot
    const shapes = Object.values(store).filter(x => x.typeName === 'shape'), source = store['shape:probe-slides']
    const pages = shapes.filter(x => x.parentId === source.id).sort((a, b) => a.x - b.x).map(x => x.id)
    const revised = shapes.filter(x => x.meta?.cowartGeneratedFromAiSlidesAnnotation)
    const named = text => revised.reduce((all, x) => all.replaceAll(x.id, 'shape:revised'), String(text))
    const kept = text => pages.reduce((all, page, i) => all.replaceAll(page, 'shape:page-' + (i + 1)), named(text))
      .replace(/[^\\s"]*\\/assets\\/[\\da-f-]{36}-reference\\.png/g, 'assets/reference.png').replace(/[\\da-f-]{36}-reference\\.png/g, 'reference.png')
    return {
      requests: answer.requests.filter(request => request.context?.promptType === 'slides_annotation_edit').map(request => {
        const [text, image] = request.content
        return { prompt: kept(request.prompt), context: JSON.parse(kept(JSON.stringify(request.context))),
          text: text?.text === request.prompt, status: request.status,
          image: image && { type: image.type, mimeType: image.mimeType, meta: JSON.parse(kept(JSON.stringify(image._meta))) } }
      }),
      board: { revised: revised.map(x => [x.parentId, x.x, x.y, x.props.w, x.props.h, x.props.name, x.props.color, JSON.parse(kept(JSON.stringify(x.meta)))]),
        waiting: source.meta.hicanvasGeneration?.status ?? null, pages: pages.length },
    } })()`))
  return r
}
