const cloud = require('wx-server-sdk')
const http = require('http')
const https = require('https')
const provider = require('./provider')

cloud.init({
  env: cloud.DYNAMIC_CURRENT_ENV,
  timeout: 150000
})

const db = cloud.database()
const command = db.command
const jobs = db.collection('image_jobs')
const MAX_HISTORY_LIMIT = 20

function appError(code, message) {
  const error = new Error(message)
  error.code = code
  return error
}

function validateSubmit(event) {
  const sourceFileID = String(event.sourceFileID || '')
  const referenceFileID = String(event.referenceFileID || '')
  const prompt = String(event.prompt || '').trim()
  const preset = String(event.preset || '').trim()
  const generatedPrompt = String(event.generatedPrompt || '').trim()

  if (!sourceFileID.startsWith('cloud://')) {
    throw appError('INVALID_INPUT', '原图无效')
  }
  if (referenceFileID && !referenceFileID.startsWith('cloud://')) {
    throw appError('INVALID_INPUT', '参考图无效')
  }
  if ((!referenceFileID && !prompt && !preset) || prompt.length > 500 || preset.length > 40) {
    throw appError('INVALID_INPUT', '转换要求无效')
  }
  if (!generatedPrompt || generatedPrompt.length > 500) {
    throw appError('INVALID_INPUT', 'AI 生成提示词无效')
  }

  return { sourceFileID, referenceFileID, prompt, preset, generatedPrompt }
}

async function getOwnedJob(jobId, openid) {
  if (!jobId || typeof jobId !== 'string') {
    throw appError('INVALID_INPUT', '任务编号无效')
  }
  const { data } = await jobs.where({ _id: jobId, _openid: openid }).limit(1).get()
  if (!data.length) throw appError('JOB_NOT_FOUND', '任务不存在')
  return data[0]
}

async function getTempUrl(fileID) {
  const { fileList } = await cloud.getTempFileURL({ fileList: [fileID] })
  const url = fileList && fileList[0] && fileList[0].tempFileURL
  if (!url) throw appError('INVALID_INPUT', '无法读取原图')
  return url
}

