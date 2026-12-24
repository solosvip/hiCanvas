import { Quality, canEncodeVideo } from 'mediabunny'
import { waitForFilmTask } from '../content-channel/index.js'
import { appError } from './app-language.js'

// On a busy machine the system now and then has no encoder to give for a moment, and a little later it has one
// (#851). So it is asked again, for about ten seconds, resting this long in between (milliseconds).
const RESTS = [500, 1000, 2000, 3000, 4000]

// The library remembers each answer for as long as the page is open, one for each exact setting. So after a no the
// question asks for one bit a second more, in the next export too. What a film is encoded with stays as it is.
let refused = 0

// Resolves once the system says it can encode a film's picture with these settings.
export async function videoEncoderReady({ bitrate, ...settings }, options = {}, rests = RESTS) {
  for (let times = 0; ; times++) {
    const quality = new Quality({ bitrate: bitrate + refused })
    if (await waitForFilmTask(() => canEncodeVideo('avc', { ...settings, quality }), options)) return
    refused++
    if (typeof VideoEncoder === 'undefined') throw appError('filmVideoCodec')
    if (times === rests.length) throw appError('filmEncoderBusy')
    const rest = rests[times]
    await waitForFilmTask(() => new Promise(done => setTimeout(done, rest)), { ...options, timeout: rest + 1000 })
  }
}

// The library asks once more when the first picture is there to be encoded. If there is none to give then, it says
// so in English, naming settings; this says it in the app's words.
export const saidOfEncoder = error => /is not supported in this environment/.test(error?.message)
  ? appError('filmEncoderBusy', [], { cause: error }) : error
