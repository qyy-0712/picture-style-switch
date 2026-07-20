# AI 图片风格转换微信小程序

![WeChat Mini Program](https://img.shields.io/badge/WeChat-Mini_Program-07C160)
![CloudBase](https://img.shields.io/badge/CloudBase-云开发-0052D9)
![JavaScript](https://img.shields.io/badge/JavaScript-ES6-F7DF1E)
![License](https://img.shields.io/badge/License-MIT-blue)

基于微信云开发的 AI 图片风格转换小程序。用户上传原图后，可以选择预设风格、输入转换要求，并按需添加参考图。系统通过 GLM-4.6V 理解图片，再调用微信云开发内置的混元图生图模型生成结果。

## 功能特性

- 原图上传、预览与输入校验
- 可选风格参考图
- 电影、日系、油画、动漫、胶片等预设风格
- 自定义自然语言转换要求
- GLM-4.6V 多模态图片分析
- 混元图生图与结果云存储
- 生成状态、结果预览及保存到相册
- 按用户 OpenID 隔离的历史记录
- Mock 模式，无 API Key 也可体验完整流程

## 处理流程

```mermaid
flowchart LR
    User[用户上传图片] --> Storage[微信云存储]
    Storage --> Analyze[GLM-4.6V 图片分析]
    Analyze --> Prompt[生成绘图提示词]
    Prompt --> Hunyuan[混元图生图]
    Hunyuan --> Result[结果转存云存储]
    Result --> MiniProgram[预览、保存与历史记录]
```

GLM-4.6V 和混元生图分别运行在独立云函数中，避免长耗时任务共享同一个超时时间。混元返回的临时图片 URL 会立即转存到微信云存储。

## 技术栈

- 原生微信小程序 JavaScript、WXML、WXSS
- 微信云开发：云函数、云数据库、云存储
- GLM-4.6V：原图及参考图理解
- 腾讯混元 `HY-Image-v3.0-I2I-ToB-v1.0.1`：图生图
- `wx-server-sdk 4.0.2`

## 项目结构

```text
miniprogram/
  pages/create/                    创作页
  pages/result/                    生成结果页
  pages/history/                   历史记录页
  services/transform.js            云函数与存储调用
  utils/                           文件校验和错误处理
cloudfunctions/
  analyzeImage/                    GLM-4.6V 图片分析
  imageTransform/                  混元生成、任务及历史接口
project.config.json                微信开发者工具配置
```

## 快速开始

### 1. 导入项目

1. 克隆仓库并使用微信开发者工具导入根目录。
2. 将 `project.config.json` 中的 `appid` 替换为你的小程序 AppID。
3. 开通微信云开发并创建云环境。
4. 可将云环境 ID 填入 `miniprogram/config.js` 的 `cloudEnv`；留空时使用开发者工具当前环境。

### 2. 初始化数据库

创建 `image_jobs` 集合：

- 权限设置为“仅云函数可读写”。
- 创建组合索引：`_openid` 升序、`createdAt` 降序。

### 3. 部署云函数

在微信开发者工具中分别右键以下目录，选择“上传并部署：云端安装依赖”：

- `cloudfunctions/analyzeImage`
- `cloudfunctions/imageTransform`

### 4. 配置模型

`analyzeImage` 环境变量：

```text
AI_MODE=provider
AI_API_KEY=你的智谱 API Key
GLM_VISION_MODEL=glm-4.6v
```

建议将函数超时设置为 120 秒。

`imageTransform` 环境变量：

```text
AI_MODE=provider
HUNYUAN_IMAGE_MODEL=HY-Image-v3.0-I2I-ToB-v1.0.1
HUNYUAN_REVISE=true
```

该函数不需要外部 API Key。请确认云环境拥有小程序成长计划赠送的混元生图资源，并按官方建议将超时设置为 900 秒。

### 5. Mock 模式

如果暂时不配置模型，将两个云函数的 `AI_MODE` 设为 `mock`。任务将在约 2.5 秒后把原图作为模拟结果返回。

## 本地检查

```powershell
cd cloudfunctions/analyzeImage
npm install
npm run check

cd ../imageTransform
npm install
npm run check
```

完整云能力需要在微信开发者工具或真机中测试。

## 上线建议

- 接入微信内容安全能力，审核用户文本、输入图片和生成结果。
- 增加用户级调用频率限制和每日额度。
- 设置云存储生命周期，及时清理过期图片。
- 在隐私保护指引中说明图片用途和保存期限。
- 不要把智谱 API Key 写入小程序端或提交到 Git 仓库。

## License

本项目基于 [MIT License](LICENSE) 开源。
