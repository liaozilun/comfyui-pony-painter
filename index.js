/*
 * ComfyUI Pony Painter — Edge Gallery Agent Skill
 * 在 iOS Edge Gallery webview 中执行，调用局域网 ComfyUI API 生成 Pony 图片
 */

// ==================== 固定参数（避免 OOM） ====================
const FIXED_WIDTH = 768;
const FIXED_HEIGHT = 1024;
const FIXED_STEPS = 25;
const FIXED_CFG = 7.0;

window['ai_edge_gallery_get_result'] = async (dataStr, secret) => {
  try {
    const params = JSON.parse(dataStr || '{}');
    const prompt = params.prompt || '';

    // 分辨率 & 质量已锁定，忽略用户传入的参数
    const width = FIXED_WIDTH;
    const height = FIXED_HEIGHT;
    const steps = FIXED_STEPS;
    const cfg = FIXED_CFG;

    const seed = params.seed !== undefined ? params.seed : -1;
    const checkpoint = params.checkpoint || '';
    const server = params.server || '192.168.1.6:8188';

    if (!prompt) {
      return JSON.stringify({skillName: 'comfyui-pony-painter', error: '缺少 prompt 参数，请提供图像描述'});
    }

    // ==================== Pony 提示词处理 ====================
    const PONY_POSITIVE_PREFIX = 'score_9, score_8_up, score_7_up, score_6_up, score_5_up, score_4_up, ';
    const PONY_NEGATIVE_PREFIX = 'score_4, score_5, score_6, ';
    const DEFAULT_NEGATIVE = 'lowres, bad anatomy, bad hands, text, error, missing fingers, extra digit, fewer digits, cropped, worst quality, low quality, normal quality, jpeg artifacts, signature, watermark, username, blurry, bad feet, mutation, deformed, ugly';

    const positivePrompt = PONY_POSITIVE_PREFIX + prompt;
    const negativePrompt = PONY_NEGATIVE_PREFIX + DEFAULT_NEGATIVE;

    // ==================== 加载工作流 ====================
    let workflow = null;

    // 先尝试加载外部 workflow_pony.json
    try {
      const wfResponse = await fetch('./workflow_pony.json');
      if (wfResponse.ok) {
        workflow = await wfResponse.json();
        console.log('✅ 已加载外部 workflow_pony.json');
      }
    } catch (e) {
      console.warn('⚠️ 加载外部 workflow 失败，将使用内置工作流');
    }

    // 失败则使用内置工作流
    if (!workflow) {
      workflow = {
        "1": {
          "inputs": {
            "ckpt_name": "v6.safetensors"
          },
          "class_type": "CheckpointLoaderSimple",
          "_meta": { "title": "Load Checkpoint" }
        },
        "2": {
          "inputs": {
            "text": "placeholder",
            "clip": ["1", 1]
          },
          "class_type": "CLIPTextEncode",
          "_meta": { "title": "CLIP Text Encode (Positive)" }
        },
        "3": {
          "inputs": {
            "text": "placeholder",
            "clip": ["1", 1]
          },
          "class_type": "CLIPTextEncode",
          "_meta": { "title": "CLIP Text Encode (Negative)" }
        },
        "4": {
          "inputs": {
            "width": 1024,
            "height": 1024,
            "batch_size": 1
          },
          "class_type": "EmptyLatentImage",
          "_meta": { "title": "Empty Latent Image" }
        },
        "5": {
          "inputs": {
            "seed": -1,
            "steps": 30,
            "cfg": 7.0,
            "sampler_name": "dpmpp_2m",
            "scheduler": "karras",
            "denoise": 1.0,
            "model": ["1", 0],
            "positive": ["2", 0],
            "negative": ["3", 0],
            "latent_image": ["4", 0]
          },
          "class_type": "KSampler",
          "_meta": { "title": "KSampler" }
        },
        "6": {
          "inputs": {
            "samples": ["5", 0],
            "vae": ["1", 2]
          },
          "class_type": "VAEDecode",
          "_meta": { "title": "VAE Decode" }
        },
        "7": {
          "inputs": {
            "filename_prefix": "Pony",
            "images": ["6", 0]
          },
          "class_type": "SaveImage",
          "_meta": { "title": "Save Image" }
        }
      };
    }

    // ==================== 更新工作流参数 ====================
    for (const nodeId in workflow) {
      const node = workflow[nodeId];
      if (!node || typeof node !== 'object') continue;

      const classType = node.class_type || '';
      const inputs = node.inputs || {};
      const meta = node._meta || {};

      if (classType === 'CLIPTextEncode') {
        const title = meta.title || '';
        if (title.includes('Positive') || title.includes('positive')) {
          inputs.text = positivePrompt;
        } else if (title.includes('Negative') || title.includes('negative')) {
          inputs.text = negativePrompt;
        }
      }

      if (classType === 'EmptyLatentImage') {
        inputs.width = width;
        inputs.height = height;
      }

      if (classType === 'KSampler') {
        inputs.steps = steps;
        inputs.cfg = cfg;
        inputs.seed = seed >= 0 ? seed : (Date.now() % 4294967296);
      }

        if (classType === 'CheckpointLoaderSimple' && checkpoint) {
        inputs.ckpt_name = checkpoint;
      }
    }

    // ==================== 验证模型是否存在 ====================
    let actualCheckpoint = checkpoint;
    try {
      const objInfoUrl = `http://${server}/object_info/CheckpointLoaderSimple`;
      const objResponse = await fetch(objInfoUrl);
      if (objResponse.ok) {
        const objData = await objResponse.json();
        const availableModels = objData?.CheckpointLoaderSimple?.input?.required?.ckpt_name?.[0] || [];
        if (availableModels.length > 0) {
          if (actualCheckpoint && !availableModels.includes(actualCheckpoint)) {
            console.warn(`⚠️ 模型 '${actualCheckpoint}' 不存在，可用模型: ${availableModels.join(', ')}`);
            actualCheckpoint = '';
          }
          if (!actualCheckpoint) {
            // 优先使用 v6.safetensors，否则用第一个可用模型
            const defaultModel = availableModels.find(m => m.includes('v6')) || availableModels[0];
            actualCheckpoint = defaultModel;
            // 更新工作流中的模型
            for (const nodeId in workflow) {
              const node = workflow[nodeId];
              if (node && node.class_type === 'CheckpointLoaderSimple') {
                node.inputs.ckpt_name = actualCheckpoint;
              }
            }
            console.log('✅ 自动选择模型:', actualCheckpoint);
          }
        }
      }
    } catch (e) {
      console.warn('⚠️ 获取模型列表失败，将使用工作流默认值:', e.message);
    }

    // ==================== 提交任务到 ComfyUI ====================
    console.log('🎨 正在提交任务到 ComfyUI:', server);
    console.log('   模型:', actualCheckpoint || '工作流默认');
    console.log('   Prompt:', prompt);
    console.log('   Size:', width + 'x' + height);

    const clientId = generateUUID();
    const promptUrl = `http://${server}/prompt`;

    const promptResponse = await fetch(promptUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: workflow, client_id: clientId })
    });

    if (!promptResponse.ok) {
      const errText = await promptResponse.text();
      throw new Error(`ComfyUI 连接失败 [${promptResponse.status}]: ${errText}`);
    }

    const promptResult = await promptResponse.json();
    const promptId = promptResult.prompt_id;

    if (!promptId) {
      throw new Error('ComfyUI 未返回 prompt_id: ' + JSON.stringify(promptResult));
    }

    console.log('📋 任务 ID:', promptId);

    // ==================== 轮询等待完成 ====================
    const MAX_WAIT_MS = 300000;  // 5 分钟超时
    const POLL_INTERVAL_MS = 2000;  // 每 2 秒检查一次
    const startTime = Date.now();
    let completed = false;
    let historyItem = null;

    while (Date.now() - startTime < MAX_WAIT_MS) {
      await sleep(POLL_INTERVAL_MS);

      const historyUrl = `http://${server}/history/${promptId}`;
      try {
        const historyResponse = await fetch(historyUrl);
        if (!historyResponse.ok) continue;

        const history = await historyResponse.json();
        if (history[promptId]) {
          const item = history[promptId];
          const status = item.status || {};

          if (status.completed) {
            completed = true;
            historyItem = item;
            break;
          } else if (status.status_str === 'error') {
            throw new Error(`ComfyUI 生成出错: ${JSON.stringify(status)}`);
          }
        }
      } catch (pollErr) {
        // 轮询中的网络错误继续等待
        console.warn('轮询中...', pollErr.message);
      }
    }

    if (!completed) {
      throw new Error('生成超时（超过 5 分钟），请检查 ComfyUI 服务器状态');
    }

    // ==================== 提取输出图片 ====================
    const outputs = historyItem.outputs || {};
    let imageFile = null;

    for (const nodeId in outputs) {
      const nodeOutput = outputs[nodeId];
      if (nodeOutput.images && nodeOutput.images.length > 0) {
        imageFile = nodeOutput.images[0];
        break;
      }
    }

    if (!imageFile) {
      throw new Error('ComfyUI 输出中未找到图片');
    }

    console.log('🖼️ 找到图片:', imageFile.filename);

    // ==================== 下载图片并转为 base64 ====================
    const imageViewUrl = `http://${server}/view?filename=${encodeURIComponent(imageFile.filename)}&subfolder=${encodeURIComponent(imageFile.subfolder || '')}&type=${encodeURIComponent(imageFile.type || 'output')}`;

    let imageBase64 = '';
    try {
      const imgResponse = await fetch(imageViewUrl);
      if (imgResponse.ok) {
        const blob = await imgResponse.blob();
        imageBase64 = await blobToBase64(blob);
        console.log('✅ 图片已下载并转为 base64');
      }
    } catch (imgErr) {
      console.warn('⚠️ 下载图片失败:', imgErr.message);
      return JSON.stringify({
        skillName: 'comfyui-pony-painter',
        error: `图片下载失败: ${imgErr.message}\n图片已在服务器生成: ${imageFile.filename}\n服务器地址: ${imageViewUrl}`
      });
    }

    if (!imageBase64) {
      return JSON.stringify({
        skillName: 'comfyui-pony-painter',
        error: '无法下载图片，请检查网络连接'
      });
    }

    // ==================== 构建可保存的预览页面 ====================
    // 用 HTML 包裹 base64 图片，iOS 可长按 <img> 保存到相册
    const htmlContent = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=3.0, user-scalable=yes">
