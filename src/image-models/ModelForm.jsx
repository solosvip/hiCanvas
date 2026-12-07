import { useState } from 'react'
import { ModelSelect, useModels } from './ModelContext.jsx'
import { describe } from '../app-language.js'
import { useAppLanguage, useAppWords } from '../app-language-react.js'

export function ModelForm({ model, onSaved, onCancel }) {
  const { update } = useModels()
  const language = useAppLanguage(), words = useAppWords().model
  const [form, setForm] = useState({
    name: model?.name || '', protocol: model?.protocol || 'openai-images', baseUrl: model?.baseUrl || '', model: model?.model || '',
    apiKey: '', clearApiKey: false,
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  function field(name) { return { value: form[name], onChange: event => setForm(current => ({ ...current, [name]: event.target.value })) } }
  async function save(event) {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await update(`/api/image-models${model ? '/' + model.id : ''}`, model ? 'PUT' : 'POST', form)
      setForm(current => ({ ...current, apiKey: '' }))
      onSaved()
    } catch (error) { setError(error) }
    finally { setBusy(false) }
  }
  const protocols = [{ value: 'openai-images', label: words.openai }, { value: 'gemini', label: words.gemini }]
  const clearKey = event => setForm(current => ({ ...current, clearApiKey: event.target.checked, apiKey: '' }))
  return <form className="hc-model-form" onSubmit={save}>
    <h3>{model ? words.editTitle : words.addTitle}</h3>
    <fieldset disabled={busy}>
      <label>{words.name}<input required maxLength={80} autoFocus {...field('name')} placeholder={words.namePlaceholder} /></label>
      <label>{words.protocol}<ModelSelect ariaLabel={words.protocol} value={form.protocol}
        onChange={protocol => setForm(current => ({ ...current, protocol }))} options={protocols} /></label>
      <label>{words.baseUrl}<input required type="url" maxLength={2048} {...field('baseUrl')} placeholder={words.baseUrlPlaceholder}
        aria-describedby="hc-api-help" /></label>
      <p id="hc-api-help">{form.protocol === 'gemini' ? words.geminiHelp : words.openaiHelp}</p>
      <label>{words.model}<input required maxLength={256} {...field('model')} placeholder={words.modelPlaceholder} /></label>
      <label>{words.key}<input type="password" autoComplete="new-password" maxLength={8192} {...field('apiKey')}
        placeholder={model?.hasApiKey ? words.keySaved : words.keyPlaceholder} /></label>
      {model?.hasApiKey && <label className="hc-model-check">
        <input type="checkbox" checked={form.clearApiKey} onChange={clearKey} />{words.clearKey}
      </label>}
    </fieldset>
    {error && <p className="hc-model-error" role="alert">{describe(error, language)}</p>}
    <div className="hc-model-actions">
      <button type="button" disabled={busy} onClick={onCancel}>{words.cancel}</button>
      <button className="hc-primary" disabled={busy} type="submit">{busy ? words.saving : words.save}</button>
    </div>
  </form>
}
