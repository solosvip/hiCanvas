// The app's own words in English (spec #536), part for part as text.js, which has the 简体中文
// original and says what each part is. Plain words; names of buttons in title case, sentences in
// sentence case. Lists are joined as English joins them (Intl.ListFormat).
const list = items => new Intl.ListFormat('en', { type: 'conjunction' }).format(items)
const upper = sentence => sentence.charAt(0).toUpperCase() + sentence.slice(1)
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`

const excalidrawNotes = Object.freeze({
  unsupportedTypes: n => `skipped ${plural(n, 'element of a type not supported yet', 'elements of types not supported yet')}`,
  unsupportedFeatures: n => `skipped ${plural(n, 'element with features not supported yet', 'elements with features not supported yet')}`,
  droppedBindings: n => `removed ${plural(n, 'binding to a missing object', 'bindings to missing objects')}`,
  deletedElements: n => `skipped ${plural(n, 'deleted element', 'deleted elements')}`,
  colorsToBlack: n => `turned ${plural(n, 'stroke color', 'stroke colors')} black`,
  backgroundFallbacks: n => `used the stroke color for ${plural(n, 'background color', 'background colors')}`,
  mergedColors: n => `merged stroke and fill into one color in ${plural(n, 'place', 'places')}`,
  patternFills: n => `turned ${plural(n, 'fill', 'fills')} into patterns`, solidFills: n => `made ${plural(n, 'unknown fill', 'unknown fills')} solid`,
  binnedWidths: n => `rounded ${plural(n, 'stroke width', 'stroke widths')} to the nearest size`,
  roughLines: n => `turned ${plural(n, 'rough line', 'rough lines')} into hand-drawn lines`,
  unsupportedFiles: n => `didn’t import ${plural(n, 'attachment', 'attachments')} yet`,
})
const invalid = reason => `The Excalidraw data is invalid: ${reason}.`

export const appTextEn = Object.freeze({
  editor: Object.freeze({
    name: 'hiCanvas Infinite Canvas', canvas: 'Board', opening: 'Loading the canvas…', failed: message => `Couldn’t open the board: ${message}`,
    retry: 'Retry', error: message => `Something went wrong: ${message}`, toasts: 'Notifications', close: 'Close',
  }),
  menu: Object.freeze({
    settings: 'Settings', board: name => `Board: ${name}`, switchBoard: 'Switch Board', results: 'Image Results of This Board', resultsHint: 'Image Results',
  }),
  requests: Object.freeze({
    failed: 'Board task not finished', done: 'Board task finished', waiting: 'Waiting for the Agent to connect', working: 'The Agent is working on it',
    sent: 'Board request sent', waitingHint: 'The request is saved in this conversation. Have the Agent reconnect to this board from REX to carry on.',
    doneHint: 'The result is back on the board.', sentHint: 'You can keep editing the board; the result will come back to this conversation.',
  }),
  annotations: Object.freeze({
    failed: 'Edit by annotations not finished', failedHint: 'Something went wrong. Check the settings.', tooLarge: 'The picture is too large for this',
    tooLargeHint: (width, height) => `The picture and its annotations export at ${width} × ${height}. `
      + 'Make the picture at most 4096px on its long side and 16 million pixels in all, or move the annotations outside it closer, then try again.',
  }),
  saves: Object.freeze({
    kinds: Object.freeze({ canvas: 'board changes', selection: 'the selection', view: 'the view', html: 'web page edits' }), retry: 'Retry Saving',
    unsaved: (kinds, reasons) => `Not saved yet: ${list(kinds)}. ${reasons.length ? `${reasons.join(' ')} ` : ''}`
      + 'Keep this page open, check the local service and try again.',
  }),
  conflict: Object.freeze({
    backUp: 'Back Up Changes', load: 'Load Latest Canvas',
    changed: 'The canvas was changed elsewhere and your changes aren’t saved yet. Back them up first, then load the latest canvas.',
    refused: reason => `The local service didn’t take your changes: ${reason} Back them up first, then load the latest canvas.`,
    backedUp: 'The backup is saved in Downloads. You can load the latest canvas now.',
    changedDuringBackup: 'The backup is saved, but the canvas changed again. Back up again, then load the latest canvas.',
    backUpAgain: 'The canvas changed again. Back up again, then load the latest canvas.',
    backupFailed: reason => `The backup failed; your changes are still on the canvas: ${reason}`,
    loadFailed: reason => `Loading failed; your changes are still on the canvas: ${reason}`,
  }),
  notices: Object.freeze({
    excalidraw: (counts, empty) => {
      const notes = Object.entries(counts).map(([note, n]) => excalidrawNotes[note]?.(n)).filter(Boolean)
      return [empty && 'Nothing could be imported.', notes.length && `${upper(list(notes))}.`].filter(Boolean).join(' ')
    },
  }),
  errors: Object.freeze({
    fault: code => `This step didn’t work (${code}).`,
    serviceSilent: 'The local service didn’t answer; your changes are kept in this window.',
    serviceRefused: status => `The local service refused this request (${status}).`, receiptUnreadable: 'The local service’s reply couldn’t be read.',
    notReady: 'The board isn’t ready yet. Try again in a moment.',
    unsaved: reason => `Board changes aren’t saved yet: ${reason}`, noReply: 'the local service didn’t reply',
    changedWhileSaving: 'The board changed while it was being saved. Try switching again in a moment.', notSaved: 'The board couldn’t be saved.',
    conflictFirst: 'Resolve the board’s version conflict first.', backupNotSaved: 'The backup wasn’t saved. Try again.',
    finishFirst: 'Finish what you’re doing first, then load the latest canvas.',
    clipboardReadUnsupported: 'This window can’t read the clipboard.', clipboardWriteUnsupported: 'This window can’t write to the clipboard.',
    clipboardTooLarge: 'The clipboard content is over the size limit.', clipboardDamaged: 'The copied hiCanvas content is damaged.',
    oldTldrawFormat: 'Content copied in the old data-tldraw format isn’t supported yet.', externalTooLarge: 'The pasted content is over the size limit.',
    plainTooLarge: 'The pasted text is over the size limit.', htmlTooDeep: 'The pasted HTML has too many elements or is nested too deeply.',
    htmlTooLarge: 'The pasted HTML has too many elements.', iframeTooLarge: 'The pasted iframe’s HTML is too large.',
    iframeAlone: 'Paste a single iframe on its own, with no other code.', iframeAddress: 'The iframe’s src must be a full HTTP(S) address.',
    badAddress: 'The address is invalid, includes credentials or is too long.', copyUnsupported: 'This window can’t copy in this format.',
    excalidraw: Object.freeze({
      json: invalid('its JSON couldn’t be read'), list: invalid('its list of elements or files is invalid or too long'),
      structure: invalid('its structure is too large'), number: invalid('its numbers must be finite'), field: invalid('it has a field that isn’t allowed'),
      ids: invalid('an element’s ID is missing, repeated or too long'), type: invalid('an element’s type is invalid'),
      values: invalid('its geometry and style values must be finite'), bounds: invalid('a size, stroke width or opacity is out of range'),
      style: invalid('a style field is invalid'), groups: invalid('a group reference is invalid'), references: invalid('a reference field is invalid'),
      state: invalid('an element’s state is invalid'), bindings: invalid('a binding field is invalid'),
      coordinates: invalid('its coordinates are out of range once converted'),
    }),
    imageReadFailed: 'The picture couldn’t be read.', imageReadCancelled: 'Reading the picture was canceled.',
    imageDecodeTimeout: 'Decoding the picture took too long.', imageDamaged: 'The picture is damaged, or this browser doesn’t support its encoding.',
    imageTooBig: 'The picture’s dimensions are too large.', svgTooLarge: 'An SVG must not be empty and at most 2 MiB.',
    imageTooLarge: 'A picture must not be empty and at most 20 MB.', imageMismatch: 'The picture is damaged, or its header doesn’t match its format.',
    formatUnsupported: 'This file format isn’t supported yet; nothing was imported.', tooManyFiles: 'You can import at most 100 media files at once.',
    svgBatchTooLarge: 'The SVGs in one import must be at most 8 MiB together.', someFiltered: 'Some files in formats not supported yet were left out.',
    importCancelled: 'The import was canceled.', uploadFailed: 'The media upload failed.', notes: list => list.join(' '),
    cleanupAfter: before => `${before} Some temporary files weren’t cleaned up; try again later.`,
    cleanupLeft: 'Some temporary files weren’t cleaned up; try again later.', bookmarkPictures: 'The bookmark’s pictures couldn’t be prepared.',
    videoType: 'Choose an MP4, WebM or MOV video.', videoTooLarge: 'A video must not be empty and at most 37 MB.',
    videoReadFailed: 'The video couldn’t be read.',
    videoReadCancelled: 'Reading the video was canceled.', videoReadTimeout: 'Reading the video took too long.',
    videoDamaged: 'The video is damaged, or this browser doesn’t support its encoding.', videoSize: 'The video’s dimensions are invalid.',
    resultNotLoaded: 'The result is saved, but its picture didn’t load. Find or download it under Menu Bar → Image Results.',
    notSavedNoImage: 'The board isn’t saved yet; no image was generated.', notSavedNoRequest: 'The board isn’t saved yet; nothing was sent.',
    slidesNotSaved: 'The slides aren’t saved yet; nothing was sent.', targetGoneNoImage: 'The target was deleted; no image was generated.',
    targetGoneNoRequest: 'The target was deleted; nothing was sent.', busyEditing: 'The board is being edited or saved. Try again in a moment.',
    otherScreenshot: 'Another annotation screenshot is still being made. Try again in a moment.',
    chooseImage: 'Select a picture to make a web page from its annotations.', chooseWebPage: 'Select an AI web page that has been generated.',
    chooseFilm: 'Select an AI film.', chooseSlides: 'Select an AI slide set.', chooseFilledSlides: 'Select an AI slide set that has content.',
    slidesEmpty: 'This AI slide set has no pages to export yet.', slidesTooLarge: 'Offline slides are limited to 200 pages or 20 MiB of HTML.',
    originalMissing: 'This picture has no original file to read.', originalUnreadable: status => `Couldn’t read this picture: ${status}`,
    slidePageNotDrawn: 'A picture page couldn’t be drawn.', downloadFailed: status => `Couldn’t read the original: ${status}`,
    pageChanged: 'This web page was changed elsewhere; this text edit wasn’t saved.',
    pageNotReady: 'Web page editing isn’t ready yet. Try again in a moment.', printClosed: 'Printing was closed.',
    printBusy: 'The last print is still being prepared.', printIncomplete: 'The print preview is incomplete.',
    printTimeout: 'Preparing the print preview took too long.', printUnreadable: 'The print preview couldn’t be read.',
  }),
})