<title>Pony Image</title>
<style>
*{margin:0;padding:0;box-sizing:border-box}
body{background:#0a0a0a;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:16px;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif}
.wrap{width:100%;max-width:600px}
img{width:100%;border-radius:14px;box-shadow:0 6px 24px rgba(0,0,0,0.7);display:block;-webkit-touch-callout:default}
.hint{margin-top:18px;color:#aaa;font-size:15px;text-align:center;line-height:1.7}
.meta{margin-top:10px;color:#555;font-size:12px;text-align:center}
</style>
</head>
<body>
<div class="wrap">
<img src="${imageBase64}" alt="Pony Generated Image">
<div class="hint">👆 长按图片 → 存储图像<br>Save to Photos</div>
<div class="meta">${width}×${height} | steps:${steps} | cfg:${cfg} | seed:${seed >= 0 ? seed : 'random'}</div>
</div>
</body>
</html>`;

    const htmlBase64 = btoa(unescape(encodeURIComponent(htmlContent)));
    const webviewUrl = `data:text/html;base64,${htmlBase64}`;

    // ==================== 返回结果 ====================
    const modelInfo = actualCheckpoint || '默认模型';
    const resultText = `✅ Pony 风格图片生成完成！\n\n` +
      `📋 任务 ID: ${promptId}\n` +
      `🤖 模型: ${modelInfo}\n` +
      `🖼️ 文件名: ${imageFile.filename}\n` +
      `📐 尺寸: ${width}×${height}\n` +
      `🔢 步数: ${steps} | CFG: ${cfg}\n\n` +
      `👆 点击预览卡片，长按图片即可保存到相册。`;

    return JSON.stringify({
      skillName: 'comfyui-pony-painter',
      webview: { url: webviewUrl },
      result: resultText
    });

  } catch (e) {
    console.error('❌ Pony Painter 错误:', e);
    return JSON.stringify({
      skillName: 'comfyui-pony-painter',
      error: `图片生成失败: ${e.message}\n\n请检查：\n1. iPhone 和 ComfyUI 是否在同一 WiFi\n2. ComfyUI 是否已启动 (--listen 0.0.0.0)\n3. workflow_pony.json 中的模型名称是否正确`
    });
  }
};

// ==================== 工具函数 ====================

function generateUUID() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}
