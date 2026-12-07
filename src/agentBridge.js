import { canvasApiUrl } from './conversations/client.js'
import { serviceJson } from './local-service.js'

export async function sendCanvasAgentRequest(message, context = {}) {
  const match = message.prompt.match(/(?:holder shape:|Slides frame:|draftShapeId:)\s*"?(shape:[\w-]+)/i)
  const request = { ...message, clientRequestId: crypto.randomUUID(), context: { ...context, ...(match ? { targetShapeId: match[1] } : {}) } }
  return serviceJson(canvasApiUrl('/api/agent/requests'), 'POST', request, 'agentNotSent')
}
