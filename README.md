# 听译 · B 站同传

Chrome Manifest V3 扩展，面向 B 站英文网页视频。千问识别源语言并流式返回中文语音和译文。原声和译音分别调节，字幕可关闭。关闭插件弹窗后仍可收听。

## Windows 11 快速使用

1. 安装 [Node.js](https://nodejs.org/) 22 或 24 LTS，使用 Chrome 116 或以上版本。
2. 在[阿里云百炼](https://bailian.console.aliyun.com/)准备同地域的业务空间 ID 和 API Key，确认有权调用 `qwen3.8-livetranslate-flash-realtime`。默认华北 2（北京）。新加坡用户先在 PowerShell 执行 `$env:DASHSCOPE_REGION="ap-southeast-1"`，再在该窗口运行 `.\start.cmd`。
3. 解压后双击根目录的 `start.cmd`。首次会通过 npm 安装锁定版本的 ws 依赖。输入业务空间 ID 和 API Key，密钥输入时不回显。保持终端开启。脚本也会读取已有的 `DASHSCOPE_WORKSPACE_ID` 和 `DASHSCOPE_API_KEY` 环境变量。
4. 访问 `chrome://extensions/`，打开「开发者模式」，点「加载已解压的扩展程序」，选择含有 manifest.json 的 **extension** 子目录。把「听译」固定到工具栏。
5. 在 www.bilibili.com/video/ 或 www.bilibili.com/bangumi/play/ 打开英文视频，使用正常倍速，确保播放器有声音。点击「听译 → 开始同传」。可把插件内的视频原声调到 0%，请保留 B 站播放器自身的音量。
6. 再次点击「停止同传」可恢复正常播放。退出本机服务使用 Ctrl+C。

## 工作方式和限制

- 扩展只在点击开始后捕获所选标签页的全部声音，可能包含广告及同页其他音频。不会读取麦克风、画面、Cookie 或其他标签页音频。不要在包含敏感内容的页面开启。
- 原声走独立的增益控制。另一条音频路径用 AudioWorklet 按 16 kHz、单声道、PCM16、每 100 ms 一帧发送。服务收到 session.updated 后开始传输，插件按 24 kHz 播放返回的 PCM 音频。连接建立前的声音不会翻译。
- 音频经本机服务通过 WSS 发送到阿里云，可能产生费用。此项目不将音频、译文或密钥写入磁盘。仅音量与字幕偏好持久保存。云端数据处理和计费适用你的百炼账户条款。
- 本机服务仅监听 127.0.0.1:17652，限制 Host、路径、扩展 Origin 和并发连接。Origin 用于防止其他网页调用，不防范同机恶意程序。不要对公网开放。manifest 中的 key 是固定扩展 ID 的公钥，与百炼 API Key 无关。
- 暂停或拖动进度会立即清空译音并关闭云端连接，恢复播放时重新建连。频繁拖动可能触发请求限流。刷新页面、切换视频或网络断开后请手动重启同传。只支持一个标签页。直播、嵌入式播放器和受保护内容未覆盖。
- 流式同传有理解和传输延迟，视频不额外延迟。语速、背景音乐和倍速影响结果。音频积压超过 12 秒时停止会话。中文译音音量调为零也会请求语音输出。
- 连接失败时先确认服务窗口仍在运行，检查 API Key、业务空间 ID、地域、模型权限和额度。若原声正常但无翻译，先确认播放器本身没有静音，再用一段清晰英文人声试播。

## 开发与验证

```sh
npm ci --ignore-scripts
npm test
npm start
```

启动前需设置上述两个环境变量。测试使用本地模拟 WebSocket 服务，不消耗百炼额度。覆盖音频分帧、会话协商、密钥头、译音与字幕传输、来源校验和关闭行为。真实验收时用一分钟英文视频检查译音、字幕、音量、暂停、跳转、停止后恢复原声等行为。

- [千问实时语音翻译接入文档](https://help.aliyun.com/zh/model-studio/qwen3-5-livetranslate-flash-realtime)
- [Chrome 标签页音频捕获](https://developer.chrome.com/docs/extensions/how-to/web-platform/screen-capture)
