import { useEffect, useState } from 'react'
import { Check, Copy, FolderOpen } from 'lucide-react'
import { useAppWords, useDescribe } from '../app-language-react.js'

// 设置's AI 接入 section; its title is the dialog's, over it (#607). What the desktop app says here
// (the Skill's state, the instruction copied for the AI) it writes itself, in its own language (#546).
export function AIConnection() {
  const say = useDescribe()
  const words = useAppWords().ai
  const desktop = window.hiCanvasDesktop
  const [state, setState] = useState({ status: 'checking' })
  const [busy, setBusy] = useState(false)
  // What the last action came to: the desktop app's own words, or a failure, said when shown.
  const [feedback, setFeedback] = useState('')
  useEffect(() => {
    if (!desktop) return
    let live = true
    desktop.skillStatus().then(value => { if (live) setState(value) }).catch(error => { if (live) setState({ status: 'error', message: error.message }) })
    const timer = setInterval(() => desktop.skillStatus().then(value => { if (live) setState(value) }).catch(() => {}), 1000)
    return () => { live = false; clearInterval(timer) }
  }, [desktop])
  async function run(action) {
    setBusy(true)
    setFeedback('')
    try {
      await action()
    } catch (error) {
      setFeedback(error)
    } finally {
      setBusy(false)
    }
  }
  // The Skill's state as the desktop app gives it; installed with a tick.
  const states = {
    installed: <><span className="hc-ai-ok"><Check aria-hidden="true" size={13} strokeWidth={3} /></span>{words.installed}</>,
    conflict: words.conflict,
    checking: words.checking,
  }
  const status = states[state.status] ?? words.missing
  return <div className="hc-ai-connection">
    <p className="hc-settings-help">{words.help}</p>
    {!desktop ? <p role="status">{words.desktopOnly}</p> : <>
      <div className="hc-ai-installation">
        <span className="hc-ai-status">{status}</span>
        {state.directory && <code>{state.destination || state.directory}</code>}
        {state.message && <p role={state.status === 'error' ? 'alert' : 'status'} className={state.status === 'error' ? 'hc-model-error' : undefined}>{state.message}</p>}
        <div className="hc-model-actions">
          <button className="hc-primary" disabled={busy || state.status !== 'installed'} type="button"
            onClick={() => run(async () => setFeedback(await desktop.copySkillPrompt()))}>
            <Copy aria-hidden="true" size={16} strokeWidth={2} />{words.copy}
          </button>
          <button disabled={busy} onClick={() => run(async () => setState(await desktop.chooseSkillDirectory()))} type="button">
            <FolderOpen aria-hidden="true" size={16} strokeWidth={2} />{state.directory ? words.changeFolder : words.chooseFolder}
          </button>
        </div>
      </div>
      {feedback && <p role="status">{say(feedback)}</p>}
    </>}
    <p className="hc-settings-foot">{words.footer}</p>
  </div>
}