function downloadBuffer(url, redirectCount = 0) {
  if (redirectCount > 3) return Promise.reject(new Error('结果图片重定向次数过多'))
  const parsed = new URL(url)
  const client = parsed.protocol === 'https:' ? https : parsed.protocol === 'http:' ? http : null
  if (!client) return Promise.reject(new Error('结果图片地址协议不受支持'))

  return new Promise((resolve, reject) => {
    const request = client.get(parsed, (response) => {
      if ([301, 302, 303, 307, 308].includes(response.statusCode) && response.headers.location) {
        response.resume()
        resolve(downloadBuffer(new URL(response.headers.location, parsed).toString(), redirectCount + 1))
        return
      }
      if (response.statusCode < 200 || response.statusCode >= 300) {
        response.resume()
        reject(new Error(`下载结果图片失败（HTTP ${response.statusCode}）`))
        return
      }

      const chunks = []
      let size = 0
      response.on('data', (chunk) => {
        size += chunk.length
        if (size > 20 * 1024 * 1024) {
          request.destroy(new Error('结果图片超过 20MB'))
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => resolve(Buffer.concat(chunks)))
    })
    request.setTimeout(30000, () => request.destroy(new Error('下载结果图片超时')))
    request.on('error', reject)
  })
}

async function saveOutputToCloud(outputUrl, openid, jobId) {
  const buffer = await downloadBuffer(outputUrl)
  const pathname = new URL(outputUrl).pathname
  const extension = (pathname.match(/\.([a-zA-Z0-9]{2,5})$/) || [])[1] || 'jpg'
  const cloudPath = `results/${openid}/${jobId}.${extension.toLowerCase()}`
  const { fileID } = await cloud.uploadFile({ cloudPath, fileContent: buffer })
  return fileID
}

function publicJob(job) {
  return {
    _id: job._id,
    status: job.status,
    sourceFileID: job.sourceFileID,
    referenceFileID: job.referenceFileID,
    outputFileID: job.outputFileID || '',
    displayPrompt:
      [job.preset, job.prompt].filter(Boolean).join(' · ') ||
      (job.referenceFileID ? '按参考图风格转换' : 'AI 风格转换'),
    errorMessage: job.errorMessage || '',
    createdAt: job.createdAt,
    updatedAt: job.updatedAt
  }
}

async function submit(event, openid) {
  const input = validateSubmit(event)
  const now = db.serverDate()
  const { _id: jobId } = await jobs.add({
    data: {
      _openid: openid,
      ...input,
      status: 'queued',
      providerTaskId: '',
      outputFileID: '',
      errorMessage: '',
      createdAt: now,
      updatedAt: now
    }
  })

  try {
    const sourceUrl = await getTempUrl(input.sourceFileID)
    const result = await provider.submitTransform({
      prompt: input.generatedPrompt,
      sourceUrl
    })
    if (['queued', 'processing'].includes(result.status) && !result.providerTaskId) {
      throw appError('PROVIDER_REQUEST_FAILED', 'AI 服务未返回任务编号')
    }

    let outputFileID = ''
    if (result.status === 'succeeded') {
      if (!result.outputUrl) throw new Error('AI 服务未返回结果图片')
      outputFileID = await saveOutputToCloud(result.outputUrl, openid, jobId)
    }

    await jobs.doc(jobId).update({
      data: {
        providerTaskId: result.providerTaskId || '',
        status: result.status || 'processing',
        outputFileID,
        errorMessage: result.errorMessage || '',
        updatedAt: db.serverDate()
      }
    })
    return { jobId }
  } catch (error) {
    await jobs.doc(jobId).update({
      data: {
        status: 'failed',
        errorMessage: String(error.message || 'AI 服务调用失败').slice(0, 300),
        updatedAt: db.serverDate()
      }
    })
    throw error
  }
}

async function status(event, openid) {
  let job = await getOwnedJob(event.jobId, openid)
  if (!['queued', 'processing'].includes(job.status)) return publicJob(job)

  if (provider.mode === 'mock') {
    const createdAt = new Date(job.createdAt).getTime()
    if (Date.now() - createdAt < 2500) return publicJob({ ...job, status: 'processing' })

    await jobs.doc(job._id).update({
      data: {
        status: 'succeeded',
        outputFileID: job.sourceFileID,
        updatedAt: db.serverDate()
      }
    })
    job = await getOwnedJob(event.jobId, openid)
    return publicJob(job)
  }

  if (!job.providerTaskId) {
    throw appError('PROVIDER_REQUEST_FAILED', 'AI 服务未返回任务编号')
  }

  const result = await provider.queryTransform(job.providerTaskId)
  const update = {
    status: result.status,
    errorMessage: result.errorMessage || '',
    updatedAt: db.serverDate()
  }
  if (result.status === 'succeeded') {
    if (!result.outputUrl) throw appError('PROVIDER_REQUEST_FAILED', 'AI 服务未返回结果图片')
    update.outputFileID = await saveOutputToCloud(result.outputUrl, openid, job._id)
  }
  await jobs.doc(job._id).update({ data: update })
  job = await getOwnedJob(event.jobId, openid)
  return publicJob(job)
}

async function history(event, openid) {
  const limit = Math.min(Math.max(Number(event.limit) || 12, 1), MAX_HISTORY_LIMIT)
  const condition = { _openid: openid }
  if (event.cursor) {
    const cursorDate = new Date(event.cursor)
    if (Number.isNaN(cursorDate.getTime())) throw appError('INVALID_INPUT', '分页参数无效')
    condition.createdAt = command.lt(cursorDate)
  }

  const { data } = await jobs
    .where(condition)
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get()
  const items = data.map(publicJob)
  const last = items[items.length - 1]
  return {
    items,
    nextCursor: data.length === limit && last ? new Date(last.createdAt).toISOString() : ''
  }
}

exports.main = async (event = {}) => {
  const { OPENID } = cloud.getWXContext()
  try {
    let data
    if (event.action === 'submit') data = await submit(event, OPENID)
    else if (event.action === 'status') data = await status(event, OPENID)
    else if (event.action === 'history') data = await history(event, OPENID)
    else throw appError('INVALID_ACTION', '不支持的请求类型')
    return { ok: true, data }
  } catch (error) {
    console.error('imageTransform failed:', error)
    return {
      ok: false,
      code: error.code || 'INTERNAL_ERROR',
      message: error.message || '服务暂时不可用'
    }
  }
}
