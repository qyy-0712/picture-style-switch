const cloud = require('wx-server-sdk')
const https = require('https')

cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV })

const apiBaseUrl = 'https://open.bigmodel.cn/api/paas/v4/'

function appError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function validateInput(event) {
  const sourceFileID = String(event.sourceFileID || '')
  const referenceFileID = String(event.referenceFileID || '')
  const prompt = String(event.prompt || '').trim()
  const preset = String(event.preset || '').trim()

  if (!sourceFileID.startsWith('cloud://')) {
    throw appError('INVALID_INPUT', '原图无效')
  }
  if (referenceFileID && !referenceFileID.startsWith('cloud://')) {
    throw appError('INVALID_INPUT', '参考图无效')
  }
  if ((!referenceFileID && !prompt && !preset) || prompt.length > 500 || preset.length > 40) {
    throw appError('INVALID_INPUT', '转换要求无效')
  }
  return { sourceFileID, referenceFileID, prompt, preset }
}

async function getTempUrls(fileIDs) {
  const { fileList } = await cloud.getTempFileURL({ fileList: fileIDs })
  const urls = fileList.map((item) => item.tempFileURL)
  if (urls.some((url) => !url)) {
    throw appError('INVALID_INPUT', '无法读取上传图片')
  }
  return urls
}

function apiErrorMessage(data, statusCode) {
  if (data && data.error && typeof data.error === 'object') {
    return data.error.message || data.error.code || `智谱 API 请求失败（HTTP ${statusCode}）`
  }
  return (data && (data.message || data.error)) || `智谱 API 请求失败（HTTP ${statusCode}）`
}

function requestVision(body) {
  const configuredPath = process.env.GLM_VISION_PATH || 'chat/completions'
  const url = /^https:\/\//i.test(configuredPath)
    ? new URL(configuredPath)
    : new URL(configuredPath.replace(/^\/+/, ''), apiBaseUrl)

  return new Promise((resolve, reject) => {
    const request = https.request(
      url,
      {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${process.env.AI_API_KEY}`,
          'Content-Type': 'application/json'
        }
      },
      (response) => {
        let text = ''
        response.setEncoding('utf8')
        response.on('data', (chunk) => {
          text += chunk
        })
        response.on('end', () => {
          let data
          try {
            data = text ? JSON.parse(text) : {}
          } catch (error) {
            reject(appError('PROVIDER_REQUEST_FAILED', '智谱 API 返回了非 JSON 数据'))
            return
          }
          if (response.statusCode < 200 || response.statusCode >= 300) {
            reject(appError('PROVIDER_REQUEST_FAILED', apiErrorMessage(data, response.statusCode)))
            return
          }
          resolve(data)
        })
      }
    )

    request.setTimeout(100000, () => {
      request.destroy(appError('PROVIDER_REQUEST_FAILED', 'GLM-4.6V 图片分析请求超时'))
    })
    request.on('error', reject)
    request.write(JSON.stringify(body))
    request.end()
  })
}

function responseText(data) {
  const content =
    data &&
    data.choices &&
    data.choices[0] &&
    data.choices[0].message &&
    data.choices[0].message.content
  if (typeof content === 'string') return content.trim()
  if (!Array.isArray(content)) return ''
  return content
    .filter((item) => item && item.type === 'text')
    .map((item) => item.text)
    .join('\n')
    .trim()
}

async function analyze(input) {
  const fileIDs = [input.sourceFileID]
  if (input.referenceFileID) fileIDs.push(input.referenceFileID)
  const urls = await getTempUrls(fileIDs)
  const sourceUrl = urls[0]
  const referenceUrl = urls[1] || ''
  const userRequirement =
    [input.preset, input.prompt].filter(Boolean).join('，') ||
    (referenceUrl ? '保持原图主体特征并转换为参考图风格' : '保持原图主体特征')
  const instruction = referenceUrl
    ? [
        '你是一名图像生成提示词专家。第一张图片是需要转换的原图，第二张图片是风格参考图。',
        '请尽量保留原图的主体数量、外貌特征、姿态、构图和视角，同时采用参考图的画风、配色、材质、光线与氛围。',
        `用户要求：${userRequirement}`,
        '只输出可直接交给图生图模型的中文提示词，不要解释或使用 Markdown，不超过 450 个中文字符。'
      ].join('\n')
    : [
        '你是一名图像生成提示词专家。请分析这张需要转换的原图。',
        '保留主体数量、外貌特征、姿态、构图和视角，并根据用户要求确定新的画风、配色、材质、光线与氛围。',
        `用户要求：${userRequirement}`,
        '只输出可直接交给图生图模型的中文提示词，不要解释或使用 Markdown，不超过 450 个中文字符。'
      ].join('\n')
  const content = [{ type: 'image_url', image_url: { url: sourceUrl } }]
  if (referenceUrl) {
    content.push({ type: 'image_url', image_url: { url: referenceUrl } })
  }
  content.push({ type: 'text', text: instruction })

  const data = await requestVision({
    model: process.env.GLM_VISION_MODEL || 'glm-4.6v',
    messages: [{ role: 'user', content }],
    thinking: { type: 'disabled' },
    max_tokens: 1000
  })
  const generatedPrompt = responseText(data)
  if (!generatedPrompt) {
    throw appError('PROVIDER_REQUEST_FAILED', 'GLM-4.6V 未返回可用的图片提示词')
  }
  return generatedPrompt.slice(0, 500)
}

exports.main = async (event = {}) => {
  try {
    const input = validateInput(event)
    if ((process.env.AI_MODE || 'mock') === 'mock') {
      return {
        ok: true,
        data: {
          generatedPrompt:
            [input.preset, input.prompt].filter(Boolean).join('，') || '保持原图主体特征'
        }
      }
    }
    if (!process.env.AI_API_KEY) {
      throw appError('PROVIDER_CONFIG_MISSING', '缺少云函数环境变量：AI_API_KEY')
    }

    return {
      ok: true,
      data: { generatedPrompt: await analyze(input) }
    }
  } catch (error) {
    console.error('analyzeImage failed:', error)
    return {
      ok: false,
      code: error.code || 'INTERNAL_ERROR',
      message: error.message || '图片分析失败'
    }
  }
}
