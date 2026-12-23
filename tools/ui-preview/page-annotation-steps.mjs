import { centre, over, still, underPointer } from './steps.mjs'

// A web page's 按标注修改 and 按标注生图 (#443 part 4c), met as a person meets them, a stage of the page
// toolbar's steps (page-toolbar-scenario.mjs): the page chosen, each button's
// hint; 按标注生图 pressed, then 按标注修改, each as it is once sent and as it was after its time; 按标注修改
// pressed again while its first request waits (the service refuses a second for the same page); and
// what reached the Agent: each request's words, what it is about, and the screenshot's kind and what
// it holds. The page's id, its file's address and where the screenshot was kept, which each run's board
// has its own of, are read as shape:web, /c/board/assets/… and assets/reference.png.
// `helpers` are the toolbar's (image-toolbar-scenario.mjs). The requests stay on the synthetic board.
const web = [1200, 410], away = [700, 120]
const ids = { edit: 'tool.cowart-html-draft-edit', image: 'tool.cowart-html-draft-image' }

export async function readPageAnnotations(driver, { read, choose, press, steps }) {
  const r = { hints: {}, pressed: {} }
  const status = id => read(`t => t.find(${JSON.stringify(id)})?.dataset.status`)
  const look = async id => [await status(id), (await read('t => t.looks()')).find(([found]) => found === id)?.[1], await read('t => t.active()')]
  const settled = async () => { await steps.move(away); await driver.wait(300); await still(driver) }
  // Pressed: as it is once sent (or not), and after its time.
  const pressed = async id => {
    await press(id)
    await over(driver, async () => await status(id) === 'sending')
    await underPointer(driver, id)
    const done = await look(id)
    await steps.move(away); await driver.wait(2400); await still(driver)
    return { done, after: await look(id) }
  }

  await choose(away); await choose(web); await settled()
  for (const id of Object.values(ids)) {
    await steps.move(centre(await read(`t => t.box(t.find(${JSON.stringify(id)}))`))); await driver.wait(1000); await still(driver)
    r.hints[id] = await read(`t => t.tooltip(${JSON.stringify(id)})`)
  }
  await settled()
  r.pressed.image = await pressed(ids.image)
  r.pressed.edit = await pressed(ids.edit)
  r.pressed.again = await pressed(ids.edit)
  r.requests = await driver.run(`(async () => {
    const id = new URLSearchParams(location.search).get('conversation')
    const answer = await (await fetch('/api/agent/requests/claim?conversation=' + id, {
      method: 'POST', headers: { 'content-type': 'application/json', 'x-hicanvas-client': '1' }, body: JSON.stringify({ includeFinished: true }) })).json()
    const board = await (await fetch('/api/canvas?conversation=' + id, { headers: { 'x-hicanvas-client': '1' } })).json()
    const page = Object.values(board.snapshot.store).find(x => x.type === 'embed' && x.meta?.cowartHtmlDraft && !x.meta.cowartFilm).id
    const kept = text => String(text).replaceAll(page, 'shape:web').replace(/\\/c\\/[\\da-f-]{36}\\/assets\\/[\\da-f-]{36}-/g, '/c/board/assets/')
      .replace(/[^\\s"]*\\/assets\\/[\\da-f-]{36}-reference\\.png/g, 'assets/reference.png').replace(/[\\da-f-]{36}-reference\\.png/g, 'reference.png')
    return answer.requests.filter(request => /^html_annotation_/.test(request.context?.promptType)).map(request => {
      const [text, image] = request.content
      return { prompt: kept(request.prompt), context: JSON.parse(kept(JSON.stringify(request.context))),
        text: text?.text === request.prompt, status: request.status,
        image: image && { type: image.type, mimeType: image.mimeType, meta: JSON.parse(kept(JSON.stringify(image._meta))) } }
    }) })()`)
  return r
}
