const config = require('./config')

App({
  onLaunch() {
    if (!wx.cloud) {
      wx.showModal({
        title: '版本过低',
        content: '请升级微信后再使用云开发功能。',
        showCancel: false
      })
      return
    }

    wx.cloud.init({
      ...(config.cloudEnv ? { env: config.cloudEnv } : {}),
      traceUser: true
    })
  }
})
