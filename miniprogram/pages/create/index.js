const transform = require('../../services/transform')
const { validateSelection } = require('../../utils/files')
const { toMessage } = require('../../utils/errors')

Page({
  data: {
    sourceFile: null,
    referenceFile: null,
    prompt: '',
    selectedPreset: '',
    presets: ['电影质感', '日系清新', '油画笔触', '动漫插画', '复古胶片'],
    submitting: false,
    progressText: ''
  },

  async chooseImage(event) {
    const kind = event.currentTarget.dataset.kind
    try {
      const result = await wx.chooseMedia({
        count: 1,
        mediaType: ['image'],
        sourceType: ['album', 'camera'],
        sizeType: ['compressed']
      })
      const file = result.tempFiles[0]
      const message = validateSelection(file)
      if (message) {
        wx.showToast({ title: message, icon: 'none' })
        return
      }
      this.setData({ [`${kind}File`]: file })
    } catch (error) {
      if (!String(error.errMsg || '').includes('cancel')) {
        wx.showToast({ title: '选择图片失败', icon: 'none' })
      }
    }
  },

  removeImage(event) {
    const kind = event.currentTarget.dataset.kind
    this.setData({ [`${kind}File`]: null })
  },

  onPromptInput(event) {
    this.setData({ prompt: event.detail.value })
  },

  selectPreset(event) {
    const value = event.currentTarget.dataset.value
    this.setData({
      selectedPreset: this.data.selectedPreset === value ? '' : value
    })
  },

  async submit() {
    if (this.data.submitting) return
    const { sourceFile, referenceFile, prompt, selectedPreset } = this.data

    if (!sourceFile) {
      wx.showToast({ title: '请添加原图', icon: 'none' })
      return
    }
    if (!referenceFile && !prompt.trim() && !selectedPreset) {
      wx.showToast({ title: '请选择风格或填写要求', icon: 'none' })
      return
    }

    this.setData({ submitting: true, progressText: '正在上传图片…' })
    try {
      const [sourceFileID, referenceFileID] = await Promise.all([
        transform.uploadImage(sourceFile.tempFilePath, 'source'),
        referenceFile
          ? transform.uploadImage(referenceFile.tempFilePath, 'reference')
          : Promise.resolve('')
      ])

      this.setData({ progressText: '正在分析图片…' })
      const { generatedPrompt } = await transform.analyze({
        sourceFileID,
        referenceFileID,
        prompt: prompt.trim(),
        preset: selectedPreset
      })

      this.setData({ progressText: '正在生成图片…' })
      const { jobId } = await transform.submit({
        sourceFileID,
        referenceFileID,
        prompt: prompt.trim(),
        preset: selectedPreset,
        generatedPrompt
      })

      wx.navigateTo({ url: `/pages/result/index?id=${jobId}` })
    } catch (error) {
      wx.showModal({
        title: '提交失败',
        content: toMessage(error),
        showCancel: false
      })
    } finally {
      this.setData({ submitting: false, progressText: '' })
    }
  }
})
