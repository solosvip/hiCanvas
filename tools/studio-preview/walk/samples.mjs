// Files for someone to bring in, made in the page: pictures lying and standing, a drawing, a film, one that cannot go in.
export async function samples(page) {
  const made = await page.evaluate(async () => {
    const paint = (w, h, colours, words) => {
      const canvas = document.createElement('canvas')
      canvas.width = w
      canvas.height = h
      const g = canvas.getContext('2d'),
        sky = g.createLinearGradient(0, 0, 0, h)
      colours.forEach((colour, i) => sky.addColorStop(i / (colours.length - 1), colour))
      g.fillStyle = sky
      g.fillRect(0, 0, w, h)
      g.fillStyle = '#fff'
      g.font = `${Math.round(h / 8)}px sans-serif`
      g.fillText(words, w * 0.08, h * 0.5)
      return canvas
    }
    const bare = canvas => type => canvas.toDataURL(type, 0.86).split(',')[1]
    const film = async () => {
      const canvas = paint(800, 450, ['#1f66e0', '#0d1b33'], 'film'),
        g = canvas.getContext('2d'),
        type = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'].find(one => MediaRecorder.isTypeSupported(one)),
        recorder = new MediaRecorder(canvas.captureStream(30), { mimeType: type }),
        parts = []
      recorder.ondataavailable = event => parts.push(event.data)
      const over = new Promise(done => (recorder.onstop = done))
      recorder.start()
      for (let i = 0; i < 30; i++) {
        g.fillStyle = `hsl(${i * 12} 70% 50%)`
        g.fillRect(i * 20, 380, 60, 40)
        await new Promise(next => setTimeout(next, 40))
      }
      recorder.stop()
      await over
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer())
      let text = ''
      for (const byte of bytes) text += String.fromCharCode(byte)
      return { type: type.split(';')[0], data: btoa(text) }
    }
    const moving = await film()
    return [
      { name: '横图.jpg', type: 'image/jpeg', data: bare(paint(1600, 667, ['#f3b27a', '#6d4c7d'], 'wide'))('image/jpeg') },
      { name: '竖图.jpg', type: 'image/jpeg', data: bare(paint(1067, 1600, ['#dbe9f4', '#3d6a8a'], 'tall'))('image/jpeg') },
      { name: '界面.png', type: 'image/png', data: bare(paint(1440, 900, ['#ffffff', '#e8ecf2'], 'app'))('image/png') },
      {
        name: '图标.svg',
        type: 'image/svg+xml',
        data: btoa('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"><circle cx="100" cy="100" r="90" fill="#d13b25"/></svg>'),
      },
      { name: moving.type === 'video/mp4' ? '影片.mp4' : '影片.webm', type: moving.type, data: moving.data },
      { name: '说明.txt', type: 'text/plain', data: btoa('a note') },
    ]
  })
  const file = name => {
    const one = made.find(one => one.name.startsWith(name))
    if (!one) throw new Error(`没有 ${name}`)
    return one
  }
  return {
    file,
    // For the window that picks files.
    picked: (...names) => names.map(file).map(({ name, type, data }) => ({ name, mimeType: type, buffer: Buffer.from(data, 'base64') })),
    // Dragged over a point of the window, dropped there, or pasted on the board.
    send: (kind, names, x = 0, y = 0) =>
      page.evaluate(
        ([kind, files, x, y]) => {
          const data = new DataTransfer()
          for (const one of files) data.items.add(new File([Uint8Array.from(atob(one.data), c => c.charCodeAt(0))], one.name, { type: one.type }))
          const paste = kind === 'paste',
            target = paste ? window.studio.current.get().canvas : document.elementFromPoint(x, y),
            how = { bubbles: true, cancelable: true }
          target.dispatchEvent(
            paste
              ? new ClipboardEvent('paste', { ...how, clipboardData: data })
              : new DragEvent(kind, { ...how, dataTransfer: data, clientX: x, clientY: y }),
          )
        },
        [kind, names.map(file), x, y],
      ),
  }
}
